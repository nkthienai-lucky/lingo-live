import type { LingoAppError } from '../errors/AppError';

/** Single 16kHz mono PCM capture frame emitted by an AudioEngineAdapter. */
export interface AudioCaptureChunk {
  pcm16kBase64: string;
  pcm16k?: Int16Array;
  rmsEnergy: number;
}

/** Supported physical audio output routes across Web, iOS, Android, and Desktop. */
export type AudioRoute = 'speaker' | 'earpiece' | 'bluetooth' | 'wired';

/** System audio interruption lifecycle events (calls, Siri/Assistant, focus loss). */
export type AudioInterruptionType = 'began' | 'ended';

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
  flushPlayback(): void;
  isPlaying(): boolean;

  /** Lifecycle subscriptions consumed by Core (TurnWavRecorder + Session State Machine). */
  onPlaybackDrained(cb: () => void): () => void;
  onInterruption(cb: (type: AudioInterruptionType) => void): () => void;
  onRouteChange(cb: (route: AudioRoute) => void): () => void;
  onError(cb: (err: LingoAppError) => void): () => void;

  dispose(): Promise<void>;
}
