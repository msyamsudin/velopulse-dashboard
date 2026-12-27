import { useSyncExternalStore } from 'react';
import {
  getSupabaseConfigRevision,
  readEffectiveSupabaseConfig,
  subscribeSupabaseConfig,
} from '@/lib/config-helper';

/** Reactive revision number for the active runtime/env Supabase config. */
export function useSupabaseConfigRevision(): number {
  return useSyncExternalStore(subscribeSupabaseConfig, getSupabaseConfigRevision, () => 0);
}

/** Reactive effective Supabase configuration for the current browser. */
export function useSupabaseConfig() {
  useSupabaseConfigRevision();
  return readEffectiveSupabaseConfig();
}
