import {
  Activity,
  Bike,
  Check,
  Heart,
  Play,
  SlidersHorizontal,
  Zap
} from 'lucide-react';
import { type ReactNode, useMemo } from 'react';
import { InlineNotice, StatusPill } from '../ui';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { ResistancePlanPanel } from './ResistancePlanPanel';
import { useI18n } from '@/i18n';
import type { RiderProfile, TelemetrySnapshot } from '@/lib/cockpit-types';
import { HRV_READINESS_LABEL_KEYS } from '@/lib/hrv';
import { daysSinceLastWorkout } from '@/lib/last-workout';
import { getProfileGate } from '@/lib/profile-gate';
import { useBluetoothStore } from '@/store/useBluetoothStore';
import type { WorkoutSession } from '@/store/useWorkoutStore';

const HRV_READINESS_TONES: Record<string, 'danger' | 'warning' | 'ready'> = {
  strained: 'danger',
  balanced: 'warning',
  recovered: 'ready',
};

const STATE_TONE_CLASS = {
  muted: 'text-vp-muted',
  accent: 'text-vp-accent',
  warning: 'text-vp-warning',
} as const;

interface PreRideCockpitProps {
  currentData: TelemetrySnapshot;
  userProfile: RiderProfile;
  /** Riwayat sesi tersimpan, dipakai untuk menghitung jeda sejak latihan terakhir. */
  sessions: WorkoutSession[];
  hrConnected: boolean;
  bikeConnected: boolean;
  bleError: string | null;
  connectHeartRate: () => void;
  connectBike: () => void;
  onStart: () => void;
  onDisconnect: () => void;
  onOpenSettings: () => void;
  onStartFtpTest: () => void;
  onOpenHrvCheck: () => void;
}

interface PreRideRowProps {
  label: string;
  detail: string;
  icon: ReactNode;
  connected: boolean;
  stateLabel: string;
  stateTone?: keyof typeof STATE_TONE_CLASS;
  onClick: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}

const PreRideRow = ({
  label,
  detail,
  icon,
  connected,
  stateLabel,
  stateTone = 'muted',
  onClick,
  disabled = false,
  ariaLabel,
}: PreRideRowProps) => {
  const content = (
    <>
      <span
        className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
          connected
            ? 'bg-vp-accent text-vp-bg'
            : 'border border-vp-border-strong text-vp-muted'
        }`}
      >
        {connected ? <Check size={14} strokeWidth={3} /> : icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl font-semibold leading-tight tracking-[-0.025em] text-vp-text md:text-[22px]">
          {label}
        </span>
        <span className="mt-1 block truncate font-mono text-[10px] uppercase tracking-[0.1em] text-vp-muted">
          {detail}
        </span>
      </span>
      <span className={`shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] ${STATE_TONE_CLASS[stateTone]}`}>
        {stateLabel}
      </span>
    </>
  );

  const rowClass = 'flex w-full items-center gap-4 border-b border-vp-border py-5 pr-5 text-left last:border-b-0 md:pr-6';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`vp-focus-ring transition-colors ${rowClass} ${
        disabled ? 'cursor-default' : 'cursor-pointer hover:border-vp-border-strong'
      }`}
    >
      {content}
    </button>
  );
};

interface LiveMetricProps {
  label: string;
  value: string | number;
  unit: string;
  icon: ReactNode;
  tone: string;
  waiting: boolean;
}

const LiveMetric = ({ label, value, unit, icon, tone, waiting }: LiveMetricProps) => (
  <div className={`min-w-0 ${waiting ? 'opacity-60' : ''}`}>
    <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-vp-muted">
      <span className={tone}>{icon}</span>
      {label}
    </div>
    <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${tone}`}>
      {value}
      <span className="ml-1.5 text-[10px] font-medium text-vp-muted">{unit}</span>
    </div>
  </div>
);

