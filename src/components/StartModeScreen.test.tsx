import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { StartModeScreen } from './StartModeScreen';

beforeEach(() => {
  window.localStorage.setItem('velopulse-locale', 'en');
});

const renderScreen = (cloudConfigured = false) => {
  const onSelectCloud = vi.fn();
  const onSelectLocal = vi.fn();
  render(
    <I18nProvider>
      <StartModeScreen
        cloudConfigured={cloudConfigured}
        onSelectCloud={onSelectCloud}
        onSelectLocal={onSelectLocal}
      />
    </I18nProvider>
  );
  return { onSelectCloud, onSelectLocal };
};

describe('StartModeScreen', () => {
  it('offers Cloud and Local as the two main choices', () => {
    renderScreen(false);

    expect(screen.getByText('Use VeloPulse in Cloud or Local mode')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cloud/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Local/ })).toBeInTheDocument();
    expect(screen.getByText('Not configured')).toBeInTheDocument();
  });

  it('lets the user start in local mode immediately', () => {
    const { onSelectLocal, onSelectCloud } = renderScreen(false);

    fireEvent.click(screen.getByRole('button', { name: /Local/ }));

    expect(onSelectLocal).toHaveBeenCalledTimes(1);
    expect(onSelectCloud).not.toHaveBeenCalled();
  });

  it('shows when Supabase is already configured and starts the cloud flow', () => {
    const { onSelectCloud } = renderScreen(true);

    expect(screen.getByText('Cloud configured')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cloud/ }));

    expect(onSelectCloud).toHaveBeenCalledTimes(1);
  });
});
