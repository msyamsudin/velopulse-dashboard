import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  disconnectRuntimeSupabaseConfig,
  enableEnvSupabaseConfig,
  getAppConfig,
  getEnvSupabaseStatus,
  isSupabaseConfigVerified,
  isSystemConfigured,
  markSupabaseConfigVerified,
  readEffectiveSupabaseConfig,
  readEnvSupabaseConfig,
  readPublicSupabaseConfig,
  readRuntimeSupabaseConfig,
  saveRuntimeSupabaseConfig,
  SUPABASE_CONFIG_STORAGE_KEY,
  SUPABASE_VERIFIED_STORAGE_KEY,
  subscribeSupabaseConfig,
} from './config-helper';

const ENV_KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
  window.localStorage.clear();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  window.localStorage.clear();
});

describe('config-helper', () => {
  it('reads the publishable key from the environment', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';

    expect(getAppConfig()).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    });
    expect(readPublicSupabaseConfig()).toEqual({
      url: 'https://project.supabase.co',
      key: 'sb_publishable_test',
    });
    expect(isSystemConfigured()).toEqual({
      configured: true,
      missingFields: [],
      source: 'env',
      disabled: false,
    });
  });

  it('does not fall back to the legacy anon key', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'legacy-anon-key';

    expect(readPublicSupabaseConfig()).toBeNull();
    expect(isSystemConfigured()).toEqual({
      configured: false,
      missingFields: ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
      source: null,
      disabled: false,
    });
  });

  it('rejects a URL that is not https', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';

    expect(readPublicSupabaseConfig()).toBeNull();
    expect(isSystemConfigured().missingFields).toContain('NEXT_PUBLIC_SUPABASE_URL');
  });

  it('rejects a URL missing the https:// scheme', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';

    expect(readPublicSupabaseConfig()).toBeNull();
    expect(isSystemConfigured().missingFields).toContain('NEXT_PUBLIC_SUPABASE_URL');
  });

  it('rejects a Project URL with an API path suffix', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co/rest/v1';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';

    expect(readPublicSupabaseConfig()).toBeNull();
    expect(isSystemConfigured().missingFields).toContain('NEXT_PUBLIC_SUPABASE_URL');
  });

  it('accepts a Project URL with a trailing slash', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co/';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';

    expect(readPublicSupabaseConfig()).toEqual({
      url: 'https://project.supabase.co/',
      key: 'sb_publishable_test',
    });
  });

  it('allows local-first usage when nothing is configured', () => {
    expect(readEffectiveSupabaseConfig()).toEqual({
      config: null,
      source: null,
      disabled: false,
    });
    expect(readPublicSupabaseConfig()).toBeNull();
  });

  it('uses runtime configuration saved in this browser over the build env', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';

    const saved = saveRuntimeSupabaseConfig({
      url: ' https://runtime-project.supabase.co ',
      key: ' sb_publishable_runtime ',
    });

    expect(saved).toEqual({
      url: 'https://runtime-project.supabase.co',
      key: 'sb_publishable_runtime',
    });
    expect(readRuntimeSupabaseConfig()).toEqual(saved);
    expect(readPublicSupabaseConfig()).toEqual(saved);
    expect(readEffectiveSupabaseConfig()).toEqual({
      config: saved,
      source: 'runtime',
      disabled: false,
    });
    expect(isSystemConfigured()).toMatchObject({
      configured: true,
      source: 'runtime',
      disabled: false,
    });
  });

  it('disconnects cloud sync and overrides the build env without clearing local data', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    window.localStorage.setItem('velopulse_profile', '{"age":30}');

    disconnectRuntimeSupabaseConfig();

    expect(readPublicSupabaseConfig()).toBeNull();
    expect(readRuntimeSupabaseConfig()).toBeNull();
    expect(readEffectiveSupabaseConfig()).toEqual({
      config: null,
      source: null,
      disabled: true,
    });
    expect(isSystemConfigured()).toEqual({
      configured: false,
      missingFields: [],
      source: null,
      disabled: true,
    });
    expect(window.localStorage.getItem('velopulse_profile')).toBe('{"age":30}');
    expect(window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY)).toBe('{"disabled":true}');
  });

  it('re-enables the build env after disconnecting', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    disconnectRuntimeSupabaseConfig();

    enableEnvSupabaseConfig();

    expect(window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY)).toBeNull();
    expect(readEffectiveSupabaseConfig()).toEqual({
      config: { url: 'https://env-project.supabase.co', key: 'sb_publishable_env' },
      source: 'env',
      disabled: false,
    });
  });

  it('reports partial or invalid env fields', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';

    expect(getEnvSupabaseStatus()).toEqual({
      configured: false,
      missingFields: ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
      hasAnyValue: true,
    });
    expect(readEnvSupabaseConfig()).toBeNull();
    expect(getEnvSupabaseStatus().missingFields).not.toContain('NEXT_PUBLIC_SUPABASE_URL');
  });

  it('reports no env values when nothing is set', () => {
    expect(getEnvSupabaseStatus()).toEqual({
      configured: false,
      missingFields: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
      hasAnyValue: false,
    });
  });

  it('rejects invalid runtime configuration', () => {
    expect(() => saveRuntimeSupabaseConfig({ url: 'http://bad', key: 'key' })).toThrow();
    expect(() => saveRuntimeSupabaseConfig({ url: 'https://good.supabase.co', key: '  ' })).toThrow();
    expect(window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY)).toBeNull();
  });

  it('notifies subscribers when the runtime configuration changes', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSupabaseConfig(listener);

    saveRuntimeSupabaseConfig({ url: 'https://project.supabase.co', key: 'sb_publishable_test' });
    disconnectRuntimeSupabaseConfig();
    unsubscribe();
    disconnectRuntimeSupabaseConfig();

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('marks a config verified only after the connection test and invalidates it on changes', () => {
    const config = saveRuntimeSupabaseConfig({ url: 'https://project.supabase.co', key: 'sb_publishable_test' });
    expect(isSupabaseConfigVerified(config)).toBe(false);
    expect(window.localStorage.getItem(SUPABASE_VERIFIED_STORAGE_KEY)).toBeNull();

    markSupabaseConfigVerified(config);
    expect(isSupabaseConfigVerified(config)).toBe(true);
    expect(isSupabaseConfigVerified({ url: 'https://other.supabase.co', key: 'sb_publishable_test' })).toBe(false);

    const next = saveRuntimeSupabaseConfig({ url: 'https://project.supabase.co', key: 'sb_publishable_next' });
    expect(isSupabaseConfigVerified(config)).toBe(false);
    expect(isSupabaseConfigVerified(next)).toBe(false);

    markSupabaseConfigVerified(next);
    disconnectRuntimeSupabaseConfig();
    expect(isSupabaseConfigVerified(next)).toBe(false);
  });

  it('invalidates env verification when switching configuration', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_env';
    const envConfig = readEnvSupabaseConfig();
    expect(envConfig).not.toBeNull();

    markSupabaseConfigVerified(envConfig!);
    expect(isSupabaseConfigVerified(envConfig)).toBe(true);

    enableEnvSupabaseConfig();
    expect(isSupabaseConfigVerified(envConfig)).toBe(false);
  });
});
