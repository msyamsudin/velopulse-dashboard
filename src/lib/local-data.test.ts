import { beforeEach, describe, expect, it } from 'vitest';
import { clearLocalAppData } from './local-data';

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('clearLocalAppData', () => {
  it('removes profile, workout, body, and HRV data from this browser', async () => {
    window.localStorage.setItem('velopulse_profile', '{"age":30}');
    window.localStorage.setItem('velopulse_body_history', '[]');
    window.localStorage.setItem('velopulse-body-history', '[]');
    window.localStorage.setItem('velopulse_active_session', '{}');
    window.localStorage.setItem('velopulse_sessions', '[]');
    window.localStorage.setItem('velopulse-hrv-baseline', '50');
    window.localStorage.setItem('velopulse-hrv-daily', '{}');
    window.localStorage.setItem('velopulse-hrv-samples', '[]');
    window.localStorage.setItem(
      'velopulse_cloud_project-a.supabase.co__user-1__sessions',
      '[]'
    );
    window.sessionStorage.setItem('velopulse-skip-auth', '1');

    await clearLocalAppData();

    expect(window.localStorage.getItem('velopulse_cloud_project-a.supabase.co__user-1__sessions'))
      .toBeNull();
    expect(window.localStorage.getItem('velopulse_profile')).toBeNull();
    expect(window.localStorage.getItem('velopulse-body-history')).toBeNull();
    expect(window.localStorage.getItem('velopulse_active_session')).toBeNull();
    expect(window.localStorage.getItem('velopulse_sessions')).toBeNull();
    expect(window.localStorage.getItem('velopulse-hrv-baseline')).toBeNull();
    expect(window.localStorage.getItem('velopulse-hrv-daily')).toBeNull();
    expect(window.localStorage.getItem('velopulse-hrv-samples')).toBeNull();
    expect(window.sessionStorage.getItem('velopulse-skip-auth')).toBeNull();
  });

  it('keeps the Supabase connection settings and selected language', async () => {
    window.localStorage.setItem('velopulse_supabase_config', '{"url":"https://x.supabase.co","key":"k"}');
    window.localStorage.setItem('velopulse-locale', 'id');
    window.localStorage.setItem('velopulse_profile', '{"age":30}');

    await clearLocalAppData();

    expect(window.localStorage.getItem('velopulse_supabase_config')).toBe(
      '{"url":"https://x.supabase.co","key":"k"}'
    );
    expect(window.localStorage.getItem('velopulse-locale')).toBe('id');
    expect(window.localStorage.getItem('velopulse_profile')).toBeNull();
  });
});
