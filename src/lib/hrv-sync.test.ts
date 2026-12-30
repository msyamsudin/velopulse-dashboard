import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hrvSampleCutoffDate,
  mapHrvSampleRows,
  pushHrvSamplesToCloud,
  syncHrvSamplesWithCloud,
} from './hrv-sync';
import {
  clearHrvSamples,
  HRV_SAMPLES_STORAGE_KEY,
  loadHrvSamples,
  saveHrvSamples,
} from './hrv-baseline';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  workspaceStorageKey,
} from './workspace';

const { getSupabaseClient } = vi.hoisted(() => ({ getSupabaseClient: vi.fn() }));
vi.mock('./supabase', () => ({ getSupabaseClient }));

const NOW = new Date(2026, 7, 16, 8, 0);
const CLOUD_WORKSPACE = { userId: 'user-1', url: 'https://project-a.supabase.co' };

const makeClient = (
  remoteRows: { sample_date: string; rmssd: string | number; updated_at?: string }[]
) => {
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const deleteLt = vi.fn().mockResolvedValue({ error: null });
  const deleteEq = vi.fn(() => ({ lt: deleteLt }));
  const limit = vi.fn().mockResolvedValue({ data: remoteRows, error: null });
  const order = vi.fn(() => ({ limit }));
  const gte = vi.fn(() => ({ order }));
  const selectEq = vi.fn(() => ({ gte }));
  const select = vi.fn(() => ({ eq: selectEq }));
  const del = vi.fn(() => ({ eq: deleteEq }));
  const from = vi.fn(() => ({ select, upsert, delete: del }));
  const getSession = vi.fn().mockResolvedValue({
    data: { session: { user: { id: 'user-1' } } },
    error: null,
  });
  return {
    client: { from, auth: { getSession } },
    from,
    upsert,
    deleteLt,
    selectEq,
    gte,
  };
};

beforeEach(() => {
  window.localStorage.clear();
  activateLocalWorkspace();
  getSupabaseClient.mockReset();
});

afterEach(() => {
  activateLocalWorkspace();
  window.localStorage.clear();
});

