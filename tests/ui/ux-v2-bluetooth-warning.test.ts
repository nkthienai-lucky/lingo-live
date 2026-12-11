import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isLikelyBluetoothInput,
  useBluetoothInputWarning,
} from '../../src/ui/hooks/useBluetoothInputWarning';

function mockDevices(labels: Array<{ label: string; deviceId?: string }>) {
  const listeners = new Set<() => void>();
  const enumerateDevices = vi.fn(async () =>
    labels.map((l, i) => ({
      kind: 'audioinput',
      label: l.label,
      deviceId: l.deviceId ?? String(i),
    })),
  );
  Object.defineProperty(navigator, 'mediaDevices', {
    value: {
      enumerateDevices,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    },
    configurable: true,
  });
  return { enumerateDevices, listeners, setLabels: (next: typeof labels) => (labels = next) };
}

describe('Bluetooth input heuristic (UX-BM-11)', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('matches Bluetooth, AirPods and HFP labels and nothing else', () => {
    expect(isLikelyBluetoothInput('Default - AirPods Pro')).toBe(true);
    expect(isLikelyBluetoothInput('Headset Hands-Free HFP')).toBe(true);
    expect(isLikelyBluetoothInput('Bluetooth Headset')).toBe(true);
    expect(isLikelyBluetoothInput('MacBook Pro Microphone')).toBe(false);
    expect(isLikelyBluetoothInput('')).toBe(false);
    expect(isLikelyBluetoothInput(undefined)).toBe(false);
  });

  it('flags the default input and re-checks on devicechange', async () => {
    const api = mockDevices([
      { label: 'MacBook Microphone', deviceId: '0' },
      { label: 'Default - AirPods', deviceId: 'default' },
    ]);
    const { result } = renderHook(() => useBluetoothInputWarning(true));
    await act(async () => undefined);
    expect(result.current.likely).toBe(true);

    api.setLabels([{ label: 'Built-in Mic', deviceId: 'default' }]);
    await act(async () => {
      api.listeners.forEach((cb) => cb());
    });
    expect(result.current.likely).toBe(false);
  });

  it('does not touch devices while disabled or without enumerateDevices', async () => {
    const api = mockDevices([{ label: 'AirPods', deviceId: 'default' }]);
    const { result } = renderHook(() => useBluetoothInputWarning(false));
    await act(async () => undefined);
    expect(api.enumerateDevices).not.toHaveBeenCalled();
    expect(result.current.likely).toBe(false);
  });
});
