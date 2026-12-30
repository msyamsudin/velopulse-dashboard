import { describe, expect, it } from 'vitest';
import {
  analyzeHrvPackets,
  classifyReadiness,
  computeRmssd,
  computeRmssdFromSegments,
  evaluateHrvCheck,
  hrvReadinessLabelKey,
  median,
  parseHeartRateMeasurement,
  todayKey,
  type HrvReferenceState,
  type HrvRrPacket,
} from './hrv';

const toDataView = (bytes: number[]): DataView =>
  new DataView(Uint8Array.from(bytes).buffer);

const alternatingPackets = (variance: number, count = 45): HrvRrPacket[] =>
  Array.from({ length: count }, (_, index) => ({
    receivedAt: index * 1000,
    rrIntervalsMs: [index % 2 === 0 ? 1000 : 1000 + variance],
  }));

const steadyPackets = (intervalMs: number, count: number): HrvRrPacket[] =>
  Array.from({ length: count }, (_, index) => ({
    receivedAt: index * intervalMs,
    rrIntervalsMs: [intervalMs],
  }));

const REFERENCE_READY: HrvReferenceState = {
  status: 'ready',
  reference: 50,
  sampleCount: 3,
  requiredSamples: 3,
};

const REFERENCE_BUILDING: HrvReferenceState = {
  status: 'building',
  reference: null,
  sampleCount: 2,
  requiredSamples: 3,
};

const REFERENCE_STALE: HrvReferenceState = {
  status: 'stale',
  reference: null,
  sampleCount: 3,
  requiredSamples: 3,
};

describe('parseHeartRateMeasurement', () => {
  it('parses a minimal uint8 heart rate packet', () => {
    const { heartRate, rrIntervalsMs } = parseHeartRateMeasurement(toDataView([0x00, 0x5a]));
    expect(heartRate).toBe(90);
    expect(rrIntervalsMs).toEqual([]);
  });

  it('parses uint16 heart rate format (flag bit0)', () => {
    const { heartRate } = parseHeartRateMeasurement(toDataView([0x01, 0x2c, 0x01]));
    expect(heartRate).toBe(300);
  });

  it('skips Energy Expended when flag bit3 is set', () => {
    // flags 0x08 (EE present), HR 90, EE = 0x0064 (100 kcal) — must not leak into RR
    const { heartRate, rrIntervalsMs } = parseHeartRateMeasurement(
      toDataView([0x08, 0x5a, 0x64, 0x00])
    );
    expect(heartRate).toBe(90);
    expect(rrIntervalsMs).toEqual([]);
  });

  it('parses RR-intervals in 1/1024 s units when flag bit4 is set', () => {
    // flags 0x10 (RR present), HR 90, RR = 512 -> 500 ms, RR = 1024 -> 1000 ms
    const { heartRate, rrIntervalsMs } = parseHeartRateMeasurement(
      toDataView([0x10, 0x5a, 0x00, 0x02, 0x00, 0x04])
    );
    expect(heartRate).toBe(90);
    expect(rrIntervalsMs).toEqual([500, 1000]);
  });

  it('combines uint16 HR with RR-intervals', () => {
    const { heartRate, rrIntervalsMs } = parseHeartRateMeasurement(
      toDataView([0x11, 0x2c, 0x01, 0x00, 0x02, 0x00, 0x04])
    );
    expect(heartRate).toBe(300);
    expect(rrIntervalsMs).toEqual([500, 1000]);
  });

  it('tolerates truncated buffers', () => {
    expect(parseHeartRateMeasurement(toDataView([0x10, 0x5a]))).toEqual({
      heartRate: 90,
      rrIntervalsMs: [],
    });
    expect(parseHeartRateMeasurement(toDataView([0x00]))).toEqual({
      heartRate: 0,
      rrIntervalsMs: [],
    });
  });
});

describe('computeRmssd', () => {
  it('returns 0 for perfectly regular intervals', () => {
    expect(computeRmssd([1000, 1000, 1000, 1000, 1000, 1000])).toBe(0);
  });

  it('computes the root mean square of successive differences', () => {
    // diffs: 200, -200, 200, -200, 200 -> sqrt(200^2) = 200
    expect(computeRmssd([1000, 1200, 1000, 1200, 1000, 1200])).toBe(200);
  });

  it('returns null below the minimum interval count', () => {
    expect(computeRmssd([1000, 1100])).toBeNull();
    expect(computeRmssd([1000, 1100], 2)).toBe(100);
  });
});

describe('classifyReadiness', () => {
  it('flags below 85% of baseline as strained', () => {
    expect(classifyReadiness(40, 50)).toBe('strained');
  });

  it('keeps values within ±15% of baseline as balanced', () => {
    expect(classifyReadiness(42.5, 50)).toBe('balanced');
    expect(classifyReadiness(50, 50)).toBe('balanced');
    expect(classifyReadiness(57.4, 50)).toBe('balanced');
  });

  it('flags above 115% of baseline as recovered', () => {
    expect(classifyReadiness(60, 50)).toBe('recovered');
  });

  it('falls back to balanced for a missing baseline', () => {
    expect(classifyReadiness(40, 0)).toBe('balanced');
  });
});

