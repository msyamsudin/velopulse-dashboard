import { useState, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Calendar, Timer, Zap, Heart, Bike, Activity, Download, Route, Flame, Cloud, CloudOff, FlaskConical, Trash2, Share2, Sparkles, HardDrive } from 'lucide-react';
import { StackedWorkoutChart } from './StackedWorkoutChart';
import { formatDate, formatDuration } from '../../utils/formatters';
import { downloadTCX } from '../../lib/export-service';
import { generateSessionInsights, getInsightToneClasses, getMetricDelta, getSessionOutcome, getWorkoutQuality, getZoneInsight } from '../../lib/workout-analysis';
import { detectSessionAchievements } from '../../lib/milestone-records';
import { hrrLevelKey } from '../../lib/hrr';
import { hrvReadinessLabelKey } from '../../lib/hrv';
import { compareSessionEffort, EFFORT_AGREEMENT_KEYS, getSessionRpeLoad } from '../../lib/rpe';
import { resolveBodyMetric, type BodyHistoryEntry } from '../../lib/body-history';
import { ShareWorkoutCardModal } from './ShareWorkoutCardModal';
import { useI18n } from '@/i18n';
import { useIsCloudWorkspace } from '@/hooks/useWorkspace';
import type { HistoryData, WorkoutSession } from '@/store/useWorkoutStore';
import type { FullWorkoutStats, WorkoutZoneStat } from '@/lib/history-types';

interface HistoryDetailProps {
  session: WorkoutSession;
  allSessions?: WorkoutSession[];
  fullStats: FullWorkoutStats;
  previousSession?: WorkoutSession;
  previousFullStats?: FullWorkoutStats;
  maxHr?: number;
  /** Current profile weight, used when the body history has no dated entry. */
  weight?: number;
  /** Dated body entries, so W/kg uses the weight at this session's date. */
  bodyHistory?: BodyHistoryEntry[];
  onBack: () => void;
  onClose: () => void;
  onDeleteSession?: (id: string) => void;
}

const toNumber = (value: unknown) => Number(value || 0);
const MAX_DETAIL_CHART_POINTS = 600;

type ChartPoint = HistoryData & { relativeTime: string };

const sampleHistoryForChart = (data: HistoryData[]): ChartPoint[] => {
  if (!data || data.length === 0) return [];
  if (data.length <= MAX_DETAIL_CHART_POINTS) {
    return data.map((point, index) => ({
      ...point,
      relativeTime: formatDuration(index),
    }));
  }

  const factor = data.length / MAX_DETAIL_CHART_POINTS;
  const result: ChartPoint[] = [];

  for (let i = 0; i < MAX_DETAIL_CHART_POINTS; i++) {
    const sourceIndex = Math.floor(i * factor);
    result.push({
      ...data[sourceIndex],
      relativeTime: formatDuration(sourceIndex),
    });
  }

  const lastIndex = data.length - 1;
  result[result.length - 1] = {
    ...data[lastIndex],
    relativeTime: formatDuration(lastIndex),
  };

  return result;
};

const DeltaPill = ({ delta, unit = '', decimals = 0 }: { delta: ReturnType<typeof getMetricDelta>; unit?: string; decimals?: number }) => {
  const { t } = useI18n();
  if (!delta) return <span className="text-[9px] font-mono uppercase text-vp-text/30">{t('No baseline')}</span>;
  if (delta.direction === 'flat') return <span className="text-[9px] font-mono uppercase text-vp-text/35">{t('No change')}</span>;

  const sign = delta.direction === 'up' ? '+' : '';
  const color = delta.direction === 'up' ? 'text-vp-positive' : 'text-vp-danger';

  return (
    <span className={`text-[9px] font-mono uppercase tracking-widest ${color}`}>
      {sign}{delta.delta.toFixed(decimals)}{unit}
    </span>
  );
};

