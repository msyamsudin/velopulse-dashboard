import { motion } from 'motion/react';
import { Heart, Award, Activity, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import { hrrLevelKey } from '@/lib/hrr';

interface HrrModalProps {
  status: 'idle' | 'detecting' | 'buffer' | 'measuring' | 'complete';
  bufferTime: number;
  measureTime: number;
  startHr: number | null;
  endHr: number | null;
  hrrScore: number | null;
  classification: string | null;
  currentHr: number;
  onClose: () => void;
}

export const HrrModal = ({
  status,
  bufferTime,
  measureTime,
  startHr,
  endHr,
  hrrScore,
  classification,
  currentHr,
  onClose,
}: HrrModalProps) => {
  const { t } = useI18n();
  if (status === 'idle' || status === 'detecting') return null;

  const getScoreColor = (score: number) => {
    if (score >= 29) return 'text-vp-accent border-vp-accent/30 bg-vp-accent/5';
    if (score >= 18) return 'text-vp-positive border-vp-positive/30 bg-vp-positive/5';
    if (score >= 12) return 'text-vp-warning border-vp-warning/30 bg-vp-warning/5';
    return 'text-vp-danger border-vp-danger/30 bg-vp-danger/5';
  };

  const getPercentage = () => {
    if (status === 'buffer') return (bufferTime / 10) * 100;
    if (status === 'measuring') return (measureTime / 120) * 100;
    return 100;
  };

  return (
    <div className="fixed inset-0 z-150 flex items-center justify-center bg-vp-bg/85 backdrop-blur-md p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        transition={{ type: 'spring', damping: 25, stiffness: 180 }}
        className="relative w-full max-w-md overflow-hidden rounded-2xl border border-vp-text/10 bg-hw-card p-6 shadow-2xl backdrop-blur-xl"
        style={{
          boxShadow: '0 20px 50px var(--color-vp-overlay), 0 0 0 1px var(--color-vp-border) inset',
        }}
      >
        {/* Background glow effects */}
        <div className="absolute -right-20 -top-20 -z-10 h-40 w-40 rounded-full bg-vp-danger/10 blur-[80px]" />
        <div className="absolute -left-20 -bottom-20 -z-10 h-40 w-40 rounded-full bg-vp-positive/10 blur-[80px]" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-hw-muted hover:bg-vp-accent/5 hover:text-vp-text transition-colors cursor-pointer"
        >
          <X size={18} />
        </button>

        {/* Title */}
        <div className="mb-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-hw-accent/20 bg-hw-accent/5 px-3 py-1 text-[10px] font-mono uppercase tracking-[0.16em] text-hw-accent">
            <Activity size={10} className="animate-pulse" />
            {t('Heart Rate Recovery')}
          </div>
          <h2 className="mt-3 text-lg font-bold text-vp-text tracking-wide">
            {status === 'buffer' && t('Recovery preparation')}
            {status === 'measuring' && t('Measuring recovery')}
            {status === 'complete' && t('Recovery analysis result')}
          </h2>
        </div>

        {/* Phase content */}
        <div className="flex flex-col items-center justify-center py-4">
          {status !== 'complete' ? (
            <div className="relative flex items-center justify-center">
              {/* Progress Circle SVG */}
              <svg className="h-44 w-44 -rotate-90">
                <circle
                  cx="88"
                  cy="88"
                  r="78"
                  stroke="var(--color-vp-grid)"
                  strokeWidth="6"
                  fill="transparent"
                />
                <motion.circle
                  cx="88"
                  cy="88"
                  r="78"
                  stroke={status === 'buffer' ? 'var(--color-vp-warning)' : 'var(--color-vp-positive)'}
                  strokeWidth="6"
                  fill="transparent"
                  strokeDasharray="490"
                  animate={{
                    strokeDashoffset: (490 - (490 * getPercentage()) / 100),
                  }}
                  transition={{ duration: 0.3 }}
                />
              </svg>

              {/* Heart and Text inside circle */}
              <div className="absolute flex flex-col items-center justify-center text-center">
                <Heart
                  size={36}
                  className={`animate-pulse ${status === 'buffer' ? 'text-vp-warning' : 'text-vp-positive'}`}
                  fill="currentColor"
                />
                <span className="mt-2 font-mono text-3xl font-black text-vp-text">
                  {status === 'buffer' ? bufferTime : measureTime}
                  <span className="text-xs font-normal text-vp-text/50 align-baseline">s</span>
                </span>
                <span className="text-[9px] font-mono uppercase tracking-wider text-hw-muted">
                  {status === 'buffer' ? t('Preparation') : t('Measuring')}
                </span>
              </div>
            </div>
          ) : (
            /* Complete screen */
            <div className="w-full space-y-5 text-center">
              <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-vp-positive/10 border border-vp-positive/20 text-vp-positive">
                <Award size={32} />
              </div>

              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-hw-muted">{t('Your HRR score')}</div>
                <div className="mt-1 font-mono text-6xl font-black tracking-tight text-vp-text">
                  {hrrScore}
                  <span className="text-lg font-normal text-vp-text/45 ml-1">bpm</span>
                </div>
              </div>

              {/* Diagnosis box */}
              {hrrScore !== null && (
                <div className={`mx-auto max-w-[280px] rounded-xl border p-3 text-center ${getScoreColor(hrrScore)}`}>
                  <div className="text-[9px] font-mono uppercase tracking-[0.14em] opacity-60">{t('Heart classification')}</div>
                  <div className="mt-0.5 text-sm font-extrabold tracking-wide uppercase">{t(hrrLevelKey(classification))}</div>
                </div>
              )}

              {/* Stats detail */}
              <div className="grid grid-cols-2 gap-4 rounded-xl border border-vp-text/5 bg-vp-accent/2 p-3 font-mono text-xs w-full">
                <div className="border-r border-vp-text/5 pr-2">
                  <div className="text-hw-muted text-[9px] uppercase tracking-wider">{t('Peak HR (start)')}</div>
                  <div className="mt-1 text-sm font-bold text-vp-text">{startHr} BPM</div>
                </div>
                <div className="pl-2">
                  <div className="text-hw-muted text-[9px] uppercase tracking-wider">{t('HR after 2 min')}</div>
                  <div className="mt-1 text-sm font-bold text-vp-text">{endHr} BPM</div>
                </div>
              </div>
            </div>
          )}

          {/* Real-time heart rate preview below circle during active phases */}
          {status !== 'complete' && (
            <div className="mt-6 flex items-center gap-3 rounded-full border border-vp-text/5 bg-vp-accent/2 px-4 py-2">
              <div className="h-2 w-2 rounded-full bg-vp-danger animate-ping" />
              <span className="font-mono text-xs text-hw-muted">
                {t('Current heart rate:')} <strong className="text-vp-text">{currentHr || '--'} BPM</strong>
              </span>
            </div>
          )}

          {/* Advice/Tip text */}
          <p className="mt-6 text-center text-xs leading-relaxed text-hw-muted px-4">
            {status === 'buffer' && t('Return the pedals to 0. Find your most comfortable resting position now (sit back or lean).')}
            {status === 'measuring' && t('Breathe slowly and deeply. Stay still, relaxed, and limit body movement.')}
            {status === 'complete' && hrrScore !== null && (
              hrrScore >= 18
                ? t('Good heart recovery capacity! This shows your cardiovascular system is working efficiently.')
                : t('Recovery score is a little low. Build your cardio gradually or make sure you rest enough.')
            )}
          </p>
        </div>

        {/* Action Button at footer */}
        {status === 'complete' && (
          <div className="mt-4">
            <button
              onClick={onClose}
              className="w-full rounded-xl bg-hw-accent py-3.5 text-hw-bg font-bold hover:opacity-90 transition-opacity cursor-pointer"
            >
              {t('FINISH & SAVE SESSION')}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
};
