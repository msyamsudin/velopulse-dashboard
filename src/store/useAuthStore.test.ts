import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  getActiveWorkspace,
  workspaceStorageKey,
} from '@/lib/workspace';
import {
  disconnectRuntimeSupabaseConfig,
  enableEnvSupabaseConfig,
  readEffectiveSupabaseConfig,
} from '@/lib/config-helper';
import { SESSION_HISTORY_STORAGE_KEY } from './workout/constants';
import type { WorkoutSession } from './workout/types';
import { useWorkoutStore } from './useWorkoutStore';
import { useAuthStore } from './useAuthStore';

const mocks = vi.hoisted(() => ({
  getSupabaseClient: vi.fn(),
  getSupabaseUserId: vi.fn(),
  claimOrphanWorkouts: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: mocks.getSupabaseClient,
  getSupabaseUserId: mocks.getSupabaseUserId,
  claimOrphanWorkouts: mocks.claimOrphanWorkouts,
}));

interface FakeSession {
  user: { id: string };
}

type AuthCallback = (event: string, session: FakeSession | null) => void;

const makeClient = (initialSession: FakeSession | null) => {
  let session = initialSession;
  const callbacks: AuthCallback[] = [];
  const unsubscribe = vi.fn();

  return {
    auth: {
      onAuthStateChange: vi.fn((callback: AuthCallback) => {
        callbacks.push(callback);
        return { data: { subscription: { unsubscribe } } };
      }),
      getSession: vi.fn(async () => ({ data: { session }, error: null })),
      signInWithPassword: vi.fn(async () => ({ data: { session }, error: null })),
      signUp: vi.fn(async () => ({ data: { session: null }, error: null })),
      signOut: vi.fn(async () => {
        session = null;
        callbacks.forEach(callback => callback('SIGNED_OUT', null));
        return { error: null };
      }),
    },
  };
};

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

const ENV_KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
] as const;

