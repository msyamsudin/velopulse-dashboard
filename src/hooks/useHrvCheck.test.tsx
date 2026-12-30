import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHrvCheck } from './useHrvCheck';
import { useBluetoothStore } from '@/store/useBluetoothStore';
import { useWorkoutStore, type WorkoutSession } from '@/store/useWorkoutStore';
import { publishHrvPacket } from '@/lib/hrv-capture';
import { loadHrvSamples, saveHrvSamples, type HrvSample } from '@/lib/hrv-baseline';
import { activateLocalWorkspace } from '@/lib/workspace';

const NOW = new Date(2026, 7, 16, 8, 0);

const priorSamples: HrvSample[] = [
  { date: '2026-08-10', rmssd: 48 },
  { date: '2026-08-12', rmssd: 52 },
  { date: '2026-08-14', rmssd: 56 },
];

const workoutEndingAt = (
  end: Date,
  durationSeconds = 1800,
  overrides: Partial<WorkoutSession> = {}
): WorkoutSession => ({
  id: 'workout-1',
  sessionStartTime: end.getTime() - durationSeconds * 1000,
  date: end.toISOString(),
  duration: durationSeconds,
  stats: {
    avgHr: 130,
    maxHr: 160,
    avgPower: 180,
    maxPower: 300,
    avgCadence: 80,
    maxCadence: 95,
  },
  history: [],
  ...overrides,
});

const measure = (variance: number, count = 45) => {
  for (let index = 0; index < count; index += 1) {
    act(() => {
      publishHrvPacket({
        receivedAt: Date.now(),
        rrIntervalsMs: [index % 2 === 0 ? 1000 : 1000 + variance],
      });
      vi.advanceTimersByTime(1000);
    });
  }
};

