import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import type { HrvCheckEvaluation, HrvReferenceState } from '@/lib/hrv';
import { HrvCheckModal, type HrvCheckModalProps } from './HrvCheckModal';

const BUILDING_REFERENCE: HrvReferenceState = {
  status: 'building',
  reference: null,
  sampleCount: 0,
  requiredSamples: 3,
};

const BASE_RESULT: HrvCheckEvaluation = {
  valid: true,
  reason: null,
  rmssd: 20,
  reference: 50,
  readiness: 'strained',
  referenceStatus: 'ready',
  sampleCount: 3,
  requiredSamples: 3,
  receivedCount: 45,
  validIntervalCount: 45,
  artifactCount: 0,
  validDurationMs: 45_000,
};

const BASE_OUTCOME = {
  ...BASE_RESULT,
  recorded: true,
  samples: [{ date: '2026-08-16', rmssd: 20 }],
};

const baseProps: HrvCheckModalProps = {
  status: 'intro',
  remaining: 60,
  result: null,
  currentHr: 0,
  liveRmssd: null,
  liveRrCount: 0,
  reference: BUILDING_REFERENCE,
  todaySample: null,
  demoMode: false,
  protocolBlockedMinutes: 0,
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
    expect(screen.getByText('Reference samples: 0/3')).toBeInTheDocument();
    expect(screen.getByText('Connect your heart rate strap to start the HRV check.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start check' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Connect HR strap' }));
    expect(onConnectHr).toHaveBeenCalledTimes(1);
  });

  it('shows the personal reference status on the intro screen', () => {
    renderModal({
      reference: { status: 'ready', reference: 52.4, sampleCount: 3, requiredSamples: 3 },
    });
    expect(screen.getByText('Reference: 52 ms')).toBeInTheDocument();
  });

  it("warns that today's existing sample will be replaced", () => {
    renderModal({
      todaySample: { date: '2026-08-16', rmssd: 44.6 },
    });
    expect(
      screen.getByText("Today's sample: 45 ms. A valid check will replace it.")
    ).toBeInTheDocument();
  });

  it('marks demo mode as a preview that is not saved', () => {
    renderModal({ demoMode: true, todaySample: { date: '2026-08-16', rmssd: 44 } });
    expect(
      screen.getByText('Demo mode: simulated RR data is not saved to your reference.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/Today's sample/)).not.toBeInTheDocument();
  });

  it('shows when the reference is stale on the intro screen', () => {
    renderModal({
      reference: { status: 'stale', reference: null, sampleCount: 3, requiredSamples: 3 },
    });
    expect(
      screen.getByText('Your reference is stale. Take a fresh check to renew it.')
    ).toBeInTheDocument();
  });

  it('starts the check when the HR strap is connected', () => {
    const { onStart } = renderModal();

    expect(
      screen.getByText('Measure at a consistent time, ideally before training.')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start check' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('blocks the start action until the post-workout cooldown has passed', () => {
    const { onStart } = renderModal({ protocolBlockedMinutes: 30 });

    expect(
      screen.getByText('Wait 30 min after your last workout before checking HRV.')
    ).toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Start check' });
    expect(start).toBeDisabled();
    fireEvent.click(start);
    expect(onStart).not.toHaveBeenCalled();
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
      result: BASE_OUTCOME,
    });

    expect(screen.getByRole('heading', { name: 'Strained' })).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
    expect(screen.getByText('Reference')).toBeInTheDocument();
    expect(screen.getByText('50 ms')).toBeInTheDocument();
    expect(screen.getByText('HRV is below your reference. Your body needs recovery.')).toBeInTheDocument();
    expect(screen.getByText('Saved as a reference sample for future checks.')).toBeInTheDocument();
    expect(
      screen.getByText("Checking again today will replace today's sample.")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows RMSSD without a status when no reference exists yet', () => {
    renderModal({
      status: 'result',
      result: {
        ...BASE_OUTCOME,
        rmssd: 44,
        reference: null,
        readiness: null,
        referenceStatus: 'building',
        sampleCount: 2,
      },
    });

    expect(screen.getByRole('heading', { name: 'Baseline not ready' })).toBeInTheDocument();
    expect(screen.getByText('44')).toBeInTheDocument();
    expect(screen.queryByText('Reference')).not.toBeInTheDocument();
    expect(
      screen.getByText('RMSSD is recorded. Repeat the check a few times to build a personal reference.')
    ).toBeInTheDocument();
    expect(screen.getByText('Saved as a reference sample for future checks.')).toBeInTheDocument();
  });

  it('explains a stale reference while still saving the valid sample', () => {
    renderModal({
      status: 'result',
      result: {
        ...BASE_OUTCOME,
        rmssd: 44,
        reference: null,
        readiness: null,
        referenceStatus: 'stale',
      },
    });

    expect(screen.getByRole('heading', { name: 'Reference stale' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Your reference is stale. This result is saved as a fresh sample for your next check.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Saved as a reference sample for future checks.')).toBeInTheDocument();
  });

  it('explains a missing RR stream and offers a retry', () => {
    const { onStart } = renderModal({
      status: 'result',
      result: {
        ...BASE_OUTCOME,
        valid: false,
        recorded: false,
        samples: [],
        reason: 'no-rr',
        rmssd: null,
        reference: null,
        readiness: null,
        receivedCount: 0,
        validIntervalCount: 0,
        validDurationMs: 0,
      },
    });

    expect(screen.getByRole('heading', { name: 'HRV not measured' })).toBeInTheDocument();
    expect(screen.getByText(/did not send RR intervals/)).toBeInTheDocument();
    expect(screen.queryByText('Reference')).not.toBeInTheDocument();
    expect(screen.queryByText('Saved as a reference sample for future checks.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('explains insufficient HRV data', () => {
    renderModal({
      status: 'result',
      result: {
        ...BASE_OUTCOME,
        valid: false,
        recorded: false,
        samples: [],
        reason: 'insufficient',
        rmssd: null,
        reference: null,
        readiness: null,
      },
    });

    expect(screen.getByText(/Not enough heartbeat intervals/)).toBeInTheDocument();
  });

  it('explains noisy data', () => {
    renderModal({
      status: 'result',
      result: {
        ...BASE_OUTCOME,
        valid: false,
        recorded: false,
        samples: [],
        reason: 'too-noisy',
        rmssd: null,
        reference: null,
        readiness: null,
      },
    });

    expect(screen.getByText(/Too much signal noise/)).toBeInTheDocument();
  });

  it('explains an interrupted check', () => {
    renderModal({
      status: 'result',
      result: {
        ...BASE_OUTCOME,
        valid: false,
        recorded: false,
        samples: [],
        reason: 'interrupted',
        rmssd: null,
        reference: null,
        readiness: null,
      },
    });

    expect(screen.getByText(/disconnected during the check/)).toBeInTheDocument();
  });

  it('shows a demo result as a preview that is not saved', () => {
    renderModal({
      status: 'result',
      demoMode: true,
      result: { ...BASE_OUTCOME, recorded: false },
    });

    expect(
      screen.getByText('Demo mode: simulated RR data is not saved to your reference.')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Saved as a reference sample for future checks.')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Checking again today will replace today's sample.")
    ).not.toBeInTheDocument();
  });
});
