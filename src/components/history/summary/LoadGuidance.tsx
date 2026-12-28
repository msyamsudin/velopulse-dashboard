import { Activity } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { GlobalSummary } from '@/lib/history-types';
import type { TrainingLoadMetrics } from '@/lib/training-load';
import { HeartRateRecovery } from './HeartRateRecovery';

interface LoadGuidanceProps {
  trainingLoadMetrics: TrainingLoadMetrics;
  globalSummary: GlobalSummary;
  loadRatio: number | null;
  loadRatioStatus: string;
}

const statusTone = (loadRatio: number | null) => {
  if (loadRatio === null) return 'border-vp-text/12 bg-vp-accent/5 text-vp-text/55';
  if (loadRatio < 0.8) return 'border-vp-info/25 bg-vp-info/10 text-vp-info';
  if (loadRatio <= 1.3) return 'border-vp-positive/25 bg-vp-positive/10 text-vp-positive';
  if (loadRatio <= 1.5) return 'border-vp-warning/25 bg-vp-warning/10 text-vp-warning';
  return 'border-vp-danger/25 bg-vp-danger/10 text-vp-danger';
};

const recommendationTone = (recommendation: TrainingLoadMetrics['recommendation']) => {
  if (recommendation === 'Recovery') return 'border-vp-warning/30 bg-vp-warning/10 text-vp-warning';
  if (recommendation === 'Build') return 'border-vp-info/30 bg-vp-info/10 text-vp-info';
  return 'border-vp-positive/30 bg-vp-positive/10 text-vp-positive';
};

/**
 * Blok beban dan pemulihan: tiga angka inti (minggu ini, biasanya, target),
 * status rasio beban, rekomendasi, dan baris HRR bila ada. Grafik beban
 * mingguan dan panel detail panjang dihapus agar tetap ringkas.
 */
export const LoadGuidance = ({
  trainingLoadMetrics,
  globalSummary,
  loadRatio,
  loadRatioStatus,
}: LoadGuidanceProps) => {
  const { t } = useI18n();
  const { acuteLoad, chronicLoad } = trainingLoadMetrics;
  // Batas yang menjaga rasio beban mingguan tetap di zona seimbang.
  const targetLow = chronicLoad > 0 ? Math.round(chronicLoad * 0.8) : null;
  const targetHigh = chronicLoad > 0 ? Math.round(chronicLoad * 1.3) : null;

  const cells = [
    { key: 'acute', label: t('This week'), value: `${acuteLoad}`, detail: t('Total load in the last 7 days') },
    { key: 'chronic', label: t('Usual week'), value: `${chronicLoad}`, detail: t('Your 3-week baseline') },
    {
      key: 'target',
      label: t('Target next week'),
      value: targetLow === null || targetHigh === null ? '--' : `${targetLow}–${targetHigh}`,
      detail: t('Balanced zone is 0.8 to 1.3'),
    },
  ];

  return (
    <section className="rounded-xl border border-vp-info/20 bg-vp-info/5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vp-info/10 pb-3">
        <div>
          <div className="flex items-center gap-2 text-[9px] font-mono uppercase tracking-[0.2em] text-vp-info">
            <Activity size={12} />
            {t('Load & recovery')}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 font-mono text-[10px] uppercase tracking-[0.12em] text-vp-text/45">
            <span>{t('7-day load compared with a 3-week baseline')}</span>
            {loadRatio !== null && (
              <>
                <span className="text-vp-text/20">·</span>
                <span>
                  {t('Load Ratio')} <b className="text-vp-text/75 tabular-nums">{loadRatio.toFixed(2)}</b>
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded border px-2.5 py-1 text-[9px] font-mono font-bold uppercase tracking-[0.14em] ${statusTone(loadRatio)}`}>
            {loadRatioStatus}
          </span>
          <span className={`rounded border px-2.5 py-1 text-[9px] font-mono font-bold uppercase tracking-[0.14em] ${recommendationTone(trainingLoadMetrics.recommendation)}`}>
            {t(trainingLoadMetrics.recommendation)}
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {cells.map(cell => (
          <div key={cell.key} className="rounded-xl border border-vp-info/15 bg-vp-bg/20 px-4 py-3">
            <div className="text-[8px] text-hw-muted uppercase font-mono tracking-[0.2em]">{cell.label}</div>
            <div className="mt-1 text-2xl font-bold font-mono text-vp-info tabular-nums">
              {cell.value} <span className="text-[9px] font-normal text-vp-text/35">TRIMP</span>
            </div>
            <div className="mt-1 text-[9px] font-mono uppercase tracking-[0.12em] text-vp-text/40">{cell.detail}</div>
          </div>
        ))}
      </div>

      {globalSummary.hrrSessions > 0 && (
        <div className="mt-3 rounded-xl border border-vp-positive/15 bg-vp-positive/5 px-4 py-2.5">
          <HeartRateRecovery globalSummary={globalSummary} />
        </div>
      )}
    </section>
  );
};
