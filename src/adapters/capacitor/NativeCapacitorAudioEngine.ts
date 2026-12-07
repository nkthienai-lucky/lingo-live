import type { PluginListenerHandle } from '@capacitor/core';
import type {
  AudioCaptureChunk,
  AudioEngineAdapter,
  AudioInterruptionType,
  AudioPlaybackOptions,
  AudioRoute,
} from '../../core/audio/AudioEngineAdapter';
import { decodeWavPcm16, pcm16ToBase64 } from '../../core/audio/wavEncoder';
import { createAppError, LingoAppError, type LingoErrorCode } from '../../core/errors/AppError';
import { getDefaultLingoAudioPlugin, type LingoAudioPluginInterface } from './LingoAudioPlugin';

export interface NativeCapacitorAudioEngineOptions {
  plugin?: LingoAudioPluginInterface;
}

const DEFAULT_NATIVE_SAMPLE_RATE = 16_000;
const ALLOWED_ERROR_CODES = new Set<LingoErrorCode>([
  'LL-AUD-301',
  'LL-AUD-302',
  'LL-AUD-303',
  'LL-AUD-304',
  'LL-AUD-305',
  'LL-AUD-306',
  'LL-CNT-703',
]);

function readWavSampleRate(wavBytes: Uint8Array): number {
  if (wavBytes.byteLength >= 28) {
    const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
    const rate = view.getUint32(24, true);
    if (Number.isFinite(rate) && rate >= 8_000 && rate <= 96_000) {
      return rate;
    }
  }
  return DEFAULT_NATIVE_SAMPLE_RATE;
}

function mapNativeAudioError(err: unknown, fallback: LingoErrorCode = 'LL-AUD-304'): LingoAppError {
  if (err instanceof LingoAppError) {
    return err;
  }
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const rawCode = String((err as { code?: unknown }).code);
    if (ALLOWED_ERROR_CODES.has(rawCode as LingoErrorCode)) {
      return createAppError(rawCode as LingoErrorCode);
    }
  }
  const message = err instanceof Error ? err.message.toLowerCase() : '';
  if (message.includes('permission') || message.includes('denied')) {
    return createAppError('LL-AUD-302');
  }
  if (message.includes('not found') || message.includes('no input')) {
    return createAppError('LL-AUD-303');
  }
  return createAppError(fallback);
}

/**
 * Native Capacitor 7 `AudioEngineAdapter` (`SPEC-P3-M3` §1.3, `TC-43`, `TC-45`) with
 * synchronous JS shadow state so `getSampleRate()`, `isMicGateOpen()`, `isPlaying()`, and
 * `< 100ms` `flushPlayback()` never race against asynchronous native bridge calls.
 */
export class NativeCapacitorAudioEngine implements AudioEngineAdapter {
  private readonly plugin: LingoAudioPluginInterface;

  private cachedSampleRate = DEFAULT_NATIVE_SAMPLE_RATE;
  private micGateOpen = false;
  private playbackRate: 0.85 | 1.0 = 1.0;
  private playing = false;
  private playbackGeneration = 0;
  private disposed = false;

  private captureCallback: ((chunk: AudioCaptureChunk) => void) | null = null;
  private readonly drainedListeners = new Set<() => void>();
  private readonly interruptionListeners = new Set<(type: AudioInterruptionType) => void>();
  private readonly routeChangeListeners = new Set<(route: AudioRoute) => void>();
  private readonly errorListeners = new Set<(err: LingoAppError) => void>();

  private readonly pendingDrainResolvers = new Map<number, Set<() => void>>();
  private nativeHandles: PluginListenerHandle[] = [];
  private listenersPromise: Promise<void> | null = null;

  constructor(options: NativeCapacitorAudioEngineOptions = {}) {
    this.plugin = options.plugin ?? getDefaultLingoAudioPlugin();
  }

  private emitError(err: LingoAppError): void {
    for (const listener of this.errorListeners) {
      listener(err);
    }
  }

  private emitPlaybackDrained(): void {
    for (const listener of this.drainedListeners) {
      listener();
    }
  }

  private resolveAllPendingDrains(): void {
    for (const [gen, resolvers] of this.pendingDrainResolvers.entries()) {
      for (const resolve of resolvers) {
        resolve();
      }
      this.pendingDrainResolvers.delete(gen);
    }
  }

  private resolveDrainsUpTo(generation?: number): void {
    if (generation === undefined) {
      this.resolveAllPendingDrains();
      return;
    }
    for (const [gen, resolvers] of this.pendingDrainResolvers.entries()) {
      if (gen <= generation) {
        for (const resolve of resolvers) {
          resolve();
        }
        this.pendingDrainResolvers.delete(gen);
      }
    }
  }

