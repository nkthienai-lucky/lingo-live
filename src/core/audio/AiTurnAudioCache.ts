import { getBase64DecodedByteLength } from './wavEncoder';

export const MAX_CACHE_SECONDS = 120;
const AI_PCM_SAMPLE_RATE = 24000;
const BYTES_PER_SAMPLE = 2;
export const MAX_CACHE_BYTES = MAX_CACHE_SECONDS * AI_PCM_SAMPLE_RATE * BYTES_PER_SAMPLE;
export const SHADOWING_MAX_CACHE_BYTES = 10_485_760;

export interface AiTurnAudioCacheOptions {
  maxBytes?: number;
}

interface CachedTurnEntry {
  chunks: string[];
  bytes: number;
}

/**
 * In-memory cache holding completed AI turn(s) of 24kHz PCM chunks
 * (default 120s / 5,760,000 raw bytes; configurable up to 10 MB for Shadowing A/B `TC-35`).
 */
export class AiTurnAudioCache {
  static readonly MAX_CACHE_SECONDS = MAX_CACHE_SECONDS;
  static readonly MAX_CACHE_BYTES = MAX_CACHE_BYTES;
  static readonly SHADOWING_MAX_CACHE_BYTES = SHADOWING_MAX_CACHE_BYTES;

  readonly maxBytes: number;

  private currentTurnId: string | null = null;
  private currentChunks: string[] = [];
  private currentBytes = 0;
  private currentCapped = false;
  private lastCompletedChunks: string[] | null = null;
  private readonly completedTurns = new Map<string, CachedTurnEntry>();
  private completedTotalBytes = 0;

  constructor(options: AiTurnAudioCacheOptions = {}) {
    const requested = options.maxBytes;
    this.maxBytes =
      typeof requested === 'number' && Number.isFinite(requested) && requested > 0
        ? Math.floor(requested)
        : MAX_CACHE_BYTES;
  }

  /** Returns the active in-progress turn ID, or `null` when idle. */
  getCurrentTurnId(): string | null {
    return this.currentTurnId;
  }

  /**
   * Starts buffering a new AI turn. If a previous turn has non-empty un-discarded
   * chunks, promotes it as completed before resetting current state.
   */
  beginTurn(turnId: string): void {
    if (this.currentTurnId !== null && this.currentChunks.length > 0) {
      this.saveCompletedTurn(this.currentTurnId, this.currentChunks, this.currentBytes);
    }

    this.currentTurnId = turnId;
    this.currentChunks = [];
    this.currentBytes = 0;
    this.currentCapped = false;
  }

  /** Appends a Base64 24kHz PCM chunk to the active AI turn if within `maxBytes`. */
  appendBase64Pcm24k(base64: string): void {
    if (this.currentTurnId === null || this.currentCapped || base64.length === 0) {
      return;
    }

    const chunkBytes = getBase64DecodedByteLength(base64);
    if (chunkBytes <= 0) {
      return;
    }

    if (this.currentBytes + chunkBytes > this.maxBytes) {
      this.currentCapped = true;
      return;
    }

    this.currentChunks.push(base64);
    this.currentBytes += chunkBytes;
  }

  /** Marks the active AI turn as cleanly completed and exposes it for replay. */
  completeTurn(): void {
    if (this.currentTurnId !== null && this.currentChunks.length > 0) {
      this.saveCompletedTurn(this.currentTurnId, this.currentChunks, this.currentBytes);
    }
    this.discardCurrentTurn();
  }

  /** Stores a completed turn's Base64 24kHz PCM chunks with FIFO eviction under `maxBytes`. */
  storeTurnChunks(turnId: string, chunks: string[]): boolean {
    if (!turnId.trim() || chunks.length === 0) {
      return false;
    }

    const validChunks: string[] = [];
    let totalBytes = 0;
    for (const chunk of chunks) {
      if (typeof chunk !== 'string' || chunk.length === 0) {
        continue;
      }
      const chunkBytes = getBase64DecodedByteLength(chunk);
      if (chunkBytes <= 0) {
        continue;
      }
      totalBytes += chunkBytes;
      if (totalBytes > this.maxBytes) {
        return false;
      }
      validChunks.push(chunk);
    }

    if (validChunks.length === 0) {
      return false;
    }

    return this.saveCompletedTurn(turnId, validChunks, totalBytes);
  }

  /** Discards an interrupted/aborted AI turn without overwriting completed turns. */
  discardCurrentTurn(): void {
    this.currentTurnId = null;
    this.currentChunks = [];
    this.currentBytes = 0;
    this.currentCapped = false;
  }

  /** Returns a defensive copy of the last completed AI turn's Base64 chunks, or `null`. */
  getLastCompletedTurnChunks(): string[] | null {
    return this.lastCompletedChunks ? [...this.lastCompletedChunks] : null;
  }

  /** Returns a defensive copy of a keyed completed turn's Base64 chunks, or `null` if missing/evicted. */
  getTurnChunks(turnId: string): string[] | null {
    const entry = this.completedTurns.get(turnId);
    return entry ? [...entry.chunks] : null;
  }

  /** Returns the total raw PCM bytes currently held across completed keyed turns. */
  getTotalCachedBytes(): number {
    return this.completedTotalBytes;
  }

  /** Clears both the active turn buffer and all cached completed turns. */
  clear(): void {
    this.discardCurrentTurn();
    this.lastCompletedChunks = null;
    this.completedTurns.clear();
    this.completedTotalBytes = 0;
  }

  private saveCompletedTurn(turnId: string, chunks: string[], bytes: number): boolean {
    if (bytes > this.maxBytes || chunks.length === 0) {
      return false;
    }

    const existing = this.completedTurns.get(turnId);
    if (existing) {
      this.completedTurns.delete(turnId);
      this.completedTotalBytes = Math.max(0, this.completedTotalBytes - existing.bytes);
    }

    while (this.completedTotalBytes + bytes > this.maxBytes && this.completedTurns.size > 0) {
      const oldestKey = this.completedTurns.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      const oldest = this.completedTurns.get(oldestKey);
      this.completedTurns.delete(oldestKey);
      if (oldest) {
        this.completedTotalBytes = Math.max(0, this.completedTotalBytes - oldest.bytes);
      }
    }

    const storedChunks = [...chunks];
    this.completedTurns.set(turnId, { chunks: storedChunks, bytes });
    this.completedTotalBytes += bytes;
    this.lastCompletedChunks = storedChunks;
    return true;
  }
}
