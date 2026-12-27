import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  createCloudWorkspace,
  workspaceStorageKey,
} from '@/lib/workspace';
import { useWorkoutStore } from '../useWorkoutStore';
import {
  ACTIVE_SESSION_PERSIST_INTERVAL_MS,
  ACTIVE_SESSION_STORAGE_KEY,
  SESSION_HISTORY_STORAGE_KEY,
} from './constants';
import {
  persistActiveSession,
  persistSessionHistory,
  writeActiveSession,
} from './persistence';
import type { ActiveSessionSnapshot, WorkoutSession } from './types';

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

const activeSnapshot = (sessionStartTime: number): ActiveSessionSnapshot => ({
  isRecording: true,
  elapsed: 10,
  sessionStartTime,
  startDistance: 0,
  startCalories: 0,
  calorieAccumulator: 1,
  hasPowerSource: false,
  lastHistoryPointTs: sessionStartTime,
  history: [],
});

describe('workout workspace isolation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    activateLocalWorkspace();
    useWorkoutStore.getState().resetLocalWorkoutState();
  });

  afterEach(() => {
    activateLocalWorkspace();
    window.localStorage.clear();
  });

  it('loads only the active workspace history and resets on switch', () => {
    const localSession = makeSession('local-1', 1_000);
    const cloudSession = makeSession('cloud-1', 2_000);
    const cloudWorkspace = createCloudWorkspace('user-1', 'https://project-a.supabase.co');

    window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify([localSession]));
    window.localStorage.setItem(
      workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY, cloudWorkspace),
      JSON.stringify([cloudSession])
    );

    useWorkoutStore.getState().loadHistory();
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['local-1']);

    activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
    useWorkoutStore.getState().loadHistory();
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['cloud-1']);

    // Local storage was not overwritten by the cloud workspace load.
    expect(JSON.parse(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY) || '[]')[0].id)
      .toBe('local-1');

    activateLocalWorkspace();
    useWorkoutStore.getState().loadHistory();
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['local-1']);
  });

  it('writes session history and active session keys per workspace', async () => {
    const localSession = makeSession('local-1', 1_000);
    const cloudSession = makeSession('cloud-1', 2_000);
    const cloudWorkspace = createCloudWorkspace('user-1', 'https://project-a.supabase.co');
    const cloudSessionKey = workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY, cloudWorkspace);
    const cloudActiveKey = workspaceStorageKey(ACTIVE_SESSION_STORAGE_KEY, cloudWorkspace);

    await persistSessionHistory([localSession]);
    writeActiveSession(activeSnapshot(1_000));

    activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
    await persistSessionHistory([cloudSession]);
    writeActiveSession(activeSnapshot(2_000));

    expect(JSON.parse(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY) || '[]')[0].id)
      .toBe('local-1');
    expect(JSON.parse(window.localStorage.getItem(cloudSessionKey) || '[]')[0].id)
      .toBe('cloud-1');
    expect(JSON.parse(window.localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) || '{}').sessionStartTime)
      .toBe(1_000);
    expect(JSON.parse(window.localStorage.getItem(cloudActiveKey) || '{}').sessionStartTime)
      .toBe(2_000);
  });

  it('writes a debounced active session to the workspace captured when it was queued', () => {
    vi.useFakeTimers();
    const cloudWorkspace = createCloudWorkspace('user-1', 'https://project-a.supabase.co');
    const cloudActiveKey = workspaceStorageKey(ACTIVE_SESSION_STORAGE_KEY, cloudWorkspace);

    try {
      // First snapshot persists immediately and starts the throttle window.
      persistActiveSession(activeSnapshot(1_000));
      // Second snapshot is debounced while the local workspace is still active.
      persistActiveSession(activeSnapshot(1_500));

      activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
      vi.advanceTimersByTime(ACTIVE_SESSION_PERSIST_INTERVAL_MS + 1);

      expect(JSON.parse(window.localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) || '{}').sessionStartTime)
        .toBe(1_500);
      expect(window.localStorage.getItem(cloudActiveKey)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
