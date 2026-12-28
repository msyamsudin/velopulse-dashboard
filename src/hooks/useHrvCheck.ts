'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  evaluateHrvCheck,
  HRV_CHECK_SECONDS,
  loadHrvBaseline,
  loadHrvDaily,
  type HrvCheckEvaluation,
} from '@/lib/hrv';
import { useBluetoothStore } from '@/store/useBluetoothStore';

export type HrvCheckStatus = 'closed' | 'intro' | 'measuring' | 'result';

/**
 * Pemandu cek HRV berdiri sendiri: hanya membaca strap detak jantung dan
 * RR-interval yang sudah dihitung store. Tidak menyentuh sepeda maupun store
 * latihan, jadi pengukuran tidak pernah membuat sesi atau rekaman.
 */
export const useHrvCheck = () => {
  const currentHr = useBluetoothStore((state) => state.data.heartRate || 0);
  const liveRmssd = useBluetoothStore((state) => state.hrvRmssd ?? null);
  const liveRrCount = useBluetoothStore((state) => state.rrIntervals?.length ?? 0);

  const [status, setStatus] = useState<HrvCheckStatus>('closed');
  const [remaining, setRemaining] = useState(HRV_CHECK_SECONDS);
  const [result, setResult] = useState<HrvCheckEvaluation | null>(null);

  const statusRef = useRef<HrvCheckStatus>('closed');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadlineRef = useRef<number | null>(null);

  const changeStatus = useCallback((next: HrvCheckStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const stopTicker = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const resetMeasurement = useCallback(() => {
    stopTicker();
    deadlineRef.current = null;
    setRemaining(HRV_CHECK_SECONDS);
    setResult(null);
  }, [stopTicker]);

  const finish = useCallback(() => {
    stopTicker();
    deadlineRef.current = null;
    const ble = useBluetoothStore.getState();
    const evaluation = evaluateHrvCheck(ble.rrIntervals ?? [], loadHrvBaseline(), loadHrvDaily());
    setRemaining(0);
    setResult(evaluation);
    changeStatus('result');
  }, [changeStatus, stopTicker]);

  // Deadline absolut: interval yang telat (tab tidak aktif) tidak memperpanjang
  // pengukuran.
  const tick = useCallback(() => {
    if (statusRef.current !== 'measuring') return;
    const now = Date.now();
    const deadline = deadlineRef.current ?? now;
    const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
    setRemaining(secondsLeft);
    if (secondsLeft <= 0) finish();
  }, [finish]);

  const startTicker = useCallback(() => {
    stopTicker();
    intervalRef.current = setInterval(tick, 1000);
  }, [stopTicker, tick]);

  const open = useCallback(() => {
    if (statusRef.current !== 'closed') return;
    resetMeasurement();
    changeStatus('intro');
  }, [changeStatus, resetMeasurement]);

  const close = useCallback(() => {
    resetMeasurement();
    changeStatus('closed');
  }, [changeStatus, resetMeasurement]);

  const start = useCallback(() => {
    const ble = useBluetoothStore.getState();
    resetMeasurement();
    // Hanya strap HR yang disyaratkan; sepeda statis tidak relevan di sini.
    if (!ble.hrConnected) {
      changeStatus('intro');
      return;
    }
    deadlineRef.current = Date.now() + HRV_CHECK_SECONDS * 1000;
    setRemaining(HRV_CHECK_SECONDS);
    changeStatus('measuring');
    startTicker();
  }, [changeStatus, resetMeasurement, startTicker]);

  // Strap putus di tengah pengukuran: kembali ke intro agar pengguna bisa
  // menyambung ulang tanpa menunggu timer yang sia-sia. Langganan store dipakai
  // supaya deteksi putus tidak bergantung pada render ulang komponen.
  useEffect(() => {
    const unsubscribe = useBluetoothStore.subscribe((state, prevState) => {
      if (state.hrConnected === prevState.hrConnected) return;
      if (!state.hrConnected && statusRef.current === 'measuring') {
        resetMeasurement();
        changeStatus('intro');
      }
    });
    return unsubscribe;
  }, [changeStatus, resetMeasurement]);

  useEffect(() => () => stopTicker(), [stopTicker]);

  return {
    status,
    remaining,
    result,
    currentHr,
    liveRmssd,
    liveRrCount,
    open,
    start,
    close,
  };
};
