import type { MetricKey } from '@/lib/history-types';
import { useI18n } from '@/i18n';
import { metricConfigByKey } from './constants';
import { formatChartMetric } from './format';
import type { AverageLine, HistoryChartDataPoint } from './useHistorySummary';

interface TrendBarChartProps {
  chartData: HistoryChartDataPoint[];
  denseData: boolean;
  compactLabels: boolean;
  activePeriods: number;
  peakPoint?: HistoryChartDataPoint;
  averageLine: AverageLine | null;
  unit: string;
  metricColor: string;
  primaryMetric: MetricKey;
}

export const TrendBarChart = ({
  chartData,
  denseData,
  compactLabels,
  activePeriods,
  peakPoint,
  averageLine,
  unit,
  metricColor,
  primaryMetric,
}: TrendBarChartProps) => {
  const { t } = useI18n();
  return (
    <div className="mt-2">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-vp-text/6 bg-vp-bg/20 px-4 py-2.5">
        <div className="flex items-center gap-4 text-[10px] font-mono uppercase tracking-[0.16em] text-vp-text/60">
          <span>{t('{count} active periods', { count: activePeriods })}</span>
          <span>{t('bar view')}</span>
          <span>{metricConfigByKey[primaryMetric].name}</span>
        </div>
        {peakPoint && (
          <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-vp-text/50">
            {t('Peak')}: <span style={{ color: metricColor }} className="font-bold">{formatChartMetric(primaryMetric, Number(peakPoint[primaryMetric]) || 0)}</span> {unit} · {peakPoint.displayLabel} {peakPoint.subLabel}
          </div>
        )}
      </div>
      <div className={`relative flex items-end min-h-[260px] h-[clamp(260px,40vh,420px)] w-full pb-2 ${denseData ? 'gap-px' : compactLabels ? 'gap-[2px]' : 'gap-1.5'}`}>
        {averageLine && (
          <div
            className="pointer-events-none absolute left-0 right-2 z-10 border-t border-dashed"
            style={{
              bottom: `${averageLine.pct}%`,
              borderColor: averageLine.config.color,
              opacity: 0.76,
            }}
          >
            <div
              className="absolute -top-5 right-0 rounded-md border border-vp-text/10 bg-vp-bg/75 px-2 py-0.5 text-[9px] font-mono uppercase tracking-[0.12em]"
              style={{ color: averageLine.config.color }}
            >
              AVG {averageLine.config.label} {averageLine.label}
            </div>
          </div>
        )}
        {chartData.map((day) => {
          return (
            <div key={day.date} className="flex flex-col items-center group" style={{ minWidth: 0, flex: '1 1 0', height: '100%' }}>

              <div className="w-full flex-1 min-h-0 relative flex items-end">
                <div className="absolute bottom-full left-1/2 z-10 mb-2 hidden w-48 -translate-x-1/2 rounded-xl border border-vp-text/10 bg-[#111] px-3 py-2 text-[10px] font-mono uppercase shadow-xl group-hover:block pointer-events-none">
                  <div className="text-vp-text/60">{day.displayLabel} {day.subLabel}</div>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                    <div style={{ color: metricConfigByKey[primaryMetric].color }}>{metricConfigByKey[primaryMetric].name}</div>
                    <div className="text-right text-vp-text">
                      {formatChartMetric(primaryMetric, Number(day[primaryMetric]) || 0)} {metricConfigByKey[primaryMetric].unit}
                    </div>
                    <div className="text-vp-text/40">{t('Sessions')}</div>
                    <div className="text-right text-vp-text">{day.sessions}</div>
                    <div className="text-vp-text/40">{t('Distance')}</div>
                    <div className="text-right text-vp-text">{day.distance.toFixed(1)} km</div>
                    <div className="text-vp-text/40">{t('Duration')}</div>
                    <div className="text-right text-vp-text">{day.duration} min</div>
                    <div className="text-vp-text/40">{t('Calories')}</div>
                    <div className="text-right text-vp-text">{day.calories} kcal</div>
                    <div className="text-vp-text/40">{t('Cadence')}</div>
                    <div className="text-right text-vp-text">{day.cadence} rpm</div>
                  </div>
                </div>

                <div className="w-full h-full relative flex items-end gap-px">
                  {(() => {
                    const config = metricConfigByKey[primaryMetric];
                    const pct = (day.scaledValue || 0) / 100;
                    return (
                      <div className="flex-1 h-full relative min-w-0">
                        <div
                          className="absolute bottom-0 w-full"
                          style={{ height: `${pct * 100}%`, minHeight: day.hasData ? '3px' : '0px' }}
                        >
                          {day.hasData ? (
                            <div
                              className="w-full h-full rounded-t-sm transition-all duration-500 group-hover:opacity-90"
                              style={{
                                background: day.isHighlight ? config.color : `rgba(${config.colorRgba},0.42)`,
                                borderTop: `1px solid rgba(${config.colorRgba},0.3)`,
                                borderLeft: `1px solid rgba(${config.colorRgba},0.3)`,
                                borderRight: `1px solid rgba(${config.colorRgba},0.3)`,
                                boxShadow: day.isHighlight ? `0 0 12px rgba(${config.colorRgba},0.5)` : 'none',
                              }}
                            />
                          ) : null}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="w-full h-px shrink-0" style={{ background: 'rgba(255,255,255,0.08)' }} />

              <div
                className={`shrink-0 text-[9px] font-mono font-bold uppercase tracking-wider mt-0.5 ${
                  day.isHighlight ? 'text-vp-text' : day.hasData ? 'text-vp-text/50' : 'text-vp-text/20'
                }`}
                style={day.isHighlight ? { color: metricColor } : {}}
              >
                {day.showLabel ? day.displayLabel : '\u00a0'}
              </div>

              <div className={`shrink-0 text-[8px] font-mono leading-none ${day.hasData ? 'text-vp-text/25' : 'text-vp-text/10'}`}>
                {day.showLabel ? day.subLabel : '\u00a0'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
