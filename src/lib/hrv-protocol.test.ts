import { describe, expect, it } from 'vitest';
import { checkHrvProtocol } from './hrv-protocol';

const NOW = new Date(2026, 7, 16, 8, 0);

const workoutEndingAt = (
  end: Date,
  durationSeconds = 1800,
  overrides: Partial<{ simulated: boolean; date: string }> = {}
) => ({
  sessionStartTime: end.getTime() - durationSeconds * 1000,
  duration: durationSeconds,
  date: end.toISOString(),
  ...overrides,
});

describe('checkHrvProtocol', () => {
  it('allows a check when there is no workout at all', () => {
    expect(checkHrvProtocol([], NOW)).toEqual({ blocked: false, minutesRemaining: 0 });
  });

  it('blocks a check when a workout ended less than 60 minutes ago', () => {
    const end = new Date(NOW.getTime() - 30 * 60 * 1000);
    expect(checkHrvProtocol([workoutEndingAt(end)], NOW)).toEqual({
      blocked: true,
      minutesRemaining: 30,
    });
  });

  it('rounds partial minutes up so the wait is never understated', () => {
    const end = new Date(NOW.getTime() - 58 * 60 * 1000 - 30_000);
    expect(checkHrvProtocol([workoutEndingAt(end)], NOW)).toEqual({
      blocked: true,
      minutesRemaining: 2,
    });
  });

  it('allows a check exactly 60 minutes after the workout ended', () => {
    const end = new Date(NOW.getTime() - 60 * 60 * 1000);
    expect(checkHrvProtocol([workoutEndingAt(end)], NOW)).toEqual({
      blocked: false,
      minutesRemaining: 0,
    });
  });

  it('allows a check on a rest day after an older workout', () => {
    const end = new Date(2026, 7, 15, 18, 0);
    expect(checkHrvProtocol([workoutEndingAt(end)], NOW)).toEqual({
      blocked: false,
      minutesRemaining: 0,
    });
  });

  it('uses the latest workout regardless of array order', () => {
    const sessions = [
      workoutEndingAt(new Date(NOW.getTime() - 2 * 60 * 60 * 1000)),
      workoutEndingAt(new Date(NOW.getTime() - 15 * 60 * 1000)),
      workoutEndingAt(new Date(NOW.getTime() - 5 * 60 * 60 * 1000)),
    ];
    expect(checkHrvProtocol(sessions, NOW)).toEqual({
      blocked: true,
      minutesRemaining: 45,
    });
  });

  it('ignores simulated demo sessions', () => {
    const end = new Date(NOW.getTime() - 5 * 60 * 1000);
    expect(checkHrvProtocol([workoutEndingAt(end, 600, { simulated: true })], NOW)).toEqual({
      blocked: false,
      minutesRemaining: 0,
    });
  });

  it('falls back to the session date when start time is missing', () => {
    const end = new Date(NOW.getTime() - 20 * 60 * 1000);
    const legacy = {
      sessionStartTime: 0,
      duration: 600,
      date: new Date(end.getTime() - 600_000).toISOString(),
    };
    expect(checkHrvProtocol([legacy], NOW)).toEqual({
      blocked: true,
      minutesRemaining: 40,
    });
  });

  it('ignores malformed sessions', () => {
    const malformed = {
      sessionStartTime: Number.NaN,
      duration: 600,
      date: 'not-a-date',
    };
    expect(checkHrvProtocol([malformed], NOW)).toEqual({
      blocked: false,
      minutesRemaining: 0,
    });
  });
});
