import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  createCloudWorkspace,
  workspaceStorageKey,
} from '@/lib/workspace';
import { SESSION_HISTORY_STORAGE_KEY } from './workout/constants';
import type { WorkoutSession } from './workout/types';
import { useBluetoothStore } from './useBluetoothStore';
import { useWorkoutStore } from './useWorkoutStore';
import { ensureWorkspaceStoreSync } from './workspaceSync';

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

describe('workspace store sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
    activateLocalWorkspace();
    useWorkoutStore.getState().resetLocalWorkoutState();
    useBluetoothStore.setState({
      rrIntervals: [800, 820],
      hrvRmssd: 55,
      hrvReadiness: 'balanced',
    });
    ensureWorkspaceStoreSync();
  });

  afterEach(() => {
    activateLocalWorkspace();
    window.localStorage.clear();
  });

  it('resets live HRV state and loads the target workspace on switch', () => {
    const localSession = makeSession('local-1', 1_000);
    const cloudSession = makeSession('cloud-1', 2_000);
    const cloudWorkspace = createCloudWorkspace('user-1', 'https://project-a.supabase.co');
    window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify([localSession]));
    window.localStorage.setItem(
      workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY, cloudWorkspace),
      JSON.stringify([cloudSession])
    );

    useWorkoutStore.getState().loadHistory();
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id))
      .toEqual(['local-1']);

    activateCloudWorkspace('user-1', 'https://project-a.supabase.co');

    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id))
      .toEqual(['cloud-1']);
    const bluetooth = useBluetoothStore.getState();
    expect(bluetooth.rrIntervals).toEqual([]);
    expect(bluetooth.hrvRmssd).toBeNull();
    expect(bluetooth.hrvReadiness).toBeNull();
  });
});
