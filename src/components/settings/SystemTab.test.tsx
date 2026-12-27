import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { SystemTab } from './SystemTab';

const mocks = vi.hoisted(() => ({
  probeCloudStatus: vi.fn(),
}));

vi.mock('@/hooks/useConnectionStatus', async importOriginal => {
  const actual = await importOriginal<typeof import('@/hooks/useConnectionStatus')>();
  return { ...actual, probeCloudStatus: mocks.probeCloudStatus };
});

const renderSystemTab = (props: Parameters<typeof SystemTab>[0] = {}) =>
  render(
    <I18nProvider>
      <SystemTab {...props} />
    </I18nProvider>
  );

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('velopulse-locale', 'en');
  mocks.probeCloudStatus.mockReset();
  mocks.probeCloudStatus.mockResolvedValue({ state: 'ok' });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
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

  it('disconnects cloud sync while keeping local data', async () => {
    window.localStorage.setItem(
      'velopulse_supabase_config',
      JSON.stringify({ url: 'https://my-project.supabase.co', key: 'sb_publishable_test' })
    );
    window.localStorage.setItem('velopulse_profile', '{"age":30}');
    renderSystemTab();

    fireEvent.click(screen.getByRole('button', { name: /^Disconnect$/i }));

    await waitFor(() => {
      expect(screen.getByText('Disconnected. The app is now in local mode.')).toBeInTheDocument();
    });
    expect(window.localStorage.getItem('velopulse_supabase_config')).toBe('{"disabled":true}');
    expect(window.localStorage.getItem('velopulse_profile')).toBe('{"age":30}');
  });

  it('asks for confirmation and calls the delete handler', async () => {
    const onDeleteLocalData = vi.fn().mockResolvedValue(undefined);
    renderSystemTab({ onDeleteLocalData });

    fireEvent.click(screen.getByRole('button', { name: /Delete local data/i }));

    await waitFor(() => {
      expect(onDeleteLocalData).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Local data deleted.')).toBeInTheDocument();
  });
});
