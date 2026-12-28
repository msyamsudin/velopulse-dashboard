import type { MetricKey } from '@/lib/history-types';

export const formatChartMetric = (metric: MetricKey, value: number) =>
  metric === 'distance' ? value.toFixed(1) : `${Math.round(value)}`;
