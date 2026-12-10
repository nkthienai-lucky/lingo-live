import type {
  AudioCaptureChunk,
  AudioEngineAdapter,
  AudioInterruptionType,
  AudioPlaybackOptions,
  AudioRoute,
} from '../../core/audio/AudioEngineAdapter';
import {
  base64ToPcm16,
  decodeWavPcm16,
  encodePcm16kToWav,
  pcm16ToBase64,
  wavBytesToBlob,
} from '../../core/audio/wavEncoder';
import { createAppError, LingoAppError } from '../../core/errors/AppError';

const WORKLET_PROCESSOR_NAME = 'pcm-processor';
const WORKLET_MODULE_PATH = '/worklets/pcm-processor.js';
const PLAYBACK_SAMPLE_RATE = 24000;
/** Coalesces bursts of `devicechange` (one headset plug fires several) into a single route event. */
const DEVICE_CHANGE_DEBOUNCE_MS = 500;
const PLAYBACK_PREROLL_SEC = 0.02;

const CAPTURE_MEDIA_CONSTRAINTS: MediaStreamConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1,
  },
};

interface WorkletPcmMessage {
  type?: string;
  pcmBuffer?: ArrayBuffer;
  rmsEnergy?: number;
  isTailFlush?: boolean;
}

interface HtmlAudioEntry {
  ctx: AudioContext;
  buffer: AudioBuffer;
  rate: 0.85 | 1.0;
  genAtStart: number;
  audio: HTMLAudioElement;
  url: string;
  onFinished?: () => void;
}

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | undefined {
  const win = window as Window & {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext;
}

function mapMediaErrorToAppError(err: unknown): LingoAppError {
  if (err instanceof LingoAppError) {
    return err;
  }

  const name = err instanceof Error ? err.name : '';
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return createAppError('LL-AUD-303');
  }
  return createAppError('LL-AUD-302');
}

function stopStreamTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.onended = null;
    try {
      track.stop();
    } catch {
      // Ignore track stop errors
    }
  }
}

function readWavSampleRate(wavBytes: Uint8Array): number {
  if (wavBytes.byteLength >= 28) {
    const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
    const rate = view.getUint32(24, true);
    if (Number.isFinite(rate) && rate >= 8000 && rate <= 96000) {
      return rate;
    }
  }
  return 16000;
}

/**
 * Web / PWA AudioEngineAdapter backed by AudioContext, a static 'self'
 * AudioWorklet (/worklets/pcm-processor.js), and a Set-tracked 24kHz playback queue.
 */
export class WebAudioEngine implements AudioEngineAdapter {
  private audioContext: AudioContext | null = null;
  private readonly loadedWorkletContexts = new WeakSet<AudioContext>();
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputAnalyserCtx: AudioContext | null = null;
  private outputLevelBuffer: Uint8Array<ArrayBuffer> | null = null;

  private micGateOpen = true;
  private capturing = false;
  private captureGeneration = 0;
  private interrupted = false;
  private playbackRate: 0.85 | 1.0 = 1.0;
  private playbackGeneration = 0;
  private nextPlayTime = 0;

  private readonly activeSources = new Set<AudioBufferSourceNode>();
  private readonly activeAudioEntries = new Set<HtmlAudioEntry>();
  private readonly pendingAudioQueue: HtmlAudioEntry[] = [];
  private currentHtmlAudioEntry: HtmlAudioEntry | null = null;
  private readonly playbackAbortResolvers = new Set<() => void>();
  private readonly playbackDrainedListeners = new Set<() => void>();
  private readonly interruptionListeners = new Set<(type: AudioInterruptionType) => void>();
  private readonly routeChangeListeners = new Set<(route: AudioRoute) => void>();
  private readonly errorListeners = new Set<(err: LingoAppError) => void>();

  private visibilityHandler: (() => void) | null = null;
  private deviceChangeHandler: (() => void) | null = null;
  private deviceChangeTimer: ReturnType<typeof setTimeout> | null = null;

