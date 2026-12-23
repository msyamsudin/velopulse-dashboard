import { motion } from 'motion/react';
import { CheckCircle, AlertCircle, Server } from 'lucide-react';
import { isSystemConfigured } from '@/lib/config-helper';
import { APP_VERSION, formatBuildDate, shortSha } from '@/lib/version';
import { useI18n } from '@/i18n';

export const SystemTab = () => {
  const { t } = useI18n();
  const { configured, missingFields } = isSystemConfigured();

  return (
    <motion.div
      key="system"
      initial={{ opacity: 0, x: 10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -10 }}
      className="space-y-6"
    >
      <div className="space-y-4">
        <div role="status" className="rounded-lg border border-vp-info/25 bg-vp-info/5 p-4">
          <p className="text-xs font-semibold text-vp-text">{t('Supabase configuration')}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-vp-muted">
            {t('Supabase URL (full https:// Project URL) and publishable key come from environment variables. Edit .env, then rebuild the app.')}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[10px]">
            {configured ? (
              <>
                <CheckCircle size={12} className="text-vp-accent" />
                <span className="text-vp-accent">{t('Configured')}</span>
              </>
            ) : (
              <>
                <AlertCircle size={12} className="text-vp-danger" />
                <span className="text-vp-danger">{t('Not configured')}</span>
                {missingFields.length > 0 && (
                  <span className="text-vp-muted">
                    {t('Missing fields: {fields}', { fields: missingFields.join(', ') })}
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* Build identity — the deployment the user is actually running. */}
        <div className="space-y-2 border-t border-vp-border pt-4">
          <h4 className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-widest text-vp-accent">
            <Server size={12} /> {t('Build info')}
          </h4>
          <dl className="grid grid-cols-1 gap-3 font-mono text-[10px] sm:grid-cols-3">
            <div className="space-y-1">
              <dt className="vp-label text-[8px]">{t('Version')}</dt>
              <dd className="select-all text-vp-text/80">{APP_VERSION}</dd>
            </div>
            <div className="space-y-1">
              <dt className="vp-label text-[8px]">{t('Commit')}</dt>
              <dd className="select-all text-vp-text/80">{shortSha()}</dd>
            </div>
            <div className="space-y-1">
              <dt className="vp-label text-[8px]">{t('Built')}</dt>
              <dd className="select-all text-vp-text/80">{formatBuildDate() || '—'}</dd>
            </div>
          </dl>
          <p className="text-[8px] font-mono uppercase leading-tight text-vp-muted">
            {t('Build identity of the running deployment — include it in bug reports.')}
          </p>
        </div>
      </div>
    </motion.div>
  );
};
