import type { StoreApi } from 'zustand';
import { DELTA_MAX_SECONDS } from '@/lib/physics';
import { getSupabaseClient, getSupabaseUserId } from '@/lib/supabase';
import { parseTCXWorkoutSessions } from '@/lib/tcx-import-service';
import { classifySupabaseError } from '@/lib/supabase-errors';
import { buildLogTag } from '@/lib/version';
import {
  getActiveWorkspace,
  getWorkspaceRevision,
  workspaceStorageKey,
} from '@/lib/workspace';
import type { BluetoothData } from '../useBluetoothStore';
import { useBluetoothStore } from '../useBluetoothStore';
import {
  ACTIVE_SESSION_STORAGE_KEY,
  BLE_STALE_TIMEOUT_MS,
  EMPTY_LIVE_STATS,
  EMPTY_LIVE_TOTALS,
  RECOVERY_GRACE_SECONDS,
  SESSION_HISTORY_STORAGE_KEY,
  SUPABASE_HISTORY_PAGE_SIZE,
} from './constants';
import {
  getWorkoutStorageValue,
  persistActiveSession,
  persistActiveSessionToIndexedDb,
  persistSessionHistory,
  persistSessionHistoryToIndexedDb,
} from './persistence';
import {
  findSupabaseDuplicate,
  mapSupabaseWorkout,
  syncSessionToSupabase,
} from './supabase';
import {
  getSessionKey,
  getWorkoutDateISOString,
  isPotentialDuplicateSession,
  isSupabaseSyncPending,
  mergeSessionHistories,
  sanitizeLegacySessionDuration,
} from './session-utils';
import {
  addPointToTotals,
  calculateLiveStats,
  calculateSessionCalories,
  computeCalorieAccumulator,
  statsFromTotals,
} from './stats';
import type {
  ActiveSessionSnapshot,
  HistoryData,
  ImportTcxResult,
  SaveSessionPhase,
  SaveTestSessionInput,
  WorkoutActions,
  WorkoutSession,
  WorkoutState,
} from './types';

