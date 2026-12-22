import { Trophy, Award } from 'lucide-react';
import type { WorkoutSession } from '@/store/useWorkoutStore';
import { getUpcomingMilestones } from '@/lib/milestone-records';
import { useI18n } from '@/i18n';

interface MilestoneProgressBannerProps {
  sessions: WorkoutSession[];
}

/**
 * Upcoming all-time milestones. Lives in the Records tab (not Summary): it is
 * cumulative, all-time information while the Summary reports on a range.
 */
export const MilestoneProgressBanner = ({ sessions }: MilestoneProgressBannerProps) => {
  const { t, locale } = useI18n();
  const upcoming = getUpcomingMilestones(sessions);

  if (upcoming.length === 0) return null;

  return (
    <div className="rounded-xl border border-vp-text/8 bg-gradient-to-r from-vp-bg/40 via-vp-bg/20 to-vp-bg/40 p-4">
      <div className="mb-3 flex items-center justify-between gap-3 border-b border-vp-text/5 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-vp-warning/10 border border-vp-warning/20 text-vp-warning">
            <Trophy size={14} />
          </div>
          <div>
            <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-hw-muted flex items-center gap-2">
              {t('Upcoming Milestones')}
            </div>
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-vp-text/50">
              {t('Targets on your cycling journey')}
            </div>
          </div>
        </div>
        <div className="text-[10px] font-mono uppercase tracking-widest text-hw-accent flex items-center gap-1">
          <Award size={12} /> {t('{count} Sessions Total', { count: sessions.length })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {upcoming.map(m => (
          <div
            key={m.type}
            className="rounded-xl border border-vp-text/8 bg-vp-accent/[0.02] p-3 flex flex-col justify-between relative overflow-hidden"
          >
            {/* Ambient Background Gradient for high progress */}
            {m.progressPercent >= 75 && (
              <div className="absolute top-0 right-0 w-24 h-24 bg-vp-warning/5 rounded-full blur-xl pointer-events-none" />
            )}

            <div>
              <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-widest text-hw-muted mb-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-sm">{m.icon}</span> {t(m.title)}
                </span>
                <span className="text-vp-text font-bold">{m.progressPercent}%</span>
              </div>

              <div className="mt-2 text-base font-bold font-mono text-vp-text tabular-nums">
                {m.current.toLocaleString(locale)}{' '}
                <span className="text-xs font-normal text-vp-text/40">/ {m.target.toLocaleString(locale)} {m.unit}</span>
              </div>
            </div>

            <div className="mt-3">
              {/* Progress Bar */}
              <div className="w-full h-1.5 rounded-full bg-vp-accent/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    m.progressPercent >= 80
                      ? 'bg-gradient-to-r from-vp-warning to-vp-warning shadow-[0_0_8px_rgba(251,191,36,0.5)]'
                      : 'bg-gradient-to-r from-hw-accent to-vp-info'
                  }`}
                  style={{ width: `${Math.max(m.progressPercent, 4)}%` }}
                />
              </div>

              <div className="mt-1.5 text-[9px] font-mono text-vp-text/40 flex items-center justify-between">
                <span>{t('{remaining} {unit} remaining', { remaining: m.remaining.toLocaleString(locale), unit: t(m.unit) })}</span>
                {m.progressPercent >= 90 && (
                  <span className="text-vp-warning font-bold animate-pulse">{t('Almost there!')}</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
