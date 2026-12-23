import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAppConfig, isSystemConfigured, readPublicSupabaseConfig } from './config-helper';

const ENV_KEYS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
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
    expect(isSystemConfigured()).toEqual({ configured: true, missingFields: [] });
  });

  it('does not fall back to the legacy anon key', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'legacy-anon-key';

    expect(readPublicSupabaseConfig()).toBeNull();
    expect(isSystemConfigured()).toEqual({
      configured: false,
      missingFields: ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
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
});
