import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { HrvCheckModal, type HrvCheckModalProps } from './HrvCheckModal';

const baseProps: HrvCheckModalProps = {
  status: 'intro',
  remaining: 60,
  result: null,
  currentHr: 0,
  liveRmssd: null,
  liveRrCount: 0,
  hrConnected: true,
  onStart: vi.fn(),
  onConnectHr: vi.fn(),
  onClose: vi.fn(),
};

const renderModal = (overrides: Partial<HrvCheckModalProps> = {}) => {
  const props = { ...baseProps, ...overrides };
  render(
    <I18nProvider>
      <HrvCheckModal {...props} />
    </I18nProvider>
  );
  return props;
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('HrvCheckModal', () => {
  it('explains the HR-only check and offers the strap connection when offline', () => {
    const { onConnectHr } = renderModal({ hrConnected: false });

    expect(screen.getByRole('dialog', { name: 'Check HRV' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check HRV' })).toBeInTheDocument();
    expect(screen.getByText('Heart rate strap only')).toBeInTheDocument();
    expect(screen.getByText('No stationary bike needed.')).toBeInTheDocument();
    expect(screen.getByText('No workout is recorded')).toBeInTheDocument();
    expect(screen.getByText('Connect your heart rate strap to start the HRV check.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start check' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Connect HR strap' }));
    expect(onConnectHr).toHaveBeenCalledTimes(1);
  });

  it('starts the check when the HR strap is connected', () => {
    const { onStart } = renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Start check' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('shows the countdown and live HRV inputs while measuring', () => {
    const { onClose } = renderModal({
      status: 'measuring',
      remaining: 42,
      currentHr: 64,
      liveRrCount: 35,
      liveRmssd: 48.6,
    });

    expect(screen.getByRole('heading', { name: 'Measuring HRV' })).toBeInTheDocument();
    expect(screen.getByText('0:42')).toBeInTheDocument();
    expect(screen.getByText('64')).toBeInTheDocument();
    expect(screen.getByText('35')).toBeInTheDocument();
    expect(screen.getByText('49')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the body-condition status, RMSSD, and reference for a valid check', () => {
    const { onStart, onClose } = renderModal({
      status: 'result',
      result: { valid: true, reason: null, rmssd: 20, reference: 50, readiness: 'strained' },
    });

    expect(screen.getByRole('heading', { name: 'Strained' })).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
    expect(screen.getByText('Reference')).toBeInTheDocument();
    expect(screen.getByText('50 ms')).toBeInTheDocument();
    expect(screen.getByText('HRV is below your reference. Your body needs recovery.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows RMSSD without a status when no reference exists yet', () => {
    renderModal({
      status: 'result',
      result: { valid: true, reason: null, rmssd: 44, reference: null, readiness: null },
    });

    expect(screen.getByRole('heading', { name: 'Baseline not ready' })).toBeInTheDocument();
    expect(screen.getByText('44')).toBeInTheDocument();
    expect(screen.queryByText('Reference')).not.toBeInTheDocument();
    expect(
      screen.getByText('RMSSD is recorded. Repeat the check a few times to build a personal reference.')
    ).toBeInTheDocument();
  });

  it('explains a missing RR stream and offers a retry', () => {
    const { onStart } = renderModal({
      status: 'result',
      result: { valid: false, reason: 'no-rr', rmssd: null, reference: null, readiness: null },
    });

    expect(screen.getByRole('heading', { name: 'HRV not measured' })).toBeInTheDocument();
    expect(screen.getByText(/did not send RR intervals/)).toBeInTheDocument();
    expect(screen.queryByText('Reference')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('explains insufficient HRV data', () => {
    renderModal({
      status: 'result',
      result: { valid: false, reason: 'insufficient', rmssd: null, reference: null, readiness: null },
    });

    expect(screen.getByText(/Not enough heartbeat intervals/)).toBeInTheDocument();
  });
});