  async requestPermission(): Promise<boolean> {
    if (!window.isSecureContext) {
      this.emitError(createAppError('LL-AUD-301'));
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      this.emitError(createAppError('LL-AUD-303'));
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia(CAPTURE_MEDIA_CONSTRAINTS);
      stopStreamTracks(stream);
      return true;
    } catch (err) {
      this.emitError(mapMediaErrorToAppError(err));
      return false;
    }
  }

  /**
   * Must be invoked synchronously inside the Start button click handler so iOS
   * Safari unlocks AudioContext before any network/async awaits.
   */
  async initOnUserGesture(): Promise<void> {
    if (!window.isSecureContext) {
      const err = createAppError('LL-AUD-301');
      this.emitError(err);
      throw err;
    }

    const ctx = this.ensureAudioContext();

    // Call resume() synchronously before awaiting to satisfy iOS Safari Autoplay rule
    let resumePromise: Promise<void>;
    try {
      resumePromise = ctx.resume();
    } catch {
      const err = createAppError('LL-AUD-304');
      this.emitError(err);
      throw err;
    }

    try {
      await resumePromise;
    } catch {
      const err = createAppError('LL-AUD-304');
      this.emitError(err);
      throw err;
    }
  }

  async startCapture(onChunk: (chunk: AudioCaptureChunk) => void): Promise<void> {
    if (!window.isSecureContext) {
      const err = createAppError('LL-AUD-301');
      this.emitError(err);
      throw err;
    }

    const captureGen = ++this.captureGeneration;
    this.teardownCaptureNodes();

    await this.initOnUserGesture();
    if (captureGen !== this.captureGeneration) {
      return;
    }

    const ctx = this.audioContext;
    if (!ctx || ctx.state === 'closed') {
      const err = createAppError('LL-AUD-304');
      this.emitError(err);
      throw err;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      const err = createAppError('LL-AUD-303');
      this.emitError(err);
      throw err;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(CAPTURE_MEDIA_CONSTRAINTS);
    } catch (err) {
      if (captureGen !== this.captureGeneration) {
        return;
      }
      const appErr = mapMediaErrorToAppError(err);
      this.emitError(appErr);
      throw appErr;
    }

    if (captureGen !== this.captureGeneration) {
      stopStreamTracks(stream);
      return;
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        this.emitError(createAppError('LL-AUD-304'));
      }
      if (captureGen !== this.captureGeneration) {
        stopStreamTracks(stream);
        return;
      }
    }

    this.mediaStream = stream;

    try {
      if (!ctx.audioWorklet || typeof ctx.audioWorklet.addModule !== 'function') {
        throw new Error('AudioWorklet unsupported');
      }
      if (!this.loadedWorkletContexts.has(ctx)) {
        await ctx.audioWorklet.addModule(WORKLET_MODULE_PATH);
        if (captureGen !== this.captureGeneration) {
          stopStreamTracks(stream);
          if (this.mediaStream === stream) {
            this.mediaStream = null;
          }
          return;
        }
        this.loadedWorkletContexts.add(ctx);
      }
    } catch {
      stopStreamTracks(stream);
      if (this.mediaStream === stream) {
        this.mediaStream = null;
      }
      if (captureGen !== this.captureGeneration) {
        return;
      }
      const err = createAppError('LL-AUD-305');
      this.emitError(err);
      throw err;
    }

    if (captureGen !== this.captureGeneration) {
      stopStreamTracks(stream);
      if (this.mediaStream === stream) {
        this.mediaStream = null;
      }
      return;
    }

