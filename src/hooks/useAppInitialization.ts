import { useState, useEffect, useCallback } from 'react';
import { DEFAULT_PROFILE, type UserProfile } from '@/lib/profile';
import {
  getLatestRestingHr,
  readBodyHistory,
  recordBodyEntry,
  type BodyHistoryEntry,
} from '@/lib/body-history';
import { useBluetoothStore } from '../store/useBluetoothStore';
import { useWorkoutStore } from '../store/useWorkoutStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  claimOrphanProfile as claimOrphanProfileFromCloud,
  isOrphanProfileAvailable,
  loadProfile,
  ProfileClientError,
} from '@/lib/profile-client';
import { useSupabaseConfigRevision } from './useSupabaseConfig';
import { useWorkspaceRevision } from './useWorkspace';
import { getWorkspaceRevision } from '@/lib/workspace';
import { syncHrvSamplesWithCloud } from '@/lib/hrv-sync';

export interface ProfileLoadError {
  code: string;
  message: string;
  userMessage: string;
  retryable: boolean;
}

export const useAppInitialization = () => {
  const clearStaleData = useBluetoothStore(state => state.clearStaleData);
  const loadHistory = useWorkoutStore(state => state.loadHistory);
  const authUserId = useAuthStore(state => state.session?.user.id ?? null);
  const configRevision = useSupabaseConfigRevision();
  const workspaceRevision = useWorkspaceRevision();

  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [userProfileState, setUserProfileState] = useState(DEFAULT_PROFILE);
  const [loadedProfileRevision, setLoadedProfileRevision] = useState<number | null>(null);
  const [profileError, setProfileError] = useState<ProfileLoadError | null>(null);
  // Ada baris profil lama tanpa pemilik yang bisa ditawarkan untuk ditautkan.
  const [orphanProfileAvailable, setOrphanProfileAvailable] = useState(false);
  // Dated weight / resting-HR entries, kept on this device (lib/body-history).
  const [bodyHistory, setBodyHistory] = useState<BodyHistoryEntry[]>([]);
  const [bodyHistoryRevision, setBodyHistoryRevision] = useState<number | null>(null);

  useEffect(() => {
    setBodyHistory(readBodyHistory());
    setBodyHistoryRevision(workspaceRevision);
  }, [workspaceRevision]);

  /**
   * Every profile save also records a dated body entry, so past sessions can be
   * read against the weight they were actually ridden at. Saving does not go
   * through the cloud for this (no column exists), so it stays device-local.
   */
  const setUserProfile = useCallback((profile: UserProfile) => {
    const revision = getWorkspaceRevision();
    setUserProfileState(profile);
    setBodyHistory(recordBodyEntry({ weight: profile.weight, restingHr: profile.restingHr }));
    setBodyHistoryRevision(revision);
  }, []);

  /** Resets in-memory profile state after the user deletes local browser data. */
  const resetLocalProfile = useCallback(() => {
    const revision = getWorkspaceRevision();
    setUserProfileState(DEFAULT_PROFILE);
    setLoadedProfileRevision(revision);
    setBodyHistory([]);
    setBodyHistoryRevision(revision);
    setProfileError(null);
    setOrphanProfileAvailable(false);
  }, []);

  const loadProfileFromCacheOrCloud = useCallback(() => {
    const revision = getWorkspaceRevision();
    const isCurrent = () => getWorkspaceRevision() === revision;
    setIsLoadingProfile(true);
    setProfileError(null);
    setOrphanProfileAvailable(false);
    loadProfile()
      .then(data => {
        if (!isCurrent()) return;
        // The setup gate only needs the values the app cannot work without:
        // age (→ maxHr). A missing FTP or weight no longer discards the stored
        // profile — those fields gate metrics (power zones, W/kg) and are
        // surfaced as an invitation in Settings instead of a locked cockpit.
        if (data && data.age > 0 && data.maxHr > 0) {
          setUserProfileState({
            age: data.age,
            maxHr: data.maxHr,
            maxHrSource: data.maxHrSource === 'manual' ? 'manual' : 'auto',
            ftp: data.ftp ?? 0,
            weight: data.weight ?? 0,
            // Baris lama belum punya kolom resting HR: pakai yang tercatat di
            // riwayat perangkat ini.
            restingHr: data.restingHr || getLatestRestingHr() || 0,
          });
        } else {
          // Workspace baru tanpa profil tidak boleh mewarisi profil workspace
          // sebelumnya yang masih tersimpan di state React.
          setUserProfileState(DEFAULT_PROFILE);
        }
        setLoadedProfileRevision(revision);
      })
      .catch(err => {
        if (!isCurrent()) return;
        console.error('Failed to load profile:', err);
        setUserProfileState(DEFAULT_PROFILE);
        setLoadedProfileRevision(revision);
        if (err instanceof ProfileClientError) {
          setProfileError({
            code: err.code,
            message: err.message,
            userMessage: err.userMessage,
            retryable: err.retryable,
          });
        } else {
          setProfileError({
            code: 'NETWORK_ERROR',
            message: err?.message || String(err),
            userMessage:
              'Could not reach the Supabase database. Check your internet connection, or the database may be paused.',
            retryable: true,
          });
        }
      })
      .finally(() => {
        if (!isCurrent()) return;
        setIsLoadingProfile(false);
      });
  }, []);

  useEffect(() => {
    loadProfileFromCacheOrCloud();
  }, [loadProfileFromCacheOrCloud, authUserId, configRevision, workspaceRevision]);

  // Sampel acuan HRV workspace cloud ditarik dan digabung saat workspace aktif
  // supaya acuan tetap tersedia di perangkat lain. Workspace lokal hanya
  // membaca cache perangkat ini.
  useEffect(() => {
    let cancelled = false;
    syncHrvSamplesWithCloud().catch(err => {
      if (!cancelled) {
        console.warn('[HRV] Could not sync reference samples:', err);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authUserId, configRevision, workspaceRevision]);

  // State milik workspace sebelumnya tidak boleh terlihat walau hanya satu
  // render sebelum effect memuat workspace baru.
  const isCurrentProfileWorkspace = loadedProfileRevision === workspaceRevision;
  const userProfile = isCurrentProfileWorkspace ? userProfileState : DEFAULT_PROFILE;
  const visibleProfileError = isCurrentProfileWorkspace ? profileError : null;
  const visibleBodyHistory = bodyHistoryRevision === workspaceRevision ? bodyHistory : [];

  /**
   * Klaim profil lama hanya ditawarkan, tidak pernah dilakukan otomatis:
   * membaca profil saja tidak boleh memindahkan baris milik perangkat lain.
   */
  useEffect(() => {
    if (!authUserId || !isCurrentProfileWorkspace || isLoadingProfile) return undefined;
    // Hanya relevan saat akun ini belum punya profil sendiri.
    if (userProfile.age > 0) return undefined;
    let cancelled = false;

    isOrphanProfileAvailable()
      .then(available => {
        if (!cancelled) setOrphanProfileAvailable(available);
      })
      .catch(() => {
        // Tanpa kepastian, jangan tawarkan sesuatu yang mungkin gagal diklaim.
      });

    return () => {
      cancelled = true;
    };
  }, [authUserId, isCurrentProfileWorkspace, isLoadingProfile, userProfile.age]);

  const claimOrphanProfile = useCallback(async (): Promise<boolean> => {
    const revision = getWorkspaceRevision();
    try {
      const profile = await claimOrphanProfileFromCloud();
      if (getWorkspaceRevision() !== revision) return false;
      if (!profile) {
        setOrphanProfileAvailable(false);
        return false;
      }
      setUserProfile(profile);
      setOrphanProfileAvailable(false);
      return true;
    } catch {
      return false;
    }
  }, [setUserProfile]);

  // The setup gate asks a different question than the metric gates: it only
  // needs the values the app cannot work without (age → maxHr). FTP and weight
  // gate metrics (power zones, W/kg, kcal/kg/h), so they are surfaced as an
  // invitation in Settings and never turn into a locked cockpit. Consumers ask
  // `getProfileGate()` for those, so "complete" has one definition.
  //
  // `error` is kept distinct from `new`: a profile that failed to load tells us
  // nothing about what is stored, so the form must not treat it as empty and
  // save zeros over a profile that still exists in the cloud.
  const profileStatus = ((): 'loading' | 'ready' | 'error' | 'new' => {
    if (!isCurrentProfileWorkspace || isLoadingProfile) return 'loading';
    if (visibleProfileError) return 'error';
    const isUsable = userProfile.age > 0 && userProfile.maxHr > 0;
    return isUsable ? 'ready' : 'new';
  })();

  // Watchdog for stale data
  useEffect(() => {
    const interval = setInterval(() => {
      clearStaleData();
    }, 1000);
    return () => clearInterval(interval);
  }, [clearStaleData]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return {
    userProfile,
    setUserProfile,
    resetLocalProfile,
    bodyHistory: visibleBodyHistory,
    profileStatus,
    profileError: visibleProfileError,
    orphanProfileAvailable,
    claimOrphanProfile,
    retryProfile: loadProfileFromCacheOrCloud,
  };
};
