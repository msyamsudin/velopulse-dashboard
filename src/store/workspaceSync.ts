import { subscribeWorkspace } from '@/lib/workspace';
import { useBluetoothStore } from './useBluetoothStore';
import { useWorkoutStore } from './useWorkoutStore';

let isWorkspaceSyncBound = false;

/**
 * Memuat ulang state latihan yang hidup di memori untuk workspace aktif.
 * Dipanggil setiap kali workspace berganti agar data lokal dan data akun
 * cloud tidak pernah tercampur di layar.
 */
export const reloadActiveWorkspaceStores = (): void => {
  const workout = useWorkoutStore.getState();
  workout.resetLocalWorkoutState();
  workout.loadHistory();

  // Sinyal HRV langsung berasal dari perangkat saat sesi berjalan; bacaan
  // milik workspace sebelumnya tidak boleh terbawa ke workspace baru.
  useBluetoothStore.setState({
    rrIntervals: [],
    hrvRmssd: null,
    hrvReadiness: null,
  });
};

/**
 * Menyambungkan pergantian workspace ke reset state latihan. Idempoten supaya
 * aman dipanggil dari beberapa titik inisialisasi.
 */
export const ensureWorkspaceStoreSync = (): void => {
  if (isWorkspaceSyncBound || typeof window === 'undefined') return;
  isWorkspaceSyncBound = true;
  subscribeWorkspace(() => {
    reloadActiveWorkspaceStores();
  });
};
