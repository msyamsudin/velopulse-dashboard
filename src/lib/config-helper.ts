export interface AppConfig {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
}

export interface PublicSupabaseConfig {
  url: string;
  key: string;
}

export type SupabaseConfigSource = 'runtime' | 'env';

export interface EffectiveSupabaseConfig {
  config: PublicSupabaseConfig | null;
  source: SupabaseConfigSource | null;
  /** True when the user explicitly disconnected cloud sync in this browser. */
  disabled: boolean;
}

export interface EnvSupabaseStatus {
  configured: boolean;
  missingFields: string[];
  /** True when at least one .env value is set, even if it is invalid. */
  hasAnyValue: boolean;
}

export const SUPABASE_CONFIG_STORAGE_KEY = 'velopulse_supabase_config';
export const SUPABASE_VERIFIED_STORAGE_KEY = 'velopulse_supabase_verified';

type StoredSupabaseConfig =
  | { url: string; key: string }
  | { disabled: true };

let configRevision = 0;
const configListeners = new Set<() => void>();
let storageListenerAttached = false;

const canUseStorage = () =>
  typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const fingerprintConfig = (config: PublicSupabaseConfig): string => {
  let hash = 2166136261;
  const input = `${config.url}\n${config.key}`;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const clearStoredVerification = () => {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(SUPABASE_VERIFIED_STORAGE_KEY);
  } catch {
    // Tidak ada penanda yang bisa dibersihkan.
  }
};

const emitConfigChange = () => {
  configRevision += 1;
  configListeners.forEach(listener => listener());
};

const attachStorageListener = () => {
  if (storageListenerAttached || typeof window === 'undefined') return;
  storageListenerAttached = true;
  window.addEventListener('storage', (event) => {
    if (event.key === SUPABASE_CONFIG_STORAGE_KEY) emitConfigChange();
  });
};

export function subscribeSupabaseConfig(listener: () => void): () => void {
  attachStorageListener();
  configListeners.add(listener);
  return () => {
    configListeners.delete(listener);
  };
}

export function getSupabaseConfigRevision(): number {
  return configRevision;
}

/**
 * Sumber konfigurasi dari environment variable. Nilai `NEXT_PUBLIC_*` di-inline
 * saat build, jadi fungsi ini memberi hasil yang sama di client dan server.
 * Konfigurasi ini opsional dan hanya menjadi nilai bawaan bila pengguna belum
 * menyimpan konfigurasi runtime di browser.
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

const readEnvValues = () => {
  const { NEXT_PUBLIC_SUPABASE_URL: url = '', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key = '' } = getAppConfig();
  const missingFields: string[] = [];
  if (!isValidSupabaseProjectUrl(url)) missingFields.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!key) missingFields.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  return { url, key, missingFields, hasAnyValue: Boolean(url || key) };
};

/** Konfigurasi env build yang valid, atau `null` bila belum lengkap. */
export function readEnvSupabaseConfig(): PublicSupabaseConfig | null {
  const { url, key, missingFields } = readEnvValues();
  return missingFields.length === 0 ? { url, key } : null;
}

