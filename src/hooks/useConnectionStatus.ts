import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { readPublicSupabaseConfig, type PublicSupabaseConfig } from '@/lib/config-helper';
import { classifySupabaseError, SupabaseErrorInfo } from '@/lib/supabase-errors';
import { useSupabaseConfigRevision } from './useSupabaseConfig';

export type CloudStatus =
  | { state: 'ok' }
  | { state: 'offline' }
  | { state: 'config-missing' }
  | { state: 'unreachable'; detail: SupabaseErrorInfo };

const PROBE_INTERVAL_MS = 60_000;
const PROBE_TIMEOUT_MS = 8_000;

const isBrowserOnline = () =>
  typeof navigator === 'undefined' ? true : navigator.onLine;

let probeClient: SupabaseClient | null = null;
let probeClientConfig: { url: string; key: string } | null = null;

/**
 * Returns a cached client for the probe.
 *
 * It deliberately does NOT reuse getSupabaseClient(): the probe keeps its own
 * client, storage key, and never persists/refreshes sessions. That prevents
 * both the "Multiple GoTrueClient instances" warning (auth-js counts instances
 * per storage key) and any interference with the real session.
 */
const getProbeClient = (url: string, key: string): SupabaseClient => {
  if (probeClient && probeClientConfig?.url === url && probeClientConfig?.key === key) {
    return probeClient;
  }

  probeClient = createClient(url, key, {
    auth: {
      storageKey: `sb-probe-${new URL(url).hostname}`,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  probeClientConfig = { url, key };
  return probeClient;
};

/**
 * Lightweight probe that distinguishes the failure modes the UI cares about:
 *  - cloud sync is not configured (local mode),
 *  - the app has no network connection,
 *  - Supabase itself is unreachable / paused / rejecting the publishable key.
 *
 * When there is no configuration this returns immediately without making any
 * request. An explicit `configOverride` lets Settings test credentials before
 * saving them.
 */
export const probeCloudStatus = async (
  configOverride?: PublicSupabaseConfig | null
): Promise<CloudStatus> => {
  const config = configOverride === undefined ? readPublicSupabaseConfig() : configOverride;
  if (!config) {
    return { state: 'config-missing' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    if (!isBrowserOnline()) {
      return { state: 'offline' };
    }

    const client = getProbeClient(config.url, config.key);
    const { error } = await client
      .from('workouts')
      .select('id', { head: true, count: 'exact' })
      .limit(1)
      .abortSignal(controller.signal);

    if (error) throw error;
    return { state: 'ok' };
  } catch (err) {
    return { state: 'unreachable', detail: classifySupabaseError(err) };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Tracks the connection state for the cloud indicator:
 *  - 'offline' is driven by the browser's online/offline events,
 *  - everything else comes from a periodic (60s) probe, re-run immediately
 *    whenever the connection comes back, the tab becomes visible, or the
 *    user saves/disconnects a Supabase project.
 */
export const useConnectionStatus = (enabled = true) => {
  const [status, setStatus] = useState<CloudStatus | null>(null);
  const inFlight = useRef(false);
  const configRevision = useSupabaseConfigRevision();

  const runProbe = useCallback(async () => {
    if (!enabled) return;
    if (typeof window === 'undefined') return;
    if (document.visibilityState === 'hidden') return;
    if (inFlight.current) return;

    if (!isBrowserOnline()) {
      setStatus({ state: 'offline' });
      return;
    }

    inFlight.current = true;
    try {
      const result = await probeCloudStatus();
      setStatus(result);
    } catch {
      // probeCloudStatus never rejects; keep the previous status as a fallback.
    } finally {
      inFlight.current = false;
    }
  }, [enabled]);

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) return;

    const handleOnline = () => {
      setStatus(null); // re-check from a clean slate
      runProbe();
    };
    const handleOffline = () => setStatus({ state: 'offline' });
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') runProbe();
    };

    // Defer the first probe out of the effect body (callback-based) to avoid
    // the react-hooks/set-state-in-effect rule and keep setState calls in
    // event/interval callbacks only.
    const initialProbeTimer = setTimeout(runProbe, 0);
    const interval = setInterval(runProbe, PROBE_INTERVAL_MS);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimeout(initialProbeTimer);
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runProbe, configRevision, enabled]);

  return { status: enabled ? status : null };
};
