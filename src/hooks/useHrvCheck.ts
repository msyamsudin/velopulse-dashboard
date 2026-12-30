'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  analyzeHrvPackets,
  computeRmssdFromSegments,
  HRV_CHECK_SECONDS,
  type HrvReferenceState,
  type HrvRrPacket,
} from '@/lib/hrv';
import {
  completeHrvMeasurement,
  loadHrvBaselineSummary,
  type HrvCheckOutcome,
  type HrvSample,
} from '@/lib/hrv-baseline';
import { subscribeHrvPackets } from '@/lib/hrv-capture';
import { checkHrvProtocol, type HrvProtocolGuard } from '@/lib/hrv-protocol';
import { pushHrvSamplesToCloud } from '@/lib/hrv-sync';
import { getActiveWorkspace } from '@/lib/workspace';
import { buildLogTag } from '@/lib/version';
import { useBluetoothStore } from '@/store/useBluetoothStore';
import { useWorkoutStore } from '@/store/useWorkoutStore';

export type HrvCheckStatus = 'closed' | 'intro' | 'measuring' | 'result';

const readReference = (): HrvReferenceState => loadHrvBaselineSummary().reference;
const readTodaySample = (): HrvSample | null => loadHrvBaselineSummary().todaySample;
const readProtocol = (): HrvProtocolGuard =>
  checkHrvProtocol(useWorkoutStore.getState().sessionHistory, new Date());
const ALLOWED: HrvProtocolGuard = { blocked: false, minutesRemaining: 0 };

/**
 * Pemandu cek HRV berdiri sendiri: hanya membaca strap detak jantung saat
 * modal sedang mengukur. Paket RR dikumpulkan sementara di memori selama
 * jendela 60 detik, lalu dievaluasi; hanya hasil valid yang disimpan sebagai
 * sampel acuan. Tidak menyentuh sepeda maupun store latihan, jadi pengukuran
 * tidak pernah membuat sesi atau rekaman.
 */
