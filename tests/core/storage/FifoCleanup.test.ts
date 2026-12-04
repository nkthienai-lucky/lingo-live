import { describe, it, expect } from 'vitest';
import { planAudioFifoEviction, type AudioBlobMeta } from '../../../src/core/storage/FifoCleanup';

const MB = 1024 * 1024;

describe('FifoCleanup (TC-33)', () => {
  it('returns empty eviction plan when within session and size quotas', () => {
    const items: AudioBlobMeta[] = [
      { id: 's1_t1', sessionId: 's1', sizeBytes: 5 * MB, createdAt: 1000 },
      { id: 's2_t1', sessionId: 's2', sizeBytes: 5 * MB, createdAt: 2000 },
    ];

    const plan = planAudioFifoEviction(items, 50, 15);
    expect(plan).toEqual({ evictIds: [], freedBytes: 0 });
  });

  it('evicts oldest session blobs when exceeding 15 sessions (16 sessions -> keeps 15 newest)', () => {
    const items: AudioBlobMeta[] = [];
    for (let s = 1; s <= 16; s += 1) {
      items.push(
        {
          id: `s${s}_t1`,
          sessionId: `s${s}`,
          sizeBytes: 512_000,
          createdAt: s * 1000,
        },
        {
          id: `s${s}_t2`,
          sessionId: `s${s}`,
          sizeBytes: 512_000,
          createdAt: s * 1000 + 100,
        },
      );
    }

    const plan = planAudioFifoEviction(items, 50, 15);
    expect(plan.evictIds).toEqual(['s1_t1', 's1_t2']);
    expect(plan.freedBytes).toBe(1_024_000);
  });

  it('evicts oldest blobs across 4 sessions totaling 52MB until <= 50MB while preserving newest session intact', () => {
    const items: AudioBlobMeta[] = [
      { id: 's1_t1', sessionId: 's1', sizeBytes: 13 * MB, createdAt: 1000 },
      { id: 's2_t1', sessionId: 's2', sizeBytes: 13 * MB, createdAt: 2000 },
      { id: 's3_t1', sessionId: 's3', sizeBytes: 13 * MB, createdAt: 3000 },
      { id: 's4_t1', sessionId: 's4', sizeBytes: 13 * MB, createdAt: 4000 },
    ];

    const plan = planAudioFifoEviction(items, 50, 15);
    expect(plan.evictIds).toEqual(['s1_t1']);
    expect(plan.freedBytes).toBe(13 * MB);
    expect(52 * MB - plan.freedBytes).toBeLessThanOrEqual(50 * MB);
    expect(plan.evictIds).not.toContain('s4_t1');
  });

  it('handles unsorted input and stops evicting individual blobs once size <= maxMb', () => {
    const items: AudioBlobMeta[] = [
      { id: 's4_t1', sessionId: 's4', sizeBytes: 13 * MB, createdAt: 4000 },
      { id: 's1_t2', sessionId: 's1', sizeBytes: 10 * MB, createdAt: 1500 },
      { id: 's2_t1', sessionId: 's2', sizeBytes: 16 * MB, createdAt: 2000 },
      { id: 's1_t1', sessionId: 's1', sizeBytes: 3 * MB, createdAt: 1000 },
      { id: 's3_t1', sessionId: 's3', sizeBytes: 10 * MB, createdAt: 3000 },
    ];

    // Total = 52MB. Evicting s1_t1 (3MB) brings total to 49MB <= 50MB!
    const plan = planAudioFifoEviction(items, 50, 15);
    expect(plan.evictIds).toEqual(['s1_t1']);
    expect(plan.freedBytes).toBe(3 * MB);
  });

  it('combines session count eviction first and then size quota eviction if still over maxMb', () => {
    const items: AudioBlobMeta[] = [
      { id: 's1_t1', sessionId: 's1', sizeBytes: 10 * MB, createdAt: 1000 },
      { id: 's2_t1', sessionId: 's2', sizeBytes: 30 * MB, createdAt: 2000 },
      { id: 's3_t1', sessionId: 's3', sizeBytes: 25 * MB, createdAt: 3000 },
    ];

    // maxSessions = 2 -> evicts s1_t1 (10MB), leaving 55MB > 50MB -> also evicts s2_t1 (30MB) -> 25MB <= 50MB
    const plan = planAudioFifoEviction(items, 50, 2);
    expect(plan.evictIds).toEqual(['s1_t1', 's2_t1']);
    expect(plan.freedBytes).toBe(40 * MB);
  });

  it('guards non-finite maxMb, maxSessions, and sizeBytes without wiping valid audio blobs', () => {
    const items: AudioBlobMeta[] = [
      { id: 's1_t1', sessionId: 's1', sizeBytes: 10 * MB, createdAt: 1000 },
      { id: 's2_t1', sessionId: 's2', sizeBytes: 10 * MB, createdAt: 2000 },
    ];

    expect(planAudioFifoEviction(items, Number.NaN, 15)).toEqual({ evictIds: [], freedBytes: 0 });
    expect(planAudioFifoEviction(items, 50, Number.NaN)).toEqual({ evictIds: [], freedBytes: 0 });

    const withCorruptSize: AudioBlobMeta[] = [
      { id: 's1_t1', sessionId: 's1', sizeBytes: Number.NaN, createdAt: 1000 },
      { id: 's2_t1', sessionId: 's2', sizeBytes: 30 * MB, createdAt: 2000 },
      { id: 's3_t1', sessionId: 's3', sizeBytes: 30 * MB, createdAt: 3000 },
    ];
    const plan = planAudioFifoEviction(withCorruptSize, 50, 15);
    expect(plan.evictIds).toEqual(['s1_t1', 's2_t1']);
    expect(plan.freedBytes).toBe(30 * MB);
    expect(Number.isFinite(plan.freedBytes)).toBe(true);
  });
});
