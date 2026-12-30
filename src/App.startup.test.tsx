import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { I18nProvider } from '@/i18n';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';
import { clearRunMode, readRunMode, saveRunMode } from '@/lib/app-mode';
import {
  isSupabaseConfigVerified,
  markSupabaseConfigVerified,
  readEnvSupabaseConfig,
  readRuntimeSupabaseConfig,
  SUPABASE_CONFIG_STORAGE_KEY,
  SUPABASE_VERIFIED_STORAGE_KEY,
} from '@/lib/config-helper';
import type { CloudStatus } from '@/hooks/useConnectionStatus';

const mocks = vi.hoisted(() => ({
  probeCloudStatus: vi.fn(),
  connectionEnabled: [] as boolean[],
  initializeAuth: vi.fn(),
  signOut: vi.fn(),
  profileStatus: 'new' as 'loading' | 'ready' | 'new' | 'error',
  headerProps: null as Record<string, unknown> | null,
}));

vi.mock('next/dynamic', async () => {
  const React = await import('react');
  const makeDynamic = (loader: () => Promise<unknown>) => {
    const LazyComponent = React.lazy(async () => {
      const loaded = await loader();
      const component = (
        typeof loaded === 'function'
          ? loaded
          : (loaded as { default?: unknown } | undefined)?.default
            ?? Object.values(loaded as Record<string, unknown>)[0]
      ) as React.ComponentType<Record<string, unknown>>;
      return { default: component };
    });
    return function DynamicComponent(props: Record<string, unknown>) {
      return React.createElement(
        React.Suspense,
        { fallback: null },
        React.createElement(LazyComponent, props)
      );
    };
  };
  return { default: makeDynamic };
});

vi.mock('./store/useAuthStore', () => {
  const state = {
    session: null,
    loading: false,
    error: null,
    notice: null,
    signOut: mocks.signOut,
    initialize: mocks.initializeAuth,
    signIn: vi.fn(),
    signUp: vi.fn(),
    clearError: vi.fn(),
  };
  const useAuthStore = Object.assign(
    (selector: (value: typeof state) => unknown) => selector(state),
    { getState: () => state }
  );
  return { useAuthStore };
});

vi.mock('./store/useWorkoutStore', () => {
  const state = {
    isRecording: false,
    elapsed: 0,
    history: [],
    sessionHistory: [],
    toggleRecording: vi.fn(),
    incrementElapsed: vi.fn(),
    addHistoryPoint: vi.fn(),
    saveSession: vi.fn().mockResolvedValue(undefined),
    isSavingSession: false,
    isSimulatedSession: false,
    saveSessionProgress: vi.fn(),
    saveSessionPhase: vi.fn(),
    syncPendingSupabaseSessions: vi.fn().mockResolvedValue(undefined),
    loadHistoryFromSupabase: vi.fn().mockResolvedValue(undefined),
    loadMoreHistoryFromSupabase: vi.fn().mockResolvedValue(undefined),
    hasMoreSupabaseHistory: false,
    importTCX: vi.fn(),
    deleteSession: vi.fn(),
    discardSession: vi.fn(),
    formatTime: vi.fn((seconds: number) => String(seconds)),
    startDistance: 0,
    startCalories: 0,
    sessionStartTime: 0,
    liveStats: { calories: 0, distance: 0, avgHr: 0, avgPower: 0, maxHr: 0 },
    supabaseSyncError: null,
    clearSupabaseSyncError: vi.fn(),
    resetLocalWorkoutState: vi.fn(),
  };
  const useWorkoutStore = Object.assign(
    (selector: (value: typeof state) => unknown) => selector(state),
    { getState: () => state }
  );
  return {
    useWorkoutStore,
    sensorCaloriesDelta: (current: number, start: number) => Math.max(0, current - start),
  };
});

vi.mock('./store/useBluetoothStore', () => {
  const state = {
    data: { heartRate: 0, cadence: 0, power: 0, speed: 0, distance: 0, resistance: 0, calories: 0 },
    rawLogs: [],
    hrConnected: false,
    bikeConnected: false,
    error: null,
    connectHeartRate: vi.fn(),
    connectBike: vi.fn(),
    disconnect: vi.fn(),
  };
  const useBluetoothStore = Object.assign(
    (selector: (value: typeof state) => unknown) => selector(state),
    { getState: () => state }
  );
  return { useBluetoothStore };
});

vi.mock('./hooks/useAppInitialization', () => ({
  useAppInitialization: () => ({
    userProfile: {
      age: 40,
      maxHr: 178,
      maxHrSource: 'auto',
      ftp: 220,
      weight: 74,
      restingHr: 50,
    },
    setUserProfile: vi.fn(),
    resetLocalProfile: vi.fn(),
    bodyHistory: [],
    profileStatus: mocks.profileStatus,
    profileError: null,
    orphanProfileAvailable: false,
    claimOrphanProfile: vi.fn(),
    retryProfile: vi.fn(),
  }),
}));

