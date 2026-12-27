import type { SupabaseErrorInfo } from '@/lib/supabase-errors';
import type { ReadinessLevel } from '@/lib/hrv';
import type { BluetoothData } from '../useBluetoothStore';

export interface HistoryData {
  time: string;
  /** Wall-clock timestamp (ms) of the sample; used for real Δt integration. */
  ts?: number;
  hr: number;
  cadence: number;
  power: number;
  speed: number;
  distance: number;
  resistance: number;
  calories: number;
  /** True when the value was zeroed by the stale-data watchdog (3 s without updates). */
  staleHr?: boolean;
  stalePower?: boolean;
  staleCadence?: boolean;
  staleSpeed?: boolean;
}

export interface WorkoutSession {
  id: string;
  sessionStartTime: number;
  date: string;
  duration: number;
  stats: {
    avgHr: number;
    maxHr: number;
    avgPower: number;
    maxPower: number;
    avgCadence: number;
    maxCadence: number;
    avgSpeed?: number;
    maxSpeed?: number;
    hrrScore?: number;
    hrrClassification?: string;
    /**
     * Pre-ride HRV reading, captured when the session started (not at save
     * time — post-exercise RMSSD is depressed and would misreport readiness).
     * Absent on sessions recorded before this existed or without a strap.
     */
    hrvRmssd?: number;
    hrvReadiness?: ReadinessLevel;
    /** Subjective effort 1–10 entered when saving (sRPE = RPE × minutes). */
    rpe?: number;
    /**
     * Menandai sesi sebagai hasil tes FTP. History menampilkan badge "FTP test"
     * alih-alih bucket kualitas, karena klasifikasi kualitas dihitung dari
     * HR/power rata-rata dan tidak mewakili effort maksimal 20 menit.
     */
    testType?: 'ftp';
    /** Hasil 95% rata-rata daya yang terukur saat tes, bila hasilnya valid. */
    ftpTestWatts?: number;
    /** Nama perangkat yang mengalirkan daya saat tes, untuk konteks hasil. */
    ftpTestDevice?: string;
  };
  history: HistoryData[];
  /**
   * Direkam dengan simulator mode demo (bukan perangkat BLE). Sesi seperti ini
   * hidup hanya di perangkat ini dan tidak pernah dikirim ke Supabase.
   */
  simulated?: boolean;
  synced_to_google?: boolean;
  synced_to_supabase?: boolean;
  supabase_id?: string;
  supabase_synced_at?: string;
  supabase_sync_error?: string;
  supabase_sync_error_code?: string;
}

export interface LiveWorkoutStats {
  avgHr: number;
  maxHr: number;
  avgPower: number;
  maxPower: number;
  avgCadence: number;
  maxCadence: number;
  avgSpeed: number;
  maxSpeed: number;
  hrrScore: number | null;
  hrrClassification: string | null;
}

export interface LiveWorkoutTotals {
  hr: number;
  hrTime: number;
  power: number;
  powerTime: number;
  cadence: number;
  cadenceTime: number;
  speed: number;
  speedTime: number;
}

export type SaveSessionPhase =
  | 'idle'
  | 'preparing'
  | 'local'
  | 'sync'
  | 'finalizing'
  | 'done';

export interface ImportTcxResult {
  imported: number;
  skipped: number;
  synced: number;
  pending: number;
  messages: string[];
}

export interface DeleteSessionResult {
  success: boolean;
  message?: string;
}

/**
 * Bahan sesi tes FTP. History dibangun oleh layar tes (bukan oleh rekaman
 * latihan), lalu disimpan lewat jalur yang sama dengan sesi lain supaya ikut
 * History, best effort, dan sinkronisasi.
 */
export interface SaveTestSessionInput {
  history: HistoryData[];
  testType: 'ftp';
  /** Hasil tes; null/undefined bila cakupan data belum memenuhi ambang. */
  ftpWatts?: number | null;
  deviceName?: string | null;
}

export interface ActiveSessionSnapshot {
  isRecording: boolean;
  elapsed: number;
  sessionStartTime: number | null;
  startDistance: number;
  startCalories: number;
  calorieAccumulator: number;
  hasPowerSource: boolean;
  lastHistoryPointTs: number | null;
  history: HistoryData[];
  /** Ikut dipersistensi agar pemulihan sesi demo tetap tahu asalnya. */
  simulated?: boolean;
}

export interface WorkoutStateFields {
  isRecording: boolean;
  elapsed: number;
  sessionStartTime: number | null;
  startDistance: number;
  startCalories: number;
  /** Fractional calorie accumulator shared by the live card and history points. */
  calorieAccumulator: number;
  /** Sticky per-session flag: true once a power sample arrives. */
  hasPowerSource: boolean;
  /** Wall-clock ts (ms) of the last history point, for real Δt integration. */
  lastHistoryPointTs: number | null;
  history: HistoryData[];
  sessionHistory: WorkoutSession[];
  hrrScore: number | null;
  hrrClassification: string | null;
  /** HRV captured when the current session started; saved into its stats. */
  sessionHrvRmssd: number | null;
  sessionHrvReadiness: ReadinessLevel | null;
  /**
   * True bila sesi yang sedang berjalan dimulai dari simulator demo. Dibekukan
   * saat sesi mulai: menghentikan demo di tengah ride tidak mengubah asal data
   * yang sudah terekam, sehingga sesi demo tetap tidak ikut tersinkron.
   */
  isSimulatedSession: boolean;
  liveStats: LiveWorkoutStats;
  liveStatsTotals: LiveWorkoutTotals;
  supabaseHistoryLoadedCount: number;
  hasMoreSupabaseHistory: boolean;
  supabaseSyncError: SupabaseErrorInfo | null;
  /** True while saveSession() is running; drives the summary-modal progress bar. */
  isSavingSession: boolean;
  /** 0–100 save progress, reported by saveSession() as it advances. */
  saveSessionProgress: number;
  /** Current save stage, used to pick a localized progress label. */
  saveSessionPhase: SaveSessionPhase;
}

export interface WorkoutActions {
  toggleRecording: () => void;
  incrementElapsed: () => void;
  addHistoryPoint: (data: BluetoothData) => void;
  setHrrResult: (score: number, classification: string) => void;
  /**
   * `rpe` is the subjective 1–10 effort from the summary modal. Optional: a
   * rider who does not want to rate the ride saves exactly as before.
   */
  saveSession: (rpe?: number) => Promise<void>;
  /** Menyimpan sesi tes FTP langsung dari history yang dibangun layar tes. */
  saveTestSession: (input: SaveTestSessionInput) => Promise<WorkoutSession | null>;
  syncPendingSupabaseSessions: () => Promise<void>;
  importTCX: (
    tcxContent: string,
    filename?: string,
    /** Translator from the UI layer; the store itself has no locale. */
    translate?: (key: string, values?: Record<string, string | number>) => string
  ) => Promise<ImportTcxResult>;
  deleteSession: (sessionId: string) => Promise<DeleteSessionResult>;
  discardSession: () => void;
  loadHistory: () => void;
  loadHistoryFromSupabase: () => Promise<void>;
  loadMoreHistoryFromSupabase: () => Promise<void>;
  formatTime: (seconds: number) => string;
  clearSupabaseSyncError: () => void;
  /** Clears in-memory workout state after local browser data is deleted. */
  resetLocalWorkoutState: () => void;
}

export type WorkoutState = WorkoutStateFields & WorkoutActions;
