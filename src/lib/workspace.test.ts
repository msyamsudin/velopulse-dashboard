import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  createCloudWorkspace,
  getActiveWorkspace,
  getWorkspaceRevision,
  isCloudWorkspace,
  isCloudWorkspaceStorageKey,
  subscribeWorkspace,
  workspaceStorageKey,
} from './workspace';
import { BODY_HISTORY_STORAGE_KEY, readBodyHistory, recordBodyEntry } from './body-history';
import {
  HRV_SAMPLES_STORAGE_KEY,
  loadHrvSamples,
  saveHrvSamples,
} from './hrv-baseline';

describe('workspace identity and storage keys', () => {
  beforeEach(() => {
    window.localStorage.clear();
    activateLocalWorkspace();
  });

  afterEach(() => {
    activateLocalWorkspace();
  });

  it('keeps legacy keys unchanged for the local workspace', () => {
    expect(workspaceStorageKey('velopulse_profile')).toBe('velopulse_profile');
    expect(workspaceStorageKey('velopulse-body-history')).toBe('velopulse-body-history');
    expect(workspaceStorageKey('velopulse_active_session')).toBe('velopulse_active_session');
  });

  it('scopes cloud keys by project host and user id', () => {
    const workspace = createCloudWorkspace('User-1', 'https://Project-A.supabase.co');
    expect(workspace.id).toBe('project-a.supabase.co__user-1');
    expect(workspaceStorageKey('velopulse_profile', workspace)).toBe(
      'velopulse_cloud_project-a.supabase.co__user-1__profile'
    );
    expect(workspaceStorageKey('velopulse_sessions', workspace)).toBe(
      'velopulse_cloud_project-a.supabase.co__user-1__sessions'
    );
    expect(workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY, workspace)).toBe(
      'velopulse_cloud_project-a.supabase.co__user-1__hrv-samples'
    );
    expect(isCloudWorkspaceStorageKey('velopulse_cloud_project-a.supabase.co__user-1__sessions')).toBe(true);
    expect(isCloudWorkspaceStorageKey('velopulse_sessions')).toBe(false);
  });

  it('notifies subscribers only when the active workspace actually changes', () => {
    let notifications = 0;
    const unsubscribe = subscribeWorkspace(() => {
      notifications += 1;
    });

    try {
      const before = getWorkspaceRevision();
      activateLocalWorkspace();
      expect(getWorkspaceRevision()).toBe(before);
      expect(notifications).toBe(0);

      activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
      expect(isCloudWorkspace()).toBe(true);
      expect(getActiveWorkspace()).toMatchObject({ kind: 'cloud', userId: 'user-1' });
      const afterCloud = getWorkspaceRevision();
      expect(afterCloud).toBeGreaterThan(before);

      activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
      expect(getWorkspaceRevision()).toBe(afterCloud);
      expect(notifications).toBe(1);

      activateLocalWorkspace();
      expect(isCloudWorkspace()).toBe(false);
      expect(notifications).toBe(2);
    } finally {
      unsubscribe();
    }
  });
});

describe('workspace-scoped body and HRV storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    activateLocalWorkspace();
  });

  afterEach(() => {
    activateLocalWorkspace();
  });

  it('maps existing legacy body and local HRV sample keys to the local workspace', () => {
    const now = new Date(2026, 4, 2, 8, 0);
    window.localStorage.setItem(
      BODY_HISTORY_STORAGE_KEY,
      JSON.stringify([{ date: '2026-05-01', weight: 80 }])
    );
    window.localStorage.setItem(
      HRV_SAMPLES_STORAGE_KEY,
      JSON.stringify([{ date: '2026-05-01', rmssd: 55 }])
    );

    expect(readBodyHistory()).toEqual([{ date: '2026-05-01', weight: 80 }]);
    expect(loadHrvSamples(now)).toEqual([{ date: '2026-05-01', rmssd: 55 }]);
  });

  it('isolates cloud workspace body history and HRV samples from local data', () => {
    const now = new Date(2026, 5, 2, 8, 0);
    recordBodyEntry({ date: '2026-05-01', weight: 80 });
    saveHrvSamples([{ date: '2026-05-20', rmssd: 55 }], now);

    activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
    expect(readBodyHistory()).toEqual([]);
    expect(loadHrvSamples(now)).toEqual([]);

    recordBodyEntry({ date: '2026-06-01', weight: 72 });
    saveHrvSamples([{ date: '2026-06-01', rmssd: 48 }], now);

    expect(readBodyHistory()).toEqual([{ date: '2026-06-01', weight: 72 }]);
    expect(loadHrvSamples(now)).toEqual([{ date: '2026-06-01', rmssd: 48 }]);
    expect(window.localStorage.getItem(
      workspaceStorageKey(BODY_HISTORY_STORAGE_KEY, getActiveWorkspace())
    )).toContain('2026-06-01');
    expect(window.localStorage.getItem(
      workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY, getActiveWorkspace())
    )).toContain('2026-06-01');

    activateLocalWorkspace();
    expect(readBodyHistory()).toEqual([{ date: '2026-05-01', weight: 80 }]);
    expect(loadHrvSamples(now)).toEqual([{ date: '2026-05-20', rmssd: 55 }]);
  });
});