export const createWorkoutActions = (api: StoreApi<WorkoutState>): WorkoutActions => {
  const set = api.setState;
  const get = api.getState;
  let loadedWorkspaceIdentity: string | null = null;

  /**
   * Menjepret workspace dan revisinya sebelum operasi async. Hasil yang tiba
   * setelah workspace berganti tidak boleh ditulis ke workspace baru.
   */
  const captureWorkspace = () => {
    const workspace = getActiveWorkspace();
    const revision = getWorkspaceRevision();
    return {
      workspace,
      isCurrent: () =>
        getWorkspaceRevision() === revision &&
        getActiveWorkspace().kind === workspace.kind &&
        getActiveWorkspace().id === workspace.id,
    };
  };

  return {
    toggleRecording: () => {
      const { isRecording } = get();
      if (!isRecording) {
        const startTime = Date.now();
        const sDist = useBluetoothStore.getState().data.distance || 0;
        const sCal = useBluetoothStore.getState().data.calories || 0;
        // Readiness is a pre-ride reading: capture it now, because HRV measured
        // after the ride reflects the effort, not the state it started from.
        const sHrv = useBluetoothStore.getState();
        // Origin of the data is frozen at start: stopping the demo mid-ride must
        // not turn a simulated session into a syncable one.
        const simulated = sHrv.isSimulating;
        set({
          history: [],
          elapsed: 0,
          sessionStartTime: startTime,
          startDistance: sDist,
          startCalories: sCal,
          calorieAccumulator: 0,
          hasPowerSource: false,
          lastHistoryPointTs: null,
          liveStats: EMPTY_LIVE_STATS,
          liveStatsTotals: EMPTY_LIVE_TOTALS,
          hrrScore: null,
          hrrClassification: null,
          sessionHrvRmssd: sHrv.hrvRmssd,
          sessionHrvReadiness: sHrv.hrvReadiness,
          isSimulatedSession: simulated,
          isRecording: true,
        });
        persistActiveSession({
          isRecording: true,
          elapsed: 0,
          sessionStartTime: startTime,
          startDistance: sDist,
          startCalories: sCal,
          calorieAccumulator: 0,
          hasPowerSource: false,
          lastHistoryPointTs: null,
          history: [],
          simulated
        }, { immediate: true });
      } else {
        set({ isRecording: false });
        persistActiveSession({
          ...get(),
          isRecording: false
        }, { immediate: true });
      }
    },

    incrementElapsed: () => {
      set((state) => {
        const nextElapsed = state.sessionStartTime
          ? Math.max(0, Math.floor((Date.now() - state.sessionStartTime) / 1000))
          : state.elapsed + 1;
        const nextState = { ...state, elapsed: nextElapsed };
        persistActiveSession(nextState);
        return { elapsed: nextElapsed };
      });
    },

    addHistoryPoint: (data) => {
      if (!get().isRecording) return;
      const { startDistance, startCalories } = get();
      const nowMs = Date.now();
      const now = new Date(nowMs);
      const timeStr = `${now.getHours()}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

      // To prevent timeline stretching, don't add multiple points for the same second
      const lastPoint = get().history[get().history.length - 1];
      if (lastPoint && lastPoint.time === timeStr) return;

      const bleLastUpdate = useBluetoothStore.getState().lastUpdate;
      const isStaleValue = (key: keyof BluetoothData) =>
        bleLastUpdate[key] === undefined || nowMs - bleLastUpdate[key] > BLE_STALE_TIMEOUT_MS;

      const staleHr = (data.heartRate || 0) === 0 && isStaleValue('heartRate');
      const stalePower = (data.power || 0) === 0 && isStaleValue('power');
      const staleCadence = (data.cadence || 0) === 0 && isStaleValue('cadence');
      const staleSpeed = (data.speed || 0) === 0 && isStaleValue('speed');

      set((state) => {
        const deltaSeconds = state.lastHistoryPointTs !== null
          ? Math.min(Math.max((nowMs - state.lastHistoryPointTs) / 1000, 0), DELTA_MAX_SECONDS)
          : 1;
        // Sticky power source, but a power meter that goes stale (watchdog
        // zeroed, no packets for 3+ s) hands control back to the sensor so a
        // dead battery mid-ride does not freeze the calorie count.
        const hasPowerSource = (state.hasPowerSource || (data.power || 0) > 0) && !stalePower;
        const nextAccumulator = calculateSessionCalories(
          data,
          startCalories,
          state.calorieAccumulator,
          hasPowerSource,
          deltaSeconds
        );
        const point: HistoryData = {
          time: timeStr,
          ts: nowMs,
          hr: data.heartRate || 0,
          cadence: data.cadence || 0,
          power: data.power || 0,
          speed: data.speed || 0,
          distance: Math.max(0, (data.distance || 0) - startDistance),
          resistance: data.resistance || 0,
          calories: nextAccumulator,
          staleHr,
          stalePower,
          staleCadence,
          staleSpeed
        };
        const newHistory = [...state.history, point];

        const nextTotals = addPointToTotals(state.liveStatsTotals, point, deltaSeconds);
        const nextLiveStats = statsFromTotals(
          nextTotals,
          {
            maxHr: Math.max(state.liveStats.maxHr, point.hr),
            maxPower: Math.max(state.liveStats.maxPower, point.power),
            maxCadence: Math.max(state.liveStats.maxCadence, point.cadence),
            maxSpeed: Math.max(state.liveStats.maxSpeed, point.speed || 0)
          },
          state.hrrScore,
          state.hrrClassification
        );
        const nextState = {
          ...state,
          history: newHistory,
          calorieAccumulator: nextAccumulator,
          hasPowerSource,
          lastHistoryPointTs: nowMs
        };
        persistActiveSession(nextState);
        return {
          history: newHistory,
          liveStats: nextLiveStats,
          liveStatsTotals: nextTotals,
          calorieAccumulator: nextAccumulator,
          hasPowerSource,
          lastHistoryPointTs: nowMs
        };
      });
    },

    setHrrResult: (score, classification) => {
      set((state) => ({
        hrrScore: score,
        hrrClassification: classification,
        liveStats: {
          ...state.liveStats,
          hrrScore: score,
          hrrClassification: classification
        }
      }));
    },

    saveSession: async (rpe?: number) => {
      // Re-entrancy guard: a fast double-click could fire a second call
      // before the Save button re-renders disabled.
      if (get().isSavingSession) return;

      const { workspace, isCurrent } = captureWorkspace();
      const { history, elapsed, sessionStartTime } = get();
      if (!sessionStartTime) return;

      // A session without any history point carries no metrics worth saving;
      // computing stats from an empty array would yield NaN/-Infinity.
      if (history.length === 0) {
        get().discardSession();
        return;
      }

      // Pushes the save progress bar forward. The modal keeps rendering while
      // the store is saving, so every update here is visible immediately.
      const reportProgress = (saveSessionProgress: number, saveSessionPhase: SaveSessionPhase) => {
        set({ isSavingSession: true, saveSessionProgress, saveSessionPhase });
      };

      try {
        // Let the browser paint the "Saving…" state before heavy work starts,
        // so the click never looks like a freeze.
        reportProgress(5, 'preparing');
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!isCurrent()) return;

        const computed = calculateLiveStats(history, get().hrrScore, get().hrrClassification);
        const { sessionHrvRmssd, sessionHrvReadiness } = get();
        const stats = {
          avgHr: computed.stats.avgHr,
          maxHr: computed.stats.maxHr,
          avgPower: computed.stats.avgPower,
          maxPower: computed.stats.maxPower,
          avgCadence: computed.stats.avgCadence,
          maxCadence: computed.stats.maxCadence,
          avgSpeed: computed.stats.avgSpeed,
          maxSpeed: computed.stats.maxSpeed,
          hrrScore: get().hrrScore !== null ? get().hrrScore! : undefined,
          hrrClassification: get().hrrClassification !== null ? get().hrrClassification! : undefined,
          // Undefined (not null) so a session without a reading stays clean and
          // the stats blob keeps syncing to the same JSON column as before.
          hrvRmssd: sessionHrvRmssd ?? undefined,
          hrvReadiness: sessionHrvReadiness ?? undefined,
          // Unrated stays undefined rather than 0: "no opinion" and "no effort"
          // must not look the same in the stored session.
          rpe: typeof rpe === 'number' && rpe > 0 ? rpe : undefined,
        };

        const newSession: WorkoutSession = {
          id: `session_${Date.now()}`,
          sessionStartTime,
          date: new Date(sessionStartTime).toISOString(),
          duration: elapsed,
          stats,
          history,
          // Only true sessions carry the flag; a real ride keeps the stored
          // shape identical to before (no `simulated: false` noise).
          simulated: get().isSimulatedSession || undefined,
          synced_to_google: false,
          synced_to_supabase: false
        };

        // Persist full local data through IndexedDB; localStorage keeps only a compact fallback.
        reportProgress(20, 'local');
        const updatedHistory = [newSession, ...get().sessionHistory];
        set({ sessionHistory: updatedHistory });
        await persistSessionHistory(updatedHistory, workspace);
        if (!isCurrent()) return;

        // Save to Supabase (Background) only in the cloud workspace that owns
        // the signed-in account. Local workspaces and demo sessions stay on
        // this device, so the bar skips the cloud stage.
        const cloudUserId = workspace.kind === 'cloud' && !newSession.simulated
          ? await getSupabaseUserId()
          : null;
        if (!isCurrent()) return;
        const hasCloudSession = workspace.kind === 'cloud' && cloudUserId === workspace.userId;
        reportProgress(hasCloudSession ? 40 : 80, hasCloudSession ? 'sync' : 'finalizing');
        const syncedSession = hasCloudSession
          ? await syncSessionToSupabase(newSession)
          : newSession;
        if (!isCurrent()) return;
        if (!syncedSession.synced_to_supabase && syncedSession.supabase_sync_error) {
          console.warn('[Supabase] Workout sync pending:', syncedSession.supabase_sync_error, buildLogTag());
        }

        reportProgress(80, 'finalizing');
        set((state) => {
          const nextHistory = state.sessionHistory.map(session =>
            session.id === syncedSession.id ? syncedSession : session
          );
          persistSessionHistory(nextHistory, workspace);
          return { sessionHistory: nextHistory };
        });

        // Clear current workout after saving
        reportProgress(95, 'finalizing');
        get().discardSession();

        // Hold the completed state briefly so the modal shows "Saved ✓"
        // before the caller closes it.
        reportProgress(100, 'done');
        await new Promise(resolve => setTimeout(resolve, 350));
      } catch (error) {
        console.error('Failed to save workout session:', error);
        set({ isSavingSession: false, saveSessionPhase: 'idle' });
        throw error;
      } finally {
        set({ isSavingSession: false, saveSessionPhase: 'idle' });
      }
    },

    saveTestSession: async (input: SaveTestSessionInput) => {
      const { history, testType, ftpWatts, deviceName } = input;

      // Satu titik hanya punya satu detik data: tidak ada sesi yang layak
      // disimpan, dan stats dari rentang nol akan menyesatkan.
      if (history.length < 2) return null;

      const { workspace, isCurrent } = captureWorkspace();
      const firstTs = history[0]?.ts ?? Date.now();
      const lastTs = history[history.length - 1]?.ts ?? firstTs;
      const duration = Math.max(1, Math.round((lastTs - firstTs) / 1000));
      const computed = calculateLiveStats(history);

      const session: WorkoutSession = {
        id: `session_${Date.now()}`,
        sessionStartTime: firstTs,
        date: new Date(firstTs).toISOString(),
        duration,
        stats: {
          ...computed.stats,
          testType,
          // Angka tes hanya disimpan bila hasilnya valid; sesi yang gagal
          // memenuhi cakupan tetap tersimpan sebagai latihan, bukan sebagai FTP.
          ftpTestWatts: typeof ftpWatts === 'number' && ftpWatts > 0 ? ftpWatts : undefined,
          ftpTestDevice: deviceName || undefined,
        },
        history,
        // Tes di simulator tidak pernah menjadi angka FTP yang disinkronkan.
        simulated: useBluetoothStore.getState().isSimulating || undefined,
        synced_to_google: false,
        synced_to_supabase: false,
      };

      const updatedHistory = [session, ...get().sessionHistory];
      set({ sessionHistory: updatedHistory });
      await persistSessionHistory(updatedHistory, workspace);
      if (!isCurrent()) return session;

      const cloudUserId = workspace.kind === 'cloud' && !session.simulated
        ? await getSupabaseUserId()
        : null;
      if (!isCurrent()) return session;
      const syncedSession = workspace.kind === 'cloud' && cloudUserId === workspace.userId
        ? await syncSessionToSupabase(session)
        : session;
      if (!isCurrent()) return syncedSession;

      set(state => {
        const nextHistory = state.sessionHistory.map(item =>
          item.id === syncedSession.id ? syncedSession : item
        );
        persistSessionHistory(nextHistory, workspace);
        return { sessionHistory: nextHistory };
      });

      return syncedSession;
    },

    syncPendingSupabaseSessions: async () => {
      const { workspace, isCurrent } = captureWorkspace();
      if (workspace.kind !== 'cloud') return;

      const pendingSessions = get().sessionHistory.filter(isSupabaseSyncPending);
      if (pendingSessions.length === 0) return;

      const cloudUserId = await getSupabaseUserId();
      if (!isCurrent() || cloudUserId !== workspace.userId) return;

      let nextHistory = get().sessionHistory;

      for (const pendingSession of pendingSessions) {
        if (!isCurrent()) return;
        const syncedSession = await syncSessionToSupabase(pendingSession);
        if (!isCurrent()) return;
        nextHistory = nextHistory.map(session =>
          getSessionKey(session) === getSessionKey(syncedSession) ? syncedSession : session
        );

        set({ sessionHistory: nextHistory });
        persistSessionHistory(nextHistory, workspace);

        if (!syncedSession.synced_to_supabase && syncedSession.supabase_sync_error) {
          console.warn('[Supabase] Pending workout sync failed:', syncedSession.supabase_sync_error, buildLogTag());
        }
      }

      if (!isCurrent()) return;
      const firstFailure = nextHistory.find(session =>
        isSupabaseSyncPending(session) && session.supabase_sync_error_code
      );
      if (firstFailure?.supabase_sync_error_code) {
        const info = classifySupabaseError({
          message: firstFailure.supabase_sync_error,
          code: firstFailure.supabase_sync_error_code,
        });
        set({ supabaseSyncError: info });
      } else {
        set({ supabaseSyncError: null });
      }
    },

    importTCX: async (tcxContent, filename = 'TCX file', translate) => {
      // The store has no translator of its own, so the UI passes the active one
      // in (see WorkoutActions.importTCX); it falls back to English keys.
      const tr = translate ?? ((key: string, values: Record<string, string | number> = {}) =>
        Object.entries(values).reduce(
          (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
          key
        ));
      const { workspace, isCurrent } = captureWorkspace();
      // Sanitize imported durations too: a TCX written from a legacy session
      // (or split across laps) can carry a Lap TotalTimeSeconds far shorter
      // than the trackpoints it contains, which would otherwise recreate the
      // impossible 138 km/h average on re-import.
      const importedSessions = parseTCXWorkoutSessions(tcxContent).map(sanitizeLegacySessionDuration);
      const result: ImportTcxResult = {
        imported: 0,
        skipped: 0,
        synced: 0,
        pending: 0,
        messages: []
      };

      let nextHistory = get().sessionHistory;
      const cloudUserId = workspace.kind === 'cloud'
        ? await getSupabaseUserId()
        : null;
      if (!isCurrent()) return result;
      const canUseCloud = workspace.kind === 'cloud' && cloudUserId === workspace.userId;

      for (const importedSession of importedSessions) {
        if (!isCurrent()) return result;
        const localDuplicate = nextHistory.find(session =>
          session.sessionStartTime === importedSession.sessionStartTime ||
          isPotentialDuplicateSession(session, importedSession)
        );

        if (localDuplicate) {
          result.skipped += 1;
          result.messages.push(tr('{date} already exists locally.', {
            date: new Date(importedSession.sessionStartTime).toLocaleString(),
          }));
          continue;
        }

        let remoteDuplicate: WorkoutSession | null = null;
        if (canUseCloud) {
          try {
            remoteDuplicate = await findSupabaseDuplicate(importedSession);
          } catch (err) {
            result.messages.push(tr('Could not check Supabase duplicate for {filename}: {message}', {
              filename,
              message: err instanceof Error ? err.message : String(err),
            }));
          }
          if (!isCurrent()) return result;
        }

        if (remoteDuplicate) {
          result.skipped += 1;
          nextHistory = mergeSessionHistories(nextHistory, [remoteDuplicate]);
          set({ sessionHistory: nextHistory });
          persistSessionHistory(nextHistory, workspace);
          result.messages.push(tr('{date} already exists in Supabase.', {
            date: new Date(importedSession.sessionStartTime).toLocaleString(),
          }));
          continue;
        }

        nextHistory = mergeSessionHistories(nextHistory, [importedSession]);
        set({ sessionHistory: nextHistory });
        persistSessionHistory(nextHistory, workspace);
        result.imported += 1;

        if (canUseCloud) {
          const syncedSession = await syncSessionToSupabase(importedSession);
          if (!isCurrent()) return result;
          nextHistory = nextHistory.map(session =>
            getSessionKey(session) === getSessionKey(syncedSession) ? syncedSession : session
          );
          set({ sessionHistory: nextHistory });
          persistSessionHistory(nextHistory, workspace);

          if (syncedSession.synced_to_supabase) {
            result.synced += 1;
          } else {
            result.pending += 1;
            result.messages.push(tr('{date} imported locally, Supabase sync pending.', {
              date: new Date(importedSession.sessionStartTime).toLocaleString(),
            }));
          }
        }
      }

      if (result.imported === 0 && result.skipped === 0) {
        result.messages.push(tr('No importable sessions found in {filename}.', { filename }));
      }

      return result;
    },

    deleteSession: async (sessionId) => {
      const { workspace, isCurrent } = captureWorkspace();
      const { sessionHistory } = get();
      const target = sessionHistory.find(session => session.id === sessionId);
      if (!target) {
        return { success: false, message: 'Workout session not found.' };
      }

      // Delete the cloud copy first (when synced) so the session does not
      // reappear after the next remote history load. Only touch Supabase in
      // the cloud workspace that owns the signed-in account.
      if (target.supabase_id && workspace.kind === 'cloud') {
        const client = await getSupabaseClient();
        const userId = client ? await getSupabaseUserId() : null;
        if (!isCurrent()) return { success: false };
        if (client && userId && userId === workspace.userId) {
          const { data, error } = await client
            .from('workouts')
            .delete()
            .eq('id', target.supabase_id);

          if (!isCurrent()) return { success: false };
          if (error) {
            const info = classifySupabaseError(error);
            return { success: false, message: info.userMessage };
          }

          // supabase-js returns the deleted rows. An empty result without an
          // error means no row matched — typically an RLS DELETE policy that
          // blocks the anon role (the row still exists in the cloud and would
          // reappear on the next load). Verify the row is actually gone before
          // deleting locally.
          const deletedRows = data as Array<Record<string, unknown>> | null;
          const deletedCount = deletedRows ? deletedRows.length : 0;
          if (deletedCount === 0) {
            const { data: stillThere, error: checkError } = await client
              .from('workouts')
              .select('id')
              .eq('id', target.supabase_id)
              .maybeSingle();

            if (!isCurrent()) return { success: false };
            if (!checkError && stillThere) {
              return {
                success: false,
                message: 'The cloud copy could not be deleted. Add a DELETE policy for the anon role on the workouts table (see README), then try again.'
              };
            }
          }
        } else if (client) {
          console.warn(
            '[Supabase] No signed-in rider for this workspace; deleting workout locally only.'
          );
        }
      }

      if (!isCurrent()) return { success: false };
      const latestHistory = get().sessionHistory;
      const nextHistory = latestHistory.filter(session => session.id !== sessionId);
      set({ sessionHistory: nextHistory });
      persistSessionHistory(nextHistory, workspace);
      return { success: true };
    },

    discardSession: () => {
      set({
        history: [],
        elapsed: 0,
        sessionStartTime: null,
        calorieAccumulator: 0,
        hasPowerSource: false,
        lastHistoryPointTs: null,
        isRecording: false,
        hrrScore: null,
        hrrClassification: null,
        sessionHrvRmssd: null,
        sessionHrvReadiness: null,
        isSimulatedSession: false,
        liveStats: EMPTY_LIVE_STATS,
        liveStatsTotals: EMPTY_LIVE_TOTALS
      });
      persistActiveSession({
        isRecording: false,
        elapsed: 0,
        sessionStartTime: null,
        startDistance: 0,
        startCalories: 0,
        calorieAccumulator: 0,
        hasPowerSource: false,
        lastHistoryPointTs: null,
        history: []
      }, { immediate: true });
    },

    loadHistory: () => {
      const { workspace, isCurrent } = captureWorkspace();
      const workspaceIdentity = `${workspace.kind}:${workspace.id}`;
      if (loadedWorkspaceIdentity !== workspaceIdentity) {
        loadedWorkspaceIdentity = workspaceIdentity;
        get().resetLocalWorkoutState();
      }
      const sessionHistoryKey = workspaceStorageKey(SESSION_HISTORY_STORAGE_KEY, workspace);
      const activeSessionKey = workspaceStorageKey(ACTIVE_SESSION_STORAGE_KEY, workspace);

      const applySessions = (sessions: WorkoutSession[]) => {
        if (!isCurrent()) return [];
        const normalizedSessions = sessions.map((session: WorkoutSession) => {
          const sanitized = sanitizeLegacySessionDuration(session);
          return {
            ...sanitized,
            date: getWorkoutDateISOString(sanitized),
            synced_to_supabase: Boolean(sanitized.synced_to_supabase || sanitized.supabase_id)
          };
        });

        // IndexedDB can finish loading after the cloud request. Merge the
        // device cache with current state so a late local read cannot restore
        // a duplicate that the cloud response already reconciled.
        const mergedSessions = mergeSessionHistories(normalizedSessions, get().sessionHistory);
        set({ sessionHistory: mergedSessions });
        persistSessionHistory(mergedSessions, workspace);
        return mergedSessions;
      };

      const applyActiveSession = (activeSession: ActiveSessionSnapshot) => {
        if (!isCurrent()) return;
        if (!activeSession.sessionStartTime) return;

        console.log('[Recovery] Restoring active session from local storage:', activeSession);
        const restoredHistory = activeSession.history || [];
        const restoredLiveStats = calculateLiveStats(restoredHistory);
        const lastPoint = restoredHistory[restoredHistory.length - 1];
        const lastPointTs = typeof activeSession.lastHistoryPointTs === 'number'
          ? activeSession.lastHistoryPointTs
          : lastPoint?.ts;
        const nowMs = Date.now();
        const lastHistoryPointTs = lastPointTs ?? nowMs;
        // A long gap since the last recorded point means the app was closed in
        // the middle of the session. Shift the wall-clock base forward so dead
        // time (hours/days) is not counted into the saved duration. Legacy
        // snapshots carry no timestamps: fall back to wall age minus elapsed.
        const gapSeconds = lastPointTs !== undefined
          ? (nowMs - lastPointTs) / 1000
          : (nowMs - activeSession.sessionStartTime) / 1000 - (activeSession.elapsed || 0);
        const sessionStartTime = gapSeconds > RECOVERY_GRACE_SECONDS
          ? nowMs - ((activeSession.elapsed || 0) + RECOVERY_GRACE_SECONDS) * 1000
          : activeSession.sessionStartTime;
        set({
          isRecording: activeSession.isRecording || false,
          elapsed: activeSession.elapsed || 0,
          sessionStartTime,
          startDistance: activeSession.startDistance || 0,
          startCalories: activeSession.startCalories || 0,
          calorieAccumulator: typeof activeSession.calorieAccumulator === 'number'
            ? activeSession.calorieAccumulator
            : computeCalorieAccumulator(restoredHistory, activeSession.elapsed || 0),
          hasPowerSource: typeof activeSession.hasPowerSource === 'boolean'
            ? activeSession.hasPowerSource
            : restoredHistory.some(point => point.power > 0),
          lastHistoryPointTs,
          history: restoredHistory,
          // Legacy snapshots carry no flag: a restored session counts as real.
          isSimulatedSession: activeSession.simulated === true,
          liveStats: restoredLiveStats.stats,
          liveStatsTotals: restoredLiveStats.totals
        });
      };

      let localSessions: WorkoutSession[] = [];
      let localActiveSession: ActiveSessionSnapshot | null = null;

      // 1. Load compact localStorage fallback immediately for first paint and legacy data.
      try {
        const saved = localStorage.getItem(sessionHistoryKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          localSessions = Array.isArray(parsed) ? applySessions(parsed) : [];
        }
      } catch (e) {
        console.warn('Failed to load session history from localStorage:', e);
      }

      try {
        const activeSession = localStorage.getItem(activeSessionKey);
        if (activeSession) {
          const parsed = JSON.parse(activeSession);
          if (parsed && parsed.sessionStartTime) {
            localActiveSession = parsed;
            applyActiveSession(parsed);
          }
        }
      } catch (e) {
        console.warn('Failed to recover active session from localStorage:', e);
      }

      // 2. Replace the compact fallback with full IndexedDB data when available.
      if (typeof window !== 'undefined') {
        getWorkoutStorageValue<WorkoutSession[]>(sessionHistoryKey)
          .then(indexedDbSessions => {
            if (!isCurrent()) return;
            if (Array.isArray(indexedDbSessions)) {
              applySessions(indexedDbSessions);
              return;
            }

            if (localSessions.length > 0) {
              persistSessionHistoryToIndexedDb(localSessions, workspace);
            }
          })
          .catch(error => {
            console.warn('Failed to load session history from IndexedDB:', error);
          });

        getWorkoutStorageValue<ActiveSessionSnapshot>(activeSessionKey)
          .then(indexedDbActiveSession => {
            if (!isCurrent()) return;
            if (indexedDbActiveSession?.sessionStartTime) {
              applyActiveSession(indexedDbActiveSession);
              return;
            }

            if (localActiveSession?.sessionStartTime) {
              persistActiveSessionToIndexedDb(localActiveSession, workspace);
            }
          })
          .catch(error => {
            console.warn('Failed to recover active session from IndexedDB:', error);
          });
      }
    },

    loadHistoryFromSupabase: async () => {
      const { workspace, isCurrent } = captureWorkspace();
      if (workspace.kind !== 'cloud') return;
      try {
        const client = await getSupabaseClient();
        if (!client || !isCurrent()) {
          return;
        }

        // Cloud history belongs to the signed-in account in this workspace.
        // Local mode and a configured-but-signed-out browser skip the request
        // entirely.
        const userId = await getSupabaseUserId();
        if (!isCurrent() || userId !== workspace.userId) return;

        const { data, error } = await client
          .from('workouts')
          .select('*')
          .order('created_at', { ascending: false })
          .range(0, SUPABASE_HISTORY_PAGE_SIZE - 1);

        if (error) throw error;
        if (!isCurrent()) return;

        if (data) {
          const mappedSessions: WorkoutSession[] = data.map(mapSupabaseWorkout);
          const mergedSessions = mergeSessionHistories(get().sessionHistory, mappedSessions);
          set({
            sessionHistory: mergedSessions,
            supabaseHistoryLoadedCount: data.length,
            hasMoreSupabaseHistory: data.length === SUPABASE_HISTORY_PAGE_SIZE,
            supabaseSyncError: null
          });
          persistSessionHistory(mergedSessions, workspace);
        }
      } catch (err) {
        if (!isCurrent()) return;
        const info = classifySupabaseError(err);
        console.error('Failed to fetch from Supabase:', err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err) ?? String(err), buildLogTag());
        set({ supabaseSyncError: info });
      }
    },

    loadMoreHistoryFromSupabase: async () => {
      const { workspace, isCurrent } = captureWorkspace();
      if (workspace.kind !== 'cloud') return;
      try {
        const client = await getSupabaseClient();
        if (!client || !isCurrent()) {
          return;
        }

        const userId = await getSupabaseUserId();
        if (!isCurrent() || userId !== workspace.userId) return;

        const from = get().supabaseHistoryLoadedCount;
        const to = from + SUPABASE_HISTORY_PAGE_SIZE - 1;
        const { data, error } = await client
          .from('workouts')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, to);

        if (error) throw error;
        if (!isCurrent()) return;

        const remoteSessions = (data || []).map(mapSupabaseWorkout);
        const mergedSessions = mergeSessionHistories(get().sessionHistory, remoteSessions);
        set({
          sessionHistory: mergedSessions,
          supabaseHistoryLoadedCount: from + (data?.length || 0),
          hasMoreSupabaseHistory: (data?.length || 0) === SUPABASE_HISTORY_PAGE_SIZE,
          supabaseSyncError: null
        });
        persistSessionHistory(mergedSessions, workspace);
      } catch (err) {
        if (!isCurrent()) return;
        const info = classifySupabaseError(err);
        console.error('Failed to fetch older sessions from Supabase:', err instanceof Error ? err.message : typeof err === 'string' ? err : JSON.stringify(err) ?? String(err), buildLogTag());
        set({ supabaseSyncError: info });
      }
    },

    clearSupabaseSyncError: () => {
      set({ supabaseSyncError: null });
    },

    resetLocalWorkoutState: () => {
      set({
        isRecording: false,
        elapsed: 0,
        sessionStartTime: null,
        startDistance: 0,
        startCalories: 0,
        calorieAccumulator: 0,
        hasPowerSource: false,
        lastHistoryPointTs: null,
        history: [],
        sessionHistory: [],
        hrrScore: null,
        hrrClassification: null,
        sessionHrvRmssd: null,
        sessionHrvReadiness: null,
        isSimulatedSession: false,
        liveStats: EMPTY_LIVE_STATS,
        liveStatsTotals: EMPTY_LIVE_TOTALS,
        supabaseHistoryLoadedCount: 0,
        hasMoreSupabaseHistory: false,
        supabaseSyncError: null,
        isSavingSession: false,
        saveSessionProgress: 0,
        saveSessionPhase: 'idle'
      });
    },

    formatTime: (seconds: number) => {
      const h = Math.floor(seconds / 3600);
      const m = Math.floor((seconds % 3600) / 60);
      const s = seconds % 60;
      return `${h > 0 ? h + ':' : ''}${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
  };
};