    try {
      const WorkletNodeCtor = window.AudioWorkletNode;
      const sourceNode = ctx.createMediaStreamSource(stream);
      this.sourceNode = sourceNode;
      let workletNode: AudioWorkletNode;
      try {
        workletNode = new WorkletNodeCtor(ctx, WORKLET_PROCESSOR_NAME, {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
          channelCountMode: 'explicit',
        });
      } catch (nodeErr) {
        const isUnsupportedMode =
          typeof nodeErr === 'object' &&
          nodeErr !== null &&
          'name' in nodeErr &&
          ((nodeErr as { name?: unknown }).name === 'NotSupportedError' ||
            (nodeErr as { name?: unknown }).name === 'TypeError');
        if (!isUnsupportedMode) {
          throw nodeErr;
        }
        workletNode = new WorkletNodeCtor(ctx, WORKLET_PROCESSOR_NAME, {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 1,
        });
      }

      this.workletNode = workletNode;
      this.capturing = true;

      sourceNode.connect(workletNode);
      if (typeof ctx.createGain === 'function') {
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;
        workletNode.connect(silentGain);
        silentGain.connect(ctx.destination);
        this.silentGainNode = silentGain;
      }

      workletNode.port.postMessage({ type: 'SET_MIC_GATE', open: this.micGateOpen });
      workletNode.port.onmessage = (event: MessageEvent<WorkletPcmMessage>) => {
        const payload = event.data;
        if (!this.capturing || (!this.micGateOpen && !payload?.isTailFlush)) {
          return;
        }
        if (payload?.type !== 'PCM_CHUNK' || !(payload.pcmBuffer instanceof ArrayBuffer)) {
          return;
        }
        const pcm16k = new Int16Array(payload.pcmBuffer);
        const pcm16kBase64 = pcm16ToBase64(pcm16k);
        const rmsEnergy = typeof payload.rmsEnergy === 'number' ? payload.rmsEnergy : 0;
        onChunk({ pcm16kBase64, pcm16k, rmsEnergy });
      };

      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (this.capturing) {
            this.teardownCaptureNodes();
            this.emitInterruption('began');
            this.emitError(createAppError('LL-AUD-306'));
          }
        };
      }
    } catch {
      if (this.mediaStream !== stream) {
        stopStreamTracks(stream);
      }
      this.teardownCaptureNodes();
      const err = createAppError('LL-AUD-305');
      this.emitError(err);
      throw err;
    }
  }

  async stopCapture(): Promise<void> {
    this.captureGeneration += 1;
    this.teardownCaptureNodes();
  }

  private teardownCaptureNodes(): void {
    this.capturing = false;

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // Ignore already disconnected node
      }
      this.workletNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore already disconnected node
      }
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // Ignore already disconnected node
      }
      this.silentGainNode = null;
    }

    if (this.mediaStream) {
      stopStreamTracks(this.mediaStream);
      this.mediaStream = null;
    }
  }

  setMicGate(open: boolean): void {
    this.micGateOpen = open;
    this.workletNode?.port.postMessage({ type: 'SET_MIC_GATE', open });
  }

  isMicGateOpen(): boolean {
    return this.micGateOpen;
  }

  getSampleRate(): number {
    return this.audioContext?.sampleRate ?? 0;
  }

  setPlaybackRate(rate: 0.85 | 1.0): void {
    this.playbackRate = rate;
  }

  enqueuePlaybackPcm24k(base64Pcm: string): void {
    const pcm = base64ToPcm16(base64Pcm);
    if (pcm.length === 0) {
      return;
    }

    const ctx = this.audioContext;
    if (!ctx || ctx.state === 'closed') {
      this.emitError(createAppError('LL-AUD-304'));
      return;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        this.emitError(createAppError('LL-AUD-304'));
      });
    }

    const buffer = this.createPcmBuffer(ctx, pcm, PLAYBACK_SAMPLE_RATE);
    this.scheduleBufferSource(ctx, buffer, this.playbackRate);
  }

  async playStaticAudioUrl(url: string, opts?: AudioPlaybackOptions): Promise<void> {
    this.flushPlayback();
    const genAtStart = this.playbackGeneration;
    const ctx = this.resolveReadyAudioContext();
    if (ctx.state === 'suspended') {
      await this.resumeContextIfSuspended(ctx);
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
    }

    let arrayBuf: ArrayBuffer;
    try {
      const response = await fetch(url);
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
      if (!response.ok) {
        throw createAppError('LL-CNT-703', {
          httpStatus: response.status,
          safeContext: { reason: 'static_audio_http_error' },
        });
      }
      arrayBuf = await response.arrayBuffer();
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
      if (arrayBuf.byteLength === 0) {
        throw createAppError('LL-CNT-703', {
          safeContext: { reason: 'static_audio_empty' },
        });
      }
    } catch (err) {
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
      const appErr =
        err instanceof LingoAppError
          ? err
          : createAppError('LL-CNT-703', { safeContext: { reason: 'static_audio_fetch_failed' } });
      this.emitError(appErr);
      throw appErr;
    }

    let decodedBuffer: AudioBuffer;
    try {
      decodedBuffer = await ctx.decodeAudioData(arrayBuf);
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
    } catch {
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
      const appErr = createAppError('LL-CNT-703', {
        safeContext: { reason: 'static_audio_decode_failed' },
      });
      this.emitError(appErr);
      throw appErr;
    }

    await this.awaitBufferPlayback(
      ctx,
      [decodedBuffer],
      opts?.rate ?? this.playbackRate,
      genAtStart,
    );
  }

  async playWavBytes(wavBytes: Uint8Array, opts?: AudioPlaybackOptions): Promise<void> {
    if (wavBytes.byteLength === 0) {
      return;
    }
    this.flushPlayback();
    const genAtStart = this.playbackGeneration;
    const ctx = this.resolveReadyAudioContext();
    if (ctx.state === 'suspended') {
      await this.resumeContextIfSuspended(ctx);
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
    }

    let buffer: AudioBuffer | null = null;
    const pcm = decodeWavPcm16(wavBytes);
    if (pcm.length > 0) {
      const wavSampleRate = readWavSampleRate(wavBytes);
      buffer = this.createPcmBuffer(ctx, pcm, wavSampleRate);
    } else if (typeof ctx.decodeAudioData === 'function') {
      try {
        const copy = new ArrayBuffer(wavBytes.byteLength);
        new Uint8Array(copy).set(wavBytes);
        buffer = await ctx.decodeAudioData(copy);
        if (genAtStart !== this.playbackGeneration) {
          return;
        }
      } catch {
        if (genAtStart !== this.playbackGeneration) {
          return;
        }
        const appErr = createAppError('LL-AUD-304');
        this.emitError(appErr);
        throw appErr;
      }
    }

    if (!buffer) {
      return;
    }

    await this.awaitBufferPlayback(ctx, [buffer], opts?.rate ?? this.playbackRate, genAtStart);
  }

  async playPcm24kChunks(chunks: string[], opts?: AudioPlaybackOptions): Promise<void> {
    if (chunks.length === 0) {
      return;
    }
    this.flushPlayback();
    const genAtStart = this.playbackGeneration;
    const ctx = this.resolveReadyAudioContext();
    if (ctx.state === 'suspended') {
      await this.resumeContextIfSuspended(ctx);
      if (genAtStart !== this.playbackGeneration) {
        return;
      }
    }

    const decodedChunks: Int16Array[] = [];
    let totalSamples = 0;
    for (const chunk of chunks) {
      if (!chunk) {
        continue;
      }
      const pcm = base64ToPcm16(chunk);
      if (pcm.length > 0) {
        decodedChunks.push(pcm);
        totalSamples += pcm.length;
      }
    }

    if (totalSamples === 0) {
      return;
    }

    const effectiveRate = opts?.rate ?? this.playbackRate;
    if (effectiveRate === 0.85) {
      const merged = new Int16Array(totalSamples);
      let offset = 0;
      for (const pcm of decodedChunks) {
        merged.set(pcm, offset);
        offset += pcm.length;
      }
      const mergedBuffer = this.createPcmBuffer(ctx, merged, PLAYBACK_SAMPLE_RATE);
      await this.awaitMergedSlowPlayback(ctx, mergedBuffer, decodedChunks, genAtStart);
      return;
    }

    const buffers = decodedChunks.map((pcm) =>
      this.createPcmBuffer(ctx, pcm, PLAYBACK_SAMPLE_RATE),
    );
    await this.awaitBufferPlayback(ctx, buffers, effectiveRate, genAtStart);
  }

  private async resumeContextIfSuspended(ctx: AudioContext): Promise<void> {
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {
        this.emitError(createAppError('LL-AUD-304'));
      });
    }
  }

  flushPlayback(): void {
    this.playbackGeneration += 1;
    this.pendingAudioQueue.length = 0;
    this.currentHtmlAudioEntry = null;
    const htmlEntries = Array.from(this.activeAudioEntries);
    this.activeAudioEntries.clear();
    for (const entry of htmlEntries) {
      entry.audio.onended = null;
      entry.audio.onerror = null;
      try {
        entry.audio.pause();
        entry.audio.src = '';
      } catch {
        // Ignore HTMLAudio stop errors
      }
      try {
        URL.revokeObjectURL(entry.url);
      } catch {
        // Ignore ObjectURL revoke errors
      }
    }

    const sources = Array.from(this.activeSources);
    this.activeSources.clear();
    this.nextPlayTime = 0;

    for (const source of sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore Safari InvalidStateError on already-stopped nodes
      }
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }

    const abortResolvers = Array.from(this.playbackAbortResolvers);
    this.playbackAbortResolvers.clear();
    for (const resolveAbort of abortResolvers) {
      resolveAbort();
    }
  }

  private resolveReadyAudioContext(): AudioContext {
    if (this.audioContext && this.audioContext.state !== 'closed') {
      return this.audioContext;
    }
    return this.ensureAudioContext();
  }

  private createPcmBuffer(ctx: AudioContext, pcm: Int16Array, sampleRate: number): AudioBuffer {
    const buffer = ctx.createBuffer(1, pcm.length, sampleRate);
    const channelData = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i += 1) {
      channelData[i] = pcm[i] / 32768;
    }
    return buffer;
  }

  private audioBufferToPcm16(buffer: AudioBuffer): Int16Array {
    const floatData = buffer.getChannelData(0);
    const pcm = new Int16Array(floatData.length);
    for (let i = 0; i < floatData.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, floatData[i]));
      pcm[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }
    return pcm;
  }

  private cleanupHtmlAudioEntry(entry: HtmlAudioEntry): void {
    entry.audio.onended = null;
    entry.audio.onerror = null;
    try {
      entry.audio.pause();
      entry.audio.src = '';
    } catch {
      // Ignore HTMLAudio cleanup errors
    }
    this.activeAudioEntries.delete(entry);
    if (this.currentHtmlAudioEntry === entry) {
      this.currentHtmlAudioEntry = null;
    }
    try {
      URL.revokeObjectURL(entry.url);
    } catch {
      // Ignore ObjectURL revoke errors
    }
  }

  private drainRemainingHtmlQueueToWebAudio(initialEntry: HtmlAudioEntry): void {
    const entries = [
      initialEntry,
      ...this.pendingAudioQueue.splice(0, this.pendingAudioQueue.length),
    ];
    for (const entry of entries) {
      this.cleanupHtmlAudioEntry(entry);
      const started = this.scheduleWebAudioBufferSource(
        entry.ctx,
        entry.buffer,
        entry.rate,
        entry.onFinished,
      );
      if (!started) {
        entry.onFinished?.();
      }
    }
    if (this.activeAudioEntries.size === 0 && this.activeSources.size === 0) {
      this.nextPlayTime = 0;
      this.emitPlaybackDrained();
    }
  }

  private startHtmlAudioEntry(entry: HtmlAudioEntry): boolean {
    this.currentHtmlAudioEntry = entry;
    const finishAndAdvance = () => {
      if (!this.activeAudioEntries.has(entry)) {
        return;
      }
      this.cleanupHtmlAudioEntry(entry);
      entry.onFinished?.();
      if (entry.genAtStart !== this.playbackGeneration) {
        return;
      }
      this.startNextQueuedHtmlAudio();
      if (this.activeAudioEntries.size === 0 && this.activeSources.size === 0) {
        this.nextPlayTime = 0;
        this.emitPlaybackDrained();
      }
    };

    const fallbackToWebAudio = () => {
      if (!this.activeAudioEntries.has(entry)) {
        return;
      }
      if (entry.genAtStart !== this.playbackGeneration) {
        this.cleanupHtmlAudioEntry(entry);
        return;
      }
      this.drainRemainingHtmlQueueToWebAudio(entry);
    };

    entry.audio.onended = finishAndAdvance;
    entry.audio.onerror = fallbackToWebAudio;

    try {
      const playResult: unknown = entry.audio.play();
      if (!playResult || typeof (playResult as { then?: unknown }).then !== 'function') {
        this.cleanupHtmlAudioEntry(entry);
        return false;
      }
      void (playResult as Promise<void>).catch(() => {
        fallbackToWebAudio();
      });
      return true;
    } catch {
      this.cleanupHtmlAudioEntry(entry);
      return false;
    }
  }

  private startNextQueuedHtmlAudio(): void {
    while (this.pendingAudioQueue.length > 0 && this.currentHtmlAudioEntry === null) {
      const next = this.pendingAudioQueue.shift()!;
      if (!this.activeAudioEntries.has(next)) {
        continue;
      }
      const started = this.startHtmlAudioEntry(next);
      if (!started) {
        this.drainRemainingHtmlQueueToWebAudio(next);
      }
      break;
    }
  }

  private trySchedulePitchPreservingAudio(
    ctx: AudioContext,
    buffer: AudioBuffer,
    rate: 0.85 | 1.0,
    onFinished?: () => void,
  ): boolean {
    if (
      rate === 1.0 ||
      typeof HTMLAudioElement === 'undefined' ||
      typeof Audio !== 'function' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function' ||
      typeof URL.revokeObjectURL !== 'function'
    ) {
      return false;
    }

    let url = '';
    try {
      const pcm = this.audioBufferToPcm16(buffer);
      const wavBytes = encodePcm16kToWav(pcm, buffer.sampleRate || PLAYBACK_SAMPLE_RATE);
      url = URL.createObjectURL(wavBytesToBlob(wavBytes));
      const audio = new Audio(url);
      audio.playbackRate = rate;
      audio.preservesPitch = true;
      (audio as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;

      const entry: HtmlAudioEntry = {
        ctx,
        buffer,
        rate,
        genAtStart: this.playbackGeneration,
        audio,
        url,
        onFinished,
      };
      this.activeAudioEntries.add(entry);

      if (this.currentHtmlAudioEntry !== null) {
        this.pendingAudioQueue.push(entry);
        return true;
      }

      return this.startHtmlAudioEntry(entry);
    } catch {
      if (url) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke error
        }
      }
      return false;
    }
  }

  private scheduleBufferSource(
    ctx: AudioContext,
    buffer: AudioBuffer,
    rate: 0.85 | 1.0,
    onFinished?: () => void,
  ): boolean {
    if (this.trySchedulePitchPreservingAudio(ctx, buffer, rate, onFinished)) {
      return true;
    }
    return this.scheduleWebAudioBufferSource(ctx, buffer, rate, onFinished);
  }

  private scheduleWebAudioBufferSource(
    ctx: AudioContext,
    buffer: AudioBuffer,
    rate: 0.85 | 1.0,
    onFinished?: () => void,
  ): boolean {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(this.resolvePlaybackSink(ctx));

    const now = ctx.currentTime;
    const startTime =
      this.activeSources.size === 0 || this.nextPlayTime <= now
        ? now + PLAYBACK_PREROLL_SEC
        : this.nextPlayTime;
    const rawDuration =
      typeof buffer.duration === 'number' && buffer.duration > 0
        ? buffer.duration
        : buffer.length / (buffer.sampleRate || PLAYBACK_SAMPLE_RATE);
    this.nextPlayTime = startTime + rawDuration / rate;

    this.activeSources.add(source);
    source.onended = () => {
      if (!this.activeSources.delete(source)) {
        return;
      }
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect error on ended node
      }
      if (this.activeSources.size === 0 && this.activeAudioEntries.size === 0) {
        this.nextPlayTime = 0;
        this.emitPlaybackDrained();
      }
      onFinished?.();
    };

    try {
      source.start(startTime);
      return true;
    } catch {
      this.activeSources.delete(source);
      source.onended = null;
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect error on failed source node
      }
      if (this.activeSources.size === 0) {
        this.nextPlayTime = 0;
      }
      this.emitError(createAppError('LL-AUD-304'));
      return false;
    }
  }

  private awaitMergedSlowPlayback(
    ctx: AudioContext,
    mergedBuffer: AudioBuffer,
    fallbackChunks: Int16Array[],
    genAtStart: number,
  ): Promise<void> {
    if (genAtStart !== this.playbackGeneration) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) {
          return;
        }
        settled = true;
        this.playbackAbortResolvers.delete(settle);
        resolve();
      };

      this.playbackAbortResolvers.add(settle);

      if (this.trySchedulePitchPreservingAudio(ctx, mergedBuffer, 0.85, settle)) {
        return;
      }

      const fallbackBuffers = fallbackChunks.map((pcm) =>
        this.createPcmBuffer(ctx, pcm, PLAYBACK_SAMPLE_RATE),
      );
      for (let i = 0; i < fallbackBuffers.length; i += 1) {
        const isLast = i === fallbackBuffers.length - 1;
        const started = this.scheduleWebAudioBufferSource(
          ctx,
          fallbackBuffers[i],
          0.85,
          isLast ? settle : undefined,
        );
        if (!started) {
          this.flushPlayback();
          settle();
          return;
        }
      }
    });
  }

  private awaitBufferPlayback(
    ctx: AudioContext,
    buffers: AudioBuffer[],
    rate: 0.85 | 1.0,
    genAtStart: number,
  ): Promise<void> {
    if (buffers.length === 0 || genAtStart !== this.playbackGeneration) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) {
          return;
        }
        settled = true;
        this.playbackAbortResolvers.delete(settle);
        resolve();
      };

      this.playbackAbortResolvers.add(settle);

      for (let i = 0; i < buffers.length; i += 1) {
        const isLast = i === buffers.length - 1;
        const started = this.scheduleBufferSource(
          ctx,
          buffers[i],
          rate,
          isLast ? settle : undefined,
        );
        if (!started) {
          this.flushPlayback();
          settle();
          return;
        }
      }
    });
  }

  isPlaying(): boolean {
    return this.activeSources.size > 0 || this.activeAudioEntries.size > 0;
  }

  /** RMS of the AI audio being played through Web Audio (`UX-STG-26`); `null` when unmeasurable. */
  getOutputLevel(): number | null {
    const analyser = this.outputAnalyser;
    const buffer = this.outputLevelBuffer;
    if (!analyser || !buffer || this.activeSources.size === 0 || this.activeAudioEntries.size > 0) {
      return null;
    }
    analyser.getByteTimeDomainData(buffer);
    let sum = 0;
    for (const byte of buffer) {
      const centered = (byte - 128) / 128;
      sum += centered * centered;
    }
    return Math.min(1, Math.sqrt(sum / buffer.length));
  }

  /** Playback goes through one analyser (when the context has one) so the UI can read its level. */
  private resolvePlaybackSink(ctx: AudioContext): AudioNode {
    if (this.outputAnalyser && this.outputAnalyserCtx === ctx) {
      return this.outputAnalyser;
    }
    if (typeof ctx.createAnalyser !== 'function') {
      return ctx.destination;
    }
    try {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(ctx.destination);
      this.outputAnalyser = analyser;
      this.outputAnalyserCtx = ctx;
      this.outputLevelBuffer = new Uint8Array(analyser.fftSize);
      return analyser;
    } catch {
      return ctx.destination;
    }
  }

  onPlaybackDrained(cb: () => void): () => void {
    this.playbackDrainedListeners.add(cb);
    return () => {
      this.playbackDrainedListeners.delete(cb);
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
    this.attachDeviceChangeListener();
    return () => {
      this.routeChangeListeners.delete(cb);
      if (this.routeChangeListeners.size === 0) {
        this.detachDeviceChangeListener();
      }
    };
  }

  onError(cb: (err: LingoAppError) => void): () => void {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  async dispose(): Promise<void> {
    await this.stopCapture();
    this.flushPlayback();
    this.teardownVisibilityListener();

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      this.outputAnalyser = null;
      this.outputAnalyserCtx = null;
      this.outputLevelBuffer = null;
      ctx.onstatechange = null;
      if (ctx.state !== 'closed') {
        try {
          await ctx.close();
        } catch {
          // Ignore close errors during disposal
        }
      }
    }

    this.interrupted = false;
    this.playbackDrainedListeners.clear();
    this.interruptionListeners.clear();
    this.routeChangeListeners.clear();
    this.detachDeviceChangeListener();
    this.errorListeners.clear();
  }

  private ensureAudioContext(): AudioContext {
    if (this.audioContext && this.audioContext.state !== 'closed') {
      return this.audioContext;
    }

    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      const err = createAppError('LL-AUD-304');
      this.emitError(err);
      throw err;
    }

    const ctx = new AudioCtx();
    this.audioContext = ctx;
    this.wireContextLifecycle(ctx);
    return ctx;
  }

  private wireContextLifecycle(ctx: AudioContext): void {
    ctx.onstatechange = () => {
      if (this.audioContext !== ctx) {
        return;
      }

      const state = ctx.state as AudioContextState | 'interrupted';
      if (
        state === 'interrupted' ||
        (state === 'suspended' && (this.capturing || this.isPlaying()))
      ) {
        if (!this.interrupted) {
          this.interrupted = true;
          this.emitInterruption('began');
          this.emitError(createAppError('LL-AUD-304'));
        }
      } else if (state === 'running' && this.interrupted) {
        this.interrupted = false;
        this.emitInterruption('ended');
      }
    };

    this.teardownVisibilityListener();
    if (typeof document !== 'undefined') {
      this.visibilityHandler = () => {
        if (
          document.visibilityState === 'visible' &&
          this.audioContext === ctx &&
          ctx.state !== 'running' &&
          ctx.state !== 'closed' &&
          (this.capturing || this.isPlaying())
        ) {
          void ctx.resume().catch(() => {
            this.emitError(createAppError('LL-AUD-304'));
          });
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  /** `devicechange` => generic route event (no device labels, `UX-STG-11`); never touches AudioContext. */
  private attachDeviceChangeListener(): void {
    const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (this.deviceChangeHandler || !devices?.addEventListener) {
      return;
    }
    // Plugging a headset fires several `devicechange` events in a row: report one route change.
    this.deviceChangeHandler = () => {
      if (this.deviceChangeTimer !== null) {
        clearTimeout(this.deviceChangeTimer);
      }
      this.deviceChangeTimer = setTimeout(() => {
        this.deviceChangeTimer = null;
        for (const cb of [...this.routeChangeListeners]) {
          cb('unknown');
        }
      }, DEVICE_CHANGE_DEBOUNCE_MS);
    };
    devices.addEventListener('devicechange', this.deviceChangeHandler);
  }

  private detachDeviceChangeListener(): void {
    if (this.deviceChangeTimer !== null) {
      clearTimeout(this.deviceChangeTimer);
      this.deviceChangeTimer = null;
    }
    if (!this.deviceChangeHandler) {
      return;
    }
    const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    devices?.removeEventListener?.('devicechange', this.deviceChangeHandler);
    this.deviceChangeHandler = null;
  }

  private teardownVisibilityListener(): void {
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  private emitPlaybackDrained(): void {
    for (const cb of [...this.playbackDrainedListeners]) {
      cb();
    }
  }

  private emitInterruption(type: AudioInterruptionType): void {
    for (const cb of [...this.interruptionListeners]) {
      cb(type);
    }
  }

  private emitError(err: LingoAppError): void {
    for (const cb of [...this.errorListeners]) {
      cb(err);
    }
  }
}
