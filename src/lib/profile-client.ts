import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase';
import { classifySupabaseError } from './supabase-errors';
import {
  DEFAULT_PROFILE,
  normalizeProfile,
  profileErrorFields,
  validateProfile,
  withResolvedMaxHr,
  type ProfileField,
  type UserProfile,
} from './profile';
import { buildLogTag } from './version';
import { getActiveWorkspace, workspaceStorageKey, type WorkspaceIdentity } from './workspace';

/**
 * Profil disimpan dan dibaca langsung oleh klien, bukan lewat route API.
 *
 * Data profil adalah milik satu pengguna (RLS Supabase membatasinya lewat
 * `user_id = auth.uid()`), jadi server aplikasi tidak perlu menjadi perantara.
 * Mode tanpa akun tetap berjalan lokal di localStorage perangkat ini.
 */
export const PROFILE_STORAGE_KEY = 'velopulse_profile';

export class ProfileClientError extends Error {
  code: string;
  userMessage: string;
  retryable: boolean;
  fields?: ProfileField[];

  constructor(
    message: string,
    code: string,
    userMessage: string,
    retryable: boolean,
    fields?: ProfileField[]
  ) {
    super(message);
    this.name = 'ProfileClientError';
    this.code = code;
    this.userMessage = userMessage;
    this.retryable = retryable;
    this.fields = fields;
  }
}

const toProfileClientError = (error: unknown): ProfileClientError => {
  if (error instanceof ProfileClientError) return error;
  const info = classifySupabaseError(error);
  return new ProfileClientError(
    info.message,
    info.code,
    info.userMessage,
    info.retryable
  );
};

const readLocalProfile = (workspace: WorkspaceIdentity = getActiveWorkspace()): UserProfile => {
  if (typeof window === 'undefined') return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(workspaceStorageKey(PROFILE_STORAGE_KEY, workspace));
    if (!raw) return DEFAULT_PROFILE;
    return withResolvedMaxHr(normalizeProfile(JSON.parse(raw)));
  } catch (error) {
    console.warn('Failed to read cached profile:', error);
    return DEFAULT_PROFILE;
  }
};

const writeLocalProfile = (
  profile: UserProfile,
  workspace: WorkspaceIdentity = getActiveWorkspace()
): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      workspaceStorageKey(PROFILE_STORAGE_KEY, workspace),
      JSON.stringify(profile)
    );
    return true;
  } catch (error) {
    console.warn('Failed to cache profile locally:', error);
    return false;
  }
};

const getActiveSession = async (client: SupabaseClient): Promise<Session | null> => {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session ?? null;
};

const getWorkspaceSession = async (
  workspace: WorkspaceIdentity,
  client: SupabaseClient
): Promise<Session | null> => {
  if (workspace.kind !== 'cloud') return null;
  const session = await getActiveSession(client);
  // Sesi cloud hanya boleh membaca/menulis milik akun pemilik workspace ini.
  if (!session || session.user.id !== workspace.userId) return null;
  return session;
};

/**
 * Memuat profil efektif: baris cloud untuk workspace akun yang masuk, atau
 * cache perangkat untuk workspace lokal. Workspace lokal tidak pernah membuat
 * permintaan ke Supabase. Saat pengguna masuk tetapi belum punya baris cloud,
 * cache workspace tersebut dipakai tanpa menulis apa pun ke database.
 */
export const loadProfile = async (): Promise<UserProfile> => {
  const workspace = getActiveWorkspace();
  if (workspace.kind !== 'cloud') return readLocalProfile(workspace);

  try {
    const client = await getSupabaseClient();
    if (!client) return readLocalProfile(workspace);

    const session = await getWorkspaceSession(workspace, client);
    if (!session) return readLocalProfile(workspace);

    const { data: profile, error } = await client
      .from('profiles')
      .select('*')
      .eq('user_id', session.user.id)
      .maybeSingle();

    if (error && error.code !== 'PGRST116') throw error;

    if (!profile) {
      const localProfile = readLocalProfile(workspace);
      const localReady = localProfile.age > 0
        && localProfile.maxHr > 0
        && profileErrorFields(validateProfile(localProfile)).length === 0;
      return localReady ? withResolvedMaxHr(localProfile) : DEFAULT_PROFILE;
    }

    return withResolvedMaxHr(normalizeProfile(profile));
  } catch (error) {
    throw toProfileClientError(error);
  }
};

