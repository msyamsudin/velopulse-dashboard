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
 * URL dan publishable key yang siap dipakai klien, atau `null` bila kosong atau
 * URL tidak memakai `https://`. Satu-satunya tempat aturan itu diperiksa.
 */
export function readPublicSupabaseConfig(): PublicSupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
  if (!url || !key || !url.startsWith('https://')) return null;
  return { url, key };
}

export function isSystemConfigured(): { configured: boolean; missingFields: string[] } {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = getAppConfig();
  const missingFields: string[] = [];

  if (!url || !url.startsWith('https://')) missingFields.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!key) missingFields.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

  return {
    configured: missingFields.length === 0,
    missingFields,
  };
}
