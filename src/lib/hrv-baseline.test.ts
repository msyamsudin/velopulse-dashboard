import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addHrvSample,
  clearHrvSamples,
  collectHrvSample,
  completeHrvMeasurement,
  HRV_BASELINE_MIN_SAMPLES,
  HRV_SAMPLES_STORAGE_KEY,
  loadHrvSamples,
  mergeHrvSamples,
  normalizeHrvSamples,
  resolveHrvReference,
  saveHrvSamples,
  type HrvSample,
} from './hrv-baseline';
import {
  activateCloudWorkspace,
  activateLocalWorkspace,
  workspaceStorageKey,
} from './workspace';

const at = (year: number, month: number, day: number) => new Date(year, month - 1, day, 8, 0);

const sample = (date: string, rmssd: number): HrvSample => ({ date, rmssd });

describe('normalizeHrvSamples', () => {
  const now = at(2026, 8, 16);

  it('returns an empty list for non-array input', () => {
    expect(normalizeHrvSamples(null, now)).toEqual([]);
    expect(normalizeHrvSamples({ date: '2026-08-10', rmssd: 50 }, now)).toEqual([]);
  });

  it('drops malformed, expired, future, and duplicate entries', () => {
    const raw = [
      null,
      { date: '2026-08-10', rmssd: 0 },
      { date: '2026-08-10', rmssd: -5 },
      { date: '2026-08-10', rmssd: Number.NaN },
      { date: '2026-02-30', rmssd: 50 },
      { date: '2026-08-17', rmssd: 50 },
      { date: '2026-07-18', rmssd: 50 },
      { date: '2026-07-19', rmssd: 42 },
      { date: '2026-08-10', rmssd: 50 },
      { date: '2026-08-10', rmssd: 55 },
    ];

    expect(normalizeHrvSamples(raw, now)).toEqual([
      sample('2026-07-19', 42),
      sample('2026-08-10', 55),
    ]);
  });

  it('sorts by date and keeps only the 7 most recent samples', () => {
    const raw = Array.from({ length: 10 }, (_, index) =>
      sample(`2026-08-${String(index + 1).padStart(2, '0')}`, 40 + index)
    );

    expect(normalizeHrvSamples([...raw].reverse(), now)).toEqual(
      raw.slice(-7)
    );
  });
});

