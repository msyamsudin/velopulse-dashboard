'use client';

import { useCallback, useState, useEffect, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'motion/react';
import { useBluetoothStore } from './store/useBluetoothStore';
import { sensorCaloriesDelta, useWorkoutStore } from './store/useWorkoutStore';
import { useAuthStore } from './store/useAuthStore';
import { HR_ZONES, getActiveHrZoneIndex } from '@/lib/constants';

// Hooks
import { useAppInitialization } from './hooks/useAppInitialization';
import { useConnectionStatus } from './hooks/useConnectionStatus';
import { useAutoSync } from './hooks/useAutoSync';
import { useSupabaseConfig, useSupabaseConfigRevision } from './hooks/useSupabaseConfig';
import type { TelemetrySnapshot } from './lib/cockpit-types';
import { useIsCloudWorkspace } from './hooks/useWorkspace';

// Components
import { TelemetryLog } from './components/TelemetryLog';
import { SetupLanding } from './components/SetupLanding';
import { AuthScreen } from './components/AuthScreen';
import { StartModeScreen } from './components/StartModeScreen';
import { clearRunMode, readRunMode, saveRunMode, subscribeRunMode, type RunMode } from './lib/app-mode';
import { isSupabaseConfigVerified } from './lib/config-helper';

// Layout & Dashboard Components
import { DashboardHeader } from './components/layout/DashboardHeader';
import { buildLogTag } from './lib/version';
import { DashboardFooter } from './components/layout/DashboardFooter';
import { RecordingCockpit } from './components/dashboard/RecordingCockpit';
import { PreRideCockpit } from './components/dashboard/PreRideCockpit';
import { useHeartRateRecovery } from './hooks/useHeartRateRecovery';
import { useFtpTest } from './hooks/useFtpTest';
import { useHrvCheck } from './hooks/useHrvCheck';
import { HrrModal } from './components/dashboard/HrrModal';
import { FtpTestModal } from './components/dashboard/FtpTestModal';
import { HrvCheckModal } from './components/dashboard/HrvCheckModal';
import { EmptyState, useFeedback } from './components/ui';
import { useI18n } from './i18n';
import { ProfileClientError, saveProfile } from './lib/profile-client';
import { clearLocalAppData } from './lib/local-data';

const DeferredPanelLoader = () => {
  const { t } = useI18n();
  return <EmptyState title={t('Loading panel')} detail={t('Preparing telemetry view')} pulse className="h-full min-h-40" />;
};

const PerformanceChart = dynamic(
  () => import('./components/PerformanceChart').then(mod => mod.PerformanceChart),
  { ssr: false, loading: DeferredPanelLoader }
);

const WorkoutHistory = dynamic(
  () => import('./components/WorkoutHistory').then(mod => mod.WorkoutHistory),
  { ssr: false, loading: DeferredPanelLoader }
);

const SettingsModal = dynamic(
  () => import('./components/SettingsModal').then(mod => mod.SettingsModal),
  { ssr: false }
);

const SessionSummaryModal = dynamic(
  () => import('./components/SessionSummaryModal').then(mod => mod.SessionSummaryModal),
  { ssr: false }
);

type PrimarySurface = 'ready' | 'ride' | 'telemetry';
type AppMode = 'setup' | 'ready' | 'ride' | 'telemetry' | 'review';

export default function App() {
  const { t } = useI18n();
  const authSession = useAuthStore(state => state.session);
  const authLoading = useAuthStore(state => state.loading);
  const signOut = useAuthStore(state => state.signOut);
  const hrr = useHeartRateRecovery();
  const ftpTest = useFtpTest();
  const hrvCheck = useHrvCheck();
  const isRecording = useWorkoutStore(state => state.isRecording);
  const configState = useSupabaseConfig();
  const configRevision = useSupabaseConfigRevision();
  const cloudVerified = isSupabaseConfigVerified(configState.config);
  const isCloudWorkspace = useIsCloudWorkspace();
  const { confirm } = useFeedback();
  const elapsed = useWorkoutStore(state => state.elapsed);
  const workoutHistory = useWorkoutStore(state => state.history);
  const sessionHistory = useWorkoutStore(state => state.sessionHistory);
  const toggleRecording = useWorkoutStore(state => state.toggleRecording);
  const incrementElapsed = useWorkoutStore(state => state.incrementElapsed);
  const addHistoryPoint = useWorkoutStore(state => state.addHistoryPoint);
  const saveSession = useWorkoutStore(state => state.saveSession);
  const isSavingSession = useWorkoutStore(state => state.isSavingSession);
  const isSimulatedSession = useWorkoutStore(state => state.isSimulatedSession);
  const saveSessionProgress = useWorkoutStore(state => state.saveSessionProgress);
  const saveSessionPhase = useWorkoutStore(state => state.saveSessionPhase);
  const syncPendingSupabaseSessions = useWorkoutStore(state => state.syncPendingSupabaseSessions);
  const loadHistoryFromSupabase = useWorkoutStore(state => state.loadHistoryFromSupabase);
  const loadMoreHistoryFromSupabase = useWorkoutStore(state => state.loadMoreHistoryFromSupabase);
  const hasMoreSupabaseHistory = useWorkoutStore(state => state.hasMoreSupabaseHistory);
  const importTCX = useWorkoutStore(state => state.importTCX);
  const deleteSession = useWorkoutStore(state => state.deleteSession);
  const discardSession = useWorkoutStore(state => state.discardSession);
  const formatTime = useWorkoutStore(state => state.formatTime);
  const startDistance = useWorkoutStore(state => state.startDistance);
  const startCalories = useWorkoutStore(state => state.startCalories);
  const sessionStartTime = useWorkoutStore(state => state.sessionStartTime);
  const liveStats = useWorkoutStore(state => state.liveStats);
  const supabaseSyncError = useWorkoutStore(state => state.supabaseSyncError);
  const clearSupabaseSyncError = useWorkoutStore(state => state.clearSupabaseSyncError);
  const resetLocalWorkoutState = useWorkoutStore(state => state.resetLocalWorkoutState);

  const bleData = useBluetoothStore(state => state.data);
  const bleRawLogs = useBluetoothStore(state => state.rawLogs);
  const hrConnected = useBluetoothStore(state => state.hrConnected);
  const bikeConnected = useBluetoothStore(state => state.bikeConnected);
  const bleError = useBluetoothStore(state => state.error);
  const connectHeartRate = useBluetoothStore(state => state.connectHeartRate);
  const connectBike = useBluetoothStore(state => state.connectBike);
  const disconnect = useBluetoothStore(state => state.disconnect);

  const {
    userProfile,
    setUserProfile,
    resetLocalProfile,
    bodyHistory,
    profileStatus,
    profileError,
    orphanProfileAvailable,
    claimOrphanProfile,
    retryProfile,
  } = useAppInitialization();

  const [viewMode, setViewMode] = useState<'grid' | 'telemetry'>('grid');
  const [showDebug, setShowDebug] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const storedRunMode = useSyncExternalStore<RunMode | null | undefined>(
    subscribeRunMode,
    readRunMode,
    () => undefined
  );
  const runMode = storedRunMode ?? null;
  const { status: cloudStatus } = useConnectionStatus(runMode === 'cloud');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');
  const cloudActive = runMode === 'cloud' && cloudVerified
    && Boolean(configState.config && authSession && isCloudWorkspace);
  const openHistory = useCallback(() => setShowHistory(true), []);
  useAutoSync(cloudStatus, cloudActive, openHistory);
  const [wasRecording, setWasRecording] = useState(false);
  const [hasRequestedRemoteHistory, setHasRequestedRemoteHistory] = useState(false);
  const chartAvailable = workoutHistory.length > 0;
  const cloudUnavailable = cloudStatus?.state === 'offline' || cloudStatus?.state === 'unreachable';
  const authConfigured = Boolean(configState.config);
  const authRequired = runMode === 'cloud' && authConfigured && cloudVerified && !cloudUnavailable;
  const requiresSetup = profileStatus === 'new' || profileStatus === 'error';
  const primarySurface: PrimarySurface = viewMode === 'telemetry'
    ? 'telemetry'
    : isRecording
      ? 'ride'
      : 'ready';
  const appMode: AppMode = requiresSetup
    ? 'setup'
    : showHistory
      ? 'review'
      : primarySurface;
  const isRideSurface = primarySurface === 'ride';
  const isTelemetrySurface = primarySurface === 'telemetry';
  const isCompactSurface = isRideSurface || isTelemetrySurface;
  const showChrome = appMode === 'ready';
  const shellPadding = isCompactSurface ? 'p-2 md:p-4' : 'p-3 md:p-6 lg:p-8';
  const contentWidth = 'max-w-none';
  const scrollSurfaceBleed = isCompactSurface
    ? '-mx-2 px-6 md:-mx-4 md:px-8'
    : '-mx-3 px-7 md:-mx-6 md:px-10 lg:-mx-8 lg:px-12';

  // Inisialisasi auth Supabase (memulihkan sesi tersimpan, lalu mengklaim
  // latihan pra-auth dan menyegarkan riwayat cloud setelah masuk). Ulangi saat
  // konfigurasi runtime tersambung, berubah, atau diputus, dan hanya di mode Cloud.
  useEffect(() => {
    if (runMode === 'cloud' && cloudVerified) useAuthStore.getState().initialize();
  }, [configRevision, runMode, cloudVerified]);

  // Sync session data with BLE data
  useEffect(() => {
    if (isRecording) {
      addHistoryPoint(bleData);
    }
  }, [bleData, isRecording, addHistoryPoint]);

  useEffect(() => {
    if (viewMode === 'telemetry' && !chartAvailable) {
      setViewMode('grid');
    }
  }, [viewMode, chartAvailable]);

  useEffect(() => {
    if (!showHistory || hasRequestedRemoteHistory) return;

    setHasRequestedRemoteHistory(true);
    loadHistoryFromSupabase()
      .then(() => syncPendingSupabaseSessions())
      .catch(err => {
        console.error('Failed to load remote workout history:', err, buildLogTag());
      });
  }, [showHistory, hasRequestedRemoteHistory, loadHistoryFromSupabase, syncPendingSupabaseSessions]);

  // Timer Effect
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isRecording) {
      interval = setInterval(() => {
        incrementElapsed();
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isRecording, incrementElapsed]);

  // Handle Summary Modal Trigger
  useEffect(() => {
    if (isRecording) {
      setWasRecording(true);
    } else if (wasRecording) {
      if (workoutHistory.length > 5) { // Only show if there's actual data
        setShowSummary(true);
      } else {
        discardSession(); // Just clear if it was too short
      }
      setWasRecording(false);
    }
  }, [isRecording, wasRecording, workoutHistory.length, discardSession]);

  const copyLogs = () => {
    const logText = bleRawLogs.join('\n');
    navigator.clipboard.writeText(logText).then(() => {
      setCopyStatus('copied');
      setTimeout(() => setCopyStatus('idle'), 2000);
    });
  };

  const handleStopRecording = async () => {
    const accepted = await confirm({ message: t('Stop this workout session?'), tone: 'danger' });
    if (accepted) toggleRecording();
  };

  const latestHistoryPoint = workoutHistory[workoutHistory.length - 1];
  // Single calorie source: the shared fractional accumulator stored on the
  // latest history point. The sensor delta only serves as a fallback before
  // the first point of a session exists.
  const currentSessionCalories = latestHistoryPoint?.calories ?? sensorCaloriesDelta(bleData.calories, startCalories);

  const currentData: TelemetrySnapshot = {
    hr: bleData.heartRate || 0,
    cadence: bleData.cadence || 0,
    power: bleData.power || 0,
    speed: bleData.speed || 0,
    distance: isRecording ? Math.max(0, (bleData.distance || 0) - startDistance) : (bleData.distance || 0),
    resistance: bleData.resistance || 0,
    calories: Math.round(currentSessionCalories)
  };

  const getHrZone = (hr: number) => {
    const idx = getActiveHrZoneIndex(hr, userProfile.maxHr);
    if (idx < 0) return { label: 'IDLE', color: 'text-hw-muted', bg: 'bg-hw-muted/10' };
    const ZONE_LABELS = ['WARM UP', 'FAT BURN', 'AEROBIC', 'ANAEROBIC', 'PEAK'];
    const zone = HR_ZONES[idx];
    return { label: ZONE_LABELS[idx], color: zone.color, bg: zone.bg };
  };

  const hrZone = getHrZone(currentData.hr);

  const selectRunMode = (mode: RunMode) => {
    saveRunMode(mode);
  };

  const handleSelectLocal = () => {
    selectRunMode('local');
    if (authSession) void signOut();
  };
  const handleSelectCloud = () => selectRunMode('cloud');
  const handleBackToModeChoice = () => {
    clearRunMode();
  };
  const handleChangeMode = () => {
    setShowSettings(false);
    clearRunMode();
  };
  const handleSignIn = () => {
    selectRunMode('cloud');
    if (authSession) void signOut();
  };

  /**
   * Menghapus data lokal (profil, riwayat latihan, riwayat tubuh) dari browser
   * ini lalu memuat ulang profil agar data cloud tetap tersedia bila pengguna
   * sedang masuk ke Supabase.
   */
  const handleDeleteLocalData = async () => {
    await clearLocalAppData();
    resetLocalWorkoutState();
    resetLocalProfile();
    if (cloudActive) {
      void loadHistoryFromSupabase();
    }
    retryProfile();
  };

  /**
   * Menerapkan hasil tes FTP ke profil. Penerapan selalu eksplisit: hasil tes
   * tidak pernah menimpa angka yang sedang dipakai tanpa persetujuan pengguna.
   */
  const applyFtp = async (ftp: number) => {
    const nextProfile = { ...userProfile, ftp };
    try {
      const savedProfile = await saveProfile(nextProfile);
      setUserProfile(savedProfile);
    } catch (error) {
      const message = error instanceof ProfileClientError
        ? error.userMessage || error.message
        : t('Could not save your FTP. Try again.');
      throw new Error(message);
    }
  };

  // Saat hidrasi, snapshot server belum mengetahui pilihan di localStorage.
  if (storedRunMode === undefined) {
    return <div aria-hidden="true" className="min-h-screen bg-vp-bg" />;
  }

  if (runMode === null) {
    return (
      <StartModeScreen
        cloudConfigured={authConfigured}
        onSelectCloud={handleSelectCloud}
        onSelectLocal={handleSelectLocal}
      />
    );
  }

  if (runMode === 'cloud' && (!authConfigured || !cloudVerified)) {
    return (
      <SettingsModal
        profile={userProfile}
        profileStatus={profileStatus}
        initialTab="system"
        systemOnly
        profileError={profileError}
        onRetryProfile={retryProfile}
        onClose={handleBackToModeChoice}
        onSave={(profile) => setUserProfile(profile)}
        onDeleteLocalData={handleDeleteLocalData}
      />
    );
  }

  if (runMode === 'cloud' && authConfigured && cloudVerified && !authLoading && !authSession) {
    return <AuthScreen onContinueLocal={handleBackToModeChoice} />;
  }

  if (requiresSetup) {
    // Tanpa profil yang bisa dipakai, buka langsung formulir profil. Di mode
    // lokal ini adalah onboarding pertama; tidak ada gerbang Supabase.
    if (profileStatus === 'new') {
      return (
        <SettingsModal
          profile={userProfile}
          profileStatus={profileStatus}
          profileError={profileError}
          onRetryProfile={retryProfile}
          onClose={() => setShowSettings(false)}
          onSave={(profile) => setUserProfile(profile)}
          onDeleteLocalData={handleDeleteLocalData}
          onRequestSignIn={runMode === 'cloud' && authConfigured && cloudVerified ? handleSignIn : undefined}
          runMode={runMode}
          onChangeMode={handleChangeMode}
        />
      );
    }

    return (
      <>
        <SetupLanding
          onInitialize={() => setShowSettings(true)}
          connectionError={profileError}
          onRetryConnection={retryProfile}
          orphanProfileAvailable={orphanProfileAvailable}
          onClaimOrphanProfile={claimOrphanProfile}
          onBackToSignIn={runMode === 'cloud' && authConfigured && cloudVerified ? handleSignIn : undefined}
        />
        <AnimatePresence>
          {showSettings && (
            <SettingsModal
              profile={userProfile}
              profileStatus={profileStatus}
              initialTab="profile"
              profileError={profileError}
              onRetryProfile={retryProfile}
              onClose={() => setShowSettings(false)}
              onSave={(profile) => setUserProfile(profile)}
              onDeleteLocalData={handleDeleteLocalData}
              onRequestSignIn={runMode === 'cloud' && authConfigured && cloudVerified ? handleSignIn : undefined}
              runMode={runMode}
              onChangeMode={handleChangeMode}
            />
          )}
        </AnimatePresence>
      </>
    );
  }

  return (
    <div className={`h-dvh overflow-hidden bg-vp-bg ${shellPadding}`}>
      <div className={`mx-auto flex h-full w-full ${contentWidth} flex-col overflow-hidden transition-all duration-500 ease-out`}>
      <AnimatePresence mode="wait">
        {showChrome && (
          <motion.div
            key="header"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
          >
            <DashboardHeader
              showHistory={showHistory}
              setShowHistory={setShowHistory}
              showDebug={showDebug}
              setShowDebug={setShowDebug}
              setShowSettings={setShowSettings}
              cloudStatus={runMode === 'cloud' ? cloudStatus : null}
              showSignIn={authRequired && !authSession && !authLoading}
              onSignIn={handleSignIn}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showDebug && (
          <TelemetryLog
            rawLogs={bleRawLogs}
            copyLogs={copyLogs}
            copyStatus={copyStatus}
            riderProfile={{
              ftp: userProfile.ftp,
              maxHr: userProfile.maxHr,
              restingHr: userProfile.restingHr,
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showHistory && (
          <WorkoutHistory
            sessions={sessionHistory}
            onClose={() => setShowHistory(false)}
            maxHr={userProfile.maxHr}
            ftp={userProfile.ftp}
            weight={userProfile.weight}
            bodyHistory={bodyHistory}
            onSyncSupabasePending={syncPendingSupabaseSessions}
            onLoadMoreSupabaseHistory={loadMoreHistoryFromSupabase}
            hasMoreSupabaseHistory={hasMoreSupabaseHistory}
            onImportTCX={importTCX}
            onDeleteSession={deleteSession}
            supabaseSyncError={supabaseSyncError}
            onDismissSupabaseError={clearSupabaseSyncError}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSettings && (
          <SettingsModal
            profile={userProfile}
            profileStatus={profileStatus}
            profileError={profileError}
            onRetryProfile={retryProfile}
            onClose={() => setShowSettings(false)}
            onSave={(profile) => setUserProfile(profile)}
            onDeleteLocalData={handleDeleteLocalData}
            onRequestSignIn={runMode === 'cloud' && authConfigured && cloudVerified ? handleSignIn : undefined}
            runMode={runMode}
            onChangeMode={handleChangeMode}
            onStartFtpTest={() => {
              // Tes berjalan di atas layar utama, jadi Settings ditutup dulu.
              setShowSettings(false);
              ftpTest.open();
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSummary && (
          <SessionSummaryModal
            stats={liveStats}
            duration={formatTime(elapsed)}
            calories={currentData.calories}
            distance={currentData.distance}
            maxHr={userProfile.maxHr}
            history={workoutHistory}
            sessionStartTime={sessionStartTime ?? 0}
            simulated={isSimulatedSession}
            onSave={async (rpe) => {
              if (isSavingSession) return; // Prevent double-submit while saving
              await saveSession(rpe);
              setShowSummary(false);
            }}
            onDiscard={() => {
              discardSession();
              setShowSummary(false);
            }}
            isSaving={isSavingSession}
            saveProgress={saveSessionProgress}
            savePhase={saveSessionPhase}
            cloudActive={cloudActive}
          />
        )}
      </AnimatePresence>

      <div className="flex-1 overflow-hidden no-scrollbar">
        <AnimatePresence mode="wait">
          {!isTelemetrySurface && (
            <motion.div
              key={isRideSurface ? 'ride-view' : 'ready-view'}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
              className={`h-full flex flex-col space-y-6 overflow-y-auto no-scrollbar pb-8 ${scrollSurfaceBleed}`}
            >
              <div className="flex-1 min-h-0">
                {isRideSurface ? (
                  <RecordingCockpit
                    currentData={currentData}
                    liveStats={liveStats}
                    userProfile={userProfile}
                    workout={{ history: workoutHistory, elapsed, formatTime }}
                    sessions={sessionHistory}
                    hrConnected={hrConnected}
                    bikeConnected={bikeConnected}
                    hrrStatus={hrr.status}
                    canStartHrr={
                      hrr.status === 'idle' &&
                      hrConnected &&
                      bikeConnected &&
                      currentData.hr > 0 &&
                      currentData.cadence <= 5 &&
                      currentData.power <= 10 &&
                      currentData.speed <= 1
                    }
                    onStartHrr={hrr.startHrrManual}
                    chartAvailable={chartAvailable}
                    onOpenChart={() => setViewMode('telemetry')}
                    onStopSession={() => { void handleStopRecording(); }}
                    onReconnectHr={connectHeartRate}
                    onReconnectBike={connectBike}
                    storageMode={cloudActive && !isSimulatedSession ? 'cloud' : 'local'}
                  />
                ) : (
                  <PreRideCockpit
                    currentData={currentData}
                    userProfile={userProfile}
                    sessions={sessionHistory}
                    hrConnected={hrConnected}
                    bikeConnected={bikeConnected}
                    bleError={bleError}
                    connectHeartRate={connectHeartRate}
                    connectBike={connectBike}
                    onStart={() => {
                      // HR strap is required to start: the bike HR fallback
                      // was removed, so a session without the strap records
                      // no heart rate at all.
                      if (hrConnected) toggleRecording();
                    }}
                    onDisconnect={disconnect}
                    onOpenSettings={() => setShowSettings(true)}
                    onStartFtpTest={ftpTest.open}
                    onOpenHrvCheck={hrvCheck.open}
                  />
                )}
              </div>
            </motion.div>
          )}

          {isTelemetrySurface && (
            <motion.div
              key="telemetry-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
              className="h-full"
            >
              <PerformanceChart
                data={workoutHistory}
                hrZone={hrZone}
                userFtp={userProfile.ftp}
                userMaxHr={userProfile.maxHr}
                height="100%"
                onExit={() => setViewMode('grid')}
              />
            </motion.div>
          )}

        </AnimatePresence>
      </div>

      {/* PerformanceChart is now inside the viewMode conditional block above */}

      <AnimatePresence>
        {showChrome && (
          <motion.div
            key="footer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <DashboardFooter />
          </motion.div>
        )}
      </AnimatePresence>

      <FtpTestModal
        status={ftpTest.status}
        warmupRemaining={ftpTest.warmupRemaining}
        effortRemaining={ftpTest.effortRemaining}
        effortElapsed={ftpTest.effortElapsed}
        avgPower={ftpTest.avgPower}
        currentPower={ftpTest.currentPower}
        currentHr={ftpTest.currentHr}
        bikeConnected={ftpTest.bikeConnected}
        deviceName={ftpTest.deviceName}
        currentFtp={userProfile.ftp}
        result={ftpTest.result}
        saveState={ftpTest.saveState}
        abortReason={ftpTest.abortReason}
        onStart={ftpTest.start}
        onSkipWarmup={ftpTest.skipWarmup}
        onCancel={ftpTest.cancel}
        onClose={ftpTest.close}
        onApply={applyFtp}
      />

      <HrvCheckModal
        status={hrvCheck.status}
        remaining={hrvCheck.remaining}
        result={hrvCheck.result}
        currentHr={hrvCheck.currentHr}
        liveRmssd={hrvCheck.liveRmssd}
        liveRrCount={hrvCheck.liveRrCount}
        reference={hrvCheck.reference}
        todaySample={hrvCheck.todaySample}
        demoMode={hrvCheck.demoMode}
        protocolBlockedMinutes={
          hrvCheck.protocol.blocked ? hrvCheck.protocol.minutesRemaining : 0
        }
        hrConnected={hrConnected}
        onStart={hrvCheck.start}
        onConnectHr={connectHeartRate}
        onClose={hrvCheck.close}
      />

      <HrrModal
        status={hrr.status}
        bufferTime={hrr.bufferTime}
        measureTime={hrr.measureTime}
        startHr={hrr.startHr}
        endHr={hrr.endHr}
        hrrScore={hrr.hrrScore}
        classification={hrr.classification}
        currentHr={currentData.hr}
        onClose={() => {
          if (hrr.status === 'complete') {
            hrr.resetHrr();
            if (isRecording) {
              toggleRecording(); // Stops recording and triggers SessionSummaryModal
            }
          } else {
            hrr.resetHrr();
          }
        }}
      />
      </div>
    </div>
  );
}