describe('useHrvCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    window.localStorage.clear();
    activateLocalWorkspace();
    useBluetoothStore.setState({
      hrConnected: false,
      bikeConnected: false,
      isSimulating: false,
      data: { heartRate: 0 },
    });
    useWorkoutStore.setState({
      isRecording: false,
      sessionHistory: [],
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('measures with only the HR strap, evaluates, and saves a valid sample', () => {
    saveHrvSamples(priorSamples, NOW);
    useBluetoothStore.setState({
      hrConnected: true,
      bikeConnected: false,
      data: { heartRate: 62 },
    });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.status).toBe('intro');
    expect(result.current.reference).toEqual({
      status: 'ready',
      reference: 52,
      sampleCount: 3,
      requiredSamples: 3,
    });

    act(() => result.current.start());
    expect(result.current.status).toBe('measuring');
    expect(result.current.remaining).toBe(60);

    measure(20);
    expect(result.current.status).toBe('measuring');
    expect(result.current.liveRrCount).toBe(45);
    expect(result.current.liveRmssd).toBeCloseTo(20, 5);

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(result.current.status).toBe('result');
    expect(result.current.remaining).toBe(0);
    expect(result.current.result).toMatchObject({
      valid: true,
      reason: null,
      rmssd: 20,
      reference: 52,
      readiness: 'strained',
      referenceStatus: 'ready',
      sampleCount: 3,
      requiredSamples: 3,
      receivedCount: 45,
      validIntervalCount: 45,
      artifactCount: 0,
      validDurationMs: 45_440,
      recorded: true,
    });
    const finishedAt = new Date(NOW.getTime() + 60_000).toISOString();
    expect(loadHrvSamples(NOW)).toEqual([
      ...priorSamples,
      { date: '2026-08-16', rmssd: 20, updatedAt: finishedAt },
    ]);
    expect(result.current.todaySample).toEqual({
      date: '2026-08-16',
      rmssd: 20,
      updatedAt: finishedAt,
    });
  });

  it('exposes an existing sample from today before a replace check', () => {
    saveHrvSamples(
      [...priorSamples, { date: '2026-08-16', rmssd: 44 }],
      NOW
    );
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.todaySample).toEqual({ date: '2026-08-16', rmssd: 44 });
  });

  it('evaluates demo mode without saving to the real reference buffer', () => {
    saveHrvSamples(priorSamples, NOW);
    useBluetoothStore.setState({ hrConnected: true, isSimulating: true });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.demoMode).toBe(true);
    act(() => result.current.start());
    measure(20);
    act(() => {
      vi.advanceTimersByTime(15_000);
    });

    expect(result.current.result).toMatchObject({
      valid: true,
      rmssd: 20,
      recorded: false,
      samples: priorSamples,
    });
    expect(loadHrvSamples(NOW)).toEqual(priorSamples);
  });

  it('collects a sample without any workout when no session exists', () => {
    useBluetoothStore.setState({ hrConnected: true });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.protocol).toEqual({ blocked: false, minutesRemaining: 0 });
    act(() => result.current.start());
    expect(result.current.status).toBe('measuring');
  });

  it('blocks the check when a workout ended less than 60 minutes ago', () => {
    saveHrvSamples(priorSamples, NOW);
    useBluetoothStore.setState({ hrConnected: true });
    useWorkoutStore.setState({
      sessionHistory: [
        workoutEndingAt(new Date(NOW.getTime() - 30 * 60 * 1000)),
      ],
    });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.protocol).toEqual({ blocked: true, minutesRemaining: 30 });

    act(() => result.current.start());
    expect(result.current.status).toBe('intro');
    expect(result.current.result).toBeNull();
    expect(result.current.liveRrCount).toBe(0);
    expect(loadHrvSamples(NOW)).toEqual(priorSamples);
  });

  it('ignores simulated workouts for the protocol guard', () => {
    useBluetoothStore.setState({ hrConnected: true });
    useWorkoutStore.setState({
      sessionHistory: [
        workoutEndingAt(new Date(NOW.getTime() - 5 * 60 * 1000), 600, {
          simulated: true,
        }),
      ],
    });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.protocol.blocked).toBe(false);
    act(() => result.current.start());
    expect(result.current.status).toBe('measuring');
  });

  it('re-enables the start button once the 60-minute cooldown passes', () => {
    useBluetoothStore.setState({ hrConnected: true });
    useWorkoutStore.setState({
      sessionHistory: [
        workoutEndingAt(new Date(NOW.getTime() - 50 * 60 * 1000), 600),
      ],
    });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.protocol.blocked).toBe(true);

    act(() => {
      vi.advanceTimersByTime(20 * 60 * 1000 + 1000);
    });
    expect(result.current.protocol).toEqual({ blocked: false, minutesRemaining: 0 });

    act(() => result.current.start());
    expect(result.current.status).toBe('measuring');
  });

  it('refuses to start without the HR strap', () => {
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    act(() => result.current.start());

    expect(result.current.status).toBe('intro');
    expect(result.current.result).toBeNull();
  });

  it('finishes as interrupted without changing the buffer when the strap disconnects mid-check', () => {
    saveHrvSamples(priorSamples, NOW);
    useBluetoothStore.setState({ hrConnected: true });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    act(() => result.current.start());
    measure(20, 10);
    expect(result.current.remaining).toBe(50);

    act(() => {
      useBluetoothStore.setState({ hrConnected: false });
    });
    expect(result.current.status).toBe('result');
    expect(result.current.result).toMatchObject({
      valid: false,
      reason: 'interrupted',
      rmssd: null,
      recorded: false,
    });
    expect(loadHrvSamples(NOW)).toEqual(priorSamples);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.status).toBe('result');
  });

  it('reports a missing RR stream when the window is empty at the end', () => {
    saveHrvSamples(priorSamples, NOW);
    useBluetoothStore.setState({ hrConnected: true });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    act(() => result.current.start());
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current.status).toBe('result');
    expect(result.current.result).toMatchObject({
      valid: false,
      reason: 'no-rr',
      rmssd: null,
      reference: null,
      readiness: null,
      receivedCount: 0,
      recorded: false,
    });
    expect(loadHrvSamples(NOW)).toEqual(priorSamples);
  });

  it('does not subscribe to RR packets while idle', () => {
    const { result } = renderHook(() => useHrvCheck());
    publishHrvPacket({ receivedAt: Date.now(), rrIntervalsMs: [1000, 1000, 1000] });

    expect(result.current.liveRrCount).toBe(0);
    expect(result.current.liveRmssd).toBeNull();
  });
});
