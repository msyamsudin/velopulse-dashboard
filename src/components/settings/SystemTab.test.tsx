import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';
import { isSupabaseConfigVerified, readEnvSupabaseConfig, readRuntimeSupabaseConfig } from '@/lib/config-helper';
import { SystemTab } from './SystemTab';

const mocks = vi.hoisted(() => ({
  probeCloudStatus: vi.fn(),
}));

vi.mock('@/hooks/useConnectionStatus', async importOriginal => {
  const actual = await importOriginal<typeof import('@/hooks/useConnectionStatus')>();
  return { ...actual, probeCloudStatus: mocks.probeCloudStatus };
});

const ENV_KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

const renderSystemTab = (props: Parameters<typeof SystemTab>[0] = {}) =>
  render(
    <I18nProvider>
      <FeedbackProvider>
        <SystemTab {...props} />
      </FeedbackProvider>
    </I18nProvider>
  );

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  window.localStorage.clear();
  window.localStorage.setItem('velopulse-locale', 'en');
  mocks.probeCloudStatus.mockReset();
  mocks.probeCloudStatus.mockResolvedValue({ state: 'ok' });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  window.localStorage.clear();
});

describe('SystemTab runtime Supabase configuration', () => {
  it('starts in local mode and saves a valid project to this browser', async () => {
    renderSystemTab();

    expect(screen.getAllByText('Local mode').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Supabase Project URL'), {
      target: { value: 'https://my-project.supabase.co' },
    });
    fireEvent.change(screen.getByLabelText('Supabase publishable key'), {
      target: { value: 'sb_publishable_test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & connect/i }));

    expect(await screen.findByText('Connection OK. Your Supabase project is reachable.')).toBeInTheDocument();
    expect(window.localStorage.getItem('velopulse_supabase_config')).toContain('my-project.supabase.co');
    expect(screen.getByText('Cloud configured')).toBeInTheDocument();
  });

  it('validates the project URL before saving', async () => {
    renderSystemTab();

    fireEvent.change(screen.getByLabelText('Supabase Project URL'), {
      target: { value: 'my-project.supabase.co' },
    });
    fireEvent.change(screen.getByLabelText('Supabase publishable key'), {
      target: { value: 'sb_publishable_test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & connect/i }));

    expect(await screen.findByText(/Enter a valid HTTPS Supabase Project URL/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBeNull();
    expect(mocks.probeCloudStatus).not.toHaveBeenCalled();
  });

  it('tests the connection without saving the credentials', async () => {
    renderSystemTab();

    fireEvent.change(screen.getByLabelText('Supabase Project URL'), {
      target: { value: 'https://my-project.supabase.co' },
    });
    fireEvent.change(screen.getByLabelText('Supabase publishable key'), {
      target: { value: 'sb_publishable_test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    expect(await screen.findByText('Connection OK. Your Supabase project is reachable.')).toBeInTheDocument();
    expect(mocks.probeCloudStatus).toHaveBeenCalledWith({
      url: 'https://my-project.supabase.co',
      key: 'sb_publishable_test',
    });
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBeNull();
  });

  it('hides manual fields while using env and tests the active env when fields are empty', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    renderSystemTab();

    expect(screen.queryByLabelText('Supabase Project URL')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Supabase publishable key')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save & connect/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    expect(await screen.findByText('Connection OK. Your Supabase project is reachable.')).toBeInTheDocument();
    expect(mocks.probeCloudStatus).toHaveBeenCalledWith({
      url: 'https://env-project.supabase.co',
      key: 'sb_publishable_env',
    });
    expect(screen.queryByLabelText('Supabase Project URL')).not.toBeInTheDocument();
    expect(isSupabaseConfigVerified(readEnvSupabaseConfig())).toBe(true);
  });

  it('shows manual fields when the env connection test fails, then hides them again on success', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    mocks.probeCloudStatus.mockResolvedValueOnce({
      state: 'unreachable',
      detail: {
        code: 'INVALID_CREDENTIALS',
        kind: 'auth',
        message: 'Invalid API key',
        userMessage: 'The Supabase URL or publishable key is invalid. Check the Project URL in Settings > System.',
        retryable: true,
      },
    });
    renderSystemTab();

    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    expect(await screen.findByText(/publishable key is invalid/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Supabase Project URL')).toBeInTheDocument();
    expect(screen.getByLabelText('Supabase publishable key')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save & connect/i })).toBeInTheDocument();

    mocks.probeCloudStatus.mockResolvedValueOnce({ state: 'ok' });
    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    await waitFor(() => {
      expect(screen.queryByLabelText('Supabase Project URL')).not.toBeInTheDocument();
    });
    expect(mocks.probeCloudStatus).toHaveBeenLastCalledWith({
      url: 'https://env-project.supabase.co',
      key: 'sb_publishable_env',
    });
  });

  it('keeps manual options when the env chosen after disconnect fails its connection test', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    window.localStorage.setItem('velopulse_supabase_config', JSON.stringify({ disabled: true }));
    mocks.probeCloudStatus.mockResolvedValueOnce({
      state: 'unreachable',
      detail: {
        code: 'SUPABASE_PAUSED',
        kind: 'paused',
        message: 'Project is paused',
        userMessage: 'The Supabase database is paused. Resume it in the Supabase Dashboard, then retry.',
        retryable: true,
      },
    });
    renderSystemTab();

    expect(screen.getByLabelText('Supabase Project URL')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use \.env configuration/i }));

    expect(await screen.findByText(/database is paused/i)).toBeInTheDocument();
    expect(screen.queryByText('Using build environment configuration')).not.toBeInTheDocument();
    expect(screen.getByText('Disconnected in this browser')).toBeInTheDocument();
    expect(screen.getByLabelText('Supabase Project URL')).toBeInTheDocument();
    expect(screen.getByLabelText('Supabase publishable key')).toBeInTheDocument();
    expect(isSupabaseConfigVerified(readEnvSupabaseConfig())).toBe(false);
  });

  it('does not save a failed connection test during cloud setup', async () => {
    mocks.probeCloudStatus.mockResolvedValueOnce({
      state: 'unreachable',
      detail: {
        code: 'INVALID_CREDENTIALS',
        kind: 'auth',
        message: 'Invalid API key',
        userMessage: 'The Supabase URL or publishable key is invalid. Check the Project URL in Settings > System.',
        retryable: true,
      },
    });
    renderSystemTab({ cloudSetup: true });

    fireEvent.change(screen.getByLabelText('Supabase Project URL'), {
      target: { value: 'https://my-project.supabase.co' },
    });
    fireEvent.change(screen.getByLabelText('Supabase publishable key'), {
      target: { value: 'sb_publishable_test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & connect/i }));

    expect(await screen.findByText(/publishable key is invalid/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBeNull();
    expect(window.localStorage.getItem('velopulse_supabase_verified')).toBeNull();
  });

  it('saves and verifies manual credentials when cloud setup test connection succeeds', async () => {
    renderSystemTab({ cloudSetup: true });

    fireEvent.change(screen.getByLabelText('Supabase Project URL'), {
      target: { value: 'https://my-project.supabase.co' },
    });
    fireEvent.change(screen.getByLabelText('Supabase publishable key'), {
      target: { value: 'sb_publishable_test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    expect(await screen.findByText('Connection OK. Your Supabase project is reachable.')).toBeInTheDocument();
    const saved = readRuntimeSupabaseConfig();
    expect(saved).toEqual({
      url: 'https://my-project.supabase.co',
      key: 'sb_publishable_test',
    });
    expect(isSupabaseConfigVerified(saved)).toBe(true);
  });

  it('hides Supabase configuration in local mode and lets the user change mode', () => {
    const onChangeMode = vi.fn();
    renderSystemTab({ runMode: 'local', onChangeMode });

    expect(screen.queryByText('Cloud sync (Supabase)')).not.toBeInTheDocument();
    expect(screen.queryByText('Prepare your Supabase project')).not.toBeInTheDocument();
    expect(screen.getByText(/You are using Local mode/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Change mode/i }));
    expect(onChangeMode).toHaveBeenCalledTimes(1);
  });

  it('disconnects cloud sync while keeping local data', async () => {
    window.localStorage.setItem(
      'velopulse_supabase_config',
      JSON.stringify({ url: 'https://my-project.supabase.co', key: 'sb_publishable_test' })
    );
    window.localStorage.setItem('velopulse_profile', '{"age":30}');
    renderSystemTab();

    fireEvent.click(screen.getByRole('button', { name: /^Disconnect$/i }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(/ignored in this browser only/i);
    expect(window.localStorage.getItem('velopulse_supabase_config')).not.toBe('{"disabled":true}');
    fireEvent.click(screen.getByRole('button', { name: /^Confirm$/i }));

    await waitFor(() => {
      expect(screen.getByText('Disconnected. The app is now in local mode.')).toBeInTheDocument();
    });
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBe('{"disabled":true}');
    expect(window.localStorage.getItem('velopulse_profile')).toBe('{"age":30}');
  });

  it('lets the user use the build env again after disconnecting', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    window.localStorage.setItem('velopulse_supabase_config', JSON.stringify({ disabled: true }));
    renderSystemTab();

    expect(screen.getByText('Disconnected in this browser')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use \.env configuration/i }));

    await waitFor(() => {
      expect(screen.getByText('Cloud configured')).toBeInTheDocument();
    });
    expect(screen.getByText('Using build environment configuration')).toBeInTheDocument();
    expect(screen.getByText('Connection OK. Your Supabase project is reachable.')).toBeInTheDocument();
    expect(mocks.probeCloudStatus).toHaveBeenCalledWith({
      url: 'https://env-project.supabase.co',
      key: 'sb_publishable_env',
    });
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBeNull();
    expect(screen.queryByLabelText('Supabase Project URL')).not.toBeInTheDocument();
  });

  it('offers the build env while runtime configuration is active', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    window.localStorage.setItem(
      'velopulse_supabase_config',
      JSON.stringify({ url: 'https://runtime-project.supabase.co', key: 'sb_publishable_runtime' })
    );
    renderSystemTab();

    expect(screen.getByText('Using configuration saved in this browser')).toBeInTheDocument();
    expect(screen.getByLabelText('Supabase Project URL')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use \.env configuration/i }));

    await waitFor(() => {
      expect(screen.getByText('Using build environment configuration')).toBeInTheDocument();
    });
    expect(mocks.probeCloudStatus).toHaveBeenCalledWith({
      url: 'https://env-project.supabase.co',
      key: 'sb_publishable_env',
    });
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBeNull();
    expect(screen.queryByLabelText('Supabase Project URL')).not.toBeInTheDocument();
  });

  it('explains which env fields are missing when the env is incomplete', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    window.localStorage.setItem('velopulse_supabase_config', JSON.stringify({ disabled: true }));
    renderSystemTab();

    expect(screen.getByText(/\.env configuration is incomplete/i)).toBeInTheDocument();
    expect(screen.getByText(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Use \.env configuration/i })).not.toBeInTheDocument();
  });

  it('hides the env option when the build has no env configuration', () => {
    window.localStorage.setItem('velopulse_supabase_config', JSON.stringify({ disabled: true }));
    renderSystemTab();

    expect(screen.getByText('Disconnected in this browser')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Use \.env configuration/i })).not.toBeInTheDocument();
  });

  it('asks for confirmation and calls the delete handler', async () => {
    const onDeleteLocalData = vi.fn().mockResolvedValue(undefined);
    renderSystemTab({ onDeleteLocalData });

    fireEvent.click(screen.getByRole('button', { name: /Delete local data/i }));

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(onDeleteLocalData).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Confirm$/i }));

    await waitFor(() => {
      expect(onDeleteLocalData).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Local data deleted.')).toBeInTheDocument();
  });
});
