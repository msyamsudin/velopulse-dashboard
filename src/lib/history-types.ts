import type { TrainingLoadMetrics, TrainingLoadResult } from '@/lib/training-load';
import type { PowerZoneShare } from '@/lib/power-zones';
import type { WorkoutSession } from '@/store/useWorkoutStore';

export type { WorkoutSession };
// Re-exported so view components import every Summary payload type from one
// place, the same way WorkoutSession is exposed here.
export type { PowerZoneShare, PowerZoneSummary } from '@/lib/power-zones';

export type MetricKey = 'distance' | 'calories' | 'duration' | 'cadence' | 'trimp';

export interface WorkoutZoneStat {
  label: string;
  min: number;
  max: number;
  seconds: number;
  color: string;
  range: string;
  percent: number;
  time: string;
}

/** Result of `calculateFullStats` for a single workout session. */
export interface FullWorkoutStats {
  avgHr: number;
  maxHr: number;
  avgPower: number;
  maxPower: number;
  avgCadence: number;
  maxCadence: number;
  hrrScore?: number | null;
  hrrClassification?: string | null;
  avgSpeed: string;
  maxSpeed: string;
  totalDistance: string;
  totalCalories: number;
  /** Raw (unrounded) distance in km for lossless aggregation. */
  totalDistanceKm: number;
  avgResistance: number;
  maxResistance: number;
  moveMinutes: number;
  trainingLoad: TrainingLoadResult;
  zones: WorkoutZoneStat[];
}

export interface DailySummaryDay {
  date: string;
  label: string;
  shortDate: string;
  distance: number;
  calories: number;
  durationSeconds: number;
  trimp: number;
  sessions: number;
  cadence: number;
  isToday: boolean;
  hasData: boolean;
}

export interface PeriodSummaryEntry {
  key?: string;
  label: string;
  sortKey?: number;
  totalDistance: number;
  totalCalories: number;
  totalDuration: number;
  totalTrainingLoad: number;
  sessionCount: number;
  avgHr?: number;
  avgPower?: number;
  avgCadence?: number;
}

export interface HistoryChartPoint {
  date?: string;
  displayLabel: string;
  subLabel: string;
  distance: number;
  calories: number;
  duration: number;
  cadence: number;
  trimp: number;
  sessions: number;
  hasData: boolean;
  isHighlight: boolean;
  isToday?: boolean;
}

/** One HR zone's share of the recorded range. */
export interface ZoneShare {
  /** Zone label, e.g. "Z3". */
  label: string;
  /** Absolute bpm range for the rider, e.g. "<95" or "114-133". */
  range: string;
  seconds: number;
  /** Share of the counted zone time (Z1–Z5), rounded. */
  percent: number;
  /** Zone seconds formatted as mm:ss / h:mm:ss. */
  time: string;
}

/** Komposisi intensitas rentang terpilih: zona detak jantung dan zona daya. */
export interface IntensitySummary {
  zones: ZoneShare[];
  /** Total detik di Z1–Z5; waktu di luar zona (pemanasan, HR putus) tidak dihitung. */
  countedSeconds: number;
  /** Distribusi zona daya Z1–Z7; kosong bila FTP belum diisi. */
  powerZones: PowerZoneShare[];
  /** Detik yang masuk zona daya (hanya sampel dengan power > 0). */
  powerCountedSeconds: number;
  /** False saat FTP belum diisi; UI menampilkan ajakan mengisi FTP. */
  hasFtp: boolean;
}

export interface GlobalSummary {
  totalDistance: string;
  totalCalories: number;
  totalDuration: string;
  totalSessions: number;
  totalTrainingLoad: number;
  hrrSessions: number;
  avgHrr: number | null;
  bestHrr: number | null;
  /** HRR scores of the range in chronological order, for the trend sparkline. */
  hrrSeries: number[];
}

export interface SummaryInsights {
  avgDistancePerSession: string;
  avgDurationPerSession: string;
  activeDaysLabel: string;
  currentStreakLabel: string;
}

export interface MetricDelta {
  value: number | null;
  direction: 'up' | 'down' | 'flat';
  hasBaseline: boolean;
}

export interface ComparisonMetrics {
  distance: number;
  calories: number;
  duration: number;
  sessions: number;
  trimp: number;
}

export interface ComparisonSummary {
  label: string;
  headline: string;
  metrics: ComparisonMetrics;
  deltas: Record<'distance' | 'calories' | 'duration' | 'sessions' | 'trimp', MetricDelta>;
}

export interface WorkoutHistoryData {
  calculateFullStats: (session: WorkoutSession) => FullWorkoutStats;
  globalSummary: GlobalSummary | null;
  intensity: IntensitySummary;
  normalizedChartData: HistoryChartPoint[];
  summaryInsights: SummaryInsights | null;
  comparisonSummary: ComparisonSummary | null;
  trainingLoadMetrics: TrainingLoadMetrics;
}
