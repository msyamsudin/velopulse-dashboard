/**
 * Bus paket RR sementara untuk cek HRV.
 *
 * Notifikasi strap hanya diteruskan ke listener yang aktif selama modal cek
 * mengukur; tidak ada buffer RR di store atau penyimpanan saat strap biasa
 * tersambung maupun saat latihan.
 */

import type { HrvRrPacket } from './hrv';

export type HrvPacketListener = (packet: HrvRrPacket) => void;

const listeners = new Set<HrvPacketListener>();

export const subscribeHrvPackets = (listener: HrvPacketListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const publishHrvPacket = (packet: HrvRrPacket): void => {
  if (packet.rrIntervalsMs.length === 0) return;
  for (const listener of listeners) {
    listener(packet);
  }
};
