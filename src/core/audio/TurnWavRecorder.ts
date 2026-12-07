import { createAppError, type LingoAppError } from '../errors/AppError';
import type { AudioCaptureChunk } from './AudioEngineAdapter';
import {
  base64ToPcm16,
  encodePcm16kToWav,
  getBase64DecodedByteLength,
  wavBytesToBlob,
} from './wavEncoder';

export const MAX_TURN_SECONDS = 180;
const CAPTURE_SAMPLE_RATE = 16000;

/** Completed user speaking turn packaged as PCM and 16kHz mono WAV. */
export interface CompletedTurnWav {
  turnId: string;
  pcm: Int16Array;
  wavBytes: Uint8Array;
  blob: Blob;
  durationSec: number;
  truncatedByCap: boolean;
}

/** Gate and playback flags controlling echo-free turn capture. */
export interface TurnPushOptions {
  isMicGateOpen: boolean;
  isAiPlaying: boolean;
}

/** Result of attempting to append a capture chunk to the active turn. */
export interface TurnPushResult {
  activeSamplesAdded: number;
  capError?: LingoAppError;
}

/**
 * Records active user speech per turn directly from 16kHz PCM frames on the Core
 * thread, enforcing zero-echo gating and a 180-second safety cap.
 */
export class TurnWavRecorder {
  static readonly MAX_TURN_SECONDS = MAX_TURN_SECONDS;

  private readonly maxTurnSamples: number;
  private activeTurnId: string | null = null;
  private chunks: Int16Array[] = [];
  private totalSamples = 0;
  private truncatedByCap = false;
  private capErrorEmitted = false;

  constructor(maxTurnSeconds: number = MAX_TURN_SECONDS) {
    this.maxTurnSamples = Math.max(1, Math.round(maxTurnSeconds)) * CAPTURE_SAMPLE_RATE;
  }

  /** Begins a new turn, clearing any unfinished previous turn buffer. */
  startTurn(turnId: string): void {
    this.activeTurnId = turnId;
    this.chunks = [];
    this.totalSamples = 0;
    this.truncatedByCap = false;
    this.capErrorEmitted = false;
  }

  /**
   * Appends an incoming 16kHz audio chunk only when a turn is active,
   * the mic gate is open, and AI playback is inactive.
   */
  pushChunk(chunk: AudioCaptureChunk, opts: TurnPushOptions): TurnPushResult {
    if (this.activeTurnId === null || !opts.isMicGateOpen || opts.isAiPlaying) {
      return { activeSamplesAdded: 0 };
    }

    const remaining = this.maxTurnSamples - this.totalSamples;
    if (remaining <= 0) {
      const incomingCount = chunk.pcm16k
        ? chunk.pcm16k.length
        : Math.floor(getBase64DecodedByteLength(chunk.pcm16kBase64) / 2);

      if (incomingCount <= 0) {
        return { activeSamplesAdded: 0 };
      }

      this.truncatedByCap = true;
      if (!this.capErrorEmitted) {
        this.capErrorEmitted = true;
        return { activeSamplesAdded: 0, capError: createAppError('LL-AUD-308') };
      }
      return { activeSamplesAdded: 0 };
    }

    const decodedFromBase64 = chunk.pcm16k === undefined;
    const sourcePcm = chunk.pcm16k ?? base64ToPcm16(chunk.pcm16kBase64);
    if (sourcePcm.length === 0) {
      return { activeSamplesAdded: 0 };
    }

    if (sourcePcm.length > remaining) {
      // Copy sliced prefix so we neither exceed cap nor retain oversized caller buffers
      const truncated = sourcePcm.slice(0, remaining);
      this.chunks.push(truncated);
      this.totalSamples += truncated.length;
      this.truncatedByCap = true;

      if (!this.capErrorEmitted) {
        this.capErrorEmitted = true;
        return {
          activeSamplesAdded: truncated.length,
          capError: createAppError('LL-AUD-308'),
        };
      }
      return { activeSamplesAdded: truncated.length };
    }

    // Copy caller-supplied Int16Array in case the audio engine reuses transferable/scratch buffers
    const ownedPcm = decodedFromBase64 ? sourcePcm : sourcePcm.slice();
    this.chunks.push(ownedPcm);
    this.totalSamples += ownedPcm.length;
    return { activeSamplesAdded: ownedPcm.length };
  }

  /** Finalizes the active turn into a WAV package, or returns null if empty/inactive. */
  finishTurn(): CompletedTurnWav | null {
    const turnId = this.activeTurnId;
    const chunks = this.chunks;
    const totalSamples = this.totalSamples;
    const truncatedByCap = this.truncatedByCap;

    this.discardTurn();

    if (turnId === null || totalSamples === 0) {
      return null;
    }

    const pcm = new Int16Array(totalSamples);
    let offset = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }

    const wavBytes = encodePcm16kToWav(pcm, CAPTURE_SAMPLE_RATE);
    const blob = wavBytesToBlob(wavBytes);

    return {
      turnId,
      pcm,
      wavBytes,
      blob,
      durationSec: totalSamples / CAPTURE_SAMPLE_RATE,
      truncatedByCap,
    };
  }

  /** Discards any in-progress turn samples and resets recorder state. */
  discardTurn(): void {
    this.activeTurnId = null;
    this.chunks = [];
    this.totalSamples = 0;
    this.truncatedByCap = false;
    this.capErrorEmitted = false;
  }
}