vi.mock('./hooks/useConnectionStatus', () => ({
  useConnectionStatus: (enabled = true) => {
    mocks.connectionEnabled.push(enabled);
    return { status: null };
  },
  probeCloudStatus: mocks.probeCloudStatus,
}));

vi.mock('./hooks/useAutoSync', () => ({
  useAutoSync: vi.fn(),
}));

vi.mock('./hooks/useHeartRateRecovery', () => ({
  useHeartRateRecovery: () => ({
    status: 'idle',
    bufferTime: 0,
    measureTime: 0,
    startHr: 0,
    endHr: 0,
    hrrScore: 0,
    classification: null,
    startHrrManual: vi.fn(),
    resetHrr: vi.fn(),
  }),
}));

vi.mock('./hooks/useFtpTest', () => ({
  useFtpTest: () => ({
    status: 'closed',
    warmupRemaining: 0,
    effortRemaining: 0,
    effortElapsed: 0,
    avgPower: 0,
    currentPower: 0,
    currentHr: 0,
    bikeConnected: false,
    deviceName: null,
    result: null,
    saveState: 'idle',
    abortReason: null,
    open: vi.fn(),
    start: vi.fn(),
    skipWarmup: vi.fn(),
    cancel: vi.fn(),
    close: vi.fn(),
  }),
}));

vi.mock('./hooks/useHrvCheck', () => ({
  useHrvCheck: () => ({
    status: 'closed',
    remaining: 60,
    result: null,
    currentHr: 0,
    liveRmssd: null,
    liveRrCount: 0,
    reference: { status: 'building', reference: null, sampleCount: 0, requiredSamples: 3 },
    todaySample: null,
    demoMode: false,
    protocol: { blocked: false, minutesRemaining: 0 },
    open: vi.fn(),
    start: vi.fn(),
    close: vi.fn(),
  }),
}));

vi.mock('./components/layout/DashboardHeader', () => ({
  DashboardHeader: (props: Record<string, unknown>) => {
    mocks.headerProps = props;
    return <header data-testid="dashboard-header" />;
  },
}));

vi.mock('./components/layout/DashboardFooter', () => ({
  DashboardFooter: () => null,
}));

vi.mock('./components/TelemetryLog', () => ({
  TelemetryLog: () => null,
}));

vi.mock('./components/dashboard/RecordingCockpit', () => ({
  RecordingCockpit: () => null,
}));

vi.mock('./components/dashboard/PreRideCockpit', () => ({
  PreRideCockpit: ({ onOpenSettings }: { onOpenSettings: () => void }) => (
    <button type="button" onClick={onOpenSettings}>Open settings</button>
  ),
}));

vi.mock('./components/dashboard/HrrModal', () => ({
  HrrModal: () => null,
}));

vi.mock('./components/dashboard/FtpTestModal', () => ({
  FtpTestModal: () => null,
}));

vi.mock('./components/dashboard/HrvCheckModal', () => ({
  HrvCheckModal: () => null,
}));

const ENV_KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

const setSupabaseEnv = () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
};

const renderApp = () =>
  render(
    <I18nProvider>
      <FeedbackProvider>
        <App />
      </FeedbackProvider>
    </I18nProvider>
  );

const unreachable: CloudStatus = {
  state: 'unreachable',
  detail: {
    code: 'NETWORK_ERROR',
    kind: 'network',
    message: 'Connection refused',
    userMessage: 'Connection refused by test',
    retryable: true,
  },
};

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  clearRunMode();
  window.localStorage.clear();
  window.localStorage.setItem('velopulse-locale', 'en');
  mocks.probeCloudStatus.mockReset();
  mocks.probeCloudStatus.mockResolvedValue({ state: 'ok' });
  mocks.connectionEnabled.length = 0;
  mocks.initializeAuth.mockReset();
  mocks.signOut.mockReset();
  mocks.signOut.mockResolvedValue(undefined);
  mocks.profileStatus = 'new';
  mocks.headerProps = null;
});

