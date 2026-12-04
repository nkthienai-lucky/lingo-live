import { getBase64DecodedByteLength } from './wavEncoder';

export const MAX_CACHE_SECONDS = 120;
const AI_PCM_SAMPLE_RATE = 24000;
const BYTES_PER_SAMPLE = 2;
export const MAX_CACHE_BYTES = MAX_CACHE_SECONDS * AI_PCM_SAMPLE_RATE * BYTES_PER_SAMPLE;

/**
 * In-memory cache holding the most recent completed AI turn's 24kHz PCM chunks
 * (capped at 120s / 5,760,000 raw bytes) for zero-token Replay (TC-15) and Shadowing (TC-35).
 */
export class AiTurnAudioCache {
  static readonly MAX_CACHE_SECONDS = MAX_CACHE_SECONDS;
  static readonly MAX_CACHE_BYTES = MAX_CACHE_BYTES;

  private currentTurnId: string | null = null;
  private currentChunks: string[] = [];
  private currentBytes = 0;
  private currentCapped = false;
  private lastCompletedChunks: string[] | null = null;

  /**
   * Starts buffering a new AI turn. If a previous turn has non-empty un-discarded
   * chunks, promotes it as the last completed turn before resetting current state.
   */
  beginTurn(turnId: string): void {
    if (this.currentTurnId !== null && this.currentChunks.length > 0) {
      this.lastCompletedChunks = this.currentChunks;
    }

    this.currentTurnId = turnId;
    this.currentChunks = [];
    this.currentBytes = 0;
    this.currentCapped = false;
  }

  /** Appends a Base64 24kHz PCM chunk to the active AI turn if within the 120s byte cap. */
  appendBase64Pcm24k(base64: string): void {
    if (this.currentTurnId === null || this.currentCapped || base64.length === 0) {
      return;
    }

    const chunkBytes = getBase64DecodedByteLength(base64);
    if (chunkBytes <= 0) {
      return;
    }

    if (this.currentBytes + chunkBytes > MAX_CACHE_BYTES) {
      this.currentCapped = true;
      return;
    }

    this.currentChunks.push(base64);
    this.currentBytes += chunkBytes;
  }

  /** Marks the active AI turn as cleanly completed and exposes it for replay. */
  completeTurn(): void {
    if (this.currentTurnId !== null && this.currentChunks.length > 0) {
      this.lastCompletedChunks = this.currentChunks;
    }
    this.discardCurrentTurn();
  }

  /** Discards an interrupted/aborted AI turn without overwriting the last clean turn. */
  discardCurrentTurn(): void {
    this.currentTurnId = null;
    this.currentChunks = [];
    this.currentBytes = 0;
    this.currentCapped = false;
  }

  /** Returns a defensive copy of the last completed AI turn's Base64 chunks, or null. */
  getLastCompletedTurnChunks(): string[] | null {
    return this.lastCompletedChunks ? [...this.lastCompletedChunks] : null;
  }

  /** Clears both the active turn buffer and the cached completed turn. */
  clear(): void {
    this.discardCurrentTurn();
    this.lastCompletedChunks = null;
  }
}
