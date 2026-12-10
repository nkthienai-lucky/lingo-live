import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acquireKeepAwake, type KeepAwakeResult } from '../../src/adapters/shared/keepAwake';
import { canOpenAppSettings, openAppSettings } from '../../src/adapters/shared/appSettings';
import type { SessionState } from '../../src/state/sessionTypes';
import { useToastStore } from '../../src/state/toastStore';
import { needsWakeLock, useWakeLock } from '../../src/ui/hooks/useWakeLock';

const keepAwake = vi.fn(async () => undefined);
const allowSleep = vi.fn(async () => undefined);
vi.mock('@capacitor-community/keep-awake', () => ({
  KeepAwake: { keepAwake: () => keepAwake(), allowSleep: () => allowSleep() },
}));

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useWakeLock (UX-XC-41)', () => {
  const release = vi.fn(async () => undefined);
  let acquire: ReturnType<typeof vi.fn<() => Promise<KeepAwakeResult>>>;

  beforeEach(() => {
    release.mockClear();
    acquire = vi.fn(async () => ({ status: 'granted', release }) as KeepAwakeResult);
    useToastStore.getState().clear();
    setVisibility('visible');
  });

  afterEach(() => {
    setVisibility('visible');
  });

  it('covers Connecting, SetupPending, Ready and Reconnecting only', () => {
    const active: SessionState[] = ['Connecting', 'SetupPending', 'Ready', 'Reconnecting'];
    const idle: SessionState[] = ['Idle', 'Warmup', 'Evaluating', 'Debrief', 'ErrorFallback'];
    active.forEach((s) => expect(needsWakeLock(s)).toBe(true));
    idle.forEach((s) => expect(needsWakeLock(s)).toBe(false));
  });

  it('requests while live, keeps one lock across states and releases at Debrief', async () => {
    const { rerender } = renderHook(({ s }) => useWakeLock(s, acquire), {
      initialProps: { s: 'Connecting' as SessionState },
    });
    await act(async () => undefined);
    expect(acquire).toHaveBeenCalledTimes(1);
    rerender({ s: 'Ready' });
    await act(async () => undefined);
    expect(acquire).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
    rerender({ s: 'Debrief' });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('never requests while Idle', async () => {
    renderHook(() => useWakeLock('Idle', acquire));
    await act(async () => undefined);
    expect(acquire).not.toHaveBeenCalled();
  });

  it('releases when hidden and re-acquires when visible again', async () => {
    renderHook(() => useWakeLock('Ready', acquire));
    await act(async () => undefined);
    await act(async () => setVisibility('hidden'));
    expect(release).toHaveBeenCalledTimes(1);
    await act(async () => setVisibility('visible'));
    expect(acquire).toHaveBeenCalledTimes(2);
  });

  it('a refusal shows one gentle toast and no error', async () => {
    acquire.mockResolvedValue({ status: 'denied' });
    const { rerender } = renderHook(({ s }) => useWakeLock(s, acquire), {
      initialProps: { s: 'Connecting' as SessionState },
    });
    await act(async () => undefined);
    rerender({ s: 'Ready' });
    await act(async () => undefined);
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.tone).toBe('info');
  });

  it('an unsupported platform stays silent', async () => {
    acquire.mockResolvedValue({ status: 'unsupported' });
    renderHook(() => useWakeLock('Ready', acquire));
    await act(async () => undefined);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});

describe('acquireKeepAwake / openAppSettings platform routing', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    Reflect.deleteProperty(navigator, 'wakeLock');
    keepAwake.mockClear();
    allowSleep.mockClear();
  });

  it('uses the Screen Wake Lock API on the web and reports a rejection as denied', async () => {
    const sentinelRelease = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release: sentinelRelease }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const granted = await acquireKeepAwake();
    expect(request).toHaveBeenCalledWith('screen');
    expect(granted.status).toBe('granted');
    if (granted.status === 'granted') {
      await granted.release();
    }
    expect(sentinelRelease).toHaveBeenCalled();

    request.mockRejectedValueOnce(new Error('NotAllowedError'));
    expect((await acquireKeepAwake()).status).toBe('denied');
  });

  it('is unsupported without navigator.wakeLock', async () => {
    expect((await acquireKeepAwake()).status).toBe('unsupported');
  });

  it('uses the native keep-awake plugin on Capacitor', async () => {
    vi.stubEnv('VITE_TARGET', 'capacitor');
    const result = await acquireKeepAwake();
    expect(keepAwake).toHaveBeenCalledTimes(1);
    if (result.status === 'granted') {
      await result.release();
    }
    expect(allowSleep).toHaveBeenCalledTimes(1);
  });

  it('opens app settings only on native', async () => {
    expect(canOpenAppSettings()).toBe(false);
    expect(await openAppSettings()).toBe(false);
  });
});