const readStoredSupabaseConfig = (): StoredSupabaseConfig | null => {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(SUPABASE_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.disabled === true) return { disabled: true };
    if (typeof parsed.url === 'string' && typeof parsed.key === 'string') {
      const url = parsed.url.trim();
      const key = parsed.key.trim();
      if (isValidSupabaseProjectUrl(url) && key) return { url, key };
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Konfigurasi efektif: konfigurasi runtime di browser mengalahkan env build.
 * Penanda `disabled` dari tombol Disconnect juga mengalahkan env, supaya
 * pengguna dapat mematikan sinkronisasi cloud pada build yang punya env bawaan.
 */
export function readEffectiveSupabaseConfig(): EffectiveSupabaseConfig {
  const stored = readStoredSupabaseConfig();
  if (stored && 'disabled' in stored) {
    return { config: null, source: null, disabled: true };
  }
  if (stored && 'url' in stored) {
    return {
      config: { url: stored.url, key: stored.key },
      source: 'runtime',
      disabled: false,
    };
  }
  const envConfig = readEnvSupabaseConfig();
  if (envConfig) {
    return { config: envConfig, source: 'env', disabled: false };
  }
  return { config: null, source: null, disabled: false };
}

/**
 * URL dan publishable key yang siap dipakai klien, atau `null` bila kosong atau
 * URL bukan URL HTTPS yang valid. Satu-satunya tempat aturan itu diperiksa.
 */
export function readPublicSupabaseConfig(): PublicSupabaseConfig | null {
  return readEffectiveSupabaseConfig().config;
}

/** Status of the build .env configuration, including missing fields. */
export function getEnvSupabaseStatus(): EnvSupabaseStatus {
  const { missingFields, hasAnyValue } = readEnvValues();
  return { configured: missingFields.length === 0, missingFields, hasAnyValue };
}

/**
 * Memakai kembali konfigurasi env build setelah Disconnect: penanda `disabled`
 * dan kredensial runtime dihapus.
 */
export function enableEnvSupabaseConfig(): void {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(SUPABASE_CONFIG_STORAGE_KEY);
  clearStoredVerification();
  emitConfigChange();
}

/** Apakah konfigurasi aktif sudah lolos tes koneksi di browser ini. */
export function isSupabaseConfigVerified(config: PublicSupabaseConfig | null): boolean {
  if (!config || !canUseStorage()) return false;
  try {
    return window.localStorage.getItem(SUPABASE_VERIFIED_STORAGE_KEY) === fingerprintConfig(config);
  } catch {
    return false;
  }
}

/** Tandai konfigurasi sebagai valid setelah tes koneksi berhasil. */
export function markSupabaseConfigVerified(config: PublicSupabaseConfig): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(SUPABASE_VERIFIED_STORAGE_KEY, fingerprintConfig(config));
  } catch {
    return;
  }
  emitConfigChange();
}

/** Konfigurasi runtime yang tersimpan di browser ini (untuk mengisi formulir). */
export function readRuntimeSupabaseConfig(): PublicSupabaseConfig | null {
  const stored = readStoredSupabaseConfig();
  return stored && 'url' in stored ? stored : null;
}

/** Menyimpan/ mengganti konfigurasi Supabase milik pengguna di browser ini. */
export function saveRuntimeSupabaseConfig(config: PublicSupabaseConfig): PublicSupabaseConfig {
  const normalized = {
    url: config.url.trim(),
    key: config.key.trim(),
  };
  if (!isValidSupabaseProjectUrl(normalized.url) || !normalized.key) {
    throw new Error('Invalid Supabase configuration');
  }
  if (!canUseStorage()) {
    throw new Error('Browser storage is unavailable');
  }
  window.localStorage.setItem(SUPABASE_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  clearStoredVerification();
  emitConfigChange();
  return normalized;
}

/**
 * Memutus cloud dari browser ini. Kredensial runtime dihapus dan env bawaan
 * ikut dinonaktifkan lewat penanda `disabled`; data lokal tidak disentuh.
 */
export function disconnectRuntimeSupabaseConfig(): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(SUPABASE_CONFIG_STORAGE_KEY, JSON.stringify({ disabled: true }));
  clearStoredVerification();
  emitConfigChange();
}

export function isSystemConfigured(): {
  configured: boolean;
  missingFields: string[];
  source: SupabaseConfigSource | null;
  disabled: boolean;
} {
  const effective = readEffectiveSupabaseConfig();
  if (effective.config) {
    return {
      configured: true,
      missingFields: [],
      source: effective.source,
      disabled: false,
    };
  }

  const envStatus = getEnvSupabaseStatus();

  return {
    configured: false,
    missingFields: effective.disabled ? [] : envStatus.missingFields,
    source: null,
    disabled: effective.disabled,
  };
}
