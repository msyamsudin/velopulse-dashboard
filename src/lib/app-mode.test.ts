import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearRunMode, readRunMode, RUN_MODE_STORAGE_KEY, saveRunMode, subscribeRunMode } from './app-mode';

afterEach(() => {
  clearRunMode();
  window.localStorage.clear();
});

describe('app-mode storage', () => {
  it('reads null before the user chooses a mode', () => {
    expect(readRunMode()).toBeNull();
  });

  it('stores and reads the chosen mode', () => {
    saveRunMode('cloud');
    expect(window.localStorage.getItem(RUN_MODE_STORAGE_KEY)).toBe('cloud');
    expect(readRunMode()).toBe('cloud');

    saveRunMode('local');
    expect(readRunMode()).toBe('local');
  });

  it('clears the mode and ignores unknown stored values', () => {
    window.localStorage.setItem(RUN_MODE_STORAGE_KEY, 'something-else');
    expect(readRunMode()).toBeNull();

    saveRunMode('local');
    clearRunMode();
    expect(readRunMode()).toBeNull();
  });

  it('notifies subscribers when the mode changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRunMode(listener);

    saveRunMode('cloud');
    clearRunMode();
    unsubscribe();
    saveRunMode('local');

    expect(listener).toHaveBeenCalledTimes(2);
  });
});