const OutcomeCard = ({
  label,
  value,
  unit,
  icon,
  colorClass,
  delta,
  deltaUnit,
  decimals = 0
}: {
  label: string;
  value: string | number;
  unit?: string;
  icon: ReactNode;
  colorClass: string;
  delta?: ReturnType<typeof getMetricDelta>;
  deltaUnit?: string;
  decimals?: number;
}) => (
  <div className="hardware-card border-hw-muted/20 p-4">
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="text-[10px] text-hw-muted uppercase font-mono flex items-center gap-2">
        <span className={colorClass}>{icon}</span>
        {label}
      </div>
      <DeltaPill delta={delta ?? null} unit={deltaUnit ?? (unit ? ` ${unit}` : '')} decimals={decimals} />
    </div>
    <div className="text-2xl font-bold text-vp-text tabular-nums">
      {value} {unit && <span className="text-xs font-normal opacity-40">{unit}</span>}
    </div>
  </div>
);

const MiniMetric = ({ label, value, unit, icon, colorClass }: { label: string; value: string | number; unit: string; icon: ReactNode; colorClass: string }) => (
  <div className="rounded-lg border border-vp-text/8 bg-vp-bg/20 p-3">
    <div className="mb-2 flex items-center gap-2 text-[9px] font-mono uppercase tracking-widest text-hw-muted">
      <span className={colorClass}>{icon}</span>
      {label}
    </div>
    <div className="text-lg font-bold text-vp-text tabular-nums">
      {value} <span className="text-[10px] font-normal opacity-40">{unit}</span>
    </div>
  </div>
);