  private async ensureListenersAttached(): Promise<void> {
    if (this.nativeHandles.length > 0) {
      return;
    }
    if (this.listenersPromise) {
      return this.listenersPromise;
    }

    const pending = (async () => {
      const handles = await Promise.all([
        this.plugin.addListener('onPcmChunk', (event) => {
          if (this.disposed || !this.captureCallback) {
            return;
          }
          if (typeof event.pcm16kBase64 !== 'string' || event.pcm16kBase64.length === 0) {
            return;
          }
          this.captureCallback({
            pcm16kBase64: event.pcm16kBase64,
            rmsEnergy: Number.isFinite(event.rmsEnergy) ? event.rmsEnergy : 0,
          });
        }),
        this.plugin.addListener('onPlaybackDrained', (event) => {
          const eventGen = event?.generation;
          if (eventGen !== undefined && eventGen < this.playbackGeneration) {
            return;
          }
          this.playing = false;
          this.resolveDrainsUpTo(eventGen);
          this.emitPlaybackDrained();
        }),
        this.plugin.addListener('onAudioRouteChanged', (event) => {
          if (!event?.route) {
            return;
          }
          for (const listener of this.routeChangeListeners) {
            listener(event.route);
          }
        }),
        this.plugin.addListener('onAudioInterruption', (event) => {
          const type = event?.type;
          if (type !== 'began' && type !== 'ended') {
            return;
          }
          if (type === 'began') {
            this.flushPlayback();
          }
          for (const listener of this.interruptionListeners) {
            listener(type);
          }
        }),
        this.plugin.addListener('onAudioError', (event) => {
          const code =
            event?.code && ALLOWED_ERROR_CODES.has(event.code) ? event.code : 'LL-AUD-304';
          this.emitError(
            createAppError(code, {
              ...(event?.reason ? { safeContext: { reason: event.reason } } : {}),
            }),
          );
        }),
      ]);
      if (this.disposed) {
        await Promise.all(handles.map((h) => h.remove().catch(() => undefined)));
        return;
      }
      this.nativeHandles = handles;
    })();

    this.listenersPromise = pending;
    try {
      await pending;
    } finally {
      this.listenersPromise = null;
    }
  }