describe('auth workspace lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of ENV_KEYS) delete process.env[key];
    window.localStorage.clear();
    activateLocalWorkspace();
    useWorkoutStore.getState().resetLocalWorkoutState();
    useAuthStore.setState({ session: null, loading: false, error: null, notice: null });
    mocks.claimOrphanWorkouts.mockResolvedValue(undefined);
    mocks.getSupabaseUserId.mockResolvedValue(null);
  });

  afterEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
  });

  it('returns to the local workspace when Supabase is unavailable', async () => {
    const userSession = { user: { id: 'user-1' } };
    activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
    useAuthStore.setState({ session: userSession as never });
    mocks.getSupabaseClient.mockResolvedValue(null);

    await useAuthStore.getState().initialize();

    expect(getActiveWorkspace().kind).toBe('local');
    expect(useAuthStore.getState().session).toBeNull();
    expect(mocks.claimOrphanWorkouts).not.toHaveBeenCalled();
  });

  it('activates the signed-in cloud workspace on initialize', async () => {
    mocks.getSupabaseClient.mockResolvedValue(makeClient({ user: { id: 'user-1' } }));

    await useAuthStore.getState().initialize();

    expect(useAuthStore.getState().session?.user.id).toBe('user-1');
    expect(getActiveWorkspace()).toMatchObject({ kind: 'cloud', userId: 'user-1' });
    expect(mocks.claimOrphanWorkouts).toHaveBeenCalledTimes(1);
  });

  it('ignores a stale initialize result after a newer init returns to local', async () => {
    let resolveSession: (value: { data: { session: FakeSession | null }; error: null }) => void =
      () => undefined;
    const pendingSession = new Promise<{ data: { session: FakeSession | null }; error: null }>(
      resolve => {
        resolveSession = resolve;
      }
    );
    const slowClient = {
      auth: {
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
        getSession: vi.fn(() => pendingSession),
      },
    };
    mocks.getSupabaseClient
      .mockResolvedValueOnce(slowClient)
      .mockResolvedValueOnce(null);

    const firstInit = useAuthStore.getState().initialize();
    await Promise.resolve();
    const secondInit = useAuthStore.getState().initialize();
    await secondInit;
    expect(getActiveWorkspace().kind).toBe('local');

    resolveSession({ data: { session: { user: { id: 'stale-user' } } }, error: null });
    await firstInit;

    expect(getActiveWorkspace().kind).toBe('local');
    expect(useAuthStore.getState().session).toBeNull();
  });

  it('signs out to the local workspace without deleting local or cloud cache', async () => {
    const localSession = makeSession('local-1', 1_000);
    const cloudSession = makeSession('cloud-1', 2_000);
    window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify([localSession]));
    mocks.getSupabaseClient.mockResolvedValue(makeClient({ user: { id: 'user-1' } }));

    await useAuthStore.getState().initialize();
    expect(getActiveWorkspace().kind).toBe('cloud');

    const cloudKey = workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY);
    window.localStorage.setItem(cloudKey, JSON.stringify([cloudSession]));

    await useAuthStore.getState().signOut();

    expect(getActiveWorkspace().kind).toBe('local');
    expect(useAuthStore.getState().session).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY) || '[]'))
      .toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(cloudKey) || '[]'))
      .toHaveLength(1);
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id))
      .toEqual(['local-1']);
  });

  it('re-enables the build env after disconnect without mixing local and cloud data', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    const localSession = makeSession('local-1', 1_000);
    const cloudSession = makeSession('cloud-1', 2_000);
    window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify([localSession]));

    const client = makeClient({ user: { id: 'user-1' } });
    mocks.getSupabaseClient.mockImplementation(async () => (
      readEffectiveSupabaseConfig().config ? client : null
    ));
    useWorkoutStore.setState({ sessionHistory: [localSession] });

    await useAuthStore.getState().initialize();
    expect(getActiveWorkspace()).toMatchObject({ kind: 'cloud', userId: 'user-1' });
    const cloudKey = workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY);
    window.localStorage.setItem(cloudKey, JSON.stringify([cloudSession]));

    await useAuthStore.getState().signOut();
    disconnectRuntimeSupabaseConfig();
    await useAuthStore.getState().initialize();
    expect(readEffectiveSupabaseConfig()).toMatchObject({ config: null, disabled: true });
    expect(getActiveWorkspace().kind).toBe('local');
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['local-1']);

    expect(enableEnvSupabaseConfig()).toBe(true);
    await useAuthStore.getState().initialize();
    expect(readEffectiveSupabaseConfig()).toMatchObject({ source: 'env', disabled: false });
    expect(getActiveWorkspace().kind).toBe('local');
    expect(useAuthStore.getState().session).toBeNull();
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['local-1']);
    expect(JSON.parse(window.localStorage.getItem(cloudKey) || '[]'))
      .toEqual([expect.objectContaining({ id: 'cloud-1' })]);

    client.auth.signInWithPassword.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
      error: null,
    });
    await expect(useAuthStore.getState().signIn('rider@example.com', 'secret')).resolves.toBe(true);

    expect(getActiveWorkspace()).toMatchObject({ kind: 'cloud', userId: 'user-1' });
    expect(useWorkoutStore.getState().sessionHistory.map(session => session.id)).toEqual(['cloud-1']);
    expect(JSON.parse(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY) || '[]'))
      .toEqual([expect.objectContaining({ id: 'local-1' })]);
  });

  it('signs in to the cloud workspace without carrying local sessions into it', async () => {
    const localSession = makeSession('local-1', 1_000);
    window.localStorage.setItem(SESSION_HISTORY_STORAGE_KEY, JSON.stringify([localSession]));
    useWorkoutStore.setState({ sessionHistory: [localSession] });

    const client = makeClient({ user: { id: 'user-1' } });
    client.auth.signInWithPassword.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
      error: null,
    });
    mocks.getSupabaseClient.mockResolvedValue(client);

    await expect(useAuthStore.getState().signIn('rider@example.com', 'secret')).resolves.toBe(true);

    expect(getActiveWorkspace()).toMatchObject({ kind: 'cloud', userId: 'user-1' });
    expect(useWorkoutStore.getState().sessionHistory).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem(SESSION_HISTORY_STORAGE_KEY) || '[]'))
      .toEqual([expect.objectContaining({ id: 'local-1' })]);
  });
});
