import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mocks.createClient,
}));

import { probeCloudStatus } from './useConnectionStatus';

describe('probeCloudStatus timeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mocks.createClient.mockReset();
  });

  it('aborts a hanging request after 8 seconds', async () => {
    let signal: AbortSignal | undefined;
    const builder = {
      select: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      abortSignal: vi.fn((next: AbortSignal) => {
        signal = next;
        return builder;
      }),
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
        signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      },
    };
    mocks.createClient.mockReturnValue({ from: vi.fn(() => builder) });

    const resultPromise = probeCloudStatus({
      url: 'https://hang.supabase.co',
      key: 'sb_publishable_test',
    });

    await vi.advanceTimersByTimeAsync(7_999);
    expect(signal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    const result = await resultPromise;

    expect(signal?.aborted).toBe(true);
    expect(result).toMatchObject({
      state: 'unreachable',
      detail: { code: 'NETWORK_ERROR' },
    });
  });
});