  private waitForGenerationDrain(generation: number): Promise<void> {
    if (this.disposed || this.playbackGeneration !== generation) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let set = this.pendingDrainResolvers.get(generation);
      if (!set) {
        set = new Set();
        this.pendingDrainResolvers.set(generation, set);
      }
      set.add(resolve);
    });
  }

  private beginNewPlaybackGeneration(opts?: AudioPlaybackOptions): number {
    this.playbackGeneration += 1;
    this.resolveAllPendingDrains();
    if (opts?.rate === 0.85 || opts?.rate === 1.0) {
      this.playbackRate = opts.rate;
    }
    this.playing = true;
    return this.playbackGeneration;
  }

  async requestPermission(): Promise<boolean> {
    try {
      const res = await this.plugin.requestAudioPermissions();
      return Boolean(res?.micGranted);
    } catch {
      return false;
    }
  }

  async initOnUserGesture(): Promise<void> {
    if (this.disposed) {
      this.disposed = false;
    }
    await this.ensureListenersAttached();

    // Request OS mic/BT permissions BEFORE WS connect so OS prompts never trip 10s setup timeout.
    const perms = await this.plugin.requestAudioPermissions().catch((err) => {
      const appErr = mapNativeAudioError(err, 'LL-AUD-302');
      this.emitError(appErr);
      throw appErr;
    });
    if (!perms?.micGranted) {
      const deniedErr = createAppError('LL-AUD-302');
      this.emitError(deniedErr);
      throw deniedErr;
    }

    try {
      const session = await this.plugin.initAudioSession();
      if (Number.isFinite(session?.sampleRate) && session.sampleRate > 0) {
        this.cachedSampleRate = session.sampleRate;
      }
    } catch (err) {
      const appErr = mapNativeAudioError(err, 'LL-AUD-304');
      this.emitError(appErr);
      throw appErr;
    }
  }

  async startCapture(onChunk: (chunk: AudioCaptureChunk) => void): Promise<void> {
    this.captureCallback = onChunk;
    await this.ensureListenersAttached();
    try {
      const res = await this.plugin.startCapture();
      if (Number.isFinite(res?.sampleRate) && res.sampleRate > 0) {
        this.cachedSampleRate = res.sampleRate;
      }
    } catch (err) {
      const appErr = mapNativeAudioError(err, 'LL-AUD-302');
      this.emitError(appErr);
      throw appErr;
    }
  }

  async stopCapture(): Promise<void> {
    this.captureCallback = null;
    try {
      await this.plugin.stopCapture();
    } catch {
      // Best-effort capture stop.
    }
  }

  setMicGate(open: boolean): void {
    this.micGateOpen = open;
    void this.plugin.setMicGate({ open }).catch(() => undefined);
  }

  isMicGateOpen(): boolean {
    return this.micGateOpen;
  }

  getSampleRate(): number {
    return this.cachedSampleRate;
  }

  setPlaybackRate(rate: 0.85 | 1.0): void {
    this.playbackRate = rate;
    void this.plugin.setPlaybackRate({ rate }).catch(() => undefined);
  }

  enqueuePlaybackPcm24k(base64Pcm: string): void {
    if (this.disposed || !base64Pcm) {
      return;
    }
    this.playing = true;
    const generation = this.playbackGeneration;
    void (async () => {
      await this.ensureListenersAttached();
      if (this.disposed || this.playbackGeneration !== generation) {
        return;
      }
      await this.plugin.enqueuePlaybackPcm({
        base64Pcm,
        sampleRate: 24_000,
        rate: this.playbackRate,
        generation,
      });
    })().catch((err) => {
      if (this.playbackGeneration === generation) {
        this.playing = false;
        this.emitError(mapNativeAudioError(err, 'LL-AUD-304'));
      }
    });
  }

  async playStaticAudioUrl(url: string, opts?: AudioPlaybackOptions): Promise<void> {
    if (!url || this.disposed) {
      return;
    }
    await this.ensureListenersAttached();
    const generation = this.beginNewPlaybackGeneration(opts);
    const drainPromise = this.waitForGenerationDrain(generation);
    try {
      await this.plugin.playAudioAsset({
        url,
        rate: this.playbackRate,
        generation,
      });
      await drainPromise;
    } catch (err) {
      if (this.playbackGeneration === generation) {
        this.playing = false;
        this.resolveDrainsUpTo(generation);
      }
      const appErr = mapNativeAudioError(err, 'LL-CNT-703');
      this.emitError(appErr);
      throw appErr;
    }
  }

  async playWavBytes(wavBytes: Uint8Array, opts?: AudioPlaybackOptions): Promise<void> {
    if (this.disposed || wavBytes.byteLength === 0) {
      return;
    }
    const pcm = decodeWavPcm16(wavBytes);
    if (pcm.length === 0) {
      return;
    }
    await this.ensureListenersAttached();
    const generation = this.beginNewPlaybackGeneration(opts);
    const drainPromise = this.waitForGenerationDrain(generation);
    try {
      await this.plugin.enqueuePlaybackPcm({
        base64Pcm: pcm16ToBase64(pcm),
        sampleRate: readWavSampleRate(wavBytes),
        rate: this.playbackRate,
        generation,
      });
      await drainPromise;
    } catch (err) {
      if (this.playbackGeneration === generation) {
        this.playing = false;
        this.resolveDrainsUpTo(generation);
      }
      const appErr = mapNativeAudioError(err, 'LL-AUD-304');
      this.emitError(appErr);
      throw appErr;
    }
  }

  async playPcm24kChunks(chunks: string[], opts?: AudioPlaybackOptions): Promise<void> {
    if (this.disposed) {
      return;
    }
    const nonEmpty = chunks.filter((chunk) => chunk.length > 0);
    if (nonEmpty.length === 0) {
      return;
    }
    await this.ensureListenersAttached();
    const generation = this.beginNewPlaybackGeneration(opts);
    const drainPromise = this.waitForGenerationDrain(generation);
    try {
      for (const base64Pcm of nonEmpty) {
        if (this.disposed || this.playbackGeneration !== generation) {
          return;
        }
        await this.plugin.enqueuePlaybackPcm({
          base64Pcm,
          sampleRate: 24_000,
          rate: this.playbackRate,
          generation,
        });
      }
      await drainPromise;
    } catch (err) {
      if (this.playbackGeneration === generation) {
        this.playing = false;
        this.resolveDrainsUpTo(generation);
      }
      const appErr = mapNativeAudioError(err, 'LL-AUD-304');
      this.emitError(appErr);
      throw appErr;
    }
  }

  flushPlayback(): void {
    this.playbackGeneration += 1;
    this.playing = false;
    this.resolveAllPendingDrains();
    void this.plugin.flushPlayback({ generation: this.playbackGeneration }).catch(() => undefined);
  }

  isPlaying(): boolean {
    return this.playing;
  }

  onPlaybackDrained(cb: () => void): () => void {
    this.drainedListeners.add(cb);
    return () => {
      this.drainedListeners.delete(cb);
    };
  }

  onInterruption(cb: (type: AudioInterruptionType) => void): () => void {
    this.interruptionListeners.add(cb);
    return () => {
      this.interruptionListeners.delete(cb);
    };
  }

  onRouteChange(cb: (route: AudioRoute) => void): () => void {
    this.routeChangeListeners.add(cb);
    return () => {
      this.routeChangeListeners.delete(cb);
    };
  }

  onError(cb: (err: LingoAppError) => void): () => void {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  async dispose(): Promise<void> {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.captureCallback = null;
    this.micGateOpen = false;
    this.flushPlayback();

    const handles = this.nativeHandles;
    this.nativeHandles = [];
    await Promise.all(handles.map((h) => h.remove().catch(() => undefined)));
    await this.plugin.dispose().catch(() => undefined);

    this.drainedListeners.clear();
    this.interruptionListeners.clear();
    this.routeChangeListeners.clear();
    this.errorListeners.clear();
  }
}
