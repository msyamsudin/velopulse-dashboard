import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { readPublicSupabaseConfig } from './config-helper';
import { buildLogTag } from './version';

let supabaseClient: SupabaseClient | null = null;
let supabaseClientFingerprint: string | null = null;

/**
 * Returns a Supabase client for the active configuration (runtime browser
 * config first, optional build-time env fallback), or null when cloud sync is
 * not configured. In local mode this makes no network request at all.
 */
export const getSupabaseClient = async (): Promise<SupabaseClient | null> => {
  const config = readPublicSupabaseConfig();
  if (!config) {
    supabaseClient = null;
    supabaseClientFingerprint = null;
    return null;
  }

  const fingerprint = `${config.url}\n${config.key}`;
  if (supabaseClient && supabaseClientFingerprint === fingerprint) {
    return supabaseClient;
  }

  supabaseClient = createClient(config.url, config.key);
  supabaseClientFingerprint = fingerprint;
  return supabaseClient;
};

/**
 * Returns the id of the signed-in Supabase user, or null when the client is
 * unavailable or the user has no session. The auth session is persisted by
 * the shared client (localStorage), so this works across page loads.
 */
export const getSupabaseUserId = async (): Promise<string | null> => {
  const client = await getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.user?.id ?? null;
};

/**
 * Claims any workout rows that predate Supabase Auth (user_id IS NULL) for
 * the signed-in user, so existing training data stays visible after the
 * auth migration. Relies on the "users claim orphan workouts" UPDATE policy
 * from supabase/schema.sql; silently no-ops when the migration is pending.
 */
export const claimOrphanWorkouts = async (): Promise<void> => {
  const client = await getSupabaseClient();
  if (!client) return;

  const userId = await getSupabaseUserId();
  if (!userId) return;

  try {
    await client
      .from('workouts')
      .update({ user_id: userId })
      .is('user_id', null);
  } catch (err) {
    console.warn(
      '[Auth] Could not claim orphan workouts (run supabase/schema.sql first):',
      err instanceof Error ? err.message : err,
      buildLogTag()
    );
  }
};

/**
 * Database row shapes, for reference.
 *
 * Nothing imports these; they exist so a reader (or an agent) does not have to
 * reverse-engineer the schema from the queries. They previously described a
 * schema that does not exist — `date` instead of `session_start_time`, a
 * non-null `user_id`, and a `display_name` column that appears nowhere in this
 * codebase — which is worse than having no reference at all.
 *
 * The authoritative shape for actually reading a workout row is
 * `SupabaseWorkoutRow` in src/store/workout/supabase.ts.
 */
export type Workout = {
  id: string;
  /** Nullable: rows recorded before auth existed are claimed after sign-in. */
  user_id: string | null;
  session_start_time: string | number;
  duration: number;
  stats: Record<string, unknown>;
  history: Record<string, unknown>[];
  synced_to_google: boolean;
  created_at: string;
};

/** Baris `profiles` milik satu akun (unik per `user_id`). */
export type Profile = {
  id: string;
  user_id: string | null;
  age: number;
  max_hr: number;
  /** `auto` menurunkan max HR dari usia; `manual` memakai hasil pengukuran. */
  max_hr_source: 'auto' | 'manual';
  ftp: number;
  weight: number;
  resting_hr: number;
  updated_at: string;
};
