import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Settings, User, X } from 'lucide-react';
import type { UserProfile } from '@/lib/profile';
import type { RunMode } from '@/lib/app-mode';
import { ProfileClientError, saveProfile } from '@/lib/profile-client';

// Components
import { ProfileTab } from './settings/ProfileTab';
import { SystemTab } from './settings/SystemTab';
import { IconButton, SegmentedControl, useFeedback } from './ui';
import { useI18n } from '@/i18n';

interface SettingsModalProps {
  onClose: () => void;
  onSave: (profile: UserProfile) => void;
  /** Profil yang sudah dimuat induk. Modal tidak mengambil ulang sendiri. */
  profile: UserProfile;
  profileStatus: 'loading' | 'ready' | 'new' | 'error';
  initialTab?: 'profile' | 'system';
  profileError?: { userMessage: string } | null;
  onRetryProfile?: () => void;
  /** Membuka tes FTP dari tab Profil; App menutup Settings lebih dulu. */
  onStartFtpTest?: () => void;
  onDeleteLocalData?: () => Promise<void> | void;
  onRequestSignIn?: () => void;
  /** Hanya tampilkan pengaturan Supabase untuk alur awal mode Cloud. */
  systemOnly?: boolean;
  runMode?: RunMode;
  onChangeMode?: () => void;
}

type SaveState = { status: 'idle' | 'saving' | 'success' | 'error' };

const IDLE_SAVE: SaveState = { status: 'idle' };

export const SettingsModal = ({
  onClose,
  onSave,
  profile: loadedProfile,
  profileStatus,
  initialTab = 'profile',
  profileError,
  onRetryProfile,
  onStartFtpTest,
  onDeleteLocalData,
  onRequestSignIn,
  systemOnly = false,
  runMode = 'cloud',
  onChangeMode,
}: SettingsModalProps) => {
  const { locale, setLocale, t } = useI18n();
  const { toast } = useFeedback();
  const [activeTab, setActiveTab] = useState<'profile' | 'system'>(initialTab);

  // Draf hanya ada setelah pengguna menyunting. Selama `null`, formulir membaca
  // langsung profil yang dimuat induk, sehingga profil yang tiba belakangan
  // (retry berhasil) langsung terpakai tanpa efek sinkronisasi.
  const [draft, setDraft] = useState<UserProfile | null>(null);
  const profile = draft ?? loadedProfile;
  const setProfile = (next: UserProfile) => setDraft(next);

  const [profileSave, setProfileSave] = useState<SaveState>(IDLE_SAVE);

  // Sebuah profil hanya boleh disimpan bila nilainya diketahui. `error` berarti
  // pemuatan gagal dan isi formulir hanyalah nilai default, jadi menyimpannya
  // akan menimpa profil sebenarnya dengan nol.
  const profileEditable = profileStatus === 'ready' || profileStatus === 'new';

  const handleSaveProfile = async () => {
    if (!profileEditable || profileSave.status === 'saving') return;
    setProfileSave({ status: 'saving' });
    try {
      const savedProfile = await saveProfile(profile);
      setProfileSave({ status: 'success' });
      onSave(savedProfile);
      setDraft(null);
      setTimeout(() => {
        setProfileSave(IDLE_SAVE);
        onClose();
      }, 1000);
    } catch (error) {
      const errorMsg = error instanceof ProfileClientError
        ? error.userMessage || error.message
        : t('Could not reach the server. Check your internet connection.');
      setProfileSave({ status: 'error' });
      toast({ tone: 'danger', message: errorMsg });
    }
  };

  return (
    <div className="fixed inset-0 z-100 flex items-center justify-center bg-vp-bg/85 p-4 backdrop-blur-xl">
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="vp-panel-raised relative max-h-[92dvh] w-full max-w-2xl overflow-hidden p-0 shadow-2xl"
      >
        <IconButton
          onClick={onClose}
          className="absolute right-4 top-4 z-10"
          label={systemOnly ? t('Back') : t('Close settings')}
          icon={<X size={17} />}
        />

        <div className="border-b border-vp-border p-5 pr-16">
          <div className="vp-label">{systemOnly ? t('Cloud') : t('Settings')}</div>
          <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-2xl font-semibold tracking-normal text-vp-text">
                {systemOnly ? t('Connect Supabase') : t('Configuration')}
              </h2>
              <p className="mt-1 text-sm text-vp-muted">
                {systemOnly
                  ? t('Connect your Supabase project, then sign in to sync your workouts.')
                  : t('Profile calibration and integration settings.')}
              </p>
            </div>
            {!systemOnly && (
              <SegmentedControl
                ariaLabel={t('Settings tab')}
                value={activeTab}
                options={[
                  { label: <span className="inline-flex items-center gap-2"><User size={13} /> {t('Profile')}</span>, value: 'profile' },
                  { label: <span className="inline-flex items-center gap-2"><Settings size={13} /> {t('System')}</span>, value: 'system' },
                ]}
                onChange={(value) => setActiveTab(value as 'profile' | 'system')}
              />
            )}
          </div>
        </div>

        <div className="max-h-[calc(92dvh-132px)] overflow-y-auto p-5 custom-scrollbar md:p-7">
          <div className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-vp-border bg-vp-accent/[0.025] p-3">
            <label htmlFor="app-language" className="vp-label">{t('Language')}</label>
            <select
              id="app-language"
              value={locale}
              onChange={(event) => setLocale(event.target.value as 'en' | 'id')}
              className="vp-focus-ring rounded-md border border-vp-border bg-vp-bg px-3 py-2 text-xs text-vp-text outline-none"
            >
              <option value="en">{t('English')}</option>
              <option value="id">{t('Indonesian')}</option>
            </select>
          </div>
          {systemOnly ? (
            <SystemTab
              cloudSetup
              onDeleteLocalData={onDeleteLocalData}
              onRequestSignIn={onRequestSignIn}
            />
          ) : (
            <AnimatePresence mode="wait">
              {activeTab === 'profile' ? (
                <ProfileTab
                  profile={profile}
                  setProfile={setProfile}
                  onSave={handleSaveProfile}
                  saveStatus={profileSave.status}
                  canSave={profileEditable}
                  loadStatus={profileStatus}
                  loadError={profileError?.userMessage ?? null}
                  onRetryLoad={onRetryProfile}
                  onMeasureFtp={profileStatus === 'ready' ? onStartFtpTest : undefined}
                />
              ) : (
                <SystemTab
                  runMode={runMode}
                  onChangeMode={onChangeMode}
                  onDeleteLocalData={onDeleteLocalData}
                  onRequestSignIn={onRequestSignIn}
                />
              )}
            </AnimatePresence>
          )}
        </div>
      </motion.div>
    </div>
  );
};
