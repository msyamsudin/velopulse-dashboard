import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  claimOrphanProfile,
  isOrphanProfileAvailable,
  loadProfile,
  PROFILE_STORAGE_KEY,
  ProfileClientError,
  saveProfile,
} from './profile-client';
import { DEFAULT_PROFILE, type UserProfile } from './profile';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  createCloudWorkspace,
  workspaceStorageKey,
} from './workspace';

const { getSupabaseClient } = vi.hoisted(() => ({ getSupabaseClient: vi.fn() }));
vi.mock('./supabase', () => ({ getSupabaseClient }));

const validProfile: UserProfile = {
  age: 40,
  maxHr: 178,
  maxHrSource: 'auto',
  ftp: 220,
  weight: 74,
  restingHr: 52,
};

const session = { user: { id: 'user-1' } };
const CLOUD_URL = 'https://project-a.supabase.co';
const cloudWorkspace = createCloudWorkspace('user-1', CLOUD_URL);
const cloudProfileKey = workspaceStorageKey(PROFILE_STORAGE_KEY, cloudWorkspace);
const useCloudWorkspace = () => activateCloudWorkspace('user-1', CLOUD_URL);

const signedOutClient = () => ({
  auth: {
    getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
  },
});

const signedInClient = (overrides: Record<string, unknown> = {}) => ({
  auth: {
    getSession: vi.fn().mockResolvedValue({ data: { session }, error: null }),
  },
  from: vi.fn(),
  rpc: vi.fn(),
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  activateLocalWorkspace();
});

afterEach(() => {
  activateLocalWorkspace();
  window.localStorage.clear();
});

describe('loadProfile', () => {
  it('returns defaults from the local workspace without contacting Supabase', async () => {
    getSupabaseClient.mockResolvedValue(signedInClient());

    await expect(loadProfile()).resolves.toEqual(DEFAULT_PROFILE);
    expect(getSupabaseClient).not.toHaveBeenCalled();
  });

  it('reads the local device cache when signed out', async () => {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(validProfile));
    getSupabaseClient.mockResolvedValue(signedOutClient());

    await expect(loadProfile()).resolves.toEqual(validProfile);
    expect(getSupabaseClient).not.toHaveBeenCalled();
  });

  it('reads and normalises the cloud row for a signed-in rider', async () => {
    useCloudWorkspace();
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        age: 41,
        max_hr: 177,
        max_hr_source: 'manual',
        ftp: 240,
        weight: 72.5,
      },
      error: null,
    });
    const client = signedInClient({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
      })),
    });
    getSupabaseClient.mockResolvedValue(client);

    await expect(loadProfile()).resolves.toEqual({
      age: 41,
      maxHr: 177,
      maxHrSource: 'manual',
      ftp: 240,
      weight: 72.5,
      restingHr: 0,
    });
    expect(client.from).toHaveBeenCalledWith('profiles');
  });

  it('falls back to a valid workspace profile when the cloud row is missing', async () => {
    useCloudWorkspace();
    window.localStorage.setItem(cloudProfileKey, JSON.stringify(validProfile));
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
      })),
    }));

    await expect(loadProfile()).resolves.toEqual(validProfile);
  });

  it('surfaces a classified Supabase error instead of hiding it', async () => {
    useCloudWorkspace();
    const maybeSingle = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'permission denied' },
    });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
      })),
    }));

    await expect(loadProfile()).rejects.toMatchObject({
      name: 'ProfileClientError',
      code: 'INVALID_CREDENTIALS',
    });
  });
});

