'use client';

import { Activity, Heart, Play, Timer, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import {
  HRV_READINESS_LABEL_KEYS,
  type HrvCheckReason,
  type HrvReferenceState,
  type ReadinessLevel,
} from '@/lib/hrv';
import type { HrvCheckOutcome, HrvSample } from '@/lib/hrv-baseline';
import type { HrvCheckStatus } from '@/hooks/useHrvCheck';

export interface HrvCheckModalProps {
  status: HrvCheckStatus;
  remaining: number;
  result: HrvCheckOutcome | null;
  currentHr: number;
  liveRmssd: number | null;
  liveRrCount: number;
  reference: HrvReferenceState;
  todaySample: HrvSample | null;
  demoMode: boolean;
  protocolBlockedMinutes: number;
  hrConnected: boolean;
  onStart: () => void;
  onConnectHr: () => void;
  onClose: () => void;
}

const READINESS_TEXT_TONE: Record<ReadinessLevel, string> = {
  strained: 'text-vp-danger',
  balanced: 'text-vp-warning',
  recovered: 'text-vp-accent',
};

const READINESS_DESCRIPTION_KEYS: Record<ReadinessLevel, string> = {
  strained: 'HRV is below your reference. Your body needs recovery.',
  balanced: 'HRV is close to your reference. Your body condition is stable.',
  recovered: 'HRV is above your reference. Your body looks recovered.',
};

const FAILURE_DESCRIPTION_KEYS: Record<HrvCheckReason, string> = {
  'no-rr': 'Your heart-rate strap did not send RR intervals. Use a strap that supports RR intervals.',
  insufficient: 'Not enough heartbeat intervals were collected. Keep the strap on and try again.',
  'too-noisy': 'Too much signal noise was detected. Sit still, check the strap contact, and try again.',
  interrupted: 'The heart-rate strap disconnected during the check. Reconnect it and try again.',
};

const formatSeconds = (totalSeconds: number) => {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

const PRIMARY_BUTTON_CLASS =
  'vp-focus-ring inline-flex min-h-12 flex-1 items-center justify-center gap-2 border border-vp-text bg-vp-text px-5 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-vp-bg transition-colors hover:bg-white disabled:cursor-not-allowed disabled:border-vp-border disabled:bg-vp-surface-high disabled:text-vp-dim';
const SECONDARY_BUTTON_CLASS =
  'vp-focus-ring inline-flex min-h-12 items-center justify-center border border-vp-border-strong px-5 py-3 font-mono text-[11px] uppercase tracking-[0.14em] text-vp-muted transition-colors hover:border-vp-text hover:text-vp-text';

/**
 * Modal cek HRV bergaya kertas gelap pra-latihan: datar, tanpa gradasi.
 * Alurnya hanya instruksi, timer, dan hasil; tidak ada penyimpanan sesi.
 */
export const HrvCheckModal = ({
  status,
  remaining,
  result,
  currentHr,
  liveRmssd,
  liveRrCount,
  reference,
  todaySample,
  demoMode,
  protocolBlockedMinutes,
  hrConnected,
  onStart,
  onConnectHr,
  onClose,
}: HrvCheckModalProps) => {
  const { t } = useI18n();

  if (status === 'closed') return null;

  const valid = result?.valid ?? false;
  const readiness = result?.readiness ?? null;
  const referenceLabel = reference.status === 'building'
    ? t('Reference samples: {count}/{required}', {
        count: reference.sampleCount,
        required: reference.requiredSamples,
      })
    : reference.status === 'stale'
      ? t('Your reference is stale. Take a fresh check to renew it.')
      : t('Reference: {value} ms', { value: Math.round(reference.reference ?? 0) });
  const heading = !result
    ? ''
    : !valid
      ? t('HRV not measured')
      : readiness
        ? t(HRV_READINESS_LABEL_KEYS[readiness])
        : result.referenceStatus === 'stale'
          ? t('Reference stale')
          : t('Baseline not ready');
  const description = !result
    ? ''
    : !valid
      ? result.reason
        ? t(FAILURE_DESCRIPTION_KEYS[result.reason])
        : t('Not enough heartbeat intervals were collected. Keep the strap on and try again.')
      : readiness
        ? t(READINESS_DESCRIPTION_KEYS[readiness])
        : result.referenceStatus === 'stale'
          ? t('Your reference is stale. This result is saved as a fresh sample for your next check.')
          : t('RMSSD is recorded. Repeat the check a few times to build a personal reference.');

  const connectButton = (
    <button type="button" onClick={onConnectHr} className={PRIMARY_BUTTON_CLASS}>
      <Heart size={14} />
      {t('Connect HR strap')}
    </button>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Check HRV')}
      className="fixed inset-0 z-150 flex items-center justify-center bg-vp-bg/85 p-4 backdrop-blur-md"
    >
      <div className="relative w-full max-w-md border border-vp-border-strong bg-[#050506] p-6 text-vp-text shadow-2xl md:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-vp-muted">
            <Activity size={12} />
            {t('HRV')}
          </div>
          {status !== 'measuring' && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close dialog')}
              className="vp-focus-ring -mr-1 -mt-1 p-1 text-vp-muted transition-colors hover:text-vp-text"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {status === 'intro' && (
          <div className="mt-4">
            <h2 className="text-[28px] font-semibold leading-tight tracking-[-0.04em] text-vp-text">
              {t('Check HRV')}
            </h2>
            <p className="mt-2 text-sm leading-6 text-vp-muted">
              {t('Check your body condition from heart-rate variability.')}
            </p>
            <p className="mt-1 text-xs leading-5 text-vp-dim">
              {t('Measure at a consistent time, ideally before training.')}
            </p>

            <dl className="mt-5 border-y border-vp-border">
              <div className="flex items-baseline gap-4 border-b border-vp-border py-3">
                <dt className="flex w-20 shrink-0 items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
                  <Timer size={11} />
                  {t('Duration')}
                </dt>
                <dd className="min-w-0 text-sm text-vp-text">
                  <span className="font-mono font-bold">1:00</span>
                  <span className="ml-2 text-vp-muted">{t('Sit still and breathe normally.')}</span>
                </dd>
              </div>
              <div className="flex items-baseline gap-4 border-b border-vp-border py-3">
                <dt className="flex w-20 shrink-0 items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
                  <Heart size={11} />
                  {t('Device')}
                </dt>
                <dd className="min-w-0 text-sm text-vp-text">
                  {t('Heart rate strap only')}
                  <span className="mt-0.5 block text-xs text-vp-muted">
                    {t('No stationary bike needed.')}
                  </span>
                </dd>
              </div>
              <div className="flex items-baseline gap-4 border-b border-vp-border py-3">
                <dt className="flex w-20 shrink-0 items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
                  <Activity size={11} />
                  {t('Workout')}
                </dt>
                <dd className="min-w-0 text-sm text-vp-text">{t('No workout is recorded')}</dd>
              </div>
              <div className="flex items-baseline gap-4 py-3">
                <dt className="flex w-20 shrink-0 items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
                  <Activity size={11} />
                  {t('Reference')}
                </dt>
                <dd className="min-w-0 text-sm text-vp-text">{referenceLabel}</dd>
              </div>
            </dl>

            {todaySample && !demoMode && (
              <p className="mt-3 text-xs leading-5 text-vp-muted">
                {t("Today's sample: {value} ms. A valid check will replace it.", {
                  value: Math.round(todaySample.rmssd),
                })}
              </p>
            )}

            {demoMode && (
              <div className="mt-4 flex items-start gap-2 border border-vp-warning/30 bg-vp-warning/5 px-3 py-2.5 text-xs leading-5 text-vp-warning">
                <Activity size={14} className="mt-0.5 shrink-0" />
                {t('Demo mode: simulated RR data is not saved to your reference.')}
              </div>
            )}

            {protocolBlockedMinutes > 0 && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 border border-vp-warning/30 bg-vp-warning/5 px-3 py-2.5 text-xs leading-5 text-vp-warning"
              >
                <Timer size={14} className="mt-0.5 shrink-0" />
                {t('Wait {minutes} min after your last workout before checking HRV.', {
                  minutes: protocolBlockedMinutes,
                })}
              </div>
            )}

            {!hrConnected && (
              <div className="mt-4 flex items-start gap-2 border border-vp-warning/30 bg-vp-warning/5 px-3 py-2.5 text-xs leading-5 text-vp-warning">
                <Heart size={14} className="mt-0.5 shrink-0" />
                {t('Connect your heart rate strap to start the HRV check.')}
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              {hrConnected ? (
                <button
                  type="button"
                  onClick={onStart}
                  disabled={protocolBlockedMinutes > 0}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  <Play size={14} fill="currentColor" />
                  {t('Start check')}
                </button>
              ) : (
                connectButton
              )}
              <button type="button" onClick={onClose} className={SECONDARY_BUTTON_CLASS}>
                {t('Cancel')}
              </button>
            </div>
          </div>
        )}

        {status === 'measuring' && (
          <div className="mt-4 text-center">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-vp-text">
              {t('Measuring HRV')}
            </h2>
            <div className="mt-5 font-mono text-6xl font-bold leading-none tracking-[-0.04em] tabular-nums text-vp-text">
              {formatSeconds(remaining)}
            </div>
            <div className="mt-2 font-mono text-[9px] uppercase tracking-[0.16em] text-vp-muted">
              {t('Remaining')}
            </div>
            <p className="mt-4 text-xs leading-5 text-vp-muted">
              {t('Keep still and breathe normally.')}
            </p>

            <div className="mt-5 grid grid-cols-3 border border-vp-border">
              <div className="border-r border-vp-border p-3">
                <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-vp-muted">
                  {t('Heart Rate')}
                </div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-vp-hr">
                  {currentHr || '--'}
                  <span className="ml-1 text-[9px] font-medium text-vp-muted">BPM</span>
                </div>
              </div>
              <div className="border-r border-vp-border p-3">
                <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-vp-muted">
                  {t('RR intervals')}
                </div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-vp-text">
                  {liveRrCount}
                </div>
              </div>
              <div className="p-3">
                <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-vp-muted">
                  RMSSD
                </div>
                <div className="mt-1 font-mono text-xl font-bold tabular-nums text-vp-accent">
                  {liveRmssd !== null ? Math.round(liveRmssd) : '--'}
                  <span className="ml-1 text-[9px] font-medium text-vp-muted">ms</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className={`${SECONDARY_BUTTON_CLASS} mt-5 w-full`}
            >
              {t('Cancel')}
            </button>
          </div>
        )}

        {status === 'result' && result && (
          <div className="mt-4">
            <h2
              className={`mt-1 text-3xl font-semibold leading-tight tracking-[-0.03em] ${
                readiness ? READINESS_TEXT_TONE[readiness] : 'text-vp-text'
              }`}
            >
              {heading}
            </h2>

            {valid && result.rmssd !== null && (
              <div className="mt-4 flex items-end justify-between gap-4 border border-vp-border-strong px-4 py-4">
                <div>
                  <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
                    RMSSD
                  </div>
                  <div className="mt-1 font-mono text-5xl font-bold leading-none tabular-nums text-vp-text">
                    {result.rmssd}
                    <span className="ml-1.5 text-sm font-medium text-vp-muted">ms</span>
                  </div>
                </div>
                {result.reference !== null && (
                  <div className="text-right">
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
                      {t('Reference')}
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums text-vp-muted">
                      {result.reference} ms
                    </div>
                  </div>
                )}
              </div>
            )}

            <p className="mt-4 text-sm leading-6 text-vp-muted">{description}</p>

            {valid && result.recorded && (
              <p className="mt-3 text-xs leading-5 text-vp-dim">
                {t('Saved as a reference sample for future checks.')}
              </p>
            )}

            {valid && result.recorded && (
              <p className="mt-1 text-xs leading-5 text-vp-dim">
                {t("Checking again today will replace today's sample.")}
              </p>
            )}

            {demoMode && (
              <p className="mt-3 text-xs leading-5 text-vp-warning">
                {t('Demo mode: simulated RR data is not saved to your reference.')}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              {hrConnected ? (
                <button
                  type="button"
                  onClick={onStart}
                  disabled={protocolBlockedMinutes > 0}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  {valid ? t('Check again') : t('Try again')}
                </button>
              ) : (
                connectButton
              )}
              <button type="button" onClick={onClose} className={SECONDARY_BUTTON_CLASS}>
                {t('Close')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
