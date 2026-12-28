import { useI18n } from '@/i18n';
import type { IntensitySummary } from '@/lib/history-types';
import { formatDuration } from '@/utils/formatters';

const HR_ZONE_BAR = [
  'bg-hw-muted/50',
  'bg-vp-positive',
  'bg-hw-accent',
  'bg-vp-warning',
  'bg-vp-danger',
];

// Intensitas diringkas jadi dua bar zona: detak jantung dan daya. Rincian
// per tipe sesi dan verdik otomatis dihapus agar Summary hanya menampilkan
// angka inti.
export const IntensityDistribution = ({ intensity }: { intensity: IntensitySummary }) => {
  const { t } = useI18n();
  const { zones, countedSeconds, powerZones, powerCountedSeconds, hasFtp } = intensity;

  return (
    <section className="rounded-xl border border-vp-text/8 bg-vp-accent/[0.025] px-4 py-3">
      <div className="text-[9px] font-mono uppercase tracking-[0.2em] text-hw-accent">
        {t('Intensity')}
      </div>

      <div className="mt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-[9px] font-mono uppercase tracking-[0.16em] text-hw-muted">
            {t('Time in heart-rate zones')}
          </div>
          {countedSeconds > 0 && (
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-vp-text/35">
              {formatDuration(countedSeconds)}
            </div>
          )}
        </div>

        {countedSeconds === 0 ? (
          <p className="mt-2 text-[11px] text-vp-text/40">{t('No heart-rate data in this range')}</p>
        ) : (
          <>
            <div
              className="mt-2 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-vp-accent/5"
              role="img"
              aria-label={t('Time in heart-rate zones')}
            >
              {zones.map((zone, index) => zone.percent > 0 && (
                <span
                  key={zone.label}
                  className={`h-full rounded-full ${HR_ZONE_BAR[index] ?? 'bg-vp-accent/20'}`}
                  style={{ width: `${zone.percent}%` }}
                  title={`${zone.label} ${zone.range} · ${zone.percent}% · ${zone.time}`}
                />
              ))}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[9px] uppercase tracking-[0.08em] sm:grid-cols-5">
              {zones.map((zone, index) => (
                <div
                  key={zone.label}
                  className="flex min-w-0 items-center gap-1.5"
                  title={`${zone.range} · ${zone.time}`}
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${HR_ZONE_BAR[index] ?? 'bg-vp-accent/20'}`} />
                  <span className="font-bold text-vp-text/70">{zone.label}</span>
                  <span className="ml-auto tabular-nums text-vp-text/55">{zone.percent}%</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="mt-3 border-t border-vp-text/6 pt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="text-[9px] font-mono uppercase tracking-[0.16em] text-hw-muted">
            {t('Power zones')}
          </div>
          {hasFtp && powerCountedSeconds > 0 && (
            <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-vp-text/35">
              {formatDuration(powerCountedSeconds)}
            </div>
          )}
        </div>

        {!hasFtp ? (
          <p className="mt-2 text-[11px] leading-5 text-vp-text/40">
            {t('Set your FTP to see power zones.')}
          </p>
        ) : powerCountedSeconds === 0 ? (
          <p className="mt-2 text-[11px] leading-5 text-vp-text/40">
            {t('No power data in this range')}
          </p>
        ) : (
          <>
            <div
              className="mt-2 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-vp-accent/5"
              role="img"
              aria-label={t('Power zones')}
            >
              {powerZones.map(zone => zone.percent > 0 && (
                <span
                  key={zone.label}
                  className={`h-full rounded-full ${zone.color}`}
                  style={{ width: `${zone.percent}%` }}
                  title={`${zone.label} ${t(zone.name)} ${zone.range} · ${zone.percent}% · ${zone.time}`}
                />
              ))}
            </div>
            <div className="mt-2.5 grid grid-cols-4 gap-x-3 gap-y-1.5 font-mono text-[9px] uppercase tracking-[0.08em] sm:grid-cols-7">
              {powerZones.map(zone => (
                <div
                  key={zone.label}
                  className="flex min-w-0 items-center gap-1.5"
                  title={`${t(zone.name)} · ${zone.range} · ${zone.time}`}
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${zone.color}`} />
                  <span className="font-bold text-vp-text/70">{zone.label}</span>
                  <span className="ml-auto tabular-nums text-vp-text/55">{zone.percent}%</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
