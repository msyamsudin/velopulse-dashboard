import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { HistorySummary } from './HistorySummary';
import type { ComparisonSummary, GlobalSummary, IntensitySummary, PowerZoneShare, SummaryInsights } from '@/lib/history-types';
import type { TrainingLoadMetrics } from '@/lib/training-load';

// Kunci locale agar format angka (mis. 3,980 kcal) deterministik.
beforeEach(() => {
  try {
    window.localStorage.setItem('velopulse-locale', 'en');
  } catch {
    // penyimpanan tidak tersedia — provider memakai bahasa browser
  }
});

const globalSummary: GlobalSummary = {
  totalDistance: '214.37',
  totalCalories: 3980,
  totalDuration: '6:42:10',
  totalSessions: 12,
  totalTrainingLoad: 512.4,
  hrrSessions: 3,
  avgHrr: 24,
  bestHrr: 31,
  hrrSeries: [21, 24, 27],
};

const summaryInsights: SummaryInsights = {
  avgDistancePerSession: '17.9',
  avgDurationPerSession: '33:30',
  activeDaysLabel: '22/30 days',
  currentStreakLabel: '4 days',
};

const comparisonSummary: ComparisonSummary = {
  label: 'vs previous 30 days',
  headline: 'distance up 18%',
  metrics: { distance: 214.37, calories: 3980, duration: 402, sessions: 12, trimp: 512.4 },
  deltas: {
    distance: { value: 18, direction: 'up', hasBaseline: true },
    calories: { value: -4, direction: 'down', hasBaseline: true },
    duration: { value: 9, direction: 'up', hasBaseline: true },
    sessions: { value: 0, direction: 'flat', hasBaseline: true },
    trimp: { value: 22, direction: 'up', hasBaseline: true },
  },
};

const powerZones: PowerZoneShare[] = [
  { label: 'Z1', name: 'Recovery', color: 'bg-hw-muted', range: '<110', seconds: 600, percent: 20, time: '10:00' },
  { label: 'Z2', name: 'Endurance', color: 'bg-blue-400', range: '110-150', seconds: 900, percent: 30, time: '15:00' },
  { label: 'Z3', name: 'Tempo', color: 'bg-green-400', range: '150-180', seconds: 600, percent: 20, time: '10:00' },
  { label: 'Z4', name: 'Threshold', color: 'bg-yellow-400', range: '180-210', seconds: 450, percent: 15, time: '07:30' },
  { label: 'Z5', name: 'VO2 Max', color: 'bg-orange-500', range: '210-240', seconds: 240, percent: 8, time: '04:00' },
  { label: 'Z6', name: 'Anaerobic', color: 'bg-red-500', range: '240-300', seconds: 150, percent: 5, time: '02:30' },
  { label: 'Z7', name: 'Neuro', color: 'bg-purple-500', range: '>300', seconds: 60, percent: 2, time: '01:00' },
];

const intensity: IntensitySummary = {
  zones: [
    { label: 'Z1', range: '<95', seconds: 600, percent: 20, time: '10:00' },
    { label: 'Z2', range: '95-114', seconds: 1500, percent: 50, time: '25:00' },
    { label: 'Z3', range: '114-133', seconds: 570, percent: 19, time: '09:30' },
    { label: 'Z4', range: '133-152', seconds: 270, percent: 9, time: '04:30' },
    { label: 'Z5', range: '>152', seconds: 60, percent: 2, time: '01:00' },
  ],
  countedSeconds: 3000,
  powerZones,
  powerCountedSeconds: 3000,
  hasFtp: true,
};

const trainingLoadMetrics: TrainingLoadMetrics = {
  acuteLoad: 120,
  chronicLoad: 110,
  acuteChronicRatio: 1.09,
  monotony: 1.2,
  strain: 144,
  trainingDays: 5,
  recommendation: 'Maintain',
};

const baseProps = {
  intensity,
  summaryPeriod: 'daily' as const,
  setSummaryPeriod: () => {},
  summaryRange: '30d' as const,
  setSummaryRange: () => {},
  weeklyMetric: 'distance' as const,
  setWeeklyMetric: () => {},
  normalizedChartData: [],
  summaryInsights: null,
  comparisonSummary: null,
  trainingLoadMetrics,
};

