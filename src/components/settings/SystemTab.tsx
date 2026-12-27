import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle,
  Cloud,
  CloudOff,
  Database,
  Loader2,
  LogIn,
  LogOut,
  Plug,
  Server,
  Trash2,
} from 'lucide-react';
import {
  disconnectRuntimeSupabaseConfig,
  enableEnvSupabaseConfig,
  getEnvSupabaseStatus,
  isValidSupabaseProjectUrl,
  markSupabaseConfigVerified,
  readEnvSupabaseConfig,
  readRuntimeSupabaseConfig,
  saveRuntimeSupabaseConfig,
  type PublicSupabaseConfig,
} from '@/lib/config-helper';
import { probeCloudStatus, type CloudStatus } from '@/hooks/useConnectionStatus';
import { useSupabaseConfig } from '@/hooks/useSupabaseConfig';
import { useAuthStore } from '@/store/useAuthStore';
import { useWorkoutStore } from '@/store/useWorkoutStore';
import { APP_VERSION, formatBuildDate, shortSha } from '@/lib/version';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import type { RunMode } from '@/lib/app-mode';
import { useI18n } from '@/i18n';

interface SystemTabProps {
  onDeleteLocalData?: () => Promise<void> | void;
  onRequestSignIn?: () => void;
  /** Tampilkan status belum terkonfigurasi saat alur awal mode Cloud. */
  cloudSetup?: boolean;
  runMode?: RunMode;
  onChangeMode?: () => void;
}

type ProbeFeedback = { tone: 'success' | 'danger'; message: string };
type BusyAction = 'save' | 'test' | 'disconnect' | 'env' | 'delete' | null;

