export type RunMode = 'local' | 'cloud';

export const RUN_MODE_STORAGE_KEY = 'velopulse-run-mode';

const canUseStorage = () => typeof window !== 'undefined';

const runModeListeners = new Set<() => void>();
let memoryRunMode: RunMode | null = null;

const emitRunModeChange = () => {
  runModeListeners.forEach(listener => listener());
};

/** Berlangganan perubahan pilihan mode agar UI ikut diperbarui. */
export function subscribeRunMode(listener: () => void): () => void {
  runModeListeners.add(listener);
  return () => {
    runModeListeners.delete(listener);
  };
}

/** Pilihan mode yang tersimpan, atau null bila pengguna belum memilih. */
export function readRunMode(): RunMode | null {
  if (!canUseStorage()) return memoryRunMode;
  try {
    const stored = window.localStorage.getItem(RUN_MODE_STORAGE_KEY);
    return stored === 'local' || stored === 'cloud' ? stored : memoryRunMode;
  } catch {
    return memoryRunMode;
  }
}

export function saveRunMode(mode: RunMode): void {
  memoryRunMode = mode;
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(RUN_MODE_STORAGE_KEY, mode);
    } catch {
      // Penyimpanan tidak tersedia (mode privat); pilihan tetap berlaku selama sesi.
    }
  }
  emitRunModeChange();
}

export function clearRunMode(): void {
  memoryRunMode = null;
  if (canUseStorage()) {
    try {
      window.localStorage.removeItem(RUN_MODE_STORAGE_KEY);
    } catch {
      // Cukup bersihkan nilai di memori.
    }
  }
  emitRunModeChange();
}
