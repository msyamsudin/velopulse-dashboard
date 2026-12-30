/**
 * Sinkronisasi buffer sampel HRV ke Supabase untuk workspace cloud.
 *
 * localStorage tetap menjadi cache utama di perangkat ini; tabel `hrv_samples`
 * di Supabase menyimpan sampel per akun supaya acuan tidak hilang ketika
 * pengguna berganti perangkat. Workspace lokal tidak pernah menghubungi cloud.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { todayKey } from './hrv';
import {
  HRV_BASELINE_MAX_SAMPLES,
  HRV_BASELINE_WINDOW_DAYS,
  loadHrvSamples,
  mergeHrvSamples,
  normalizeHrvSamples,
  saveHrvSamples,
  type HrvSample,
} from './hrv-baseline';
import { getSupabaseClient } from './supabase';
import { getActiveWorkspace, getWorkspaceRevision } from './workspace';
import { buildLogTag } from './version';

const HRV_SAMPLES_TABLE = 'hrv_samples';

interface HrvSampleRow {
  sample_date: string;
  rmssd: number | string;
  updated_at?: string | null;
}

/** Batas tanggal paling lama yang masih relevan untuk acuan (YYYY-MM-DD lokal). */
export const hrvSampleCutoffDate = (now = new Date()): string => {
  const cutoff = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - HRV_BASELINE_WINDOW_DAYS
  );
  return todayKey(cutoff);
};

export const mapHrvSampleRows = (rows: HrvSampleRow[] | null | undefined): HrvSample[] =>
  (rows ?? []).map(row => {
    const sample: HrvSample = {
      date: String(row.sample_date),
      rmssd: Number(row.rmssd),
    };
    if (typeof row.updated_at === 'string' && Number.isFinite(new Date(row.updated_at).getTime())) {
      sample.updatedAt = row.updated_at;
    }
    return sample;
  });

const fetchRemoteSamples = async (
  client: SupabaseClient,
  userId: string,
  now: Date
): Promise<HrvSample[]> => {
  const { data, error } = await client
    .from(HRV_SAMPLES_TABLE)
    .select('sample_date, rmssd, updated_at')
    .eq('user_id', userId)
    .gte('sample_date', hrvSampleCutoffDate(now))
    .order('sample_date', { ascending: false })
    .limit(HRV_BASELINE_WINDOW_DAYS + HRV_BASELINE_MAX_SAMPLES);

  if (error) throw error;
  return mapHrvSampleRows(data as HrvSampleRow[] | null);
};

const getWorkspaceSessionUserId = async (
  client: SupabaseClient,
  workspaceUserId: string
): Promise<string | null> => {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const userId = data.session?.user?.id ?? null;
  return userId === workspaceUserId ? userId : null;
};

/**
 * Dorong buffer lokal ke cloud: upsert per tanggal lalu pangkas baris yang
 * lebih tua dari sampel tertua yang masih disimpan (di luar jendela 28 hari
 * atau melebihi 7 sampel).
 */
export const pushHrvSamplesToCloud = async (
  samples: HrvSample[],
  now = new Date()
): Promise<HrvSample[]> => {
  const normalized = normalizeHrvSamples(samples, now);
  const workspace = getActiveWorkspace();
  if (workspace.kind !== 'cloud') return normalized;

  const revision = getWorkspaceRevision();
  const isCurrent = () =>
    getWorkspaceRevision() === revision &&
    getActiveWorkspace().kind === 'cloud' &&
    getActiveWorkspace().id === workspace.id;

  const client = await getSupabaseClient();
  if (!client || !isCurrent()) return normalized;

  const userId = await getWorkspaceSessionUserId(client, workspace.userId);
  if (!userId || !isCurrent()) return normalized;
  if (normalized.length === 0) return normalized;

  const { error: upsertError } = await client
    .from(HRV_SAMPLES_TABLE)
    .upsert(
      normalized.map(sample => ({
        user_id: userId,
        sample_date: sample.date,
        rmssd: sample.rmssd,
        updated_at: sample.updatedAt ?? now.toISOString(),
      })),
      { onConflict: 'user_id,sample_date' }
    );
  if (upsertError) throw upsertError;
  if (!isCurrent()) return normalized;

  const oldestKept = normalized[0].date;
  const { error: pruneError } = await client
    .from(HRV_SAMPLES_TABLE)
    .delete()
    .eq('user_id', userId)
    .lt('sample_date', oldestKept);
  if (pruneError) throw pruneError;

  return normalized;
};

/**
 * Tarik sampel akun, gabungkan dengan cache lokal (sampel lokal menang untuk
 * tanggal yang sama), simpan ke cache, lalu dorong hasil gabungan kembali ke
 * cloud supaya perangkat ini dan perangkat lain melihat buffer yang sama.
 */
export const syncHrvSamplesWithCloud = async (
  now = new Date()
): Promise<HrvSample[]> => {
  const workspace = getActiveWorkspace();
  if (workspace.kind !== 'cloud') return loadHrvSamples(now);

  const revision = getWorkspaceRevision();
  const isCurrent = () => getWorkspaceRevision() === revision;

  const client = await getSupabaseClient();
  if (!client || !isCurrent()) return loadHrvSamples(now);

  const userId = await getWorkspaceSessionUserId(client, workspace.userId);
  if (!userId || !isCurrent()) return loadHrvSamples(now);

  const remote = await fetchRemoteSamples(client, userId, now);
  if (!isCurrent()) return loadHrvSamples(now);

  const local = loadHrvSamples(now);
  const merged = mergeHrvSamples(local, remote, now);
  saveHrvSamples(merged, now);
  if (!isCurrent()) return merged;

  try {
    await pushHrvSamplesToCloud(merged, now);
  } catch (error) {
    // Sampel sudah tersimpan lokal; kegagalan dorong ulang tidak membatalkan
    // pembacaan acuan di perangkat ini.
    console.warn(
      '[HRV] Cloud push failed after pull:',
      error instanceof Error ? error.message : error,
      buildLogTag()
    );
  }

  return merged;
};
