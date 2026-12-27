'use client';

import { motion } from 'motion/react';
import { Activity, ArrowRight, Cloud, HardDrive } from 'lucide-react';
import { useI18n } from '@/i18n';

interface StartModeScreenProps {
  cloudConfigured: boolean;
  onSelectCloud: () => void;
  onSelectLocal: () => void;
}

export const StartModeScreen = ({
  cloudConfigured,
  onSelectCloud,
  onSelectLocal,
}: StartModeScreenProps) => {
  const { t } = useI18n();

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-vp-bg p-6">
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-vp-accent/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 bottom-0 h-72 w-72 rounded-full bg-vp-info/10 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative w-full max-w-3xl"
      >
        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.32em] text-vp-accent">
            <Activity size={16} />
            VELOPULSE
          </div>
          <h1 className="mt-4 text-3xl font-semibold tracking-normal text-vp-text md:text-4xl">
            {t('Use VeloPulse in Cloud or Local mode')}
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-vp-muted">
            {t('Choose how you want to use the app. You can switch later in Settings.')}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <motion.button
            type="button"
            onClick={onSelectCloud}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.99 }}
            className="vp-panel-raised vp-focus-ring group flex flex-col items-start gap-4 p-5 text-left transition-colors hover:border-vp-accent/40"
          >
            <div className="flex w-full items-start justify-between gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-vp-info/30 bg-vp-info/10 text-vp-info">
                <Cloud size={20} />
              </span>
              <span className={`rounded-md border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] ${
                cloudConfigured
                  ? 'border-vp-accent/30 bg-vp-accent/10 text-vp-accent'
                  : 'border-vp-border bg-vp-accent/[0.03] text-vp-muted'
              }`}>
                {cloudConfigured ? t('Cloud configured') : t('Not configured')}
              </span>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-vp-text">{t('Cloud')}</h2>
              <p className="mt-1.5 text-xs leading-5 text-vp-muted">
                {t('Sign in and sync workouts across devices with Supabase.')}
              </p>
            </div>
            <span className="mt-auto inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-vp-info">
              {t('Use Cloud')}
              <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
            </span>
          </motion.button>

          <motion.button
            type="button"
            onClick={onSelectLocal}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.99 }}
            className="vp-panel-raised vp-focus-ring group flex flex-col items-start gap-4 p-5 text-left transition-colors hover:border-vp-accent/40"
          >
            <div className="flex w-full items-start justify-between gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-vp-accent/25 bg-vp-accent/10 text-vp-accent">
                <HardDrive size={20} />
              </span>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-vp-text">{t('Local')}</h2>
              <p className="mt-1.5 text-xs leading-5 text-vp-muted">
                {t('No account needed. Workouts stay in this browser and can be exported.')}
              </p>
            </div>
            <span className="mt-auto inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-vp-accent">
              {t('Use Local')}
              <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" />
            </span>
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
};
