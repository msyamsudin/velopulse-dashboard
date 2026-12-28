import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHrvCheck } from './useHrvCheck';
import { useBluetoothStore } from '@/store/useBluetoothStore';
import { saveHrvBaseline } from '@/lib/hrv';

const alternating = (variance: number, count = 24) =>
  Array.from({ length: count }, (_, index) => (index % 2 === 0 ? 1000 : 1000 + variance));

describe('useHrvCheck', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 16, 8, 0));
    window.localStorage.clear();
    useBluetoothStore.setState({
      hrConnected: false,
      bikeConnected: false,
      hrvRmssd: null,
      hrvReadiness: null,
      rrIntervals: [],
      data: { heartRate: 0 },
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('measures with only the HR strap and no stationary bike', () => {
    saveHrvBaseline(50);
    useBluetoothStore.setState({
      hrConnected: true,
      bikeConnected: false,
      rrIntervals: alternating(20),
      hrvRmssd: 20,
      data: { heartRate: 62 },
    });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    expect(result.current.status).toBe('intro');

    act(() => result.current.start());
    expect(result.current.status).toBe('measuring');
    expect(result.current.remaining).toBe(60);

    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(result.current.status).toBe('measuring');

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(result.current.status).toBe('result');
    expect(result.current.remaining).toBe(0);
    expect(result.current.result).toEqual({
      valid: true,
      reason: null,
      rmssd: 20,
      reference: 50,
      readiness: 'strained',
    });
  });

  it('refuses to start without the HR strap', () => {
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    act(() => result.current.start());

    expect(result.current.status).toBe('intro');
    expect(result.current.result).toBeNull();
  });

  it('returns to intro when the HR strap disconnects mid-check', () => {
    useBluetoothStore.setState({ hrConnected: true, rrIntervals: alternating(20) });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    act(() => result.current.start());
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current.remaining).toBe(50);

    act(() => {
      useBluetoothStore.setState({ hrConnected: false });
    });
    expect(result.current.status).toBe('intro');
    expect(result.current.result).toBeNull();
    expect(result.current.remaining).toBe(60);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.status).toBe('intro');
  });

  it('reports a missing RR stream when the window is empty at the end', () => {
    useBluetoothStore.setState({ hrConnected: true, rrIntervals: [] });
    const { result } = renderHook(() => useHrvCheck());

    act(() => result.current.open());
    act(() => result.current.start());
    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current.status).toBe('result');
    expect(result.current.result).toEqual({
      valid: false,
      reason: 'no-rr',
      rmssd: null,
      reference: null,
      readiness: null,
    });
  });
});