describe('saveProfile', () => {
  it('saves to the local device cache without contacting Supabase', async () => {
    getSupabaseClient.mockResolvedValue(signedInClient());

    const saved = await saveProfile({ ...validProfile, maxHr: 190 });

    expect(saved).toEqual({ ...validProfile, maxHr: 178 });
    expect(JSON.parse(window.localStorage.getItem(PROFILE_STORAGE_KEY) || '{}')).toEqual(saved);
    expect(getSupabaseClient).not.toHaveBeenCalled();
  });

  it('rejects an invalid profile before touching storage', async () => {
    getSupabaseClient.mockResolvedValue(null);

    await expect(saveProfile({ ...validProfile, age: 0 })).rejects.toMatchObject({
      code: 'INVALID_PROFILE',
      fields: ['age'],
    });
    expect(window.localStorage.getItem(PROFILE_STORAGE_KEY)).toBeNull();
  });

  it('upserts the cloud row and refreshes the workspace cache for a signed-in rider', async () => {
    useCloudWorkspace();
    const upsert = vi.fn().mockResolvedValue({ error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({ upsert })),
    }));

    const saved = await saveProfile({ ...validProfile, maxHr: 190 });

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        age: 40,
        max_hr: 178,
        max_hr_source: 'auto',
        ftp: 220,
        weight: 74,
        resting_hr: 52,
      }),
      { onConflict: 'user_id' }
    );
    expect(saved).toEqual({ ...validProfile, maxHr: 178 });
    expect(JSON.parse(window.localStorage.getItem(cloudProfileKey) || '{}')).toEqual(saved);
  });

  it('keeps a measured max HR when the source is manual', async () => {
    useCloudWorkspace();
    const upsert = vi.fn().mockResolvedValue({ error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({ upsert })),
    }));

    await saveProfile({ ...validProfile, maxHr: 184, maxHrSource: 'manual' });

    expect(upsert.mock.calls[0][0]).toMatchObject({ max_hr: 184, max_hr_source: 'manual' });
  });

  it('keeps the cloud save successful when the local cache cannot be written', async () => {
    useCloudWorkspace();
    const upsert = vi.fn().mockResolvedValue({ error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({ upsert })),
    }));
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      await expect(saveProfile(validProfile)).resolves.toEqual(validProfile);
    } finally {
      setItem.mockRestore();
      warn.mockRestore();
    }
  });

  it('surfaces a cloud write failure as a ProfileClientError', async () => {
    useCloudWorkspace();
    const upsert = vi.fn().mockResolvedValue({
      error: { code: '42501', message: 'permission denied' },
    });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({ upsert })),
    }));

    await expect(saveProfile(validProfile)).rejects.toBeInstanceOf(ProfileClientError);
    expect(window.localStorage.getItem(cloudProfileKey)).toBeNull();
  });
});

describe('workspace isolation', () => {
  it('keeps cloud profile cache separate from the local workspace profile', async () => {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(validProfile));
    useCloudWorkspace();

    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
      })),
    }));

    // A missing cloud row in a cloud workspace must not inherit the local profile.
    await expect(loadProfile()).resolves.toEqual(DEFAULT_PROFILE);

    const upsert = vi.fn().mockResolvedValue({ error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({
      from: vi.fn(() => ({ upsert })),
    }));

    await saveProfile({ ...validProfile, weight: 71 });

    expect(JSON.parse(
      window.localStorage.getItem(cloudProfileKey) || '{}'
    )).toMatchObject({ weight: 71 });
    expect(JSON.parse(window.localStorage.getItem(PROFILE_STORAGE_KEY) || '{}')).toEqual(validProfile);
  });

  it('never contacts Supabase from the local workspace even with a signed-in client', async () => {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(validProfile));
    getSupabaseClient.mockResolvedValue(signedInClient({
      rpc: vi.fn(),
      from: vi.fn(),
    }));

    await expect(loadProfile()).resolves.toEqual(validProfile);
    await saveProfile({ ...validProfile, weight: 73 });
    await expect(isOrphanProfileAvailable()).resolves.toBe(false);
    await expect(claimOrphanProfile()).resolves.toBeNull();

    expect(getSupabaseClient).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(PROFILE_STORAGE_KEY) || '{}'))
      .toMatchObject({ weight: 73 });
  });
});

describe('orphan profile helpers', () => {
  it('reports availability for a signed-in rider', async () => {
    useCloudWorkspace();
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({ rpc }));

    await expect(isOrphanProfileAvailable()).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('orphan_profile_available');
  });

  it('reports nothing available without a session', async () => {
    useCloudWorkspace();
    const rpc = vi.fn();
    getSupabaseClient.mockResolvedValue(signedInClient({
      auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) },
      rpc,
    }));

    await expect(isOrphanProfileAvailable()).resolves.toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('claims and caches the returned profile', async () => {
    useCloudWorkspace();
    const rpc = vi.fn().mockResolvedValue({
      data: [{ age: 41, max_hr: 177, max_hr_source: 'auto', ftp: 240, weight: 72.5 }],
      error: null,
    });
    getSupabaseClient.mockResolvedValue(signedInClient({ rpc }));

    const claimed = await claimOrphanProfile();

    expect(claimed).toEqual({
      age: 41,
      maxHr: 178,
      maxHrSource: 'auto',
      ftp: 240,
      weight: 72.5,
      restingHr: 0,
    });
    expect(JSON.parse(window.localStorage.getItem(cloudProfileKey) || '{}')).toEqual(claimed);
  });

  it('returns null when there is nothing to claim', async () => {
    useCloudWorkspace();
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    getSupabaseClient.mockResolvedValue(signedInClient({ rpc }));

    await expect(claimOrphanProfile()).resolves.toBeNull();
  });
});
