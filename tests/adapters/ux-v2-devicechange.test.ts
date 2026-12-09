import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAudioEngine } from '../../src/adapters/web/WebAudioEngine';

class FakeMediaDevices extends EventTarget {
  enumerateDevices = vi.fn(async () => []);
  getUserMedia = vi.fn();
}

describe('WebAudioEngine devicechange -> onRouteChange (UX-STG-11 web)', () => {
  let devices: FakeMediaDevices;
  let addSpy: ReturnType<typeof vi.spyOn>;
  let removeSpy: ReturnType<typeof vi.spyOn>;
  let originalDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    devices = new FakeMediaDevices();
    addSpy = vi.spyOn(devices, 'addEventListener');
    removeSpy = vi.spyOn(devices, 'removeEventListener');
    originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', { value: devices, configurable: true });
  });

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(navigator, 'mediaDevices', originalDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  it('emits a generic route to subscribers when devicechange fires', async () => {
    const engine = new WebAudioEngine();
    const cb = vi.fn();
    engine.onRouteChange(cb);
    vi.useFakeTimers();
    try {
      devices.dispatchEvent(new Event('devicechange'));
      await vi.advanceTimersByTimeAsync(600);
    } finally {
      vi.useRealTimers();
    }
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith('unknown');
    await engine.dispose();
  });

  it('coalesces a burst of devicechange events into one route event', async () => {
    vi.useFakeTimers();
    try {
      const engine = new WebAudioEngine();
      const cb = vi.fn();
      engine.onRouteChange(cb);
      devices.dispatchEvent(new Event('devicechange'));
      await vi.advanceTimersByTimeAsync(200);
      devices.dispatchEvent(new Event('devicechange'));
      devices.dispatchEvent(new Event('devicechange'));
      expect(cb).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(600);
      expect(cb).toHaveBeenCalledTimes(1);
      expect(cb).toHaveBeenCalledWith('unknown');

      devices.dispatchEvent(new Event('devicechange'));
      await vi.advanceTimersByTimeAsync(600);
      expect(cb).toHaveBeenCalledTimes(2);
      await engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops a pending devicechange when the engine is disposed', async () => {
    vi.useFakeTimers();
    try {
      const engine = new WebAudioEngine();
      const cb = vi.fn();
      engine.onRouteChange(cb);
      devices.dispatchEvent(new Event('devicechange'));
      await engine.dispose();
      await vi.advanceTimersByTimeAsync(1000);
      expect(cb).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not attach a listener until someone subscribes, and detaches on last unsubscribe', async () => {
    const engine = new WebAudioEngine();
    expect(addSpy).not.toHaveBeenCalledWith('devicechange', expect.anything());
    const unsub = engine.onRouteChange(vi.fn());
    expect(addSpy).toHaveBeenCalledWith('devicechange', expect.any(Function));
    unsub();
    expect(removeSpy).toHaveBeenCalledWith('devicechange', expect.any(Function));
    await engine.dispose();
  });

  it('removes the listener on dispose and stops emitting', async () => {
    const engine = new WebAudioEngine();
    const cb = vi.fn();
    engine.onRouteChange(cb);
    await engine.dispose();
    expect(removeSpy).toHaveBeenCalledWith('devicechange', expect.any(Function));
    devices.dispatchEvent(new Event('devicechange'));
    expect(cb).not.toHaveBeenCalled();
  });

  it('is a safe no-op when navigator.mediaDevices is unavailable', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    const engine = new WebAudioEngine();
    const unsub = engine.onRouteChange(vi.fn());
    expect(() => unsub()).not.toThrow();
    await engine.dispose();
  });

  it('does not create an AudioContext or log device details', async () => {
    const ctor = vi.fn();
    vi.stubGlobal('AudioContext', ctor);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const engine = new WebAudioEngine();
    engine.onRouteChange(vi.fn());
    devices.dispatchEvent(new Event('devicechange'));
    expect(ctor).not.toHaveBeenCalled();
    expect(devices.enumerateDevices).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    logSpy.mockRestore();
    vi.unstubAllGlobals();
    await engine.dispose();
  });
});
