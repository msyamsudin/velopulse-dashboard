import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/i18n';
import type { WorkoutView } from '@/lib/cockpit-types';

interface LiveTelemetryDualChartProps {
  history: WorkoutView['history'];
  ftp: number;
  maxHr: number;
  /** Rentang waktu jendela grafik dalam menit. */
  windowMinutes?: number;
}

const DEFAULT_CHART_WIDTH = 960;
const CHART_HEIGHT = 176;
const PAD = { top: 18, right: 52, bottom: 26, left: 48 };
const PLOT_H = CHART_HEIGHT - PAD.top - PAD.bottom;

/**
 * Grafik telemetri langsung dengan dua sumbu Y terpisah (HR kiri, Power kanan)
 * agar daya dengan FTP rendah (mis. 98 W) tetap tampil proporsional sejajar HR.
 */
export const LiveTelemetryDualChart = ({
  history,
  ftp,
  maxHr,
  windowMinutes = 10,
}: LiveTelemetryDualChartProps) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(DEFAULT_CHART_WIDTH);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const nextWidth = Math.round(el.getBoundingClientRect().width);
      if (nextWidth > 200) setChartWidth(nextWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const plotW = Math.max(100, chartWidth - PAD.left - PAD.right);

  const {
    hrPath,
    powerPath,
    hrTicks,
    powerTicks,
    ftpY,
    hasData,
    powerMax,
    xLabels,
  } = useMemo(() => {
    const windowMs = windowMinutes * 60_000;
    const lastPoint = history[history.length - 1];
    const hasTs = lastPoint?.ts !== undefined;

    const points =
      history.length === 0
        ? []
        : hasTs
          ? history.filter(p => (p.ts ?? 0) >= (lastPoint.ts ?? 0) - windowMs)
          : history.slice(-windowMinutes * 60);

    const hrValues = points.map(p => p.hr).filter(v => v > 0);
    const powerValues = points.map(p => p.power).filter(v => v >= 0);

    // Sumbu kiri (HR): default 100-180 BPM, menyesuaikan bila data keluar rentang.
    const rawHrMin = hrValues.length > 0 ? Math.min(...hrValues) : 100;
    const rawHrMax = hrValues.length > 0 ? Math.max(...hrValues) : Math.min(180, Math.max(150, maxHr));
    const hrMin = Math.max(40, Math.floor((Math.min(rawHrMin, 100) - 5) / 10) * 10);
    const hrMax = Math.max(hrMin + 40, Math.ceil((Math.max(rawHrMax, 160) + 5) / 10) * 10);

    // Sumbu kanan (Power): selalu berbasis FTP pengguna (mis. 98 W -> 0-120 W).
    const peakPower = powerValues.length > 0 ? Math.max(...powerValues) : 0;
    const ftpCeiling = ftp > 0 ? ftp * 1.2 : 120;
    const pMax = Math.max(
      60,
      Math.ceil(Math.max(ftpCeiling, peakPower * 1.1) / 10) * 10
    );

    const mapYHr = (v: number) => PAD.top + PLOT_H - ((v - hrMin) / (hrMax - hrMin)) * PLOT_H;
    const mapYPower = (v: number) => PAD.top + PLOT_H - (Math.min(pMax, Math.max(0, v)) / pMax) * PLOT_H;

    const hrLine: string[] = [];
    const powerLine: string[] = [];

    if (points.length >= 2) {
      const firstTs = points[0].ts ?? 0;
      const lastTs = points[points.length - 1].ts ?? 0;
      const tsSpan = Math.max(1, lastTs - firstTs);

      points.forEach((p, idx) => {
        const ratio = hasTs && lastTs > firstTs ? ((p.ts ?? 0) - firstTs) / tsSpan : idx / (points.length - 1);
        const x = PAD.left + ratio * plotW;

        if (p.hr > 0) {
          hrLine.push(`${hrLine.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${mapYHr(p.hr).toFixed(1)}`);
        }
        powerLine.push(`${powerLine.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${mapYPower(p.power || 0).toFixed(1)}`);
      });
    }

    const steps = 4;
    const hTicks = Array.from({ length: steps + 1 }, (_, i) => {
      const val = Math.round(hrMin + ((hrMax - hrMin) / steps) * i);
      return { val, y: mapYHr(val) };
    });

    const pTicks = Array.from({ length: steps + 1 }, (_, i) => {
      const val = Math.round((pMax / steps) * i);
      return { val, y: mapYPower(val) };
    });

    const ftpLineY = ftp > 0 && ftp <= pMax ? mapYPower(ftp) : null;

    const labels = [
      `-${windowMinutes}m`,
      `-${Math.round(windowMinutes * 0.75)}m`,
      `-${Math.round(windowMinutes * 0.5)}m`,
      `-${Math.round(windowMinutes * 0.25)}m`,
      t('Now'),
    ];

    return {
      hrPath: hrLine.join(' '),
      powerPath: powerLine.join(' '),
      hrTicks: hTicks,
      powerTicks: pTicks,
      ftpY: ftpLineY,
      hasData: points.length >= 2,
      powerMax: pMax,
      xLabels: labels,
    };
  }, [history, ftp, maxHr, windowMinutes, t, plotW]);

  return (
    <section className="shrink-0 rounded-xl border border-[#1e1e22] bg-[#0b0b0d] px-4 py-3">
      {/* Header & Legend */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-neutral-400">
          {t('Live Telemetry')} ({windowMinutes}m)
        </div>
        <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-neutral-400">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-vp-hr" />
            <span>{t('Heart Rate')} (BPM)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-vp-power" />
            <span>{t('Power Output')} (0–{powerMax}W)</span>
          </div>
          {ftp > 0 && (
            <div className="flex items-center gap-1.5 text-neutral-500">
              <span className="inline-block h-px w-3 border-t border-dashed border-vp-power/60" />
              <span>FTP {ftp}W</span>
            </div>
          )}
        </div>
      </div>

      {/* SVG Chart */}
      <div ref={containerRef} className="relative w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${CHART_HEIGHT}`}
          className="h-[168px] w-full select-none"
          role="img"
          aria-label={`${t('Live Telemetry')} ${t('Heart Rate')} & ${t('Power Output')}`}
        >
          {/* Horizontal gridlines */}
          {hrTicks.map(tick => (
            <line
              key={`grid-${tick.val}`}
              x1={PAD.left}
              x2={PAD.left + plotW}
              y1={tick.y}
              y2={tick.y}
              stroke="#18181b"
              strokeWidth={1}
            />
          ))}

          {/* FTP reference line */}
          {ftpY !== null && (
            <g>
              <line
                x1={PAD.left}
                x2={PAD.left + plotW}
                y1={ftpY}
                y2={ftpY}
                stroke="var(--color-vp-power)"
                strokeOpacity={0.45}
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <text
                x={PAD.left + 6}
                y={Math.max(PAD.top + 9, ftpY - 4)}
                fill="var(--color-vp-power)"
                fillOpacity={0.75}
                fontSize={10}
                fontFamily="monospace"
              >
                FTP {ftp}W
              </text>
            </g>
          )}

          {/* Left Y-Axis: Heart Rate */}
          {hrTicks.map(tick => (
            <text
              key={`hr-${tick.val}`}
              x={PAD.left - 8}
              y={tick.y + 3}
              textAnchor="end"
              fill="#71717a"
              fontSize={10}
              fontFamily="monospace"
            >
              {tick.val}
            </text>
          ))}

          {/* Right Y-Axis: Power */}
          {powerTicks.map(tick => (
            <text
              key={`pw-${tick.val}`}
              x={PAD.left + plotW + 8}
              y={tick.y + 3}
              textAnchor="start"
              fill="#a1a1aa"
              fontSize={10}
              fontFamily="monospace"
            >
              {tick.val}W
            </text>
          ))}

          {/* X-Axis Labels */}
          {xLabels.map((label, idx) => {
            const x = PAD.left + (idx / (xLabels.length - 1)) * plotW;
            return (
              <text
                key={`x-${label}-${idx}`}
                x={x}
                y={CHART_HEIGHT - 6}
                textAnchor={idx === 0 ? 'start' : idx === xLabels.length - 1 ? 'end' : 'middle'}
                fill="#71717a"
                fontSize={10}
                fontFamily="monospace"
              >
                {label}
              </text>
            );
          })}

          {/* Lines (flat, no glow/bloom) */}
          {hasData && powerPath && (
            <path
              d={powerPath}
              fill="none"
              stroke="var(--color-vp-power)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {hasData && hrPath && (
            <path
              d={hrPath}
              fill="none"
              stroke="var(--color-vp-hr)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
        </svg>

        {!hasData && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-xs uppercase tracking-[0.18em] text-neutral-600">
            {t('Waiting signal')}
          </div>
        )}
      </div>
    </section>
  );
};
