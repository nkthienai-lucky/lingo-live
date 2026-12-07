import type { PluginListenerHandle } from '@capacitor/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LingoAudioPluginInterface } from '../../../src/adapters/capacitor/LingoAudioPlugin';
import { NativeCapacitorAudioEngine } from '../../../src/adapters/capacitor/NativeCapacitorAudioEngine';
import { encodePcm16kToWav, pcm16ToBase64 } from '../../../src/core/audio/wavEncoder';
import { LingoAppError } from '../../../src/core/errors/AppError';

function createMockLingoAudioPlugin() {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();

  const emit = (eventName: string, payload: unknown) => {
    const handlers = listeners.get(eventName);
    if (!handlers) {
      return;
    }
    for (const handler of handlers) {
      handler(payload);
    }
  };

  const plugin: LingoAudioPluginInterface = {
    requestAudioPermissions: vi.fn(async () => ({ micGranted: true, bluetoothGranted: true })),
    initAudioSession: vi.fn(async () => ({ sampleRate: 16_000 })),
    startCapture: vi.fn(async () => ({ sampleRate: 16_000 })),
    stopCapture: vi.fn(async () => undefined),
    setMicGate: vi.fn(async () => undefined),
    setPlaybackRate: vi.fn(async () => undefined),
    enqueuePlaybackPcm: vi.fn(async () => undefined),
    playAudioAsset: vi.fn(async () => undefined),
    flushPlayback: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    addListener: vi.fn(
      async (
        eventName: string,
        listenerFunc: (event: never) => void,
      ): Promise<PluginListenerHandle> => {
        let set = listeners.get(eventName);
        if (!set) {
          set = new Set();
          listeners.set(eventName, set);
        }
        const cb = listenerFunc as (payload: unknown) => void;
        set.add(cb);
        return {
          remove: vi.fn(async () => {
            set?.delete(cb);
          }),
        };
      },
    ) as unknown as LingoAudioPluginInterface['addListener'],
  };

  return { plugin, emit };
}