describe('resolveHrvReference', () => {
  const now = at(2026, 8, 16);

  it('is building when fewer than 3 prior samples exist', () => {
    expect(resolveHrvReference([], now)).toEqual({
      status: 'building',
      reference: null,
      sampleCount: 0,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
    expect(
      resolveHrvReference(
        [sample('2026-08-13', 52), sample('2026-08-14', 50), sample('2026-08-16', 40)],
        now
      )
    ).toEqual({
      status: 'building',
      reference: null,
      sampleCount: 2,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
  });

  it('uses the median of prior days and excludes today sample', () => {
    expect(
      resolveHrvReference(
        [
          sample('2026-08-13', 52),
          sample('2026-08-14', 50),
          sample('2026-08-15', 48),
          sample('2026-08-16', 99),
        ],
        now
      )
    ).toEqual({
      status: 'ready',
      reference: 50,
      sampleCount: 3,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
  });

  it('averages the two middle values for an even sample count', () => {
    const state = resolveHrvReference(
      [
        sample('2026-08-12', 48),
        sample('2026-08-13', 50),
        sample('2026-08-14', 52),
        sample('2026-08-15', 55),
      ],
      now
    );
    expect(state.reference).toBe(51);
  });

  it('is stale when the latest prior sample is older than 14 days', () => {
    expect(
      resolveHrvReference(
        [
          sample('2026-07-25', 50),
          sample('2026-07-26', 52),
          sample('2026-07-27', 48),
        ],
        now
      )
    ).toEqual({
      status: 'stale',
      reference: null,
      sampleCount: 3,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
  });

  it('stays ready when the latest prior sample is exactly 14 days old', () => {
    const state = resolveHrvReference(
      [
        sample('2026-07-31', 50),
        sample('2026-08-01', 52),
        sample('2026-08-02', 48),
      ],
      now
    );
    expect(state.status).toBe('ready');
    expect(state.reference).toBe(50);
  });

  it('drops expired samples before deciding whether the reference is ready', () => {
    expect(
      resolveHrvReference(
        [
          sample('2026-07-18', 46),
          sample('2026-08-10', 50),
          sample('2026-08-12', 52),
        ],
        now
      )
    ).toEqual({
      status: 'building',
      reference: null,
      sampleCount: 2,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
  });

  it('calculates the median from the 7 most recent samples only', () => {
    const samples = [
      sample('2026-08-01', 10),
      sample('2026-08-02', 20),
      sample('2026-08-03', 30),
      sample('2026-08-04', 40),
      sample('2026-08-05', 50),
      sample('2026-08-06', 60),
      sample('2026-08-07', 70),
      sample('2026-08-08', 80),
    ];
    // Tujuh sampel terakhir: 20..80 → median 50.
    expect(resolveHrvReference(samples, now).reference).toBe(50);
  });
});

describe('addHrvSample', () => {
  const now = at(2026, 8, 16);

  it('replaces a sample on the same date instead of duplicating it', () => {
    const next = addHrvSample(
      [sample('2026-08-13', 52), sample('2026-08-14', 50)],
      sample('2026-08-14', 58),
      now
    );
    expect(next).toEqual([sample('2026-08-13', 52), sample('2026-08-14', 58)]);
  });

  it('adds a new date in sorted order and keeps only 7 samples', () => {
    const existing = Array.from({ length: 7 }, (_, index) =>
      sample(`2026-08-${String(index + 1).padStart(2, '0')}`, 40 + index)
    );
    const next = addHrvSample(existing, sample('2026-08-08', 55), now);
    expect(next).toHaveLength(7);
    expect(next[0].date).toBe('2026-08-02');
    expect(next[6]).toEqual(sample('2026-08-08', 55));
  });

  it('mergeHrvSamples picks the newest timestamp for the same date', () => {
    const now = at(2026, 8, 16);
    const localOlder = [
      sample('2026-08-14', 50),
      { ...sample('2026-08-15', 55), updatedAt: '2026-08-15T06:00:00.000Z' },
    ];
    const remoteNewer = [
      { ...sample('2026-08-14', 60), updatedAt: '2026-08-15T07:00:00.000Z' },
      { ...sample('2026-08-15', 58), updatedAt: '2026-08-15T08:00:00.000Z' },
    ];

    expect(mergeHrvSamples(localOlder, remoteNewer, now)).toEqual([
      { ...sample('2026-08-14', 50) },
      { ...sample('2026-08-15', 58), updatedAt: '2026-08-15T08:00:00.000Z' },
    ]);

    const localNewer = [
      { ...sample('2026-08-14', 62), updatedAt: '2026-08-15T09:00:00.000Z' },
    ];
    expect(mergeHrvSamples(localNewer, remoteNewer, now)[0]).toEqual({
      ...sample('2026-08-14', 62),
      updatedAt: '2026-08-15T09:00:00.000Z',
    });
  });

  it('ignores invalid, future, and expired samples', () => {
    const existing = [sample('2026-08-14', 50)];
    expect(addHrvSample(existing, sample('2026-08-17', 50), now)).toEqual(existing);
    expect(addHrvSample(existing, sample('2026-07-01', 50), now)).toEqual(existing);
    expect(addHrvSample(existing, sample('2026-08-15', 0), now)).toEqual(existing);
  });
});

describe('HRV sample storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    activateLocalWorkspace();
  });

  afterEach(() => {
    activateLocalWorkspace();
  });

  it('saves and loads normalized samples', () => {
    const now = at(2026, 8, 16);
    saveHrvSamples(
      [
        sample('2026-08-10', 50),
        sample('2026-08-11', 0),
        sample('2026-08-12', 54),
      ],
      now
    );

    expect(loadHrvSamples(now)).toEqual([
      sample('2026-08-10', 50),
      sample('2026-08-12', 54),
    ]);
  });

  it('treats corrupted storage as empty and can clear samples', () => {
    const now = at(2026, 8, 16);
    window.localStorage.setItem(
      workspaceStorageKey(HRV_SAMPLES_STORAGE_KEY),
      '{not-json'
    );
    expect(loadHrvSamples(now)).toEqual([]);

    saveHrvSamples([sample('2026-08-10', 50)], now);
    clearHrvSamples();
    expect(loadHrvSamples(now)).toEqual([]);
  });

  it('isolates samples between local and cloud workspaces', () => {
    const now = at(2026, 8, 16);
    saveHrvSamples([sample('2026-08-10', 50)], now);

    activateCloudWorkspace('user-1', 'https://project-a.supabase.co');
    expect(loadHrvSamples(now)).toEqual([]);
    saveHrvSamples([sample('2026-08-11', 48)], now);
    expect(loadHrvSamples(now)).toEqual([sample('2026-08-11', 48)]);

    activateLocalWorkspace();
    expect(loadHrvSamples(now)).toEqual([sample('2026-08-10', 50)]);
  });

  it('collectHrvSample resolves the reference before adding today sample', () => {
    const now = at(2026, 8, 16);
    saveHrvSamples(
      [
        sample('2026-08-10', 48),
        sample('2026-08-12', 52),
        sample('2026-08-14', 56),
      ],
      now
    );

    const first = collectHrvSample(45, now);
    expect(first.reference).toEqual({
      status: 'ready',
      reference: 52,
      sampleCount: 3,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
    expect(first.samples).toHaveLength(4);
    expect(first.samples[3]).toEqual({
      ...sample('2026-08-16', 45),
      updatedAt: now.toISOString(),
    });

    const second = collectHrvSample(60, now);
    expect(second.reference.reference).toBe(52);
    expect(second.reference.sampleCount).toBe(3);
    expect(second.samples).toHaveLength(4);
    expect(second.samples[3]).toEqual({
      ...sample('2026-08-16', 60),
      updatedAt: now.toISOString(),
    });
    expect(loadHrvSamples(now)).toEqual(second.samples);
  });

  it('collectHrvSample starts building the reference when there is no history', () => {
    const now = at(2026, 8, 16);
    const first = collectHrvSample(50, now);
    expect(first.reference).toEqual({
      status: 'building',
      reference: null,
      sampleCount: 0,
      requiredSamples: HRV_BASELINE_MIN_SAMPLES,
    });
    expect(first.samples).toEqual([
      { ...sample('2026-08-16', 50), updatedAt: now.toISOString() },
    ]);
  });

  it('completeHrvMeasurement records only valid checks and replaces same-day samples', () => {
    const now = at(2026, 8, 16);
    saveHrvSamples(
      [
        sample('2026-08-10', 48),
        sample('2026-08-12', 52),
        sample('2026-08-14', 56),
      ],
      now
    );
    const packets = Array.from({ length: 45 }, (_, index) => ({
      receivedAt: index * 1000,
      rrIntervalsMs: [index % 2 === 0 ? 1000 : 1020],
    }));

    const first = completeHrvMeasurement(packets, now);
    expect(first.valid).toBe(true);
    expect(first.recorded).toBe(true);
    expect(first.reference).toBe(52);
    expect(first.readiness).toBe('strained');
    expect(first.samples).toHaveLength(4);
    expect(first.samples[3]).toEqual({
      ...sample('2026-08-16', 20),
      updatedAt: now.toISOString(),
    });

    const secondPackets = Array.from({ length: 45 }, (_, index) => ({
      receivedAt: index * 1000,
      rrIntervalsMs: [index % 2 === 0 ? 1000 : 1050],
    }));
    const second = completeHrvMeasurement(secondPackets, now);
    expect(second.recorded).toBe(true);
    expect(second.samples).toHaveLength(4);
    expect(second.samples[3]).toEqual({
      ...sample('2026-08-16', 50),
      updatedAt: now.toISOString(),
    });
  });

  it('completeHrvMeasurement can evaluate a demo check without persisting it', () => {
    const now = at(2026, 8, 16);
    const initial = [sample('2026-08-10', 48), sample('2026-08-14', 52)];
    saveHrvSamples(initial, now);
    const packets = Array.from({ length: 45 }, (_, index) => ({
      receivedAt: index * 1000,
      rrIntervalsMs: [index % 2 === 0 ? 1000 : 1020],
    }));

    const outcome = completeHrvMeasurement(packets, now, { persist: false });
    expect(outcome.valid).toBe(true);
    expect(outcome.rmssd).toBe(20);
    expect(outcome.recorded).toBe(false);
    expect(outcome.samples).toEqual(initial);
    expect(loadHrvSamples(now)).toEqual(initial);
  });

  it('completeHrvMeasurement leaves the buffer untouched for invalid or interrupted checks', () => {
    const now = at(2026, 8, 16);
    const initial = [sample('2026-08-10', 48), sample('2026-08-14', 52)];
    saveHrvSamples(initial, now);

    const missing = completeHrvMeasurement([], now);
    expect(missing.valid).toBe(false);
    expect(missing.reason).toBe('no-rr');
    expect(missing.recorded).toBe(false);
    expect(loadHrvSamples(now)).toEqual(initial);

    const packets = Array.from({ length: 45 }, (_, index) => ({
      receivedAt: index * 1000,
      rrIntervalsMs: [index % 2 === 0 ? 1000 : 1020],
    }));
    const interrupted = completeHrvMeasurement(packets, now, { interrupted: true });
    expect(interrupted.valid).toBe(false);
    expect(interrupted.reason).toBe('interrupted');
    expect(interrupted.recorded).toBe(false);
    expect(loadHrvSamples(now)).toEqual(initial);
  });
});
