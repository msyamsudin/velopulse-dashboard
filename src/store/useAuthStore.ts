import { create } from 'zustand';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { claimOrphanWorkouts, getSupabaseClient } from '@/lib/supabase';
import { activateCloudWorkspace, activateLocalWorkspace } from '@/lib/workspace';
import { useWorkoutStore } from './useWorkoutStore';
import { ensureWorkspaceStoreSync } from './workspaceSync';

interface AuthState {
  session: Session | null;
  loading: boolean;
  error: string | null;
  notice: string | null;
  initialize: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

let currentClient: SupabaseClient | null = null;
let unsubscribeAuth: (() => void) | null = null;
let authInitRevision = 0;

const runPostAuthSync = async () => {
  await claimOrphanWorkouts();
  const store = useWorkoutStore.getState();
  store.syncPendingSupabaseSessions();
  store.loadHistoryFromSupabase();
};

const stopAuthSubscription = () => {
  if (unsubscribeAuth) unsubscribeAuth();
  unsubscribeAuth = null;
  currentClient = null;
};

/**
 * Mengikat workspace ke sesi Supabase. Sesi cloud selalu memakai workspace
 * akun itu (terpisah dari data lokal); sesi kosong kembali ke workspace lokal
 * tanpa menghapus data apa pun.
 */
const syncSessionWorkspace = (session: Session | null) => {
  ensureWorkspaceStoreSync();
  if (session?.user?.id) {
    activateCloudWorkspace(session.user.id);
  } else {
    activateLocalWorkspace();
  }
};

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  loading: false,
  error: null,
  notice: null,

  initialize: async () => {
    const initRevision = ++authInitRevision;
    set({ loading: true, error: null, notice: null });
    const client = await getSupabaseClient();
    // A newer initialize() (e.g. after disconnecting/changing the project)
    // superseded this call; its late result must not reactivate a cloud session.
    if (initRevision !== authInitRevision) return;
    if (!client) {
      stopAuthSubscription();
      syncSessionWorkspace(null);
      set({ session: null, loading: false });
      return;
    }

    // Subscribe once per client instance. When the runtime config changes,
    // getSupabaseClient() returns a new client and we move the listener over.
    if (currentClient !== client) {
      stopAuthSubscription();
      currentClient = client;
      const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
        if (currentClient !== client) return;
        syncSessionWorkspace(session);
        set({ session, loading: false, error: null });
      });
      unsubscribeAuth = () => subscription.unsubscribe();
    }

    const { data } = await client.auth.getSession();
    if (initRevision !== authInitRevision) return;
    syncSessionWorkspace(data.session);
    set({ session: data.session, loading: false });

    // A persisted session from a previous visit: claim pre-auth rows and
    // refresh cloud history so the app is up to date immediately.
    if (data.session) {
      runPostAuthSync();
    }
  },

  signIn: async (email, password) => {
    set({ loading: true, error: null, notice: null });
    try {
      const client = await getSupabaseClient();
      if (!client) {
        set({ loading: false, error: 'Supabase is not configured.' });
        return false;
      }

      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        set({ loading: false, error: error.message });
        return false;
      }

      syncSessionWorkspace(data.session);
      set({ session: data.session, loading: false });
      await runPostAuthSync();
      return true;
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Sign in failed.'
      });
      return false;
    }
  },

  signUp: async (email, password) => {
    set({ loading: true, error: null, notice: null });
    try {
      const client = await getSupabaseClient();
      if (!client) {
        set({ loading: false, error: 'Supabase is not configured.' });
        return false;
      }

      const { data, error } = await client.auth.signUp({ email, password });
      if (error) {
        set({ loading: false, error: error.message });
        return false;
      }

      if (data.session) {
        // Email confirmation is disabled: the user is signed in immediately.
        syncSessionWorkspace(data.session);
        set({ session: data.session, loading: false });
        await runPostAuthSync();
      } else {
        // Confirmation email required before the account can sign in.
        set({ loading: false, notice: 'Check your email to confirm your account.' });
      }
      return true;
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Could not create account.'
      });
      return false;
    }
  },

  signOut: async () => {
    try {
      const client = await getSupabaseClient();
      if (client) {
        await client.auth.signOut();
      }
    } catch (err) {
      console.warn('[Auth] Sign out failed:', err);
      try {
        // Clear the local session even when the network/revocation fails.
        const client = await getSupabaseClient();
        if (client) await client.auth.signOut({ scope: 'local' });
      } catch {
        // Nothing else to clear.
      }
    }
    syncSessionWorkspace(null);
    set({ session: null });
  },

  clearError: () => {
    if (get().error) set({ error: null });
  }
}));
