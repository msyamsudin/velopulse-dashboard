export interface AppConfig {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
}

export interface PublicSupabaseConfig {
  url: string;
  key: string;
}

/**
 * Sumber konfigurasi tunggal: environment variable. Nilai `NEXT_PUBLIC_*`
 * di-inline saat build, jadi fungsi ini memberi hasil yang sama di client dan
 * server.
 */
export function getAppConfig(): AppConfig {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || undefined,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined,
  };
}

/**
 * Project URL Supabase harus URL HTTPS utuh, tanpa path tambahan seperti
 * `/rest/v1`, agar cocok dengan base URL yang dipakai supabase-js.
 */
export function isValidSupabaseProjectUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.length > 0 &&
      (parsed.pathname === '/' || parsed.pathname === '') &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

/**
 * URL dan publishable key yang siap dipakai klien, atau `null` bila kosong atau
 * URL bukan URL HTTPS yang valid. Satu-satunya tempat aturan itu diperiksa.
 */
export function readPublicSupabaseConfig(): PublicSupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
  if (!isValidSupabaseProjectUrl(url) || !key) return null;
  return { url, key };
}

export function isSystemConfigured(): { configured: boolean; missingFields: string[] } {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = getAppConfig();
  const missingFields: string[] = [];

  if (!isValidSupabaseProjectUrl(url || '')) missingFields.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!key) missingFields.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

  return {
    configured: missingFields.length === 0,
    missingFields,
  };
}
