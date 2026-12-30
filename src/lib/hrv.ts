/**
 * HRV (heart-rate variability) helpers.
 *
 * The Bluetooth Heart Rate Measurement characteristic optionally carries
 * RR-intervals (time between successive heart beats, unit 1/1024 s). We parse
 * them, validate a 60-second measurement window, derive RMSSD (root mean square
 * of successive differences) and classify it against a personal reference.
 *
 * Modul ini murni: tidak membaca atau menulis penyimpanan. Pengumpulan sampel
 * acuan ada di `hrv-baseline.ts`.
 */

/** Parsed content of a Heart Rate Measurement notification. */
export interface HeartRateMeasurement {
  heartRate: number;
  /** RR-intervals in milliseconds (may be empty — many straps omit them). */
  rrIntervalsMs: number[];
}

/**
 * Parse a Heart Rate Measurement characteristic value (Bluetooth SIG spec):
 * - flags (1 byte): bit0 HR format (0 = uint8, 1 = uint16), bit3 Energy
 *   Expended present, bit4 RR-Interval present
 * - HR value (1 or 2 bytes)
 * - Energy Expended (uint16, only if flag bit3)
 * - one or more RR-intervals (uint16 each, unit 1/1024 s)
 */
export const parseHeartRateMeasurement = (value: DataView): HeartRateMeasurement => {
  if (value.byteLength < 2) return { heartRate: 0, rrIntervalsMs: [] };

  const flags = value.getUint8(0);
  const formatUint16 = (flags & 0x01) !== 0;
  const hasEnergyExpended = (flags & 0x08) !== 0;
  const hasRrIntervals = (flags & 0x10) !== 0;

  let offset = 1;
  const heartRate = formatUint16 ? value.getUint16(offset, true) : value.getUint8(offset);
  offset += formatUint16 ? 2 : 1;

  if (hasEnergyExpended) offset += 2;

  const rrIntervalsMs: number[] = [];
  if (hasRrIntervals) {
    while (offset + 2 <= value.byteLength) {
      const rr1024 = value.getUint16(offset, true);
      rrIntervalsMs.push((rr1024 * 1000) / 1024);
      offset += 2;
    }
  }

  return { heartRate, rrIntervalsMs };
};

/**
 * Root Mean Square of Successive Differences (ms) — the primary time-domain
 * HRV metric. Requires at least `minCount` intervals (default 5) to be
 * meaningful; returns null otherwise.
 */
export const computeRmssd = (intervalsMs: number[], minCount = 5): number | null => {
  if (intervalsMs.length < minCount) return null;

  let sumSq = 0;
  let n = 0;
  for (let i = 1; i < intervalsMs.length; i++) {
    const diff = intervalsMs[i] - intervalsMs[i - 1];
    sumSq += diff * diff;
    n++;
  }
  if (n === 0) return null;

  return Math.sqrt(sumSq / n);
};

export type ReadinessLevel = 'strained' | 'balanced' | 'recovered';

/**
 * i18n keys for the readiness levels. Single definition shared by the check
 * modal and the saved-session report, so the two cannot drift apart.
 */
export const HRV_READINESS_LABEL_KEYS: Record<ReadinessLevel, string> = {
  strained: 'Strained',
  balanced: 'Balanced',
  recovered: 'Recovered',
};

/** Safe translation key for a stored readiness value (null when unknown). */
export const hrvReadinessLabelKey = (level: string | null | undefined): string | null => {
  if (!level) return null;
  // Own property only: a stored value like "toString" must not resolve to an
  // inherited Object.prototype member and end up rendered as a function.
  return Object.hasOwn(HRV_READINESS_LABEL_KEYS, level)
    ? HRV_READINESS_LABEL_KEYS[level as ReadinessLevel]
    : null;
};

/**
 * Classify live RMSSD against a personal reference. The thresholds are
 * relative to the rider's own reference, not absolute numbers.
 */
export const classifyReadiness = (rmssd: number, baseline: number): ReadinessLevel => {
  if (baseline <= 0) return 'balanced';
  const ratio = rmssd / baseline;
  if (ratio < 0.85) return 'strained';
  if (ratio > 1.15) return 'recovered';
  return 'balanced';
};

/** Median of a numeric list (null when empty). */
export const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};