describe('median', () => {
  it('returns the middle value for odd-length lists', () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it('averages the two middle values for even-length lists', () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('returns null for an empty list', () => {
    expect(median([])).toBeNull();
  });
});

describe('todayKey', () => {
  it('formats a local date as YYYY-MM-DD', () => {
    expect(todayKey(new Date(2026, 7, 16))).toBe('2026-08-16');
    expect(todayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('hrvReadinessLabelKey', () => {
  it('maps every stored level to its translation key', () => {
    expect(hrvReadinessLabelKey('strained')).toBe('Strained');
    expect(hrvReadinessLabelKey('balanced')).toBe('Balanced');
    expect(hrvReadinessLabelKey('recovered')).toBe('Recovered');
  });

  it('returns null for a missing or unknown level instead of an untranslatable key', () => {
    expect(hrvReadinessLabelKey(null)).toBeNull();
    expect(hrvReadinessLabelKey(undefined)).toBeNull();
    expect(hrvReadinessLabelKey('')).toBeNull();
    expect(hrvReadinessLabelKey('toString')).toBeNull();
  });
});

describe('analyzeHrvPackets', () => {
  it('rejects RR values below 300 ms or above 2000 ms', () => {
    const analysis = analyzeHrvPackets([
      { receivedAt: 0, rrIntervalsMs: [299, 300, 2000, 2001] },
    ]);

    expect(analysis.receivedCount).toBe(4);
    expect(analysis.artifactCount).toBe(2);
    expect(analysis.validIntervals).toEqual([300, 2000]);
  });

  it('rejects intervals that deviate more than 20% from the local median', () => {
    const packets = Array.from({ length: 10 }, (_, index) => ({
      receivedAt: index * 1000,
      rrIntervalsMs: [index === 5 ? 1300 : 1000],
    }));
    const analysis = analyzeHrvPackets(packets);

    expect(analysis.receivedCount).toBe(10);
    expect(analysis.artifactCount).toBe(1);
    expect(analysis.validCount).toBe(9);
    expect(analysis.segments).toHaveLength(2);
  });

  it('drops the first interval of a packet that arrives after a gap', () => {
    const analysis = analyzeHrvPackets([
      { receivedAt: 0, rrIntervalsMs: [1000] },
      { receivedAt: 5000, rrIntervalsMs: [1000] },
      { receivedAt: 6000, rrIntervalsMs: [1000] },
    ]);

    expect(analysis.artifactCount).toBe(1);
    expect(analysis.validCount).toBe(2);
    expect(analysis.segments).toEqual([[1000], [1000]]);
  });

  it('computes RMSSD only inside contiguous valid segments', () => {
    expect(computeRmssdFromSegments([[1000, 1100, 1000], [500, 600]])).toBe(100);
    expect(computeRmssdFromSegments([[1000, 1100]], 3)).toBeNull();
  });
});

describe('evaluateHrvCheck', () => {
  it('reports no RR data when the strap only sends heart rate', () => {
    expect(evaluateHrvCheck([], REFERENCE_BUILDING)).toMatchObject({
      valid: false,
      reason: 'no-rr',
      rmssd: null,
      reference: null,
      readiness: null,
      referenceStatus: 'building',
      sampleCount: 2,
      requiredSamples: 3,
      receivedCount: 0,
      validIntervalCount: 0,
      artifactCount: 0,
      validDurationMs: 0,
    });
  });

  it('reports insufficient data below the minimum interval count', () => {
    const result = evaluateHrvCheck(steadyPackets(1000, 10), REFERENCE_READY);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('insufficient');
    expect(result.rmssd).toBeNull();
  });

  it('reports insufficient data when valid intervals cover less than 40 seconds', () => {
    const result = evaluateHrvCheck(steadyPackets(500, 45), REFERENCE_READY);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('insufficient');
    expect(result.validIntervalCount).toBe(45);
    expect(result.validDurationMs).toBe(22_500);
  });

  it('reports too-noisy when more than 20% of intervals are artifacts', () => {
    const noisy = Array.from({ length: 45 }, (_, index) => ({
      receivedAt: index * 1000,
      rrIntervalsMs: [index % 3 === 0 ? 2500 : 1000],
    }));
    const result = evaluateHrvCheck(noisy, REFERENCE_READY);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('too-noisy');
    expect(result.artifactCount).toBe(15);
  });

  it('reports interrupted and ignores buffered packets', () => {
    const result = evaluateHrvCheck(alternatingPackets(20), REFERENCE_READY, {
      interrupted: true,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('interrupted');
    expect(result.rmssd).toBeNull();
  });

  it('classifies RMSSD against the reference from prior days', () => {
    expect(evaluateHrvCheck(alternatingPackets(20), REFERENCE_READY)).toMatchObject({
      valid: true,
      reason: null,
      rmssd: 20,
      reference: 50,
      readiness: 'strained',
      referenceStatus: 'ready',
      sampleCount: 3,
    });
    expect(evaluateHrvCheck(alternatingPackets(60), REFERENCE_READY).readiness).toBe('recovered');
    expect(evaluateHrvCheck(alternatingPackets(50), REFERENCE_READY).readiness).toBe('balanced');
  });

  it('returns a valid RMSSD without readiness while the reference is building', () => {
    expect(evaluateHrvCheck(alternatingPackets(20), REFERENCE_BUILDING)).toMatchObject({
      valid: true,
      reason: null,
      rmssd: 20,
      reference: null,
      readiness: null,
      referenceStatus: 'building',
      sampleCount: 2,
      requiredSamples: 3,
    });
  });

  it('returns a valid RMSSD without readiness when the reference is stale', () => {
    expect(evaluateHrvCheck(alternatingPackets(20), REFERENCE_STALE)).toMatchObject({
      valid: true,
      reason: null,
      rmssd: 20,
      reference: null,
      readiness: null,
      referenceStatus: 'stale',
    });
  });
});
