import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Trophy, Zap, Route, Timer, Activity, Flame, Gauge, X, ChevronDown, ChevronUp, Sparkles, CheckCircle2 } from 'lucide-react';
import type { TelemetrySnapshot, WorkoutView } from '@/lib/cockpit-types';
import type { LiveWorkoutStats, WorkoutSession } from '@/store/useWorkoutStore';
import { getPersonalRecords, type PersonalRecord } from '@/lib/workout-analysis';
import { formatDuration } from '@/utils/formatters';
import { useI18n } from '@/i18n';

export type TargetCategory = 'avg_power' | 'distance' | 'speed' | 'duration' | 'calories' | 'peak_power';

interface RecordPacerPanelProps {
  currentData: TelemetrySnapshot;
  liveStats: LiveWorkoutStats;
  workout: WorkoutView;
  sessions: WorkoutSession[];
  onClose: () => void;
}

interface PacerTab {
  category: TargetCategory;
  labelKey: string;
  activeClass: string;
  icon: ReactNode;
}

export const RecordPacerPanel = ({
  currentData,
  liveStats,
  workout,
  sessions,
  onClose,
}: RecordPacerPanelProps) => {
  const { t, locale } = useI18n();
  const [selectedTarget, setSelectedTarget] = useState<TargetCategory>('avg_power');
  const [isMinimized, setIsMinimized] = useState(false);

  // Compute all-time personal records (same source as the History > Records page).
  const personalRecords = useMemo(() => getPersonalRecords(sessions, locale), [sessions, locale]);

  const recordByTitle = useMemo(() => {
    const map = new Map<string, PersonalRecord>();
    for (const record of personalRecords) {
      map.set(record.title, record);
    }
    return map;
  }, [personalRecords]);

  // Current session metrics
  const currentDistanceKm = Number((currentData.distance / 1000).toFixed(2));
  const currentAvgPower = Math.round(liveStats.avgPower || 0);
  const currentAvgSpeed = Number((liveStats.avgSpeed || 0).toFixed(1));
  const currentCalories = Math.round(currentData.calories || 0);
  const currentPeakPower = Math.round(liveStats.maxPower || 0);
  const currentDurationSec = workout.elapsed;

  const tabs: PacerTab[] = [
    { category: 'avg_power', labelKey: 'Avg Power', activeClass: 'border-vp-warning bg-vp-warning/20 text-vp-warning', icon: <Zap size={12} /> },
    { category: 'distance', labelKey: 'Distance', activeClass: 'border-vp-info bg-vp-info/20 text-vp-info', icon: <Route size={12} /> },
    { category: 'speed', labelKey: 'Avg Speed', activeClass: 'border-vp-info bg-vp-info/20 text-vp-info', icon: <Activity size={12} /> },
    { category: 'duration', labelKey: 'Duration', activeClass: 'border-vp-warning bg-vp-warning/20 text-vp-warning', icon: <Timer size={12} /> },
    { category: 'calories', labelKey: 'Calories', activeClass: 'border-vp-violet bg-vp-violet/20 text-vp-violet', icon: <Flame size={12} /> },
    { category: 'peak_power', labelKey: 'Peak Power', activeClass: 'border-vp-violet bg-vp-violet/20 text-vp-violet', icon: <Gauge size={12} /> },
  ];

  // Active target calculations
  const targetInfo = useMemo(() => {
    const recordFor = (title: string) => recordByTitle.get(title);

    switch (selectedTarget) {
      case 'avg_power': {
        const record = recordFor('Best Avg Power');
        const target = record ? Number(record.value) : 150;
        const current = currentAvgPower;
        const delta = current - target;
        const isOnTrack = delta >= 0;
        const progressPercent = Math.min(Math.round((current / target) * 100), 150);
        return {
          title: t('Target: Best Avg Power PR'),
          targetLabel: `${target} W`,
          currentLabel: `${current} W`,
          deltaLabel: `${delta > 0 ? '+' : ''}${delta} W`,
          isOnTrack,
          isBeaten: delta > 0 && currentDurationSec >= 600,
          progressPercent,
          unit: 'W',
          recordDateLabel: record?.dateLabel,
          guidance: isOnTrack
            ? t('You are currently averaging above your PR pace! Keep holding this power.')
            : t('Average power is {gap} W below PR. Increase steady effort to close the gap.', { gap: Math.abs(delta) }),
          icon: <Zap size={14} className="text-vp-warning" />,
        };
      }
      case 'distance': {
        const record = recordFor('Best Distance');
        const target = record ? Number(record.value) : 20.0;
        const current = currentDistanceKm;
        const remaining = Math.max(0, Number((target - current).toFixed(2)));
        const isBeaten = current > target;
        const progressPercent = Math.min(Math.round((current / target) * 100), 100);
        return {
          title: t('Target: Longest Distance PR'),
          targetLabel: `${target.toFixed(2)} km`,
          currentLabel: `${current.toFixed(2)} km`,
          deltaLabel: isBeaten ? `+${(current - target).toFixed(2)} km` : `${remaining.toFixed(2)} km left`,
          isOnTrack: isBeaten || progressPercent >= 50,
          isBeaten,
          progressPercent,
          unit: 'km',
          recordDateLabel: record?.dateLabel,
          guidance: isBeaten
            ? t('New Distance Record achieved in this workout! Every extra km extends your PR.')
            : t('{remaining} km remaining to break your all-time distance record.', { remaining: remaining.toFixed(2) }),
          icon: <Route size={14} className="text-vp-info" />,
        };
      }
      case 'speed': {
        const record = recordFor('Fastest Avg Speed');
        const target = record ? Number(record.value) : 25.0;
        const current = currentAvgSpeed;
        const delta = Number((current - target).toFixed(1));
        const isOnTrack = delta >= 0;
        const progressPercent = Math.min(Math.round((current / target) * 100), 150);
        return {
          title: t('Target: Fastest Pace PR'),
          targetLabel: `${target.toFixed(1)} km/h`,
          currentLabel: `${current.toFixed(1)} km/h`,
          deltaLabel: `${delta > 0 ? '+' : ''}${delta.toFixed(1)} km/h`,
          isOnTrack,
          isBeaten: delta > 0 && currentDistanceKm >= 5,
          progressPercent,
          unit: 'km/h',
          recordDateLabel: record?.dateLabel,
          guidance: isOnTrack
            ? t('Cruising above your record pace! Maintain smooth cadence and gear.')
            : t('Current average pace is {gap} km/h behind record speed.', { gap: Math.abs(delta).toFixed(1) }),
          icon: <Activity size={14} className="text-vp-info" />,
        };
      }
      case 'duration': {
        const record = recordFor('Longest Ride');
        // Use the exact record duration in seconds (not the rounded display
        // minutes) so the pacer target matches the record to the second.
        const target = record
          ? (record.seconds ?? Number(record.value) * 60)
          : 3600;
        const current = currentDurationSec;
        const remaining = Math.max(0, target - current);
        const isBeaten = current > target;
        const progressPercent = Math.min(Math.round((current / target) * 100), 100);
        return {
          title: t('Target: Longest Ride PR'),
          targetLabel: formatDuration(target),
          currentLabel: formatDuration(current),
          deltaLabel: isBeaten ? `+${formatDuration(current - target)}` : `${formatDuration(remaining)} left`,
          isOnTrack: isBeaten || progressPercent >= 50,
          isBeaten,
          progressPercent,
          unit: 'min',
          recordDateLabel: record?.dateLabel,
          guidance: isBeaten
            ? t('Endurance record surpassed! You are now setting a new duration high.')
            : t('{time} more in the saddle to break your longest endurance record.', { time: formatDuration(remaining) }),
          icon: <Timer size={14} className="text-vp-warning" />,
        };
      }
      case 'calories': {
        const record = recordFor('Top Calories');
        const target = record ? Number(record.value) : 200;
        const current = currentCalories;
        const remaining = Math.max(0, target - current);
        const isBeaten = current > target;
        const progressPercent = Math.min(Math.round((current / target) * 100), 100);
        return {
          title: t('Target: Top Calories PR'),
          targetLabel: `${target} kcal`,
          currentLabel: `${current} kcal`,
          deltaLabel: isBeaten ? `+${current - target} kcal` : `${remaining} kcal left`,
          isOnTrack: isBeaten || progressPercent >= 50,
          isBeaten,
          progressPercent,
          unit: 'kcal',
          recordDateLabel: record?.dateLabel,
          guidance: isBeaten
            ? t('New calorie record! Every extra kcal pushes it further.')
            : t('{gap} kcal to go to break your all-time calorie record. Keep pushing.', { gap: remaining }),
          icon: <Flame size={14} className="text-vp-violet" />,
        };
      }
      case 'peak_power': {
        const record = recordFor('Peak Power');
        const target = record ? Number(record.value) : 250;
        const current = currentPeakPower;
        const delta = current - target;
        const isBeaten = delta > 0;
        const progressPercent = Math.min(Math.round((current / target) * 100), 150);
        return {
          title: t('Target: Peak Power PR'),
          targetLabel: `${target} W`,
          currentLabel: `${current} W`,
          deltaLabel: `${delta > 0 ? '+' : ''}${delta} W`,
          isOnTrack: isBeaten,
          isBeaten,
          progressPercent,
          unit: 'W',
          recordDateLabel: record?.dateLabel,
          guidance: isBeaten
            ? t('Peak power record smashed! Sprint again to push it even higher.')
            : t('Peak power is {gap} W below record. Try a short all-out sprint to top it.', { gap: Math.abs(delta) }),
          icon: <Gauge size={14} className="text-vp-violet" />,
        };
      }
    }
  }, [
    selectedTarget,
    recordByTitle,
    currentAvgPower,
    currentDistanceKm,
    currentAvgSpeed,
    currentCalories,
    currentPeakPower,
    currentDurationSec,
    t,
  ]);

  if (isMinimized) {
    return (
      <div className="rounded-xl border border-vp-warning/30 bg-vp-bg/80 p-2.5 backdrop-blur-md flex items-center justify-between shadow-lg animate-fade-in">
        <div className="flex items-center gap-3">
          <div className="p-1.5 rounded-lg bg-vp-warning/15 border border-vp-warning/30 text-vp-warning">
            <Trophy size={14} />
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="text-vp-text font-bold">{targetInfo.title}</span>
            <span className="text-vp-text/40">|</span>
            <span className="text-vp-muted">{t('Live')}: <strong className="text-vp-text">{targetInfo.currentLabel}</strong></span>
            <span className="text-vp-text/40">/</span>
            <span className="text-vp-muted">{t('Target')}: <strong className="text-vp-warning">{targetInfo.targetLabel}</strong></span>
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${targetInfo.isOnTrack ? 'bg-vp-positive/20 text-vp-positive border border-vp-positive/30' : 'bg-vp-danger/20 text-vp-danger border border-vp-danger/30'}`}>
              {targetInfo.deltaLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="p-1.5 rounded hover:bg-vp-accent/10 text-vp-text/60 hover:text-vp-text transition-colors"
            title={t('Expand PR Target Pacer')}
          >
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-vp-danger/20 text-vp-text/50 hover:text-vp-danger transition-colors"
            title={t('Close PR Target Pacer')}
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-vp-warning/35 bg-gradient-to-r from-vp-warning/10 via-vp-bg/80 to-vp-warning/5 p-4 shadow-xl backdrop-blur-lg animate-fade-in relative overflow-hidden">
      {/* Background Ambient Glow */}
      <div className="absolute top-0 right-0 w-48 h-48 bg-vp-warning/5 rounded-full blur-2xl pointer-events-none" />

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-vp-text/10 pb-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-vp-warning/20 border border-vp-warning/40 text-vp-warning flex items-center justify-center">
            <Trophy size={16} />
          </div>
          <div>
            <div className="text-xs font-mono uppercase tracking-[0.2em] font-bold text-vp-warning flex items-center gap-1.5">
              <Sparkles size={13} />
              {t('PR Target Pacer')}
            </div>
            <div className="text-[11px] font-mono text-vp-text/50">
              {t('Live average pacer toward setting a new personal record')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="p-1.5 rounded-lg border border-vp-text/10 bg-vp-accent/5 text-vp-text/60 hover:text-vp-text hover:bg-vp-accent/10 transition-colors"
            title={t('Minimize to slim bar')}
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-vp-text/10 bg-vp-accent/5 text-vp-text/60 hover:text-vp-danger hover:border-vp-danger/30 transition-colors"
            title={t('Close target pacer (Return to normal ride)')}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Target Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 mb-3.5">
        {tabs.map(tab => (
          <button
            key={tab.category}
            type="button"
            onClick={() => setSelectedTarget(tab.category)}
            className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[10px] font-mono uppercase tracking-wider font-bold transition-all ${
              selectedTarget === tab.category
                ? tab.activeClass + ' shadow-sm'
                : 'border-vp-text/10 bg-vp-accent/[0.02] text-vp-text/60 hover:border-vp-text/20'
            }`}
          >
            {tab.icon}
            <span>{t(tab.labelKey)}</span>
          </button>
        ))}
      </div>

      {/* Main Target Pacer Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center bg-vp-bg/40 rounded-xl p-3 border border-vp-text/8">
        {/* Left: Current Live vs Target */}
        <div className="flex items-center justify-around md:justify-start gap-6 border-b md:border-b-0 md:border-r border-vp-text/10 pb-3 md:pb-0 md:pr-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-hw-muted">{t('Current Live Avg')}</div>
            <div className="text-2xl font-black font-mono text-vp-text tabular-nums flex items-baseline gap-1 mt-0.5">
              {targetInfo.currentLabel}
            </div>
          </div>

          <div className="text-xl text-vp-text/20 font-light">/</div>

          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-vp-warning/80">{t('PR Target')}</div>
            <div className="text-2xl font-black font-mono text-vp-warning tabular-nums flex items-baseline gap-1 mt-0.5">
              {targetInfo.targetLabel}
            </div>
            {targetInfo.recordDateLabel && (
              <div className="mt-0.5 text-[8px] font-mono uppercase tracking-widest text-vp-text/30">
                {t('Record: {date}', { date: targetInfo.recordDateLabel })}
              </div>
            )}
          </div>
        </div>

        {/* Center: Live Pacer Progress Bar */}
        <div className="flex flex-col justify-center px-1">
          <div className="flex items-center justify-between text-xs font-mono mb-1.5">
            <span className="text-vp-text/60 flex items-center gap-1.5">
              {targetInfo.icon}
              <span className="font-bold">{t('Pacer Status')}</span>
            </span>
            <span className={`font-bold px-2 py-0.5 rounded text-[11px] ${targetInfo.isOnTrack ? 'bg-vp-positive/20 text-vp-positive border border-vp-positive/30' : 'bg-vp-danger/20 text-vp-danger border border-vp-danger/30'}`}>
              {targetInfo.deltaLabel}
            </span>
          </div>

          {/* Progress bar */}
          <div className="w-full h-2 rounded-full bg-vp-accent/10 overflow-hidden relative">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                targetInfo.isOnTrack
                  ? 'bg-gradient-to-r from-vp-warning to-vp-positive shadow-[0_0_10px_var(--color-vp-positive)]'
                  : 'bg-gradient-to-r from-vp-warning to-vp-warning'
              }`}
              style={{ width: `${Math.min(targetInfo.progressPercent, 100)}%` }}
            />
          </div>

          <div className="mt-1 text-[9px] font-mono text-vp-text/40 flex items-center justify-between">
            <span>{t('Pacing: {pct}% of target', { pct: targetInfo.progressPercent })}</span>
            {targetInfo.isBeaten && (
              <span className="text-vp-positive font-bold flex items-center gap-1">
                <CheckCircle2 size={10} /> {t('Record Beaten!')}
              </span>
            )}
          </div>
        </div>

        {/* Right: Live Tactical Guidance */}
        <div className="border-t md:border-t-0 md:border-l border-vp-text/10 pt-2.5 md:pt-0 md:pl-4 flex flex-col justify-center">
          <div className="text-[9px] font-mono uppercase tracking-widest text-hw-muted mb-1">{t('Pacer Coach')}</div>
          <p className="text-xs font-sans leading-snug text-vp-text/80">
            {targetInfo.guidance}
          </p>
        </div>
      </div>
    </div>
  );
};