export const useHrvCheck = () => {
  const currentHr = useBluetoothStore((state) => state.data.heartRate || 0);
  const demoMode = useBluetoothStore((state) => state.isSimulating);

  const [status, setStatus] = useState<HrvCheckStatus>('closed');
  const [remaining, setRemaining] = useState(HRV_CHECK_SECONDS);
  const [result, setResult] = useState<HrvCheckOutcome | null>(null);
  const [liveRmssd, setLiveRmssd] = useState<number | null>(null);
  const [liveRrCount, setLiveRrCount] = useState(0);
  const [reference, setReference] = useState<HrvReferenceState>(readReference);
  const [todaySample, setTodaySample] = useState<HrvSample | null>(null);
  const [protocol, setProtocol] = useState<HrvProtocolGuard>(ALLOWED);

  const statusRef = useRef<HrvCheckStatus>('closed');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadlineRef = useRef<number | null>(null);
  const packetsRef = useRef<HrvRrPacket[]>([]);
  const unsubscribePacketsRef = useRef<(() => void) | null>(null);
  const activeRef = useRef(false);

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

  const stopListening = useCallback(() => {
    unsubscribePacketsRef.current?.();
    unsubscribePacketsRef.current = null;
  }, []);

  const resetMeasurement = useCallback(() => {
    stopTicker();
    stopListening();
    activeRef.current = false;
    deadlineRef.current = null;
    packetsRef.current = [];
    setRemaining(HRV_CHECK_SECONDS);
    setResult(null);
    setLiveRmssd(null);
    setLiveRrCount(0);
  }, [stopListening, stopTicker]);

  const finish = useCallback((interrupted = false) => {
    if (!activeRef.current) return;
    activeRef.current = false;
    stopTicker();
    stopListening();
    deadlineRef.current = null;

    const persist = !useBluetoothStore.getState().isSimulating;
    const outcome = completeHrvMeasurement(packetsRef.current, new Date(), {
      interrupted,
      persist,
    });
    packetsRef.current = [];
    setRemaining(0);
    setResult(outcome);
    const summary = loadHrvBaselineSummary();
    setReference(summary.reference);
    setTodaySample(summary.todaySample);
    changeStatus('result');

    if (outcome.recorded && getActiveWorkspace().kind === 'cloud') {
      void pushHrvSamplesToCloud(outcome.samples).catch((error) => {
        console.warn(
          '[HRV] Cloud sync failed:',
          error instanceof Error ? error.message : error,
          buildLogTag()
        );
      });
    }
  }, [changeStatus, stopListening, stopTicker]);

  // Deadline absolut: interval yang telat (tab tidak aktif) tidak memperpanjang
  // pengukuran.
  const tick = useCallback(() => {
    if (!activeRef.current || statusRef.current !== 'measuring') return;
    const now = Date.now();
    const deadline = deadlineRef.current ?? now;
    const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
    setRemaining(secondsLeft);
    if (secondsLeft <= 0) finish(false);
  }, [finish]);

  const startTicker = useCallback(() => {
    stopTicker();
    intervalRef.current = setInterval(tick, 1000);
  }, [stopTicker, tick]);

  const open = useCallback(() => {
    if (statusRef.current !== 'closed') return;
    resetMeasurement();
    setReference(readReference());
    setTodaySample(readTodaySample());
    setProtocol(readProtocol());
    changeStatus('intro');
  }, [changeStatus, resetMeasurement]);

  const close = useCallback(() => {
    resetMeasurement();
    setTodaySample(null);
    setProtocol(ALLOWED);
    changeStatus('closed');
  }, [changeStatus, resetMeasurement]);

  const start = useCallback(() => {
    const ble = useBluetoothStore.getState();
    resetMeasurement();
    setReference(readReference());
    setTodaySample(readTodaySample());
    const guard = readProtocol();
    setProtocol(guard);
    // Guard protokol: latihan yang baru selesai masih memengaruhi HRV. Cek
    // tetap bisa dilakukan tanpa latihan sama sekali, selama bukan setelah
    // latihan dalam 60 menit terakhir.
    if (guard.blocked) {
      changeStatus('intro');
      return;
    }
    // Hanya strap HR yang disyaratkan; sepeda statis tidak relevan di sini.
    if (!ble.hrConnected) {
      changeStatus('intro');
      return;
    }

    packetsRef.current = [];
    activeRef.current = true;
    unsubscribePacketsRef.current = subscribeHrvPackets((packet) => {
      if (!activeRef.current) return;
      packetsRef.current.push(packet);
      const analysis = analyzeHrvPackets(packetsRef.current);
      setLiveRrCount(analysis.validCount);
      setLiveRmssd(computeRmssdFromSegments(analysis.segments, 5));
    });

    deadlineRef.current = Date.now() + HRV_CHECK_SECONDS * 1000;
    setRemaining(HRV_CHECK_SECONDS);
    changeStatus('measuring');
    startTicker();
  }, [changeStatus, resetMeasurement, startTicker]);

  // Saat modal dibiarkan terbuka selama jeda protokol, buka kembali tombol
  // mulai begitu 60 menit sejak latihan terakhir benar-benar terlewati.
  useEffect(() => {
    if (status !== 'intro' || !protocol.blocked) return;
    const timer = setInterval(() => {
      setProtocol(readProtocol());
    }, 5000);
    return () => clearInterval(timer);
  }, [protocol.blocked, status]);

  // Strap putus di tengah pengukuran: selesaikan sebagai interrupted tanpa
  // menyentuh buffer acuan. Langganan store dipakai supaya deteksi putus tidak
  // bergantung pada render ulang komponen.
  useEffect(() => {
    const unsubscribe = useBluetoothStore.subscribe((state, prevState) => {
      if (state.hrConnected === prevState.hrConnected) return;
      if (!state.hrConnected && statusRef.current === 'measuring') {
        finish(true);
      }
    });
    return unsubscribe;
  }, [finish]);

  useEffect(() => () => {
    stopTicker();
    stopListening();
    activeRef.current = false;
  }, [stopListening, stopTicker]);

  return {
    status,
    remaining,
    result,
    currentHr,
    liveRmssd,
    liveRrCount,
    reference,
    todaySample,
    demoMode,
    protocol,
    open,
    start,
    close,
  };
};
