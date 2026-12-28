import { useI18n } from '@/i18n';
import type { TrainingLoadMetrics } from '@/lib/training-load';
import type { ComparisonSummary, GlobalSummary, HistoryChartPoint, IntensitySummary, MetricKey, SummaryInsights } from '@/lib/history-types';
import type { SummaryPeriod, SummaryRange } from './summary/constants';
import { useHistorySummary } from './summary/useHistorySummary';
import { SummaryHeader } from './summary/SummaryHeader';
import { RangeTotals } from './summary/RangeTotals';
import { TrendChart } from './summary/TrendChart';
import { IntensityDistribution } from './summary/IntensityDistribution';
import { LoadGuidance } from './summary/LoadGuidance';

export interface HistorySummaryProps {
  globalSummary: GlobalSummary | null;
  intensity: IntensitySummary;
  summaryPeriod: SummaryPeriod;
  setSummaryPeriod: (period: SummaryPeriod) => void;
  summaryRange: SummaryRange;
  setSummaryRange: (range: SummaryRange) => void;
  weeklyMetric: MetricKey;
  setWeeklyMetric: (metric: MetricKey) => void;
  normalizedChartData: HistoryChartPoint[];
  summaryInsights: SummaryInsights | null;
  comparisonSummary: ComparisonSummary | null;
  trainingLoadMetrics: TrainingLoadMetrics;
}

const capitalize = (value: string) => (value ? value[0].toUpperCase() + value.slice(1) : value);

/**
 * Summary versi ringkas: empat blok inti saja.
 *   1. RangeTotals    total rentang + perbandingan periode sebelumnya
 *   2. TrendChart     satu metrik pada satu garis waktu
 *   3. Intensity      bar zona detak jantung dan zona daya
 *   4. LoadGuidance   beban mingguan, rasio, rekomendasi, dan HRR
 *
 * Header tetap dirender tanpa data supaya pemilih rentang tidak hilang.
 */
export const HistorySummary = ({
  globalSummary,
  intensity,
  summaryPeriod,
  setSummaryPeriod,
  summaryRange,
  setSummaryRange,
  weeklyMetric,
  setWeeklyMetric,
  normalizedChartData,
  summaryInsights,
  comparisonSummary,
  trainingLoadMetrics,
}: HistorySummaryProps) => {
  const { t } = useI18n();
  const {
    denseData,
    compactLabels,
    labelInterval,
    primaryMetric,
    chartData,
    unit,
    metricColor,
    effectiveChartType,
    activePeriods,
    averageLine,
    peakPoint,
    periodLabel,
    rangeLabel,
    loadRatio,
    loadRatioStatus,
    loadAnalysisSummary,
  } = useHistorySummary({
    summaryPeriod,
    summaryRange,
    weeklyMetric,
    normalizedChartData,
    trainingLoadMetrics,
  });

  // Guard setelah hook agar urutan hook stabil di semua render.
  if (!globalSummary) {
    return (
      <div className="pb-8 flex flex-col gap-4">
        <SummaryHeader
          summaryRange={summaryRange}
          setSummaryRange={setSummaryRange}
          sessionCount={0}
          rangeLabel={rangeLabel}
          headline={t('No sessions in this range')}
        />
        <div className="rounded-xl border border-dashed border-vp-text/12 px-4 py-10 text-center">
          <div className="text-[10px] font-mono uppercase tracking-widest text-hw-muted">
            {t('Try a wider range or record a workout')}
          </div>
        </div>
      </div>
    );
  }

  const comparisonSentence = comparisonSummary
    ? `${comparisonSummary.headline} ${comparisonSummary.label}`
    : '';
  const headline = capitalize(
    [comparisonSentence, loadAnalysisSummary].filter(Boolean).join(' · ')
  );

  return (
    <div className="pb-8 flex flex-col gap-4">
      <SummaryHeader
        summaryRange={summaryRange}
        setSummaryRange={setSummaryRange}
        sessionCount={globalSummary.totalSessions}
        rangeLabel={rangeLabel}
        headline={headline}
      />

      <RangeTotals
        globalSummary={globalSummary}
        comparisonSummary={comparisonSummary}
        summaryInsights={summaryInsights}
      />

      <TrendChart
        summaryPeriod={summaryPeriod}
        setSummaryPeriod={setSummaryPeriod}
        weeklyMetric={weeklyMetric}
        setWeeklyMetric={setWeeklyMetric}
        chartData={chartData}
        denseData={denseData}
        compactLabels={compactLabels}
        labelInterval={labelInterval}
        activePeriods={activePeriods}
        peakPoint={peakPoint}
        averageLine={averageLine}
        unit={unit}
        metricColor={metricColor}
        periodLabel={periodLabel}
        rangeLabel={rangeLabel}
        primaryMetric={primaryMetric}
        effectiveChartType={effectiveChartType}
      />

      <IntensityDistribution intensity={intensity} />

      <LoadGuidance
        trainingLoadMetrics={trainingLoadMetrics}
        globalSummary={globalSummary}
        loadRatio={loadRatio}
        loadRatioStatus={loadRatioStatus}
      />
    </div>
  );
};