describe('NativeCapacitorAudioEngine (TC-43, TC-45)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requests OS permissions before initAudioSession and allows Bluetooth denial fallback to mic (TC-43)', async () => {
    const { plugin } = createMockLingoAudioPlugin();
    const order: string[] = [];
    vi.mocked(plugin.requestAudioPermissions).mockImplementation(async () => {
      order.push('requestAudioPermissions');
      return { micGranted: true, bluetoothGranted: false };
    });
    vi.mocked(plugin.initAudioSession).mockImplementation(async () => {
      order.push('initAudioSession');
      return { sampleRate: 16_000 };
    });

    const engine = new NativeCapacitorAudioEngine({ plugin });
    await expect(engine.requestPermission()).resolves.toBe(true);
    await expect(engine.initOnUserGesture()).resolves.toBeUndefined();

    expect(order).toEqual([
      'requestAudioPermissions',
      'requestAudioPermissions',
      'initAudioSession',
    ]);
    expect(engine.getSampleRate()).toBe(16_000);
    await engine.dispose();
  });

  it('throws LL-AUD-302 if microphone permission is denied without initializing native audio', async () => {
    const { plugin } = createMockLingoAudioPlugin();
    vi.mocked(plugin.requestAudioPermissions).mockResolvedValue({
      micGranted: false,
      bluetoothGranted: false,
    });

    const engine = new NativeCapacitorAudioEngine({ plugin });
    const errors: LingoAppError[] = [];
    engine.onError((err) => errors.push(err));

    await expect(engine.requestPermission()).resolves.toBe(false);
    await expect(engine.initOnUserGesture()).rejects.toMatchObject({ code: 'LL-AUD-302' });
    expect(plugin.initAudioSession).not.toHaveBeenCalled();
    expect(errors.some((e) => e.code === 'LL-AUD-302')).toBe(true);
    await engine.dispose();
  });

  it('maintains synchronous JS shadow state and streams 16kHz PCM capture chunks', async () => {
    const { plugin, emit } = createMockLingoAudioPlugin();
    const engine = new NativeCapacitorAudioEngine({ plugin });
    const chunks: Array<{ pcm16kBase64: string; rmsEnergy: number }> = [];

    expect(engine.isMicGateOpen()).toBe(false);
    engine.setMicGate(true);
    expect(engine.isMicGateOpen()).toBe(true);
    engine.setPlaybackRate(0.85);

    await engine.startCapture((chunk) => chunks.push(chunk));
    const samplePcm = pcm16ToBase64(new Int16Array([1200, -1200, 900]));
    emit('onPcmChunk', { pcm16kBase64: samplePcm, rmsEnergy: 0.25 });

    expect(chunks).toEqual([{ pcm16kBase64: samplePcm, rmsEnergy: 0.25 }]);
    expect(plugin.setMicGate).toHaveBeenCalledWith({ open: true });
    expect(plugin.setPlaybackRate).toHaveBeenCalledWith({ rate: 0.85 });

    await engine.stopCapture();
    expect(plugin.stopCapture).toHaveBeenCalledTimes(1);
    await engine.dispose();
  });

  it('supports M2 parity playback (playStaticAudioUrl, playWavBytes, playPcm24kChunks) and ignores stale drain generations', async () => {
    const { plugin, emit } = createMockLingoAudioPlugin();
    const engine = new NativeCapacitorAudioEngine({ plugin });
    const drainedSpy = vi.fn();
    engine.onPlaybackDrained(drainedSpy);

    const staticPromise = engine.playStaticAudioUrl('/packs/audio/zh-hskk-01.m4a', { rate: 0.85 });
    await vi.waitFor(() => {
      expect(plugin.playAudioAsset).toHaveBeenCalledWith({
        url: '/packs/audio/zh-hskk-01.m4a',
        rate: 0.85,
        generation: 1,
      });
    });
    expect(engine.isPlaying()).toBe(true);
    // Stale generation 0 should be ignored
    emit('onPlaybackDrained', { generation: 0 });
    expect(engine.isPlaying()).toBe(true);
    // Matching generation 1 resolves
    emit('onPlaybackDrained', { generation: 1 });
    await expect(staticPromise).resolves.toBeUndefined();
    expect(engine.isPlaying()).toBe(false);
    expect(drainedSpy).toHaveBeenCalledTimes(1);

    const wav = encodePcm16kToWav(new Int16Array([500, -500, 400, -400]), 16_000);
    const wavPromise = engine.playWavBytes(wav, { rate: 1.0 });
    await vi.waitFor(() => {
      expect(plugin.enqueuePlaybackPcm).toHaveBeenCalledWith(
        expect.objectContaining({
          sampleRate: 16_000,
          rate: 1.0,
          generation: 2,
        }),
      );
    });
    emit('onPlaybackDrained', { generation: 2 });
    await expect(wavPromise).resolves.toBeUndefined();

    const chunkA = pcm16ToBase64(new Int16Array([100, 200]));
    const chunkB = pcm16ToBase64(new Int16Array([300, 400]));
    const chunksPromise = engine.playPcm24kChunks([chunkA, chunkB], { rate: 0.85 });
    await vi.waitFor(() => {
      expect(plugin.enqueuePlaybackPcm).toHaveBeenCalledWith(
        expect.objectContaining({
          base64Pcm: chunkB,
          sampleRate: 24_000,
          rate: 0.85,
          generation: 3,
        }),
      );
    });
    emit('onPlaybackDrained', { generation: 3 });
    await expect(chunksPromise).resolves.toBeUndefined();
    await engine.dispose();
  });

  it('aborts pending M2 playback promises synchronously on flushPlayback (< 100ms) and interruption began (TC-45)', async () => {
    const { plugin, emit } = createMockLingoAudioPlugin();
    const engine = new NativeCapacitorAudioEngine({ plugin });
    const interruptions: string[] = [];
    const routes: string[] = [];
    const errors: LingoAppError[] = [];
    engine.onInterruption((t) => interruptions.push(t));
    engine.onRouteChange((r) => routes.push(r));
    engine.onError((e) => errors.push(e));

    const playPromise = engine.playStaticAudioUrl('/packs/audio/zh-hskk-02.m4a');
    await vi.waitFor(() => expect(plugin.playAudioAsset).toHaveBeenCalledTimes(1));
    expect(engine.isPlaying()).toBe(true);

    const startMs = performance.now();
    engine.flushPlayback();
    await expect(playPromise).resolves.toBeUndefined();
    expect(performance.now() - startMs).toBeLessThan(100);
    expect(engine.isPlaying()).toBe(false);
    expect(plugin.flushPlayback).toHaveBeenCalled();

    emit('onAudioRouteChanged', { route: 'bluetooth' });
    emit('onAudioInterruption', { type: 'began' });
    emit('onAudioInterruption', { type: 'ended' });
    emit('onAudioError', { code: 'LL-AUD-306', reason: 'phone_call' });

    expect(routes).toEqual(['bluetooth']);
    expect(interruptions).toEqual(['began', 'ended']);
    expect(errors.map((e) => e.code)).toEqual(['LL-AUD-306']);

    await engine.dispose();
    expect(plugin.dispose).toHaveBeenCalledTimes(1);
  });

  it('attaches listeners on standalone enqueuePlaybackPcm24k and preserves arbitrary WAV header sample rates', async () => {
    const { plugin, emit } = createMockLingoAudioPlugin();
    const engine = new NativeCapacitorAudioEngine({ plugin });
    const drained = vi.fn();
    engine.onPlaybackDrained(drained);

    const chunk = pcm16ToBase64(new Int16Array([200, -200]));
    engine.enqueuePlaybackPcm24k(chunk);
    await vi.waitFor(() => {
      expect(plugin.enqueuePlaybackPcm).toHaveBeenCalledWith(
        expect.objectContaining({ base64Pcm: chunk, sampleRate: 24_000 }),
      );
    });
    emit('onPlaybackDrained', { generation: 0 });
    expect(drained).toHaveBeenCalledTimes(1);

    const wav44k = encodePcm16kToWav(new Int16Array([100, -100, 50]), 44_100);
    const wavPromise = engine.playWavBytes(wav44k);
    await vi.waitFor(() => {
      expect(plugin.enqueuePlaybackPcm).toHaveBeenCalledWith(
        expect.objectContaining({ sampleRate: 44_100, generation: 1 }),
      );
    });
    emit('onPlaybackDrained', { generation: 1 });
    await expect(wavPromise).resolves.toBeUndefined();
    await engine.dispose();
  });
});
