import { useCallback, useEffect, useRef } from 'react';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { useI18n } from '@/i18n';
import { useWorkoutStore } from '../store/useWorkoutStore';
import { isSupabaseSyncPending } from '../store/workout/session-utils';
import type { CloudStatus } from './useConnectionStatus';

const SUCCESS_TOAST_DURATION_MS = 5_000;

/**
 * Watches the shared cloud status and, when the connection recovers
 * (offline / unreachable / config-missing → ok), automatically retries the
 * Supabase sync for any pending sessions. The outcome is reported through the
 * shared toast system: success dismisses itself, failure stays until dismissed
 * or until the user opens History to retry.
 *
 * Triggering on the probe result (rather than the raw 'online' event) avoids
 * false attempts when the network is back but Supabase itself is still down.
 */
export const useAutoSync = (
  status: CloudStatus | null,
  enabled = true,
  onOpenHistory?: () => void
) => {
  const { t } = useI18n();
  const { toast } = useFeedback();
  const syncPendingSupabaseSessions = useWorkoutStore(state => state.syncPendingSupabaseSessions);
  const wasProblematic = useRef(false);
  const syncing = useRef(false);

  const runAutoSync = useCallback(async () => {
    const state = useWorkoutStore.getState();
    const pendingBefore = state.sessionHistory.filter(isSupabaseSyncPending);
    if (pendingBefore.length === 0) return;
    if (syncing.current) return;

    syncing.current = true;
    try {
      await syncPendingSupabaseSessions();

      const after = useWorkoutStore.getState().sessionHistory;
      const stillPending = after.filter(isSupabaseSyncPending);
      const syncedCount = pendingBefore.length - stillPending.length;

      if (syncedCount > 0) {
        toast({
          message: t('Auto-synced {count} sessions to Supabase', { count: syncedCount }),
          tone: 'success',
          duration: SUCCESS_TOAST_DURATION_MS,
        });
      } else if (stillPending.length > 0) {
        toast({
          message: t('Auto-sync failed, {count} sessions still pending', { count: stillPending.length }),
          tone: 'danger',
          duration: 0,
          action: onOpenHistory
            ? { label: t('Open history to retry sync'), onClick: onOpenHistory }
            : undefined,
        });
      }
    } catch {
      toast({
        message: t('Auto-sync failed, {count} sessions still pending', { count: pendingBefore.length }),
        tone: 'danger',
        duration: 0,
        action: onOpenHistory
          ? { label: t('Open history to retry sync'), onClick: onOpenHistory }
          : undefined,
      });
    } finally {
      syncing.current = false;
    }
  }, [syncPendingSupabaseSessions, toast, t, onOpenHistory]);

  // Fire once the cloud becomes reachable again after a problem. Deferred out
  // of the effect body (callback-based) to satisfy react-hooks/set-state-in-effect.
  useEffect(() => {
    // Local mode or a configured-but-signed-out browser has nothing cloud
    // writable yet; sign-in already triggers its own pending sync.
    if (!enabled || !status) return;

    if (
      status.state === 'offline' ||
      status.state === 'unreachable' ||
      status.state === 'config-missing'
    ) {
      wasProblematic.current = true;
      return;
    }

    if (status.state === 'ok' && wasProblematic.current) {
      wasProblematic.current = false;
      const timer = setTimeout(runAutoSync, 0);
      return () => clearTimeout(timer);
    }
  }, [enabled, status, runAutoSync]);
};
