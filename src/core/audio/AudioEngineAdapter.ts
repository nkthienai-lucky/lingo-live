import type { LingoAppError } from '../errors/AppError';

/** Single 16kHz mono PCM capture frame emitted by an AudioEngineAdapter. */
export interface AudioCaptureChunk {
  pcm16kBase64: string;
  pcm16k?: Int16Array;
  rmsEnergy: number;
}

/** Supported physical audio output routes across Web, iOS, Android, and Desktop. */
/** `'unknown'`: the platform signalled a device change without naming the new route (web `devicechange`). */
export type AudioRoute = 'speaker' | 'earpiece' | 'bluetooth' | 'wired' | 'unknown';

/** System audio interruption lifecycle events (calls, Siri/Assistant, focus loss). */
export type AudioInterruptionType = 'began' | 'ended';

/** Options controlling static or buffered audio playback speed (`0.85x` Slow Mode or `1.0x`). */
export interface AudioPlaybackOptions {
  rate?: 0.85 | 1.0;
}

/**
 * Platform-agnostic audio capture and playback contract implemented by
 * WebAudioEngine (M0/M1) and NativeCapacitorAudioEngine (M3).
 */
export interface AudioEngineAdapter {
  requestPermission(): Promise<boolean>;
  /** Must be invoked synchronously inside the Start button click handler (iOS Safari Autoplay rule). */
  initOnUserGesture(): Promise<void>;

  /** Starts microphone capture and streams 16kHz mono PCM frames to onChunk. */
  startCapture(onChunk: (chunk: AudioCaptureChunk) => void): Promise<void>;
  stopCapture(): Promise<void>;

  /** Opens or closes the client-side microphone gate (Hybrid VAD & echo lock while AI speaks). */
  setMicGate(open: boolean): void;
  isMicGateOpen(): boolean;
  getSampleRate(): number;

  /** Plays 24kHz PCM streamed from Gemini Live with Slow Mode (0.85x/1.0x) and instant flush. */
  setPlaybackRate(rate: 0.85 | 1.0): void;
  enqueuePlaybackPcm24k(base64Pcm: string): void;
  /** Fetches, decodes, and plays a static audio asset (e.g., `.m4a` HSKK prompt) via WebAudio. */
  playStaticAudioUrl(url: string, opts?: AudioPlaybackOptions): Promise<void>;
  /** Decodes and plays a WAV byte buffer (e.g., recorded user turn in Shadowing A/B replay). */
  playWavBytes(wavBytes: Uint8Array, opts?: AudioPlaybackOptions): Promise<void>;
  /** Plays buffered 24kHz PCM chunks sequentially and resolves when drained or flushed. */
  playPcm24kChunks(chunks: string[], opts?: AudioPlaybackOptions): Promise<void>;
  flushPlayback(): void;
  isPlaying(): boolean;
  /**
   * Current AI output loudness, 0..1 (RMS of what is being played), or `null` when the engine
   * cannot measure it right now (HTML-audio slow path, native engine, nothing playing). The UI then
   * falls back to a fixed animation (`UX-STG-26`). Optional so older engines/mocks stay valid.
   */
  getOutputLevel?(): number | null;

  /** Lifecycle subscriptions consumed by Core (TurnWavRecorder + Session State Machine). */
  onPlaybackDrained(cb: () => void): () => void;
  onInterruption(cb: (type: AudioInterruptionType) => void): () => void;
  onRouteChange(cb: (route: AudioRoute) => void): () => void;
  onError(cb: (err: LingoAppError) => void): () => void;

  dispose(): Promise<void>;
}
