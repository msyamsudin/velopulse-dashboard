import { motion } from 'motion/react';

interface SpeedVisualProps {
  currentSpeed: number;
  avgSpeed: number;
  maxSpeed: number;
}

export const SpeedVisual = ({ currentSpeed, avgSpeed, maxSpeed }: SpeedVisualProps) => {
  // Constants for scale
  const limit = Math.max(40, maxSpeed + 10);
  const avgPos = (avgSpeed / limit) * 100;
  const currentPos = (currentSpeed / limit) * 100;

  return (
    <div className="flex flex-col w-full h-full justify-end gap-3 pb-1">
      {/* Metrics Row */}
      <div className="flex justify-between items-center px-1 gap-3">
        <div className="flex flex-col">
          <span className="text-[10px] font-mono text-hw-muted uppercase tracking-[0.18em]">Average</span>
          <span className="text-[16px] leading-none font-bold font-mono text-vp-info">{avgSpeed} <span className="text-[10px] font-normal opacity-60">KM/H</span></span>
        </div>
        <div className="flex flex-col items-end">
          <span className="text-[10px] font-mono text-hw-muted uppercase tracking-[0.18em]">Peak</span>
          <span className="text-[16px] leading-none font-bold font-mono text-vp-text">{maxSpeed} <span className="text-[10px] font-normal opacity-60">KM/H</span></span>
        </div>
      </div>

      {/* Ribbon Track */}
      <div className="h-6 w-full bg-hw-muted/5 border border-hw-muted/10 rounded-sm overflow-hidden relative group">
        <motion.div
          className="absolute inset-0 bg-vp-info/5"
          animate={{ opacity: currentSpeed > 0 ? [0.08, 0.18, 0.08] : 0.05 }}
          transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
        />

        {/* Speed Overlay */}
        <motion.div 
          className="absolute inset-y-0 left-0 bg-vp-info/60 shadow-[0_0_15px_var(--color-vp-info)] border-r border-vp-info/50 z-10"
          initial={{ width: 0 }}
          animate={{ width: `${currentPos}%` }}
          transition={{ type: "spring", stiffness: 40, damping: 15 }}
        />

        {/* Average Marker */}
        {avgSpeed > 0 && (
          <motion.div 
            className="absolute inset-y-0 w-0.5 bg-vp-accent/80 z-20 shadow-[0_0_8px_var(--color-vp-accent-strong)]"
            animate={{ left: `${avgPos}%` }}
          >
            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1 w-2 h-2 bg-vp-accent rotate-45 border border-vp-info" />
            <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-[6px] font-bold text-vp-bg bg-vp-info px-1 rounded-xs">AVG</div>
          </motion.div>
        )}

        {/* Speed Value Marker (Floating) */}
        <motion.div 
          className="absolute top-0 h-full flex flex-col items-center justify-center z-30 pointer-events-none"
          animate={{ left: `${currentPos}%` }}
        >
          <div className="bg-hw-bg/80 backdrop-blur-md border border-vp-info/30 px-1.5 py-0.5 rounded-sm -translate-y-1">
             <span className="text-[9px] font-black text-vp-text">{currentSpeed}</span>
          </div>
        </motion.div>
      </div>

      {/* Axis Labels */}
      <div className="flex justify-between text-[8px] font-mono text-hw-muted/35 px-0.5 uppercase">
        <span>Static</span>
        <span>Cruising</span>
        <span>Sprint</span>
        <span>Max</span>
      </div>
    </div>
  );
};