describe('HistorySummary', () => {
  it('keeps the range selector usable when the range holds no sessions', () => {
    const setSummaryRange = vi.fn();
    render(
      <I18nProvider>
        <HistorySummary {...baseProps} globalSummary={null} setSummaryRange={setSummaryRange} />
      </I18nProvider>
    );

    expect(screen.getByText('No sessions in this range')).toBeInTheDocument();
    expect(screen.getByText('Try a wider range or record a workout')).toBeInTheDocument();

    const ranges = screen.getAllByRole('radio');
    expect(ranges).toHaveLength(5);
    fireEvent.click(screen.getByRole('radio', { name: 'ALL' }));
    expect(setSummaryRange).toHaveBeenCalledWith('all');
  });

  it('renders the range totals once, with a caption', () => {
    render(
      <I18nProvider>
        <HistorySummary {...baseProps} globalSummary={globalSummary} summaryInsights={summaryInsights} />
      </I18nProvider>
    );

    expect(screen.getByText('214.4')).toBeInTheDocument();
    expect(screen.getByText('6:42:10')).toBeInTheDocument();
    expect(screen.getByText(/^3[.,]980$/)).toBeInTheDocument();
    expect(screen.getByText('512')).toBeInTheDocument();
    expect(screen.getByText('17.9', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('22/30 days', { exact: false })).toBeInTheDocument();
  });

  it('renders deltas against the previous period when a baseline exists', () => {
    render(
      <I18nProvider>
        <HistorySummary
          {...baseProps}
          globalSummary={globalSummary}
          summaryInsights={summaryInsights}
          comparisonSummary={comparisonSummary}
        />
      </I18nProvider>
    );

    expect(screen.getByText('18%')).toBeInTheDocument();
    expect(screen.getByText('22%')).toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.queryByText('No comparison')).not.toBeInTheDocument();
  });

  it('reports "No comparison" instead of a new baseline on the all-time range', () => {
    render(
      <I18nProvider>
        <HistorySummary
          {...baseProps}
          globalSummary={globalSummary}
          summaryInsights={summaryInsights}
          summaryRange="all"
        />
      </I18nProvider>
    );

    expect(screen.getAllByText('No comparison').length).toBeGreaterThan(0);
    expect(screen.queryByText('New baseline')).not.toBeInTheDocument();
  });

  it('shows the compact load block with target band and HRR row', () => {
    render(
      <I18nProvider>
        <HistorySummary {...baseProps} globalSummary={globalSummary} summaryInsights={summaryInsights} />
      </I18nProvider>
    );

    expect(screen.getAllByText('Maintain')).toHaveLength(1);
    expect(screen.getByText('Target next week')).toBeInTheDocument();
    expect(screen.getByText('88–143')).toBeInTheDocument();
    expect(screen.getByText('1.09')).toBeInTheDocument();

    expect(screen.getByText(/Avg HRR/)).toBeInTheDocument();
    expect(screen.getByText(/Best HRR/)).toBeInTheDocument();
    expect(screen.getByText('24')).toBeInTheDocument();
    expect(screen.getByText('31')).toBeInTheDocument();
    expect(screen.getByText('+4')).toBeInTheDocument();
  });

  it('renders intensity as compact heart-rate and power zone bars', () => {
    render(
      <I18nProvider>
        <HistorySummary {...baseProps} globalSummary={globalSummary} summaryInsights={summaryInsights} />
      </I18nProvider>
    );

    expect(screen.getByRole('img', { name: 'Time in heart-rate zones' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Power zones' })).toBeInTheDocument();
    expect(screen.getByText('Power zones')).toBeInTheDocument();
    // Z5 ada di legenda HR dan daya; Z7 hanya ada di legenda daya.
    expect(screen.getAllByText('Z5').length).toBeGreaterThan(0);
    expect(screen.getByText('Z7')).toBeInTheDocument();
    expect(screen.queryByText('Zone mix by session type')).not.toBeInTheDocument();
    expect(screen.queryByText('Easy volume')).not.toBeInTheDocument();
  });

  it('keeps only the essential Summary blocks', () => {
    render(
      <I18nProvider>
        <HistorySummary {...baseProps} globalSummary={globalSummary} summaryInsights={summaryInsights} />
      </I18nProvider>
    );

    expect(screen.queryByText('Advanced analysis')).not.toBeInTheDocument();
    expect(screen.queryByText('Consistency Map')).not.toBeInTheDocument();
    expect(screen.queryByText('Load detail')).not.toBeInTheDocument();
    expect(screen.queryByText('Per body mass')).not.toBeInTheDocument();
    expect(screen.queryByText('Body trend')).not.toBeInTheDocument();
    expect(screen.queryByText('Repetition risk')).not.toBeInTheDocument();
  });

  it('renders the power-zone view only once an FTP is set', () => {
    const { rerender } = render(
      <I18nProvider>
        <HistorySummary {...baseProps} globalSummary={globalSummary} summaryInsights={summaryInsights} />
      </I18nProvider>
    );
    expect(screen.getByRole('img', { name: 'Power zones' })).toBeInTheDocument();

    rerender(
      <I18nProvider>
        <HistorySummary
          {...baseProps}
          intensity={{ ...intensity, powerZones: [], powerCountedSeconds: 0, hasFtp: false }}
          globalSummary={globalSummary}
          summaryInsights={summaryInsights}
        />
      </I18nProvider>
    );

    expect(screen.getByText('Set your FTP to see power zones.')).toBeInTheDocument();
    // Tidak boleh ada angka zona yang bocor dari gerbang FTP tertutup.
    expect(screen.queryByText('Z6')).not.toBeInTheDocument();
    expect(screen.queryByText('Z7')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Power zones' })).not.toBeInTheDocument();
  });

  it('reports missing power data instead of an empty power bar', () => {
    render(
      <I18nProvider>
        <HistorySummary
          {...baseProps}
          intensity={{ ...intensity, powerZones: [], powerCountedSeconds: 0 }}
          globalSummary={globalSummary}
          summaryInsights={summaryInsights}
        />
      </I18nProvider>
    );

    expect(screen.getByText('No power data in this range')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Power zones' })).not.toBeInTheDocument();
  });

  it('degrades gracefully when no session in the range has heart-rate data', () => {
    render(
      <I18nProvider>
        <HistorySummary
          {...baseProps}
          intensity={{
            ...intensity,
            zones: intensity.zones.map(zone => ({ ...zone, seconds: 0, percent: 0, time: '00:00' })),
            countedSeconds: 0,
          }}
          globalSummary={globalSummary}
          summaryInsights={summaryInsights}
        />
      </I18nProvider>
    );

    expect(screen.getByText('No heart-rate data in this range')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Time in heart-rate zones' })).not.toBeInTheDocument();
  });
});
