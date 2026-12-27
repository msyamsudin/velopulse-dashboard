import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  createCloudWorkspace,
  getActiveWorkspace,
  workspaceStorageKey,
} from '@/lib/workspace';
import { useWorkoutStore } from '../useWorkoutStore';
import { SESSION_HISTORY_STORAGE_KEY } from './constants';
import type { HistoryData, WorkoutSession } from './types';

const mocks = vi.hoisted(() => ({
  getSupabaseClient: vi.fn(),
  getSupabaseUserId: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: mocks.getSupabaseClient,
  getSupabaseUserId: mocks.getSupabaseUserId,
}));

const CLOUD_URL = 'https://project-a.supabase.co';

const point = (index: number): HistoryData => ({
  time: `8:00:0${index}`,
  ts: 1_000_000 + index * 1000,
  hr: 120,
  cadence: 85,
  power: 200,
  speed: 30,
  distance: 0,
  resistance: 0,
  calories: 0,
});

const makeSession = (id: string, sessionStartTime: number): WorkoutSession => ({
  id,
  sessionStartTime,
  date: new Date(sessionStartTime).toISOString(),
  duration: 120,
  stats: {
    avgHr: 120,
    maxHr: 140,
    avgPower: 150,
    maxPower: 180,
    avgCadence: 84,
    maxCadence: 90,
    avgSpeed: 30,
    maxSpeed: 32,
  },
  history: [],
  synced_to_supabase: false,
});

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

describe('workout workspace cloud guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    activateLocalWorkspace();
    useWorkoutStore.getState().resetLocalWorkoutState();
  });

  afterEach(() => {
    activateLocalWorkspace();
    window.localStorage.clear();
  });

  it('never contacts Supabase from the local workspace', async () => {
    const localSession = makeSession('local-1', 1_000);
    useWorkoutStore.setState({ sessionHistory: [localSession] });

    await useWorkoutStore.getState().loadHistoryFromSupabase();
    await useWorkoutStore.getState().loadMoreHistoryFromSupabase();
    await useWorkoutStore.getState().syncPendingSupabaseSessions();
    await useWorkoutStore.getState().deleteSession(localSession.id);
    await useWorkoutStore.getState().saveTestSession({
      history: [point(0), point(1), point(2)],
      testType: 'ftp',
      ftpWatts: 190,
    });

    expect(mocks.getSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.getSupabaseUserId).not.toHaveBeenCalled();
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).not.toContain('local-1');
  });

  it('does not query when the signed-in account does not own the cloud workspace', async () => {
    const from = vi.fn();
    mocks.getSupabaseClient.mockResolvedValue({ from });
    mocks.getSupabaseUserId.mockResolvedValue('other-user');
    activateCloudWorkspace('user-1', CLOUD_URL);

    await useWorkoutStore.getState().loadHistoryFromSupabase();
    await useWorkoutStore.getState().loadMoreHistoryFromSupabase();
    await useWorkoutStore.getState().syncPendingSupabaseSessions();

    expect(from).not.toHaveBeenCalled();
  });

  it('ignores a cloud history response that arrives after switching workspaces', async () => {
    let resolveRange: (value: { data: unknown[]; error: null }) => void = () => undefined;
    const rangeResult = new Promise<{ data: unknown[]; error: null }>(resolve => {
      resolveRange = resolve;
    });
    const range = vi.fn(() => rangeResult);
    const order = vi.fn(() => ({ range }));
    const select = vi.fn(() => ({ order }));
    const from = vi.fn(() => ({ select }));

    mocks.getSupabaseClient.mockResolvedValue({ from });
    mocks.getSupabaseUserId.mockResolvedValue('user-1');
    activateCloudWorkspace('user-1', CLOUD_URL);

    const request = useWorkoutStore.getState().loadHistoryFromSupabase();
    await flushPromises();
    expect(from).toHaveBeenCalledWith('workouts');

    const localSession = makeSession('local-1', 1_000);
    activateLocalWorkspace();
    useWorkoutStore.setState({ sessionHistory: [localSession] });

    resolveRange({
      data: [{
        id: 'cloud-row-1',
        created_at: '2026-05-01T00:00:00.000Z',
        session_start_time: 2_000,
        duration: 120,
        stats: makeSession('cloud-1', 2_000).stats,
        history: [],
      }],
      error: null,
    });
    await request;

    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['local-1']);
    expect(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY)).toBeNull();
    expect(getActiveWorkspace().kind).toBe('local');
  });

  it('keeps cloud workspace history under its own storage key only', async () => {
    const cloudWorkspace = createCloudWorkspace('user-1', CLOUD_URL);
    const cloudKey = workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY, cloudWorkspace);
    mocks.getSupabaseUserId.mockResolvedValue('user-1');
    activateCloudWorkspace('user-1', CLOUD_URL);

    await useWorkoutStore.getState().saveTestSession({
      history: [point(0), point(1), point(2)],
      testType: 'ftp',
      ftpWatts: 190,
    });

    expect(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(cloudKey) || '[]')).toHaveLength(1);
  });
});