export const HistoryDetail = ({
  session,
  allSessions,
  fullStats,
  previousSession,
  previousFullStats,
  maxHr = 190,
  weight = 0,
  bodyHistory = [],
  onBack,
  onClose,
  onDeleteSession
}: HistoryDetailProps) => {
  const { t, locale } = useI18n();
  const isCloudWorkspace = useIsCloudWorkspace();
  const [isDetailReady, setIsDetailReady] = useState(false);
  const [showZoneBpm, setShowZoneBpm] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const chartHistory = useMemo(
    () => sampleHistoryForChart(session?.history || []),
    [session?.history]
  );

  const achievements = useMemo(() => {
    return detectSessionAchievements(
      session,
      allSessions && allSessions.length > 0 ? allSessions : [session],
      t
    );
  }, [session, allSessions, t]);

  // Rank-based perception vs recorded load. Stable across renders, and null
  // until enough rated rides exist to rank anything.
  const effortComparison = useMemo(
    () => (session ? compareSessionEffort(session, allSessions, maxHr) : null),
    [session, allSessions, maxHr]
  );

  useEffect(() => {
    const timer = setTimeout(() => setIsDetailReady(true), 350);
    return () => clearTimeout(timer);
  }, []);

  if (!session || !fullStats) return null;

  const currentOutcome = getSessionOutcome(session);
  const previousOutcome = previousSession ? getSessionOutcome(previousSession) : null;
  const quality = getWorkoutQuality(session, maxHr);
  const zoneInsight = getZoneInsight(fullStats.zones, t);
  const autoInsights = generateSessionInsights({ session, fullStats, previousSession, previousFullStats, maxHr, translate: t });
  const hrrScore = typeof session.stats?.hrrScore === 'number' ? session.stats.hrrScore : null;
  const hrrClassification = t(hrrLevelKey(session.stats?.hrrClassification));
  const hrvReadiness = hrvReadinessLabelKey(session.stats?.hrvReadiness);
  const rpeScore = typeof session.stats?.rpe === 'number' ? session.stats.rpe : null;
  const rpeLoad = getSessionRpeLoad(session.stats?.rpe, session.duration);
  // W/kg uses the weight recorded closest to this ride, not today's: the point
  // of the dated history is that an old session keeps the body it was ridden
  // with. Falls back to the current profile weight when nothing is recorded.
  const sessionWeight = resolveBodyMetric(bodyHistory, session.date, 'weight') ?? (weight > 0 ? weight : null);
  const sessionWkg = sessionWeight && session.stats.avgPower > 0
    ? session.stats.avgPower / sessionWeight
    : null;

  return (
    <>
      <motion.div
        key="detail"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className="fixed inset-0 z-100 bg-hw-bg/95 backdrop-blur-xl p-4 md:p-8 flex flex-col overflow-y-auto"
      >
        <div className="max-w-7xl mx-auto w-full flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="p-3 rounded-full bg-hw-muted/10 border border-vp-text/10 hover:bg-hw-accent hover:text-hw-bg transition-all"
            >
              <ArrowLeft size={20} />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold tracking-tight uppercase font-mono">
                  {t('Workout')} <span className="text-hw-accent">{t('Report')}</span>
                </h2>
                {achievements.sessionIndex > 0 && (
                  <span className="rounded border border-hw-accent/30 bg-hw-accent/10 px-2.5 py-1 text-[9px] font-mono uppercase tracking-widest text-hw-accent font-bold">
                    {t('Ride #{index}', { index: achievements.sessionIndex })}
                  </span>
                )}
                <span className={`rounded border px-2.5 py-1 text-[9px] font-mono uppercase tracking-widest ${quality.bg} ${quality.color}`}>
                  {t(quality.label)}
                </span>
                {session.simulated ? (
                  <span
                    title={t('Demo session, stored on this device only')}
                    className="inline-flex items-center gap-1 rounded border border-vp-warning/25 bg-vp-warning/5 px-2.5 py-1 text-[9px] font-mono uppercase tracking-widest text-vp-warning"
                  >
                    <FlaskConical size={10} />
                    {t('Demo — local only')}
                  </span>
                ) : !isCloudWorkspace ? (
                  <span className="inline-flex items-center gap-1 rounded border border-vp-border bg-vp-accent/[0.03] px-2.5 py-1 text-[9px] font-mono uppercase tracking-widest text-vp-muted">
                    <HardDrive size={10} />
                    {t('Local')}
                  </span>
                ) : session.synced_to_supabase ? (
                  <span className="inline-flex items-center gap-1 rounded border border-vp-positive/20 bg-vp-positive/5 px-2.5 py-1 text-[9px] font-mono uppercase tracking-widest text-vp-positive">
                    <Cloud size={10} />
                    {t('Supabase synced')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded border border-vp-warning/25 bg-vp-warning/5 px-2.5 py-1 text-[9px] font-mono uppercase tracking-widest text-vp-warning">
                    <CloudOff size={10} />
                    {t('Supabase pending')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-hw-muted text-xs font-mono uppercase tracking-widest mt-1">
                <span className="flex items-center gap-1"><Calendar size={12} /> {formatDate(session.date, locale)}</span>
                <span className="w-1 h-1 rounded-full bg-hw-muted/30" />
                <span className="flex items-center gap-1"><Timer size={12} /> {formatDuration(session.duration)}</span>
              </div>
              <div className="mt-2 flex flex-col gap-1 text-[10px] font-mono text-hw-muted/70">
                <div className="break-all"><span className="uppercase tracking-wider">{t('Session ID')}:</span> <code>{session.id}</code></div>
                {session.supabase_id && (
                  <div className="break-all"><span className="uppercase tracking-wider">{t('Cloud row ID')}:</span> <code>{session.supabase_id}</code></div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setIsShareModalOpen(true)}
              className="px-4 py-2 rounded border border-vp-info/40 bg-vp-info/10 text-vp-info hover:bg-vp-info/20 font-mono text-[10px] uppercase tracking-widest transition-all flex items-center gap-2 shadow-[0_0_12px_rgba(0,240,255,0.15)]"
              title={t('Generate visual card for Instagram, X, or WhatsApp')}
            >
              <Share2 size={12} />
              {t('Share Card')}
            </button>
            <button
              onClick={() => downloadTCX(session)}
              className="px-4 py-2 rounded border border-hw-muted/30 text-hw-muted hover:border-hw-accent hover:text-hw-accent font-mono text-[10px] uppercase tracking-widest transition-all flex items-center gap-2"
              title={t('Export for Strava/Garmin manual upload')}
            >
              <Download size={12} />
              {t('Export TCX')}
            </button>
            {onDeleteSession && (
              <button
                onClick={() => onDeleteSession(session.id)}
                className="px-4 py-2 rounded border border-vp-danger/30 text-vp-danger hover:bg-vp-danger hover:border-vp-danger hover:text-vp-text font-mono text-[10px] uppercase tracking-widest transition-all flex items-center gap-2"
              >
                <Trash2 size={12} />
                {t('Delete workout')}
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-2 rounded border border-hw-muted/30 text-hw-muted hover:border-hw-muted hover:text-vp-text font-mono text-[10px] uppercase tracking-widest transition-all"
            >
              {t('Close Dashboard')}
            </button>
          </div>
        </div>

        {/* Milestone & Personal Records Celebration Bar */}
        {achievements.hasAchievements && (
          <div className="max-w-7xl mx-auto w-full mb-6">
            <div className="rounded-2xl border border-vp-warning/30 bg-gradient-to-r from-vp-warning/15 via-vp-warning/10 to-vp-warning/5 p-4 relative overflow-hidden shadow-lg">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-vp-warning/20 border border-vp-warning/40 flex items-center justify-center text-vp-warning text-xl shrink-0">
                    {achievements.isCenturion ? '👑' : '🏆'}
                  </div>
                  <div>
                    <div className="text-xs font-mono uppercase tracking-[0.2em] font-bold text-vp-warning flex items-center gap-2">
                      <Sparkles size={14} />
                      {t(achievements.isCenturion ? 'Centurion Milestone Reached!' : 'Workout Achievements Unlocked!')}
                    </div>
                    <div className="text-sm font-bold text-vp-text mt-0.5">
                      {t(achievements.isCenturion
                        ? 'Congratulations on completing your 100th recorded ride!'
                        : 'New personal records or milestone milestones logged in this session.')}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[...achievements.milestones, ...achievements.personalRecords].map(badge => (
                    <div
                      key={badge.id}
                      className="px-3 py-1.5 rounded-lg bg-vp-bg/40 border border-vp-warning/30 text-xs font-mono text-vp-text flex items-center gap-2"
                    >
                      <span>{badge.icon}</span>
                      <span className="font-bold text-vp-warning">{badge.title}</span>
                      <span className="text-vp-text/40 text-[10px]">{badge.subtitle}</span>
                    </div>
                  ))}
                  <button
                    onClick={() => setIsShareModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-vp-warning text-vp-bg font-mono font-bold text-xs uppercase tracking-wider hover:bg-vp-warning transition-colors flex items-center gap-1.5"
                  >
                    <Share2 size={12} />
                    {t('Share Trophy')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      <div className="max-w-7xl mx-auto w-full flex flex-col gap-6">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <OutcomeCard
            label={t('Duration')}
            value={formatDuration(currentOutcome.duration)}
            icon={<Timer size={13} />}
            colorClass="text-vp-info"
            delta={getMetricDelta(currentOutcome.duration / 60, previousOutcome ? previousOutcome.duration / 60 : undefined)}
            deltaUnit=" min"
          />
          <OutcomeCard
            label={t('Distance')}
            value={currentOutcome.distanceKm.toFixed(2)}
            unit="km"
            icon={<Route size={13} />}
            colorClass="text-vp-info"
            delta={getMetricDelta(currentOutcome.distanceKm, previousOutcome?.distanceKm)}
            decimals={2}
          />
          <OutcomeCard
            label={t('Calories')}
            value={currentOutcome.calories}
            unit="kcal"
            icon={<Flame size={13} />}
            colorClass="text-vp-violet"
            delta={getMetricDelta(currentOutcome.calories, previousOutcome?.calories)}
          />
          <OutcomeCard
            label={t('Avg Power')}
            value={session.stats.avgPower}
            unit="w"
            icon={<Zap size={13} />}
            colorClass="text-vp-warning"
            delta={getMetricDelta(session.stats.avgPower, previousSession?.stats?.avgPower)}
          />
        </div>

        <div className="flex flex-col gap-6">
          {autoInsights.length > 0 && (
            <div className="hardware-card border-hw-muted/20 p-4">
              <div className="mb-4 border-b border-vp-text/5 pb-3">
                <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-hw-muted">{t('Automatic Insights')}</div>
                <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-vp-text/45 mt-1">{t('Session interpretation from current telemetry')}</div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {autoInsights.map(insight => (
                  <div key={`${insight.title}-${insight.body}`} className={`rounded-xl border px-4 py-3 ${getInsightToneClasses(insight.tone)}`}>
                    <div className="text-[9px] font-mono uppercase tracking-[0.18em]">{insight.title}</div>
                    <div className="mt-2 text-[11px] leading-relaxed text-vp-text/65">{insight.body}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="hardware-card border-hw-muted/20 p-4">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-vp-text/5 pb-3">
              <div>
                <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-hw-muted">{t('Performance')}</div>
                <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-vp-text/45">{t('Secondary metrics and session load')}</div>
              </div>
              <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-hw-accent">{zoneInsight}</div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <MiniMetric label={t('Avg HR')} value={session.stats.avgHr} unit="bpm" icon={<Heart size={11} />} colorClass="text-vp-danger" />
              <MiniMetric label={t('Cadence')} value={session.stats.avgCadence} unit="rpm" icon={<Bike size={11} />} colorClass="text-hw-accent" />
              <MiniMetric label={t('Speed')} value={fullStats.avgSpeed} unit="km/h" icon={<Activity size={11} />} colorClass="text-vp-info" />
              <MiniMetric label={t('TRIMP Load')} value={fullStats.trainingLoad.score} unit={t(fullStats.trainingLoad.label)} icon={<Activity size={11} />} colorClass="text-vp-violet" />
            </div>

            {sessionWkg !== null && sessionWeight !== null && (
              <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-vp-text/5 pt-3 text-[10px] font-mono uppercase tracking-[0.12em] text-vp-text/45">
                <span>
                  {t('Avg W/kg')} <b className="text-vp-text/85 tabular-nums">{sessionWkg.toFixed(2)}</b>
                </span>
                <span className="text-vp-text/25">{t('at {weight} kg', { weight: sessionWeight })}</span>
              </div>
            )}

            {session.stats.testType === 'ftp' && typeof session.stats.ftpTestWatts === 'number' && (
              <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-vp-power/20 pt-3 text-[10px] font-mono uppercase tracking-[0.12em] text-vp-text/45">
                <span>
                  {t('Measured FTP')} <b className="text-vp-power tabular-nums">{session.stats.ftpTestWatts} W</b>
                </span>
                {session.stats.ftpTestDevice && (
                  <span className="truncate text-vp-text/25">{session.stats.ftpTestDevice}</span>
                )}
                <span className="text-vp-text/25">{t('95% of the 20-minute average power')}</span>
              </div>
            )}
          </div>

          {hrrScore !== null && (
            <div className="hardware-card border-vp-positive/20 bg-vp-positive/5 p-4">
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-vp-positive/10 pb-3">
                <div>
                  <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-vp-positive">{t('Heart Rate Recovery')}</div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-vp-text/45 mt-1">{t('2 minute post-ride recovery score')}</div>
                </div>
                <Heart size={16} className="text-vp-positive" fill="currentColor" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <MiniMetric label={t('HRR Score')} value={hrrScore} unit="bpm" icon={<Heart size={11} />} colorClass="text-vp-positive" />
                <div className="md:col-span-2 rounded-lg border border-vp-positive/15 bg-vp-bg/20 p-3">
                  <div className="mb-2 text-[9px] font-mono uppercase tracking-widest text-hw-muted">{t('Classification')}</div>
                  <div className="text-lg font-bold uppercase tracking-wide text-vp-positive">{hrrClassification}</div>
                  <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.12em] text-vp-text/40">
                    {t('Saved with this workout session')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {(session.stats?.hrvRmssd !== undefined || session.stats?.hrvReadiness !== undefined) && (
            <div className="hardware-card border-vp-info/20 bg-vp-info/5 p-4">
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-vp-info/10 pb-3">
                <div>
                  <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-vp-info">{t('HRV at ride start')}</div>
                  <div className="mt-1 text-[11px] font-mono uppercase tracking-[0.12em] text-vp-text/45">
                    {t('Readiness recorded before the session')}
                  </div>
                </div>
                <Activity size={16} className="text-vp-info" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <MiniMetric
                  label={t('HRV')}
                  value={session.stats?.hrvRmssd ?? '--'}
                  unit="ms"
                  icon={<Activity size={11} />}
                  colorClass="text-vp-info"
                />
                <div className="md:col-span-2 rounded-lg border border-vp-info/15 bg-vp-bg/20 p-3">
                  <div className="mb-2 text-[9px] font-mono uppercase tracking-widest text-hw-muted">{t('Readiness')}</div>
                  <div className="text-lg font-bold uppercase tracking-wide text-vp-info">
                    {hrvReadiness ? t(hrvReadiness) : t('Not classified')}
                  </div>
                  <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.12em] text-vp-text/40">
                    {t('Saved with this workout session')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {rpeLoad !== null && (
            <div className="hardware-card border-vp-violet/20 bg-vp-violet/5 p-4">
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-vp-violet/10 pb-3">
                <div>
                  <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-vp-violet">{t('Perceived effort')}</div>
                  <div className="mt-1 text-[11px] font-mono uppercase tracking-[0.12em] text-vp-text/45">
                    {t('Subjective effort compared with the recorded load')}
                  </div>
                </div>
                <Activity size={16} className="text-vp-violet" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <MiniMetric label={t('RPE')} value={rpeScore ?? '--'} unit="/10" icon={<Activity size={11} />} colorClass="text-vp-violet" />
                <MiniMetric label={t('sRPE')} value={rpeLoad} unit="AU" icon={<Activity size={11} />} colorClass="text-vp-violet" />
                <div className="rounded-lg border border-vp-violet/15 bg-vp-bg/20 p-3">
                  <div className="mb-2 text-[9px] font-mono uppercase tracking-widest text-hw-muted">{t('Vs recorded load')}</div>
                  <div className="text-sm font-bold uppercase tracking-wide text-vp-violet">
                    {effortComparison
                      ? t(EFFORT_AGREEMENT_KEYS[effortComparison.agreement])
                      : t('Not enough rated sessions yet')}
                  </div>
                  {effortComparison && (
                    <div className="mt-1 text-[10px] font-mono uppercase tracking-[0.12em] text-vp-text/40">
                      {t('Perceived rank {perceived}% vs recorded {recorded}%', {
                        perceived: Math.round(effortComparison.rpePercentile * 100),
                        recorded: Math.round(effortComparison.trimpPercentile * 100),
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="hardware-card border-hw-muted/20 p-4">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-vp-text/5 pb-3">
              <div className="text-[10px] text-hw-muted uppercase font-mono flex items-center gap-2">
                <Activity size={10} className="text-hw-accent" /> {t('Heart Rate Zones')}
              </div>
              <button
                onClick={() => setShowZoneBpm(!showZoneBpm)}
                className="text-[8px] font-mono text-hw-accent hover:text-vp-text transition-colors uppercase tracking-widest border border-hw-accent/30 px-2 py-1 rounded"
              >
                {t(showZoneBpm ? 'Hide BPM' : 'Show BPM')}
              </button>
            </div>
            <div className="space-y-3">
              {fullStats.zones.map((zone: WorkoutZoneStat) => (
                <div key={zone.label} className="flex items-center justify-between text-[10px] font-mono">
                  <div className="flex flex-col w-32">
                    <span className={`uppercase ${zone.color}`}>{zone.label}</span>
                    {showZoneBpm && <span className="text-[8px] text-hw-muted mt-0.5">{zone.range} BPM</span>}
                  </div>
                  <div className="flex-1 h-1.5 bg-vp-accent/5 rounded-full mx-4 overflow-hidden">
                    <div
                      className={`h-full bg-current ${zone.color.replace('text-', 'bg-')}`}
                      style={{ width: `${zone.percent}%` }}
                    />
                  </div>
                  <span className="text-vp-text w-12 text-right">{zone.time}</span>
                  <span className="text-hw-muted w-10 text-right opacity-50">{zone.percent}%</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            {isDetailReady ? (
              <StackedWorkoutChart
                data={chartHistory}
                stats={{
                  avgHr: session.stats.avgHr,
                  maxHr: session.stats.maxHr,
                  avgPower: session.stats.avgPower,
                  maxPower: session.stats.maxPower,
                  avgCadence: session.stats.avgCadence,
                  maxCadence: session.stats.maxCadence,
                  avgSpeed: toNumber(fullStats.avgSpeed),
                  maxSpeed: toNumber(fullStats.maxSpeed),
                  avgResistance: fullStats.avgResistance,
                  maxResistance: fullStats.maxResistance,
                }}
              />
            ) : (
              <div className="h-[420px] w-full bg-vp-bg/20 rounded-xl flex items-center justify-center border border-vp-text/5">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-2 border-hw-accent border-t-transparent rounded-full animate-spin" />
                  <span className="text-[10px] font-mono text-hw-muted uppercase tracking-widest">{t('Generating Telemetry...')}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>

    {isShareModalOpen && (
      <ShareWorkoutCardModal
        session={session}
        allSessions={allSessions}
        previousSession={previousSession}
        maxHr={maxHr}
        onClose={() => setIsShareModalOpen(false)}
      />
    )}
  </>
  );
};
