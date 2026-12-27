import { SUPABASE_CONFIG_STORAGE_KEY } from './config-helper';
import { clearWorkoutLocalStorage } from '@/store/workout/persistence';

const LOCALE_STORAGE_KEY = 'velopulse-locale';

/**
 * Deletes local profile, body-history, and workout data stored by this
 * browser. Supabase connection settings, the chosen language, and cloud data
 * are intentionally left untouched.
 */
export const clearLocalAppData = async (): Promise<void> => {
  await clearWorkoutLocalStorage();
  if (typeof window === 'undefined') return;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (!key.startsWith('velopulse')) continue;
      if (key === SUPABASE_CONFIG_STORAGE_KEY || key === LOCALE_STORAGE_KEY) continue;
      keysToRemove.push(key);
    }
    keysToRemove.forEach(key => window.localStorage.removeItem(key));
  } catch (error) {
    console.warn('Failed to clear local app data from localStorage:', error);
  }

  try {
    window.sessionStorage.removeItem('velopulse-skip-auth');
  } catch {
    // Session storage unavailable; nothing to clear.
  }
};
