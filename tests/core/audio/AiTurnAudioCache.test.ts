import { describe, it, expect } from 'vitest';
import { AiTurnAudioCache, MAX_CACHE_SECONDS } from '../../../src/core/audio/AiTurnAudioCache';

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
});
