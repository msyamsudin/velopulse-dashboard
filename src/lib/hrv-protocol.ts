import type { WorkoutSession } from '@/store/workout/types';

/** Jeda setelah latihan sebelum cek HRV boleh dimulai. */
export const HRV_POST_WORKOUT_COOLDOWN_MS = 60 * 60 * 1000;

type ProtocolSession = Pick<
  WorkoutSession,
  'sessionStartTime' | 'duration' | 'date' | 'simulated'
>;

export interface HrvProtocolGuard {
  blocked: boolean;
  minutesRemaining: number;
}

const sessionEndMs = (session: ProtocolSession): number | null => {
  // Sesi demo bukan beban fisik nyata, jadi tidak boleh memblokir acuan HRV.
  if (session.simulated) return null;

  const startMs =
    Number.isFinite(session.sessionStartTime) && session.sessionStartTime > 0
      ? session.sessionStartTime
      : new Date(session.date).getTime();
  if (!Number.isFinite(startMs)) return null;

  const durationMs =
    Number.isFinite(session.duration) && session.duration > 0
      ? session.duration * 1000
      : 0;
  return startMs + durationMs;
};

/**
 * Guard protokol: cek HRV tidak boleh dimulai kurang dari 60 menit setelah
 * latihan selesai. Tidak mensyaratkan latihan apa pun — pengguna tetap bisa
 * mengumpulkan sampel di hari istirahat atau sebelum latihan.
 */
export const checkHrvProtocol = (
  sessions: readonly ProtocolSession[],
  now: Date = new Date()
): HrvProtocolGuard => {
  let latestEnd = Number.NEGATIVE_INFINITY;
  for (const session of sessions) {
    const end = sessionEndMs(session);
    if (end !== null && end > latestEnd) latestEnd = end;
  }

  if (latestEnd === Number.NEGATIVE_INFINITY) {
    return { blocked: false, minutesRemaining: 0 };
  }

  const remainingMs = latestEnd + HRV_POST_WORKOUT_COOLDOWN_MS - now.getTime();
  if (remainingMs <= 0) {
    return { blocked: false, minutesRemaining: 0 };
  }

  return {
    blocked: true,
    minutesRemaining: Math.ceil(remainingMs / 60_000),
  };
};