/** Local date key in the user's timezone, e.g. "2026-08-16". */
export const todayKey = (now = new Date()): string => {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/** Durasi satu sesi cek HRV (detik). */
export const HRV_CHECK_SECONDS = 60;

/** Rentang RR yang masih diterima sebagai detak jantung manusia (ms). */
export const HRV_MIN_RR_MS = 300;
export const HRV_MAX_RR_MS = 2000;

/** Batas penyimpangan RR dari median lokal sebelum dianggap artefak. */
export const HRV_OUTLIER_RATIO = 0.2;

/** Jumlah tetangga kiri/kanan untuk menghitung median lokal. */
export const HRV_LOCAL_MEDIAN_RADIUS = 3;

/** Toleransi selisih waktu paket sebelum dianggap ada paket yang hilang. */
export const HRV_PACKET_GAP_TOLERANCE_MS = 300;

/** Ambang validitas pengukuran. */
export const HRV_MIN_VALID_INTERVALS = 20;
export const HRV_MIN_VALID_COVERAGE_MS = 40_000;
export const HRV_MAX_ARTIFACT_RATIO = 0.2;

export type HrvCheckReason = 'no-rr' | 'insufficient' | 'too-noisy' | 'interrupted';

export type HrvReferenceStatus = 'building' | 'stale' | 'ready';

export interface HrvReferenceState {
  status: HrvReferenceStatus;
  /** Median sampel hari-hari sebelumnya; null bila acuan belum siap atau basi. */
  reference: number | null;
  /** Jumlah sampel hari sebelumnya yang layak menjadi acuan (tanpa hari ini). */
  sampleCount: number;
  /** Jumlah minimal sampel sebelum acuan dianggap siap. */
  requiredSamples: number;
}

/** Satu paket notifikasi RR dari strap: interval mentah + waktu kedatangan. */
export interface HrvRrPacket {
  /** Waktu paket diterima (ms epoch). */
  receivedAt: number;
  /** Interval RR mentah dalam milidetik. */
  rrIntervalsMs: number[];
}

export interface HrvIntervalAnalysis {
  /** Jumlah interval mentah yang diterima, termasuk yang ditolak. */
  receivedCount: number;
  /** Jumlah interval yang ditolak (di luar rentang, menyimpang, melintasi celah). */
  artifactCount: number;
  /** Jumlah interval valid yang lolos semua filter. */
  validCount: number;
  /** Total durasi interval valid (ms) — dasar cakupan waktu valid. */
  validDurationMs: number;
  /** Segmen interval valid yang berurutan tanpa artefak/celah di antaranya. */
  segments: number[][];
  validIntervals: number[];
}

/**
 * Saring paket RR menjadi interval valid. Kesegaran data diukur dari waktu
 * kedatangan paket dan jumlah interval di dalamnya: bila jarak antar paket
 * lebih panjang dari total RR paket baru + toleransi, interval pertama paket
 * itu dianggap melintasi celah paket dan dibuang.
 */
export const analyzeHrvPackets = (packets: HrvRrPacket[]): HrvIntervalAnalysis => {
  interface Entry {
    value: number;
    inRange: boolean;
    gapBefore: boolean;
  }

  const entries: Entry[] = [];
  let receivedCount = 0;
  let previousPacketAt: number | null = null;

  for (const packet of packets) {
    if (!packet || !Array.isArray(packet.rrIntervalsMs) || packet.rrIntervalsMs.length === 0) {
      continue;
    }

    const spanMs = packet.rrIntervalsMs.reduce(
      (sum, value) => (Number.isFinite(value) && value > 0 ? sum + value : sum),
      0
    );
    const gapBeforePacket =
      previousPacketAt !== null &&
      packet.receivedAt - previousPacketAt > spanMs + HRV_PACKET_GAP_TOLERANCE_MS;
    previousPacketAt = packet.receivedAt;

    packet.rrIntervalsMs.forEach((rawValue, index) => {
      receivedCount += 1;
      const inRange =
        Number.isFinite(rawValue) &&
        rawValue >= HRV_MIN_RR_MS &&
        rawValue <= HRV_MAX_RR_MS;
      entries.push({
        value: Number.isFinite(rawValue) ? rawValue : 0,
        inRange,
        gapBefore: index === 0 && gapBeforePacket,
      });
    });
  }

  // Kandidat yang lolos rentang dan bukan interval pertama setelah celah.
  const candidateIndexes: number[] = [];
  entries.forEach((entry, index) => {
    if (entry.inRange && !entry.gapBefore) candidateIndexes.push(index);
  });

  const rejectedByOutlier = new Set<number>();
  if (candidateIndexes.length >= 3) {
    candidateIndexes.forEach((entryIndex, candidatePosition) => {
      const from = Math.max(0, candidatePosition - HRV_LOCAL_MEDIAN_RADIUS);
      const to = Math.min(
        candidateIndexes.length,
        candidatePosition + HRV_LOCAL_MEDIAN_RADIUS + 1
      );
      const localValues = candidateIndexes
        .slice(from, to)
        .map(index => entries[index].value);
      const localMedian = median(localValues);
      if (localMedian === null || localMedian <= 0) return;
      const deviation = Math.abs(entries[entryIndex].value - localMedian);
      if (deviation > localMedian * HRV_OUTLIER_RATIO) {
        rejectedByOutlier.add(entryIndex);
      }
    });
  }

  const accepted: boolean[] = entries.map((entry, index) => {
    if (!entry.inRange || entry.gapBefore) return false;
    return !rejectedByOutlier.has(index);
  });

  const segments: number[][] = [];
  let currentSegment: number[] = [];
  entries.forEach((entry, index) => {
    if (!accepted[index]) {
      if (currentSegment.length > 0) {
        segments.push(currentSegment);
        currentSegment = [];
      }
      return;
    }
    currentSegment.push(entry.value);
  });
  if (currentSegment.length > 0) segments.push(currentSegment);

  const validIntervals = segments.flat();
  const validDurationMs = validIntervals.reduce((sum, value) => sum + value, 0);
  const validCount = validIntervals.length;

  return {
    receivedCount,
    artifactCount: receivedCount - validCount,
    validCount,
    validDurationMs,
    segments,
    validIntervals,
  };
};

/**
 * RMSSD dari beberapa segmen valid. Perbedaan hanya dihitung di dalam satu
 * segmen supaya dua interval yang dipisahkan artefak/celah tidak dianggap
 * berurutan.
 */
export const computeRmssdFromSegments = (
  segments: number[][],
  minCount = 5
): number | null => {
  let total = 0;
  for (const segment of segments) total += segment.length;
  if (total < minCount) return null;

  let sumSq = 0;
  let n = 0;
  for (const segment of segments) {
    for (let i = 1; i < segment.length; i++) {
      const diff = segment[i] - segment[i - 1];
      sumSq += diff * diff;
      n++;
    }
  }
  if (n === 0) return null;
  return Math.sqrt(sumSq / n);
};

export interface HrvCheckEvaluation {
  valid: boolean;
  reason: HrvCheckReason | null;
  /** RMSSD hasil cek (ms, dibulatkan) atau null bila data tidak cukup. */
  rmssd: number | null;
  /** Acuan dari sampel hari sebelumnya (ms, dibulatkan) atau null. */
  reference: number | null;
  readiness: ReadinessLevel | null;
  /** Status acuan sebelum sampel hari ini dimasukkan. */
  referenceStatus: HrvReferenceStatus;
  /** Jumlah sampel hari sebelumnya yang dipakai sebagai acuan. */
  sampleCount: number;
  requiredSamples: number;
  receivedCount: number;
  validIntervalCount: number;
  artifactCount: number;
  validDurationMs: number;
}

/**
 * Evaluasi hasil cek HRV dari paket RR yang terkumpul selama jendela 60 detik.
 * Murni tanpa efek samping supaya ambang, alasan kegagalan, dan klasifikasi
 * bisa diuji terpisah dari timer, UI, dan penyimpanan.
 */
export const evaluateHrvCheck = (
  packets: HrvRrPacket[],
  referenceState: HrvReferenceState,
  options: { interrupted?: boolean } = {}
): HrvCheckEvaluation => {
  const analysis = analyzeHrvPackets(packets);
  const base = {
    referenceStatus: referenceState.status,
    sampleCount: referenceState.sampleCount,
    requiredSamples: referenceState.requiredSamples,
    receivedCount: analysis.receivedCount,
    validIntervalCount: analysis.validCount,
    artifactCount: analysis.artifactCount,
    validDurationMs: analysis.validDurationMs,
  };
  const invalid = (reason: HrvCheckReason): HrvCheckEvaluation => ({
    valid: false,
    reason,
    rmssd: null,
    reference: null,
    readiness: null,
    ...base,
  });

  if (options.interrupted) return invalid('interrupted');
  if (analysis.receivedCount === 0) return invalid('no-rr');

  const artifactRatio = analysis.artifactCount / analysis.receivedCount;
  if (
    analysis.receivedCount >= HRV_MIN_VALID_INTERVALS &&
    artifactRatio > HRV_MAX_ARTIFACT_RATIO
  ) {
    return invalid('too-noisy');
  }

  const rmssdRaw = computeRmssdFromSegments(
    analysis.segments,
    HRV_MIN_VALID_INTERVALS
  );
  if (
    analysis.validCount < HRV_MIN_VALID_INTERVALS ||
    analysis.validDurationMs < HRV_MIN_VALID_COVERAGE_MS ||
    rmssdRaw === null
  ) {
    return invalid('insufficient');
  }

  const referenceRaw =
    referenceState.reference !== null && referenceState.reference > 0
      ? referenceState.reference
      : null;
  const readiness = referenceRaw !== null ? classifyReadiness(rmssdRaw, referenceRaw) : null;

  return {
    valid: true,
    reason: null,
    rmssd: Math.round(rmssdRaw),
    reference: referenceRaw !== null ? Math.round(referenceRaw) : null,
    readiness,
    ...base,
  };
};