describe('HRV cloud sync helpers', () => {
  it('maps remote rows and computes the 28-day cutoff', () => {
    expect(hrvSampleCutoffDate(NOW)).toBe('2026-07-19');
    expect(
      mapHrvSampleRows([
        { sample_date: '2026-08-14', rmssd: '52.5', updated_at: '2026-08-14T07:00:00.000Z' },
        { sample_date: '2026-08-15', rmssd: '55', updated_at: 'not-a-date' },
      ])
    ).toEqual([
      { date: '2026-08-14', rmssd: 52.5, updatedAt: '2026-08-14T07:00:00.000Z' },
      { date: '2026-08-15', rmssd: 55 },
    ]);
    expect(mapHrvSampleRows(null)).toEqual([]);
  });

  it('keeps the newer remote sample when its timestamp is later than local', async () => {
    activateCloudWorkspace(CLOUD_WORKSPACE.userId, CLOUD_WORKSPACE.url);
    const remoteUpdatedAt = '2026-08-15T09:00:00.000Z';
    const { client, upsert } = makeClient([
      { sample_date: '2026-08-15', rmssd: '58', updated_at: remoteUpdatedAt },
    ]);
    getSupabaseClient.mockResolvedValue(client);
    saveHrvSamples(
      [
        {
          date: '2026-08-15',
          rmssd: 56,
          updatedAt: '2026-08-15T06:00:00.000Z',
        },
      ],
      NOW
    );

    const merged = await syncHrvSamplesWithCloud(NOW);

    expect(merged).toEqual([
      { date: '2026-08-15', rmssd: 58, updatedAt: remoteUpdatedAt },
    ]);
    expect(upsert).toHaveBeenCalledWith(
      [
        {
          user_id: 'user-1',
          sample_date: '2026-08-15',
          rmssd: 58,
          updated_at: remoteUpdatedAt,
        },
      ],
      { onConflict: 'user_id,sample_date' }
    );
  });

  it('keeps local workspace samples offline without touching Supabase', async () => {
    saveHrvSamples([{ date: '2026-08-14', rmssd: 52 }], NOW);

    const samples = await syncHrvSamplesWithCloud(NOW);

    expect(samples).toEqual([{ date: '2026-08-14', rmssd: 52 }]);
    expect(getSupabaseClient).not.toHaveBeenCalled();
  });

  it('pulls remote samples, merges local-wins duplicates, and pushes the result', async () => {
    activateCloudWorkspace(CLOUD_WORKSPACE.userId, CLOUD_WORKSPACE.url);
    const { client, upsert, selectEq, gte, deleteLt } = makeClient([
      { sample_date: '2026-08-10', rmssd: '48' },
      { sample_date: '2026-08-15', rmssd: '99' },
    ]);
    getSupabaseClient.mockResolvedValue(client);
    saveHrvSamples(
      [
        { date: '2026-08-14', rmssd: 50 },
        { date: '2026-08-15', rmssd: 56 },
      ],
      NOW
    );

    const merged = await syncHrvSamplesWithCloud(NOW);

    expect(merged).toEqual([
      { date: '2026-08-10', rmssd: 48 },
      { date: '2026-08-14', rmssd: 50 },
      { date: '2026-08-15', rmssd: 56 },
    ]);
    expect(loadHrvSamples(NOW)).toEqual(merged);
    expect(selectEq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(gte).toHaveBeenCalledWith('sample_date', '2026-07-19');
    expect(upsert).toHaveBeenCalledWith(
      [
        { user_id: 'user-1', sample_date: '2026-08-10', rmssd: 48, updated_at: NOW.toISOString() },
        { user_id: 'user-1', sample_date: '2026-08-14', rmssd: 50, updated_at: NOW.toISOString() },
        { user_id: 'user-1', sample_date: '2026-08-15', rmssd: 56, updated_at: NOW.toISOString() },
      ],
      { onConflict: 'user_id,sample_date' }
    );
    expect(deleteLt).toHaveBeenCalledWith('sample_date', '2026-08-10');
  });

  it('does not call Supabase when the signed-in user does not own the workspace', async () => {
    activateCloudWorkspace('other-user', CLOUD_WORKSPACE.url);
    const { client, from } = makeClient([]);
    getSupabaseClient.mockResolvedValue(client);
    saveHrvSamples([{ date: '2026-08-14', rmssd: 52 }], NOW);

    const samples = await syncHrvSamplesWithCloud(NOW);

    expect(samples).toEqual([{ date: '2026-08-14', rmssd: 52 }]);
    expect(from).not.toHaveBeenCalled();
  });

  it('keeps cached samples when cloud push rejects a sample', async () => {
    activateCloudWorkspace(CLOUD_WORKSPACE.userId, CLOUD_WORKSPACE.url);
    const { client, upsert } = makeClient([]);
    upsert.mockResolvedValueOnce({ error: new Error('network down') });
    getSupabaseClient.mockResolvedValue(client);
    saveHrvSamples([{ date: '2026-08-14', rmssd: 52 }], NOW);

    const merged = await syncHrvSamplesWithCloud(NOW);

    expect(merged).toEqual([{ date: '2026-08-14', rmssd: 52 }]);
    expect(loadHrvSamples(NOW)).toEqual([{ date: '2026-08-14', rmssd: 52 }]);
  });

  it('returns normalized samples without a client for local push', async () => {
    const result = await pushHrvSamplesToCloud(
      [{ date: '2026-08-14', rmssd: 52 }],
      NOW
    );
    expect(result).toEqual([{ date: '2026-08-14', rmssd: 52 }]);
    expect(window.localStorage.getItem(workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY))).toBeNull();
    clearHrvSamples();
  });
});
