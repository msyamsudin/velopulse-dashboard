import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';
import type { UserProfile } from '@/lib/profile';
import { ProfileClientError } from '@/lib/profile-client';
import { SettingsModal } from './SettingsModal';

const mocks = vi.hoisted(() => ({ saveProfile: vi.fn() }));

vi.mock('@/lib/profile-client', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/profile-client')>();
  return { ...actual, saveProfile: mocks.saveProfile };
});

const profile: UserProfile = {
  age: 40, maxHr: 178, maxHrSource: 'auto', ftp: 220, weight: 74, restingHr: 50,
};

beforeEach(() => {
  mocks.saveProfile.mockReset();
  try {
    window.localStorage.setItem('velopulse-locale', 'en');
  } catch {
    // storage unavailable — the provider falls back to the browser language
  }
});

const renderModal = (profileStatus: 'loading' | 'ready' | 'error' | 'new') => {
  const onSave = vi.fn();
  const onRetryProfile = vi.fn();
  const onClose = vi.fn();

  render(
    <I18nProvider>
      <FeedbackProvider>
        <SettingsModal
          profile={profile}
          profileStatus={profileStatus}
          profileError={{ userMessage: 'Database unreachable' }}
          onRetryProfile={onRetryProfile}
          onClose={onClose}
          onSave={onSave}
        />
      </FeedbackProvider>
    </I18nProvider>
  );

  return { onSave, onRetryProfile, onClose };
};

const clickSave = () => fireEvent.click(screen.getByRole('button', { name: /Save Profile/i }));

describe('SettingsModal profile load guard', () => {
  it('refuses to save a profile that failed to load', () => {
    const { onSave, onRetryProfile } = renderModal('error');

    expect(screen.getByText('Profile could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('Database unreachable')).toBeInTheDocument();

    const save = screen.getByRole('button', { name: /Save Profile/i });
    expect(save).toBeDisabled();

    clickSave();
    expect(onSave).not.toHaveBeenCalled();
    expect(mocks.saveProfile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryProfile).toHaveBeenCalledTimes(1);
  });

  it('keeps saving disabled while the profile is still loading', () => {
    renderModal('loading');

    expect(screen.getByText('Loading your profile...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Profile/i })).toBeDisabled();
    expect(mocks.saveProfile).not.toHaveBeenCalled();
  });

  it('allows saving a profile that is known', () => {
    renderModal('ready');

    expect(screen.queryByText('Profile could not be loaded')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Profile/i })).toBeEnabled();
  });

  it('allows the first save during onboarding', () => {
    renderModal('new');

    expect(screen.getByRole('button', { name: /Save Profile/i })).toBeEnabled();
  });
});

describe('SettingsModal profile save', () => {
  it('saves through the profile client and closes after success', async () => {
    vi.useFakeTimers();
    try {
      const saved = { ...profile, ftp: 230 };
      mocks.saveProfile.mockResolvedValue(saved);
      const { onSave, onClose } = renderModal('ready');

      clickSave();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mocks.saveProfile).toHaveBeenCalledWith(profile);
      expect(onSave).toHaveBeenCalledWith(saved);
      expect(onClose).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the user-facing error when saving fails', async () => {
    mocks.saveProfile.mockRejectedValue(
      new ProfileClientError('network error', 'NETWORK_ERROR', 'Jaringan tidak tersedia', true)
    );
    const { onSave, onClose } = renderModal('ready');

    clickSave();

    expect(await screen.findByText('Jaringan tidak tersedia')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
