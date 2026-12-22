import { DEFAULT_PROFILE } from './profile';

export const APP_METADATA = {
  name: 'VELOPULSE PRO',
  version: '1.1.0',
  buildDate: '2026.04.14'
};

export const HR_ZONES = [
  { label: 'Z1', minPct: 0.5, maxPct: 0.6, color: 'text-vp-zone-1', bg: 'bg-vp-zone-1/10' },
  { label: 'Z2', minPct: 0.6, maxPct: 0.7, color: 'text-vp-zone-2', bg: 'bg-vp-zone-2/10' },
  { label: 'Z3', minPct: 0.7, maxPct: 0.8, color: 'text-vp-zone-3', bg: 'bg-vp-zone-3/10' },
  { label: 'Z4', minPct: 0.8, maxPct: 0.9, color: 'text-vp-zone-4', bg: 'bg-vp-zone-4/10' },
  { label: 'Z5', minPct: 0.9, maxPct: 1.0, color: 'text-vp-zone-5', bg: 'bg-vp-zone-5/10' },
];

export const POWER_ZONES = [
  { label: 'Z1', name: 'Recovery', minPct: 0, maxPct: 0.55, color: 'bg-vp-dim', shadow: 'shadow-vp-dim/50' },
  { label: 'Z2', name: 'Endurance', minPct: 0.55, maxPct: 0.75, color: 'bg-vp-zone-1', shadow: 'shadow-vp-zone-1/50' },
  { label: 'Z3', name: 'Tempo', minPct: 0.75, maxPct: 0.90, color: 'bg-vp-zone-2', shadow: 'shadow-vp-zone-2/50' },
  { label: 'Z4', name: 'Threshold', minPct: 0.90, maxPct: 1.05, color: 'bg-vp-zone-3', shadow: 'shadow-vp-zone-3/50' },
  { label: 'Z5', name: 'VO2 Max', minPct: 1.05, maxPct: 1.20, color: 'bg-vp-zone-4', shadow: 'shadow-vp-zone-4/50' },
  { label: 'Z6', name: 'Anaerobic', minPct: 1.20, maxPct: 1.50, color: 'bg-vp-zone-5', shadow: 'shadow-vp-zone-5/50' },
  { label: 'Z7', name: 'Neuro', minPct: 1.50, maxPct: 2.00, color: 'bg-vp-zone-6', shadow: 'shadow-vp-zone-6/50' },
];

/** Safe maxHr — prevents division-by-zero throughout the app */
export const getSafeMaxHr = (maxHr: number): number => maxHr > 0 ? maxHr : DEFAULT_PROFILE.maxHr;

/**
 * Get absolute HR zone boundaries from a given maxHr.
 * Uses HR_ZONES as the single source of truth.
 */
export const getAbsoluteHrZones = (maxHr: number) => {
  const safe = getSafeMaxHr(maxHr);
  return HR_ZONES.map(z => ({
    label: z.label,
    min: Math.round(safe * z.minPct),
    max: Math.round(safe * z.maxPct),
    color: z.color,
    bg: z.bg,
  }));
};

/**
 * Determine the active HR zone index (0-4) for a given heart rate.
 * Returns -1 if HR is below Z1 threshold (< 50% maxHR) or HR <= 0.
 */
export const getActiveHrZoneIndex = (currentHr: number, maxHr: number): number => {
  if (currentHr <= 0) return -1;
  const safe = getSafeMaxHr(maxHr);
  const ratio = currentHr / safe;
  // Walk zones top-down for correct match
  for (let i = HR_ZONES.length - 1; i >= 0; i--) {
    if (ratio >= HR_ZONES[i].minPct) return i;
  }
  return -1; // Below Z1 (< 50%)
};
