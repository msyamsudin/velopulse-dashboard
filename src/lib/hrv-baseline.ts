/**
 * Mekanisme pengumpulan sampel acuan HRV pra-latihan.
 *
 * Acuan tidak disimpan sebagai angka: satu-satunya data yang disimpan adalah
 * daftar sampel valid (maksimal 7, satu per hari) per workspace. Acuan selalu
 * diturunkan dari sampel hari-hari sebelumnya lewat median supaya hasil hari
 * ini tidak mendilusi pembandingnya sendiri.
 */

import {
  evaluateHrvCheck,
  median,
  todayKey,
  type HrvCheckEvaluation,
  type HrvReferenceState,
  type HrvRrPacket,
} from './hrv';
import { workspaceStorageKey } from './workspace';

export const HRV_BASELINE_MAX_SAMPLES = 7;
export const HRV_BASELINE_WINDOW_DAYS = 28;
export const HRV_BASELINE_MIN_SAMPLES = 3;
export const HRV_BASELINE_STALE_DAYS = 14;
export const HRV_SAMPLES_STORAGE_KEY = 'velopulse-hrv-samples';

export type { HrvCheckReason, HrvReferenceState, HrvReferenceStatus } from './hrv';

export interface HrvSample {
  /** Tanggal lokal pengukuran, format YYYY-MM-DD. */
  date: string;
  /** RMSSD hasil pengukuran valid (ms). */
  rmssd: number;
  /**
   * Waktu pembaruan terakhir (ISO) untuk memilih versi terbaru saat sampel
   * tanggal yang sama datang dari perangkat lain. Opsional untuk data lama.
   */
  updatedAt?: string;
}

export interface HrvBaselineSummary {
  reference: HrvReferenceState;
  /** Sampel yang sudah tercatat untuk tanggal hari ini, bila ada. */
  todaySample: HrvSample | null;
  samples: HrvSample[];
}

export interface HrvCheckOutcome extends HrvCheckEvaluation {
  /** True bila hasil valid dan sampel hari ini disimpan/diganti. */
  recorded: boolean;
  /** Buffer terbaru setelah operasi, dipakai untuk sinkronisasi cloud. */
  samples: HrvSample[];
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Nomor hari kalender untuk membandingkan umur sampel tanpa terpengaruh zona waktu. */
const dateKeyToDayNumber = (dateKey: string): number | null => {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utc.getTime() / 86_400_000);
};

const todayDayNumber = (now: Date): number => {
  const day = dateKeyToDayNumber(todayKey(now));
  // todayKey selalu menghasilkan tanggal lokal yang sah.
  return day ?? 0;
};

/**
 * Bersihkan daftar sampel dari entri rusak atau kedaluwarsa, gabungkan tanggal
 * kembar (entri terakhir menang), urutkan, lalu ambil 7 sampel terbaru.
 */
export const normalizeHrvSamples = (raw: unknown, now = new Date()): HrvSample[] => {
  if (!Array.isArray(raw)) return [];
  const todayDay = todayDayNumber(now);

  const byDate = new Map<string, HrvSample>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { date, rmssd, updatedAt } = entry as Partial<HrvSample>;
    if (typeof date !== 'string' || typeof rmssd !== 'number') continue;
    if (!Number.isFinite(rmssd) || rmssd <= 0) continue;
    const day = dateKeyToDayNumber(date);
    if (day === null) continue;
    const ageDays = todayDay - day;
    if (ageDays < 0 || ageDays > HRV_BASELINE_WINDOW_DAYS) continue;
    const normalized: HrvSample = { date, rmssd };
    if (typeof updatedAt === 'string' && Number.isFinite(new Date(updatedAt).getTime())) {
      normalized.updatedAt = updatedAt;
    }
    byDate.set(date, normalized);
  }

  return [...byDate.values()]
    .sort((a, b) => (dateKeyToDayNumber(a.date) ?? 0) - (dateKeyToDayNumber(b.date) ?? 0))
    .slice(-HRV_BASELINE_MAX_SAMPLES);
};

/**
 * Hitung status dan nilai acuan dari buffer sampel. Sampel hari ini tidak ikut
 * dihitung sebagai acuan; ia baru dipakai pada cek hari berikutnya.
 */
export const resolveHrvReference = (raw: unknown, now = new Date()): HrvReferenceState => {
  const samples = normalizeHrvSamples(raw, now);
  const today = todayKey(now);
  const todayDay = todayDayNumber(now);
  const prior = samples.filter(sample => sample.date < today);

  if (prior.length < HRV_BASELINE_MIN_SAMPLES) {
    return {
      status: 'building',
      reference: null,
      sampleCount: prior.length,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    };
  }

  const latest = prior[prior.length - 1];
  const latestDay = dateKeyToDayNumber(latest.date) ?? todayDay;
  if (todayDay - latestDay > HRV_BASELINE_STALE_DAYS) {
    return {
      status: 'stale',
      reference: null,
      sampleCount: prior.length,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    };
  }

  return {
    status: 'ready',
    reference: median(prior.map(sample => sample.rmssd)),
    sampleCount: prior.length,
    requiredSamples: HRV_BASELINE_MIN_SAMPLES,
  };
};

