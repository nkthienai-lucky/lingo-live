import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { AudioInterruptionType, AudioRoute } from '../../core/audio/AudioEngineAdapter';
import type { LingoErrorCode } from '../../core/errors/AppError';

export interface LingoAudioPermissionsResult {
  micGranted: boolean;
  bluetoothGranted?: boolean;
}

export interface LingoAudioSampleRateResult {
  sampleRate: number;
}

export interface LingoAudioPcmChunkEvent {
  pcm16kBase64: string;
  rmsEnergy: number;
}

export interface LingoAudioDrainedEvent {
  generation?: number;
}

export interface LingoAudioRouteEvent {
  route: AudioRoute;
}

export interface LingoAudioInterruptionEvent {
  type: AudioInterruptionType;
}

export interface LingoAudioErrorEvent {
  code?: LingoErrorCode;
  reason?: string;
}

/**
 * Native Capacitor 7 audio bridge implemented in Kotlin (`LingoAudioPlugin.kt`) and
 * Swift (`LingoAudioPlugin.swift`) for full-duplex HFP/voiceChat capture & playback.
 */
export interface LingoAudioPluginInterface {
  requestAudioPermissions(): Promise<LingoAudioPermissionsResult>;
  initAudioSession(): Promise<LingoAudioSampleRateResult>;
  startCapture(): Promise<LingoAudioSampleRateResult>;
  stopCapture(): Promise<void>;
  setMicGate(options: { open: boolean }): Promise<void>;
  setPlaybackRate(options: { rate: 0.85 | 1.0 }): Promise<void>;
  enqueuePlaybackPcm(options: {
    base64Pcm: string;
    sampleRate: number;
    rate: 0.85 | 1.0;
    generation: number;
  }): Promise<void>;
  playAudioAsset(options: { url: string; rate: 0.85 | 1.0; generation: number }): Promise<void>;
  flushPlayback(options: { generation: number }): Promise<void>;
  dispose(): Promise<void>;
  /** Opens this app's OS settings page (mic permission recovery, `UX-XC-28`). */
  openAppSettings?(): Promise<void>;
  addListener(
    eventName: 'onPcmChunk',
    listenerFunc: (event: LingoAudioPcmChunkEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onPlaybackDrained',
    listenerFunc: (event: LingoAudioDrainedEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onAudioRouteChanged',
    listenerFunc: (event: LingoAudioRouteEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onAudioInterruption',
    listenerFunc: (event: LingoAudioInterruptionEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'onAudioError',
    listenerFunc: (event: LingoAudioErrorEvent) => void,
  ): Promise<PluginListenerHandle>;
}

let cachedDefaultPlugin: LingoAudioPluginInterface | null = null;

/** Lazily retrieves the registered `LingoAudio` Capacitor plugin proxy. */
export function getDefaultLingoAudioPlugin(): LingoAudioPluginInterface {
  if (!cachedDefaultPlugin) {
    cachedDefaultPlugin = registerPlugin<LingoAudioPluginInterface>('LingoAudio');
  }
  return cachedDefaultPlugin;
}