export const SystemTab = ({
  onDeleteLocalData,
  onRequestSignIn,
  cloudSetup = false,
  runMode = 'cloud',
  onChangeMode,
}: SystemTabProps) => {
  const { t } = useI18n();
  const { toast, confirm } = useFeedback();
  const configState = useSupabaseConfig();
  const authSession = useAuthStore(state => state.session);
  const signOut = useAuthStore(state => state.signOut);
  const isRecording = useWorkoutStore(state => state.isRecording);

  const stored = readRuntimeSupabaseConfig();
  const [url, setUrl] = useState(stored?.url ?? '');
  const [key, setKey] = useState(stored?.key ?? '');
  const [busy, setBusy] = useState<BusyAction>(null);
  const [envProbeFailed, setEnvProbeFailed] = useState(false);

  const configured = Boolean(configState.config);
  const source = configState.source;
  const showManualFields = source !== 'env' || envProbeFailed;
  const envStatus = getEnvSupabaseStatus();
  const envAvailable = envStatus.configured;
  const showEnvIncomplete = envStatus.hasAnyValue && !envAvailable;
  const isSignedIn = Boolean(authSession);

  const validateInputs = (): PublicSupabaseConfig | null => {
    const candidate = { url: url.trim(), key: key.trim() };
    if (!isValidSupabaseProjectUrl(candidate.url)) {
      toast({
        tone: 'danger',
        message: t('Enter a valid HTTPS Supabase Project URL (for example https://your-project.supabase.co, without /rest/v1).'),
      });
      return null;
    }
    if (!candidate.key) {
      toast({ tone: 'danger', message: t('Enter the Supabase publishable key.') });
      return null;
    }
    return candidate;
  };

  const describeProbe = (result: CloudStatus): ProbeFeedback => {
    switch (result.state) {
      case 'ok':
        return { tone: 'success', message: t('Connection OK. Your Supabase project is reachable.') };
      case 'offline':
        return { tone: 'danger', message: t('You are offline. The connection test could not run.') };
      case 'config-missing':
        return { tone: 'danger', message: t('Supabase configuration is incomplete.') };
      case 'unreachable':
        return { tone: 'danger', message: result.detail.userMessage };
    }
  };

  const handleSave = async () => {
    if (busy) return;
    const candidate = validateInputs();
    if (!candidate) return;

    setBusy('save');
    toast({ tone: 'info', message: t('Connecting to Supabase...') });
    try {
      const result = await probeCloudStatus(candidate);
      toast(describeProbe(result));
      if (result.state !== 'ok') return;
      if (authSession) await signOut();
      const saved = saveRuntimeSupabaseConfig(candidate);
      markSupabaseConfigVerified(saved);
      setUrl(saved.url);
      setKey(saved.key);
      setEnvProbeFailed(false);
    } catch (error) {
      toast({
        tone: 'danger',
        message: error instanceof Error ? error.message : t('Could not save Supabase configuration.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    if (busy) return;
    const fieldsEmpty = !url.trim() && !key.trim();
    const usingActiveConfig = fieldsEmpty && Boolean(configState.config);
    const candidate = usingActiveConfig ? configState.config : validateInputs();
    if (!candidate) return;
    const testingEnv = usingActiveConfig && source === 'env';

    setBusy('test');
    toast({ tone: 'info', message: t('Testing connection...') });
    try {
      const result = await probeCloudStatus(candidate);
      if (result.state === 'ok') {
        if (cloudSetup && !usingActiveConfig) {
          if (authSession) await signOut();
          const saved = saveRuntimeSupabaseConfig(candidate);
          setUrl(saved.url);
          setKey(saved.key);
          markSupabaseConfigVerified(saved);
        } else {
          markSupabaseConfigVerified(candidate);
        }
        setEnvProbeFailed(false);
      } else if (testingEnv) {
        setEnvProbeFailed(true);
      }
      toast(describeProbe(result));
    } catch (error) {
      toast({
        tone: 'danger',
        message: error instanceof Error ? error.message : t('Could not test the Supabase connection.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    if (busy) return;
    const accepted = await confirm({
      message: t('Disconnect Supabase from this browser? Local data stays on this device and cloud data is not deleted. The .env configuration is ignored in this browser only, and you can use it again later in Settings > System.'),
      tone: 'danger',
    });
    if (!accepted) return;

    setBusy('disconnect');
    try {
      if (authSession) await signOut();
      disconnectRuntimeSupabaseConfig();
      useWorkoutStore.getState().clearSupabaseSyncError();
      setUrl('');
      setKey('');
      setEnvProbeFailed(false);
      toast({ tone: 'success', message: t('Disconnected. The app is now in local mode.') });
    } finally {
      setBusy(null);
    }
  };

  const handleUseEnv = async () => {
    if (busy) return;
    const envConfig = readEnvSupabaseConfig();
    if (!envConfig) {
      toast({ tone: 'danger', message: t('This build has no valid .env configuration.') });
      return;
    }

    setBusy('env');
    toast({ tone: 'info', message: t('Connecting to Supabase...') });
    try {
      const result = await probeCloudStatus(envConfig);
      setEnvProbeFailed(result.state !== 'ok');
      toast(describeProbe(result));
      if (result.state !== 'ok') return;
      if (authSession) await signOut();
      enableEnvSupabaseConfig();
      setUrl('');
      setKey('');
      markSupabaseConfigVerified(envConfig);
    } catch (error) {
      toast({
        tone: 'danger',
        message: error instanceof Error ? error.message : t('Could not test the Supabase connection.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteLocalData = async () => {
    if (!onDeleteLocalData || busy) return;
    const accepted = await confirm({
      message: t('Delete all local data from this browser? Profile, workout history, and body history stored here will be removed. Cloud data and Supabase connection settings are not affected.'),
      tone: 'danger',
    });
    if (!accepted) return;

    setBusy('delete');
    try {
      await onDeleteLocalData();
      toast({ tone: 'success', message: t('Local data deleted.') });
    } catch (error) {
      toast({
        tone: 'danger',
        message: error instanceof Error ? error.message : t('Could not delete local data.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const showModeCard = runMode === 'local' || Boolean(onChangeMode);
  const modeCard = showModeCard ? (
    <div className="rounded-lg border border-vp-border bg-vp-accent/[0.025] p-4">
      <p className="flex items-center gap-2 text-xs font-semibold text-vp-text">
        <ArrowLeftRight size={14} className="text-vp-accent" />
        {t('App mode')}
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-vp-muted">
        {runMode === 'local'
          ? t('You are using Local mode. No account or Supabase configuration is needed. Change mode to choose Cloud or Local again.')
          : t('You are using Cloud mode. Change mode to choose Cloud or Local again.')}
      </p>
      {onChangeMode && (
        <div className="mt-3">
          <button
            type="button"
            onClick={onChangeMode}
            disabled={busy !== null}
            className="vp-button vp-focus-ring"
          >
            <ArrowLeftRight size={13} />
            {t('Change mode')}
          </button>
        </div>
      )}
    </div>
  ) : null;

  return (
    <motion.div
      key="system"
      initial={{ opacity: 0, x: 10 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -10 }}
      className="space-y-6"
    >
      <div className="space-y-4">
        {runMode === 'local' && modeCard}

        {runMode === 'cloud' && (
          <>
        {/* Cloud sync configuration */}
        <div className="rounded-lg border border-vp-border bg-vp-accent/[0.025] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-xs font-semibold text-vp-text">
                {configured ? <Cloud size={14} className="text-vp-accent" /> : <CloudOff size={14} className="text-vp-muted" />}
                {t('Cloud sync (Supabase)')}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-vp-muted">
                {t('Optional. Your workouts and profile are saved in this browser by default. Add your own Supabase project only if you want to sync across devices.')}
              </p>
            </div>
            <span className={`shrink-0 rounded-md border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] ${
              configured
                ? 'border-vp-accent/30 bg-vp-accent/10 text-vp-accent'
                : 'border-vp-border bg-vp-accent/[0.03] text-vp-muted'
            }`}>
              {configured ? t('Cloud configured') : cloudSetup ? t('Not configured') : t('Local mode')}
            </span>
          </div>

          <div className="mt-3 space-y-1 text-[10px] font-mono uppercase tracking-[0.12em]">
            {configured ? (
              <p className="flex items-center gap-2 text-vp-accent">
                <CheckCircle size={12} />
                {source === 'env'
                  ? t('Using build environment configuration')
                  : t('Using configuration saved in this browser')}
              </p>
            ) : configState.disabled ? (
              <>
                <p className="flex items-center gap-2 text-vp-muted">
                  <AlertCircle size={12} />
                  {t('Disconnected in this browser')}
                </p>
                {envAvailable && (
                  <p className="normal-case tracking-normal text-vp-muted">
                    {t('This build has a .env configuration. You can use it again instead of entering the URL and key.')}
                  </p>
                )}
              </>
            ) : (
              <p className="flex items-center gap-2 text-vp-muted">
                <Database size={12} />
                {t('No Supabase project configured')}
              </p>
            )}
          </div>

          {showEnvIncomplete && (
            <p className="mt-2 text-[10px] leading-relaxed text-vp-muted">
              {t('.env configuration is incomplete. Missing or invalid: {fields}', {
                fields: envStatus.missingFields.join(', '),
              })}
            </p>
          )}

          {configured && isSignedIn && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-vp-accent/20 bg-vp-accent/5 px-3 py-2">
              <span className="min-w-0 truncate text-[11px] text-vp-text">
                {t('Signed in as {email}', { email: authSession?.user.email ?? '—' })}
              </span>
              <button
                type="button"
                onClick={() => { void signOut(); }}
                disabled={busy !== null}
                className="vp-button vp-focus-ring"
              >
                <LogOut size={12} />
                {t('Sign out')}
              </button>
            </div>
          )}

          {configured && !isSignedIn && onRequestSignIn && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-vp-info/25 bg-vp-info/5 px-3 py-2">
              <span className="text-[11px] text-vp-text/85">
                {t('Sign in to sync profile and workouts to your Supabase project.')}
              </span>
              <button
                type="button"
                onClick={onRequestSignIn}
                disabled={busy !== null}
                className="vp-button vp-button-primary vp-focus-ring"
              >
                <LogIn size={12} />
                {t('Sign in to sync')}
              </button>
            </div>
          )}

          {showManualFields && (
            <div className="mt-4 grid grid-cols-1 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="supabase-project-url" className="vp-label text-[9px]">
                  {t('Supabase Project URL')}
                </label>
                <input
                  id="supabase-project-url"
                  type="text"
                  value={url}
                  onChange={event => setUrl(event.target.value)}
                  placeholder="https://your-project.supabase.co"
                  autoComplete="off"
                  spellCheck={false}
                  className="vp-focus-ring w-full rounded-lg border border-vp-border bg-vp-bg/60 px-3 py-2.5 font-mono text-xs text-vp-text outline-none transition-colors placeholder:text-vp-muted focus:border-vp-accent/40"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="supabase-publishable-key" className="vp-label text-[9px]">
                  {t('Supabase publishable key')}
                </label>
                <input
                  id="supabase-publishable-key"
                  type="text"
                  value={key}
                  onChange={event => setKey(event.target.value)}
                  placeholder="sb_publishable_..."
                  autoComplete="off"
                  spellCheck={false}
                  className="vp-focus-ring w-full rounded-lg border border-vp-border bg-vp-bg/60 px-3 py-2.5 font-mono text-xs text-vp-text outline-none transition-colors placeholder:text-vp-muted focus:border-vp-accent/40"
                />
                <p className="text-[10px] leading-relaxed text-vp-muted">
                  {t('Find the Project URL under Project Settings > Data API and the publishable key under API Keys. Never paste a service_role or secret key.')}
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {showManualFields && (
              <button
                type="button"
                onClick={() => { void handleSave(); }}
                disabled={busy !== null}
                className="vp-button vp-button-primary vp-focus-ring"
              >
                {busy === 'save' ? <Loader2 size={13} className="animate-spin" /> : <Plug size={13} />}
                {t('Save & connect')}
              </button>
            )}
            <button
              type="button"
              onClick={() => { void handleTest(); }}
              disabled={busy !== null}
              className="vp-button vp-focus-ring"
            >
              {busy === 'test' ? <Loader2 size={13} className="animate-spin" /> : <Cloud size={13} />}
              {t('Test connection')}
            </button>
            {envAvailable && source !== 'env' && (
              <button
                type="button"
                onClick={() => { void handleUseEnv(); }}
                disabled={busy !== null}
                className="vp-button vp-focus-ring"
              >
                {busy === 'env' ? <Loader2 size={13} className="animate-spin" /> : <Server size={13} />}
                {t('Use .env configuration')}
              </button>
            )}
            {configured && (
              <button
                type="button"
                onClick={() => { void handleDisconnect(); }}
                disabled={busy !== null}
                className="vp-button vp-button-danger vp-focus-ring"
              >
                {busy === 'disconnect' ? <Loader2 size={13} className="animate-spin" /> : <CloudOff size={13} />}
                {t('Disconnect')}
              </button>
            )}
          </div>

        </div>

        {/* Short schema setup guidance */}
        <div className="rounded-lg border border-vp-info/25 bg-vp-info/5 p-4">
          <p className="text-xs font-semibold text-vp-text">{t('Prepare your Supabase project')}</p>
          <p className="mt-1 text-[11px] leading-relaxed text-vp-muted">
            {t('Open your Supabase project, paste the contents of supabase/schema.sql into the SQL Editor, and run it once. That creates the tables, row-level security policies, and helper functions this app needs.')}
          </p>
        </div>

        {modeCard}
          </>
        )}

        {/* Delete local data */}
        <div className="rounded-lg border border-vp-danger/25 bg-vp-danger/5 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-vp-text">
            <Trash2 size={14} className="text-vp-danger" />
            {t('Local browser data')}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-vp-muted">
            {t('Workouts, profile, and body history are stored in this browser so you can record without an account. Delete them here at any time; export first if you want a copy.')}
          </p>
          {onDeleteLocalData && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => { void handleDeleteLocalData(); }}
                disabled={busy !== null || isRecording}
                className="vp-button vp-button-danger vp-focus-ring"
              >
                {busy === 'delete' ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                {t('Delete local data')}
              </button>
              {isRecording && (
                <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-vp-muted">
                  {t('Stop the active workout before deleting local data.')}
                </span>
              )}
            </div>
          )}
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