const localShouldWin = (local: HrvSample, remote: HrvSample): boolean => {
  const localTime = local.updatedAt ? new Date(local.updatedAt).getTime() : Number.NaN;
  const remoteTime = remote.updatedAt ? new Date(remote.updatedAt).getTime() : Number.NaN;
  if (Number.isFinite(localTime) && Number.isFinite(remoteTime)) {
    return localTime >= remoteTime;
  }
  // Data lama tanpa cap waktu: pertahankan perilaku lokal menang supaya hasil
  // yang belum sempat tersinkron tidak tertimpa salinan remote.
  return true;
};

/**
 * Gabungkan sampel lokal dan remote. Tanggal yang hanya ada di salah satu
 * sumber tetap dipertahankan; untuk tanggal yang sama, versi dengan cap waktu
 * terbaru menang, dan lokal menang bila cap waktu tidak tersedia.
 */
export const mergeHrvSamples = (
  localRaw: unknown,
  remoteRaw: unknown,
  now = new Date()
): HrvSample[] => {
  const byDate = new Map<string, HrvSample>();
  for (const sample of normalizeHrvSamples(remoteRaw, now)) {
    byDate.set(sample.date, sample);
  }
  for (const sample of normalizeHrvSamples(localRaw, now)) {
    const existing = byDate.get(sample.date);
    if (!existing || localShouldWin(sample, existing)) {
      byDate.set(sample.date, sample);
    }
  }
  return normalizeHrvSamples([...byDate.values()], now);
};

/**
 * Masukkan satu sampel ke buffer: tanggal yang sama diganti, tanggal tidak sah
 * atau kedaluwarsa diabaikan, lalu buffer dipangkas ke 7 sampel terbaru.
 */
export const addHrvSample = (
  raw: unknown,
  sample: HrvSample,
  now = new Date()
): HrvSample[] => {
  const existing = normalizeHrvSamples(raw, now);
  const accepted = normalizeHrvSamples([sample], now);
  if (accepted.length === 0) return existing;
  const next = accepted[0];
  return normalizeHrvSamples(
    [...existing.filter(entry => entry.date !== next.date), next],
    now
  );
};

const readHrvSamplesRaw = (): unknown => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY));
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
};

export const loadHrvSamples = (now = new Date()): HrvSample[] => {
  const raw = readHrvSamplesRaw();
  if (raw === null) return [];
  return normalizeHrvSamples(raw, now);
};

export const saveHrvSamples = (raw: unknown, now = new Date()): HrvSample[] => {
  const normalized = normalizeHrvSamples(raw, now);
  if (typeof window === 'undefined') return normalized;
  try {
    window.localStorage.setItem(
      workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY),
      JSON.stringify(normalized)
    );
  } catch {
    // Penyimpanan tidak tersedia — pemanggil tetap menerima buffer yang sudah bersih.
  }
  return normalized;
};

export const clearHrvSamples = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY));
  } catch {
    // abaikan — tidak ada data yang bisa dihapus
  }
};

export const loadHrvBaselineSummary = (now = new Date()): HrvBaselineSummary => {
  const samples = loadHrvSamples(now);
  const today = todayKey(now);
  return {
    reference: resolveHrvReference(samples, now),
    todaySample: samples.find(sample => sample.date === today) ?? null,
    samples,
  };
};

export interface CollectHrvSampleResult {
  reference: HrvReferenceState;
  samples: HrvSample[];
}

/**
 * Catat RMSSD dari satu cek yang SUDAH dinyatakan valid. Acuan dihitung dari
 * sampel hari-hari sebelumnya, baru setelah itu sampel hari ini dimasukkan.
 */
export const collectHrvSample = (rmssd: number, now = new Date()): CollectHrvSampleResult => {
  const existing = loadHrvSamples(now);
  const reference = resolveHrvReference(existing, now);
  const samples = addHrvSample(
    existing,
    { date: todayKey(now), rmssd, updatedAt: now.toISOString() },
    now
  );
  saveHrvSamples(samples, now);
  return { reference, samples };
};

/**
 * Selesaikan satu cek: evaluasi paket RR dan, hanya bila valid, simpan atau
 * ganti sampel hari ini. Hasil tidak valid tidak menyentuh buffer sama sekali.
 */
export const completeHrvMeasurement = (
  packets: HrvRrPacket[],
  now = new Date(),
  options: { interrupted?: boolean; persist?: boolean } = {}
): HrvCheckOutcome => {
  const existing = loadHrvSamples(now);
  const referenceState = resolveHrvReference(existing, now);
  const evaluation = evaluateHrvCheck(packets, referenceState, options);

  if (!evaluation.valid || evaluation.rmssd === null) {
    return { ...evaluation, recorded: false, samples: existing };
  }

  // Mode demo mengevaluasi alur yang sama tetapi tidak boleh mencemari buffer
  // acuan nyata pengguna.
  if (options.persist === false) {
    return { ...evaluation, recorded: false, samples: existing };
  }

  const samples = addHrvSample(
    existing,
    { date: todayKey(now), rmssd: evaluation.rmssd, updatedAt: now.toISOString() },
    now
  );
  saveHrvSamples(samples, now);
  return { ...evaluation, recorded: true, samples };
};