/**
 * Memvalidasi, lalu menyimpan profil langsung ke Supabase bila workspace cloud
 * punya sesi akun yang cocok. Cache workspace selalu diperbarui agar profil
 * terakhir tetap terbaca; kegagalan menulis cache tidak membatalkan penyimpanan
 * cloud. Workspace lokal tidak menghubungi Supabase sama sekali.
 */
export const saveProfile = async (input: UserProfile): Promise<UserProfile> => {
  const workspace = getActiveWorkspace();
  const normalized = withResolvedMaxHr(normalizeProfile(input));
  const invalidFields = profileErrorFields(validateProfile(normalized));
  if (invalidFields.length > 0) {
    throw new ProfileClientError(
      'Invalid profile',
      'INVALID_PROFILE',
      'Invalid profile',
      false,
      invalidFields
    );
  }

  if (workspace.kind !== 'cloud') {
    if (!writeLocalProfile(normalized, workspace)) {
      throw new ProfileClientError(
        'Failed to save profile locally',
        'STORAGE_ERROR',
        'Failed to save profile locally',
        false
      );
    }
    return normalized;
  }

  try {
    const client = await getSupabaseClient();
    let savedToCloud = false;

    if (client) {
      const session = await getWorkspaceSession(workspace, client);
      if (session) {
        const { error } = await client
          .from('profiles')
          .upsert(
            {
              user_id: session.user.id,
              age: normalized.age,
              max_hr: normalized.maxHr,
              max_hr_source: normalized.maxHrSource,
              ftp: normalized.ftp,
              weight: normalized.weight,
              resting_hr: normalized.restingHr,
            },
            { onConflict: 'user_id' }
          );

        if (error) throw error;
        savedToCloud = true;
      }
    }

    const cachedLocally = writeLocalProfile(normalized, workspace);
    if (savedToCloud && !cachedLocally) {
      console.warn('Failed to cache profile locally after cloud save', buildLogTag());
    }
    if (!savedToCloud && !cachedLocally) {
      throw new ProfileClientError(
        'Failed to save profile locally',
        'STORAGE_ERROR',
        'Failed to save profile locally',
        false
      );
    }

    return normalized;
  } catch (error) {
    throw toProfileClientError(error);
  }
};

/** Apakah ada profil lama tanpa pemilik yang bisa ditawarkan untuk ditautkan. */
export const isOrphanProfileAvailable = async (): Promise<boolean> => {
  const workspace = getActiveWorkspace();
  if (workspace.kind !== 'cloud') return false;

  try {
    const client = await getSupabaseClient();
    if (!client) return false;

    const session = await getWorkspaceSession(workspace, client);
    if (!session) return false;

    const { data, error } = await client.rpc('orphan_profile_available');
    if (error) throw error;
    return Boolean(data);
  } catch (error) {
    throw toProfileClientError(error);
  }
};

/**
 * Menautkan satu profil lama tanpa pemilik ke akun yang sedang aktif.
 * Mengembalikan `null` bila tidak ada yang bisa diklaim.
 */
export const claimOrphanProfile = async (): Promise<UserProfile | null> => {
  const workspace = getActiveWorkspace();
  if (workspace.kind !== 'cloud') return null;

  try {
    const client = await getSupabaseClient();
    if (!client) return null;

    const session = await getWorkspaceSession(workspace, client);
    if (!session) return null;

    const { data, error } = await client.rpc('claim_my_orphan_profile');
    if (error) throw error;

    const claimedRow = Array.isArray(data) ? data[0] ?? null : data;
    if (!claimedRow) return null;

    const profile = withResolvedMaxHr(normalizeProfile(claimedRow));
    writeLocalProfile(profile, workspace);
    return profile;
  } catch (error) {
    throw toProfileClientError(error);
  }
};