export const PreRideCockpit = ({
  currentData,
  userProfile,
  sessions,
  hrConnected,
  bikeConnected,
  bleError,
  connectHeartRate,
  connectBike,
  onStart,
  onDisconnect,
  onOpenSettings,
  onStartFtpTest,
  onOpenHrvCheck
}: PreRideCockpitProps) => {
  const { t } = useI18n();
  const { confirm } = useFeedback();
  const hrvReadiness = useBluetoothStore((s) => s.hrvReadiness);
  const sensorCount = Number(hrConnected) + Number(bikeConnected);
  const hasSignal = Boolean(currentData.hr || currentData.cadence || currentData.power || currentData.speed);
  // Jeda latihan dihitung dari tanggal lokal: pengguna perlu tahu berapa hari
  // tubuh sudah beristirahat, bukan selisih jam sejak sesi terakhir berakhir.
  const restDays = useMemo(() => daysSinceLastWorkout(sessions), [sessions]);
  const restDaysLabel = restDays === null
    ? t('Never')
    : restDays === 0
      ? t('Today')
      : restDays === 1
        ? t('1 day ago')
        : t('{count} days ago', { count: restDays });
  // Warna hanya membedakan "belum pernah" dan "sudah latihan hari ini"; angka
  // berapa pun tetap ditampilkan netral agar jeda istirahat tidak terasa seperti
  // peringatan.
  const restDaysTone = restDays === null ? 'text-vp-dim' : restDays === 0 ? 'text-vp-accent' : 'text-vp-text';
  // Same gate the Summary blocks use: the badge warns about missing metric
  // inputs (FTP / weight) and never blocks the Start button.
  const profileReady = getProfileGate(userProfile).complete;
  // Pengukuran FTP selalu tersedia: pengguna yang sudah punya angka tetap bisa
  // mengukur ulang, dan hasilnya tidak wajib diterapkan ke profil.
  const hasFtp = userProfile.ftp > 0;
  // The HR strap is REQUIRED to start a workout: there is no fallback
  // heart-rate source anymore, so a session without it would record no HR.
  const canStart = hrConnected;
  const startHint = !hrConnected
    ? t('Connect your heart rate strap to start a workout.')
    : bikeConnected
      ? t('All core sensors are online.')
      : t('Heart rate is online. You can start without the bike.');
  const handleDisconnect = async () => {
    const accepted = await confirm({
      message: t('Disconnect all devices? You will need to reconnect before recording live telemetry.'),
      tone: 'default',
    });
    if (accepted) onDisconnect();
  };
  return (
    <div className="h-full min-h-[620px] overflow-y-auto no-scrollbar">
      <div className="mx-auto flex min-h-full w-full max-w-[1120px] flex-col justify-center py-2">
        <section aria-label={t('Ready mode')} className="w-full">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vp-border-strong pb-3">
            <div className="vp-label">{t('Before workout')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-vp-muted">
                <span className={`size-1.5 rounded-full ${hasSignal ? 'bg-vp-accent' : 'bg-vp-dim'}`} />
                {t(hasSignal ? 'Signal detected' : 'Waiting signal')}
              </span>
              {hrvReadiness && (
                <StatusPill
                  label={`${t('HRV')} ${t(HRV_READINESS_LABEL_KEYS[hrvReadiness])}`}
                  tone={HRV_READINESS_TONES[hrvReadiness]}
                  icon={<Activity size={12} />}
                  compact
                />
              )}
              <button
                type="button"
                onClick={onOpenHrvCheck}
                aria-label={t('Check HRV')}
                className="vp-focus-ring inline-flex items-center gap-1.5 border border-vp-border-strong px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-vp-muted transition-colors hover:border-vp-text hover:text-vp-text"
              >
                <Activity size={12} />
                {t('Check HRV')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.75fr)] lg:gap-0">
            <div className="flex min-w-0 flex-col">
              <PreRideRow
                label={t('Heart Rate Monitor')}
                detail={hrConnected ? t('Live heart-rate stream') : t('Rockbros / Standard BLE')}
                icon={<Heart size={14} />}
                connected={hrConnected}
                stateLabel={t(hrConnected ? 'Connected' : 'Connect')}
                stateTone={hrConnected ? 'muted' : 'accent'}
                onClick={connectHeartRate}
                disabled={hrConnected}
                ariaLabel={t(hrConnected ? 'Heart rate monitor connected' : 'Connect heart rate monitor')}
              />
              <PreRideRow
                label={t('Stationary Bike')}
                detail={bikeConnected ? t('FTMS metrics stream') : t('Yesoul / FTMS service')}
                icon={<Bike size={14} />}
                connected={bikeConnected}
                stateLabel={t(bikeConnected ? 'Connected' : 'Connect')}
                stateTone={bikeConnected ? 'muted' : 'accent'}
                onClick={connectBike}
                disabled={bikeConnected}
                ariaLabel={t(bikeConnected ? 'Stationary bike connected' : 'Connect stationary bike')}
              />
              <PreRideRow
                label={t('Profile')}
                detail={`${userProfile.ftp || 0} W · ${userProfile.maxHr || 0} BPM · ${userProfile.weight || 0} kg`}
                icon={<SlidersHorizontal size={14} />}
                connected={profileReady}
                stateLabel={t(profileReady ? 'Ready' : 'Profile incomplete')}
                stateTone={profileReady ? 'muted' : 'warning'}
                onClick={onOpenSettings}
                ariaLabel={t('Open settings')}
              />
              {bleError && (
                <div className="pt-3">
                  <InlineNotice tone="danger">
                    Error: {bleError}
                  </InlineNotice>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onStart}
              disabled={!canStart}
              aria-label={t('Start workout session')}
              title={canStart ? t('Start workout session') : t('Connect your heart rate strap to start a workout.')}
              className={`vp-focus-ring flex min-h-[232px] w-full flex-col items-start justify-between gap-6 border p-6 text-left transition-colors md:p-7 ${
                canStart
                  ? 'border-vp-text bg-vp-text text-vp-bg hover:bg-white'
                  : 'cursor-not-allowed border-vp-border bg-vp-surface-high text-vp-dim'
              }`}
            >
              <span
                className={`flex size-11 items-center justify-center rounded-full border ${
                  canStart ? 'border-vp-bg/30' : 'border-vp-border-strong'
                }`}
              >
                <Play size={18} fill="currentColor" />
              </span>
              <span className="text-[clamp(1.9rem,3vw,2.6rem)] font-semibold leading-none tracking-[-0.04em]">
                {t('Start workout')}
              </span>
              <span className={`max-w-[22rem] text-[11px] font-medium leading-snug ${canStart ? 'text-vp-bg/65' : 'text-vp-dim'}`}>
                {startHint}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-7 gap-y-3 border-t border-vp-border pt-4">
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 font-mono text-[10px] uppercase tracking-[0.08em] text-vp-muted">
              <span>FTP <b className="ml-1 font-bold text-vp-power">{userProfile.ftp || '--'} W</b></span>
              <span>{t('Max HR')} <b className="ml-1 font-bold text-vp-hr">{userProfile.maxHr || '--'} BPM</b></span>
              <span>{t('Weight')} <b className="ml-1 font-bold text-vp-speed">{userProfile.weight || '--'} KG</b></span>
              <span>{t('Last workout')} <b className={`ml-1 font-bold ${restDaysTone}`}>{restDaysLabel}</b></span>
            </div>
            {sensorCount > 0 && (
              <button
                type="button"
                onClick={() => { void handleDisconnect(); }}
                aria-label={t('Disconnect all connected devices')}
                className="vp-focus-ring border-b border-vp-danger/30 pb-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-vp-danger/75 transition-colors hover:border-vp-danger hover:text-vp-danger"
              >
                {t('Disconnect devices')}
              </button>
            )}
          </div>
        </section>

        {hasSignal && (
          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-vp-border pt-4 lg:grid-cols-4">
            <LiveMetric
              label={t('Heart Rate')}
              value={currentData.hr || '--'}
              unit="BPM"
              icon={<Heart size={12} />}
              tone="text-vp-hr"
              waiting={!currentData.hr}
            />
            <LiveMetric
              label={t('Cadence')}
              value={currentData.cadence || '--'}
              unit="RPM"
              icon={<Bike size={12} />}
              tone="text-vp-cadence"
              waiting={!currentData.cadence}
            />
            <LiveMetric
              label={t('Power')}
              value={currentData.power || '--'}
              unit="W"
              icon={<Zap size={12} />}
              tone="text-vp-power"
              waiting={!currentData.power}
            />
            <LiveMetric
              label={t('Speed')}
              value={currentData.speed ? currentData.speed.toFixed(1) : '--'}
              unit="KM/H"
              icon={<Activity size={12} />}
              tone="text-vp-speed"
              waiting={!currentData.speed}
            />
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-8 border-t border-vp-border pt-6 lg:grid-cols-2 lg:gap-0">
          <section
            aria-label={t('FTP measurement')}
            className="min-w-0 lg:pr-8"
          >
            <div className="vp-label text-vp-power">{hasFtp ? t('FTP measurement') : t('No FTP yet')}</div>
            <h3 className="mt-2 text-xl font-semibold leading-tight tracking-[-0.025em] text-vp-text md:text-2xl">
              {hasFtp ? t('Measure your FTP again') : t('Measure your FTP before your first ride')}
            </h3>
            <p className="mt-2 max-w-xl text-xs leading-5 text-vp-muted">
              {hasFtp
                ? t('Your profile FTP is {ftp} W. This test only measures; it does not change your profile unless you apply the result.', { ftp: userProfile.ftp })
                : t('Ride 20 minutes all-out and the app finds the number that unlocks your power zones. A heart-rate strap is optional.')}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                onClick={onStartFtpTest}
                disabled={!bikeConnected}
                aria-label={hasFtp ? t('Measure again') : t('Measure FTP')}
                title={bikeConnected ? t('Measure again') : t('Connect the bike to start the test.')}
                className="vp-focus-ring inline-flex min-h-10 shrink-0 items-center justify-center gap-2 border border-vp-power/45 px-4 py-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-vp-power transition-colors hover:bg-vp-power/10 disabled:cursor-not-allowed disabled:border-vp-border disabled:text-vp-dim disabled:hover:bg-transparent"
              >
                <Zap size={14} />
                {hasFtp ? t('Measure again') : t('Measure FTP')}
              </button>
              {!bikeConnected && (
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-vp-muted">
                  {t('Connect the bike to start the test.')}
                </p>
              )}
            </div>
          </section>

          <div className="min-w-0 lg:border-l lg:border-vp-border lg:pl-8">
            <ResistancePlanPanel />
          </div>
        </div>
      </div>
    </div>
  );
};
