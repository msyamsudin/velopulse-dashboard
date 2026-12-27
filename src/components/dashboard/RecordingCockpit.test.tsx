import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/i18n';
import { useBluetoothStore } from '@/store/useBluetoothStore';
import { RecordingCockpit } from './RecordingCockpit';

const renderCockpit = (storageMode: 'local' | 'cloud' = 'local') =>
  render(
    <I18nProvider>
      <RecordingCockpit
        currentData={{ hr: 120, cadence: 85, power: 150, speed: 30, distance: 1000, resistance: 6, calories: 30 }}
        liveStats={{
          avgHr: 118,
          maxHr: 130,
          avgPower: 150,
          maxPower: 180,
          avgCadence: 84,
          maxCadence: 88,
          avgSpeed: 29.5,
          maxSpeed: 31,
          hrrScore: null,
          hrrClassification: null,
        }}
        userProfile={{ age: 30, maxHr: 190, maxHrSource: 'auto', ftp: 200, weight: 75, restingHr: 55 }}
        workout={{ history: [], elapsed: 60, formatTime: (seconds: number) => `${seconds}s` }}
        hrConnected
        bikeConnected
        onStopSession={vi.fn()}
        storageMode={storageMode}
      />
    </I18nProvider>
  );

describe('RecordingCockpit demo badge', () => {
  beforeEach(() => {
    useBluetoothStore.setState({ isSimulating: false });
  });

  it('does not label a real session as a demo', () => {
    renderCockpit();

    expect(screen.queryByText('Demo')).not.toBeInTheDocument();
  });

  it('marks the ride as simulated telemetry so fake data is never mistaken for a real device', () => {
    useBluetoothStore.setState({ isSimulating: true });

    renderCockpit();

    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByTitle('Simulated telemetry — not a real device')).toBeInTheDocument();
  });
});

describe('RecordingCockpit storage mode badge', () => {
  beforeEach(() => {
    useBluetoothStore.setState({ isSimulating: false });
  });

  it('shows local mode when the ride is stored in this browser', () => {
    renderCockpit('local');

    expect(screen.getByText('Local')).toBeInTheDocument();
    expect(screen.getByTitle('Local mode — workouts stay in this browser.')).toBeInTheDocument();
  });

  it('shows cloud mode when a Supabase session will sync the ride', () => {
    renderCockpit('cloud');

    expect(screen.getByText('Cloud')).toBeInTheDocument();
    expect(screen.getByTitle('Cloud mode — workouts sync to your Supabase project.')).toBeInTheDocument();
  });
});