afterEach(() => {
  cleanup();
  clearRunMode();
  window.localStorage.clear();
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('App startup mode flow', () => {
  it('menahan login sampai tes koneksi manual berhasil', async () => {
    mocks.probeCloudStatus.mockResolvedValueOnce(unreachable);
    renderApp();

    expect(await screen.findByRole('heading', { name: 'Use VeloPulse in Cloud or Local mode' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use Cloud/i }));

    expect(await screen.findByRole('heading', { name: 'Connect Supabase' })).toBeInTheDocument();
    expect(readRunMode()).toBe('cloud');
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Supabase Project URL'), {
      target: { value: 'https://example.supabase.co' },
    });
    fireEvent.change(screen.getByLabelText('Supabase publishable key'), {
      target: { value: 'sb_publishable_test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & connect/i }));

    expect(await screen.findByText('Connection refused by test')).toBeInTheDocument();
    expect(window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(SUPABASE_VERIFIED_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Save & connect/i })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & connect/i }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    const saved = readRuntimeSupabaseConfig();
    expect(saved).toEqual({
      url: 'https://example.supabase.co',
      key: 'sb_publishable_test',
    });
    expect(isSupabaseConfigVerified(saved)).toBe(true);
    expect(mocks.initializeAuth).toHaveBeenCalled();
  });

  it('mewajibkan tes koneksi untuk konfigurasi .env sebelum login', async () => {
    setSupabaseEnv();
    renderApp();

    expect(await screen.findByRole('heading', { name: 'Use VeloPulse in Cloud or Local mode' })).toBeInTheDocument();
    expect(screen.getByText('Cloud configured')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use Cloud/i }));

    expect(await screen.findByRole('heading', { name: 'Connect Supabase' })).toBeInTheDocument();
    expect(screen.getByText('Using build environment configuration')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sign in to sync/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(mocks.probeCloudStatus).toHaveBeenCalledWith({
      url: 'https://env-project.supabase.co',
      key: 'sb_publishable_env',
    });
    expect(isSupabaseConfigVerified(readEnvSupabaseConfig())).toBe(true);
    expect(window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY)).toBeNull();
  });

  it('mengembalikan Continue without account ke pilihan mode lalu membuka Lokal tanpa Supabase', async () => {
    setSupabaseEnv();
    const envConfig = readEnvSupabaseConfig();
    expect(envConfig).not.toBeNull();
    markSupabaseConfigVerified(envConfig!);
    saveRunMode('cloud');
    renderApp();

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue without account/i }));

    expect(await screen.findByRole('heading', { name: 'Use VeloPulse in Cloud or Local mode' })).toBeInTheDocument();
    expect(readRunMode()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Use Local/i }));

    expect(await screen.findByRole('button', { name: /Save Profile/i })).toBeInTheDocument();
    expect(readRunMode()).toBe('local');
    expect(screen.queryByText('Cloud sync (Supabase)')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /System/i }));

    expect(await screen.findByText(/You are using Local mode/i)).toBeInTheDocument();
    expect(screen.queryByText('Cloud sync (Supabase)')).not.toBeInTheDocument();
    expect(screen.queryByText('Prepare your Supabase project')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Change mode/i })).toBeInTheDocument();
    expect(mocks.headerProps?.cloudStatus ?? null).toBeNull();
  });

  it('menuntun ganti mode dari Settings Lokal kembali ke pilihan mode lalu Cloud', async () => {
    setSupabaseEnv();
    mocks.profileStatus = 'ready';
    saveRunMode('local');
    renderApp();

    expect(await screen.findByRole('button', { name: 'Open settings' })).toBeInTheDocument();
    expect(mocks.headerProps?.cloudStatus).toBeNull();
    expect(mocks.headerProps?.showSignIn).toBe(false);
    expect(mocks.connectionEnabled.at(-1)).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    fireEvent.click(await screen.findByRole('radio', { name: /System/i }));

    expect(await screen.findByText(/You are using Local mode/i)).toBeInTheDocument();
    expect(screen.queryByText('Cloud sync (Supabase)')).not.toBeInTheDocument();
    expect(mocks.probeCloudStatus).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Change mode/i }));

    expect(await screen.findByRole('heading', { name: 'Use VeloPulse in Cloud or Local mode' })).toBeInTheDocument();
    expect(readRunMode()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Use Cloud/i }));

    expect(await screen.findByRole('heading', { name: 'Connect Supabase' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(isSupabaseConfigVerified(readEnvSupabaseConfig())).toBe(true);
  });

  it('tetap membuka login setelah render ulang bila konfigurasi cloud sudah terverifikasi', async () => {
    setSupabaseEnv();
    const envConfig = readEnvSupabaseConfig();
    expect(envConfig).not.toBeNull();
    markSupabaseConfigVerified(envConfig!);
    saveRunMode('cloud');

    const first = renderApp();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    first.unmount();
    mocks.connectionEnabled.length = 0;

    renderApp();

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Connect Supabase' })).not.toBeInTheDocument();
    expect(mocks.probeCloudStatus).not.toHaveBeenCalled();
  });

  it('tombol Back pada setup Cloud mengembalikan ke pilihan mode', async () => {
    setSupabaseEnv();
    renderApp();

    expect(await screen.findByRole('heading', { name: 'Use VeloPulse in Cloud or Local mode' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use Cloud/i }));

    expect(await screen.findByRole('heading', { name: 'Connect Supabase' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(await screen.findByRole('heading', { name: 'Use VeloPulse in Cloud or Local mode' })).toBeInTheDocument();
    expect(readRunMode()).toBeNull();
  });

  it('mode Lokal tersimpan langsung membuka profil tanpa probe cloud', async () => {
    setSupabaseEnv();
    saveRunMode('local');
    renderApp();

    expect(await screen.findByRole('button', { name: /Save Profile/i })).toBeInTheDocument();
    expect(readRunMode()).toBe('local');
    expect(mocks.probeCloudStatus).not.toHaveBeenCalled();
    expect(mocks.connectionEnabled.at(-1)).toBe(false);
    expect(mocks.headerProps).toBeNull();
  });
});
