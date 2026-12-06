import { describe, it, expect } from 'vitest';
import {
  AiTurnAudioCache,
  MAX_CACHE_SECONDS,
  SHADOWING_MAX_CACHE_BYTES,
} from '../../../src/core/audio/AiTurnAudioCache';

function makeBase64OfByteLength(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  bytes.fill(0x55);
  const chunkSize = 8192;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const end = Math.min(i + chunkSize, bytes.length);
    parts.push(String.fromCharCode(...bytes.subarray(i, end)));
  }
  return btoa(parts.join(''));
}

describe('AiTurnAudioCache', () => {
  it('starts empty and keeps only the last completed AI turn', () => {
    expect(MAX_CACHE_SECONDS).toBe(120);
    expect(AiTurnAudioCache.MAX_CACHE_SECONDS).toBe(120);

    const cache = new AiTurnAudioCache();
    expect(cache.getLastCompletedTurnChunks()).toBeNull();

    cache.beginTurn('ai-1');
    cache.appendBase64Pcm24k(btoa('turn1-a'));
    cache.appendBase64Pcm24k(btoa('turn1-b'));
    cache.completeTurn();

    expect(cache.getLastCompletedTurnChunks()).toEqual([btoa('turn1-a'), btoa('turn1-b')]);

    // Turn 2 completes (via beginTurn promotion or completeTurn) and replaces Turn 1
    cache.beginTurn('ai-2');
    cache.appendBase64Pcm24k(btoa('turn2-a'));
    cache.completeTurn();

    expect(cache.getLastCompletedTurnChunks()).toEqual([btoa('turn2-a')]);
  });

  it('prevents an interrupted turn (discardCurrentTurn) from overwriting the previous clean turn', () => {
    const cache = new AiTurnAudioCache();

    cache.beginTurn('ai-clean');
    const cleanChunk = btoa('clean-audio');
    cache.appendBase64Pcm24k(cleanChunk);

    // Implicit promotion when next turn begins (also works if completeTurn was omitted)
    cache.beginTurn('ai-interrupted');
    cache.appendBase64Pcm24k(btoa('partial-audio'));
    cache.discardCurrentTurn();

    expect(cache.getLastCompletedTurnChunks()).toEqual([cleanChunk]);

    // Subsequent empty turn / discard still keeps clean turn
    cache.beginTurn('ai-next');
    cache.discardCurrentTurn();
    expect(cache.getLastCompletedTurnChunks()).toEqual([cleanChunk]);
  });

  it('ignores chunks past 120s of 24kHz 16-bit PCM (5,760,000 raw bytes)', () => {
    const maxBytes = 24000 * 120 * 2; // 5,760,000 bytes
    const cache = new AiTurnAudioCache();
    cache.beginTurn('ai-long');

    // Push 5,759,000 bytes (fits)
    const almostFull = makeBase64OfByteLength(maxBytes - 1000);
    // Push exactly 1,000 bytes (reaches exact 5,760,000 bytes)
    const exactFill = makeBase64OfByteLength(1000);
    // Push 2 more bytes (exceeds 5,760,000 bytes -> ignored)
    const overflow = makeBase64OfByteLength(2);

    cache.appendBase64Pcm24k(almostFull);
    cache.appendBase64Pcm24k(exactFill);
    cache.appendBase64Pcm24k(overflow);
    cache.completeTurn();

    const chunks = cache.getLastCompletedTurnChunks();
    expect(chunks).not.toBeNull();
    expect(chunks).toHaveLength(2);
    expect(chunks![0]).toBe(almostFull);
    expect(chunks![1]).toBe(exactFill);

    // Also test a chunk whose padded base64 size exceeds remaining capacity
    const cache2 = new AiTurnAudioCache();
    cache2.beginTurn('ai-over');
    const halfPlus = makeBase64OfByteLength(maxBytes - 100);
    const tooBig = makeBase64OfByteLength(101); // 101 > 100 remaining
    cache2.appendBase64Pcm24k(halfPlus);
    cache2.appendBase64Pcm24k(tooBig);
    cache2.completeTurn();

    expect(cache2.getLastCompletedTurnChunks()).toEqual([halfPlus]);
  });

  it('clears all cached audio and ignores appends outside an active turn', () => {
    const cache = new AiTurnAudioCache();
    cache.appendBase64Pcm24k(btoa('orphan'));
    expect(cache.getLastCompletedTurnChunks()).toBeNull();

    cache.beginTurn('ai-1');
    cache.appendBase64Pcm24k('');
    cache.appendBase64Pcm24k(btoa('valid'));
    cache.completeTurn();

    const copy = cache.getLastCompletedTurnChunks()!;
    copy.push('mutated');
    expect(cache.getLastCompletedTurnChunks()).toEqual([btoa('valid')]);

    cache.clear();
    expect(cache.getLastCompletedTurnChunks()).toBeNull();
  });

  it('supports configurable 10MB maxBytes, multi-turn store/getTurnChunks, FIFO eviction, and interrupted preservation (TC-35)', () => {
    expect(SHADOWING_MAX_CACHE_BYTES).toBe(10_485_760);

    const cache = new AiTurnAudioCache({ maxBytes: 100 });
    expect(cache.maxBytes).toBe(100);

    const c40 = makeBase64OfByteLength(40);
    const c50 = makeBase64OfByteLength(50);
    const c30 = makeBase64OfByteLength(30);

    cache.beginTurn('s-1');
    cache.appendBase64Pcm24k(c40);
    expect(cache.getCurrentTurnId()).toBe('s-1');
    cache.completeTurn();
    expect(cache.getCurrentTurnId()).toBeNull();

    expect(cache.storeTurnChunks('s-2', [c50])).toBe(true);
    expect(cache.getTurnChunks('s-1')).toEqual([c40]);
    expect(cache.getTurnChunks('s-2')).toEqual([c50]);
    expect(cache.getTotalCachedBytes()).toBe(90);

    // Interrupted turn does not corrupt s-1 or s-2
    cache.beginTurn('s-interrupted');
    cache.appendBase64Pcm24k(c30);
    cache.discardCurrentTurn();
    expect(cache.getTurnChunks('s-interrupted')).toBeNull();
    expect(cache.getTurnChunks('s-1')).toEqual([c40]);
    expect(cache.getTurnChunks('s-2')).toEqual([c50]);

    // Adding 30 bytes exceeds 100 -> evicts oldest ('s-1') FIFO, keeps 's-2' + 's-3' (80 bytes)
    cache.beginTurn('s-3');
    cache.appendBase64Pcm24k(c30);
    cache.completeTurn();
    expect(cache.getTurnChunks('s-1')).toBeNull();
    expect(cache.getTurnChunks('s-2')).toEqual([c50]);
    expect(cache.getTurnChunks('s-3')).toEqual([c30]);
    expect(cache.getTotalCachedBytes()).toBe(80);
    expect(cache.getLastCompletedTurnChunks()).toEqual([c30]);

    // Oversized single storeTurnChunks (> maxBytes) returns false and does not wipe existing cache
    expect(cache.storeTurnChunks('too-big', [makeBase64OfByteLength(101)])).toBe(false);
    expect(cache.getTurnChunks('s-2')).toEqual([c50]);

    cache.clear();
    expect(cache.getTurnChunks('s-2')).toBeNull();
    expect(cache.getTotalCachedBytes()).toBe(0);

    // Verify 10MB Shadowing cache accepts > 5.76MB within 10MB
    const shadowingCache = new AiTurnAudioCache({ maxBytes: SHADOWING_MAX_CACHE_BYTES });
    expect(shadowingCache.maxBytes).toBe(10_485_760);
    const sixMb = makeBase64OfByteLength(6_000_000);
    shadowingCache.beginTurn('shadow-long');
    shadowingCache.appendBase64Pcm24k(sixMb);
    shadowingCache.completeTurn();
    expect(shadowingCache.getTurnChunks('shadow-long')).toEqual([sixMb]);
  });
});
