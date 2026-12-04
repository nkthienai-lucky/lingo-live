/** Lightweight audio blob metadata used to plan FIFO storage eviction (`BR-25`). */
export interface AudioBlobMeta {
  id: string;
  sessionId: string;
  sizeBytes: number;
  createdAt: number;
}

/** Deterministic eviction plan returned by `planAudioFifoEviction`. */
export interface AudioFifoEvictionPlan {
  evictIds: string[];
  freedBytes: number;
}

const BYTES_PER_MB = 1024 * 1024;

function compareBlobOldestFirst(a: AudioBlobMeta, b: AudioBlobMeta): number {
  if (a.createdAt !== b.createdAt) {
    return a.createdAt - b.createdAt;
  }
  return a.id.localeCompare(b.id);
}

function safeSizeBytes(sizeBytes: number): number {
  return Number.isFinite(sizeBytes) ? Math.max(0, sizeBytes) : 0;
}

/**
 * Computes which WAV `audioBlobs` to delete in FIFO order so remaining blobs respect both
 * `maxSessions` (evicting whole oldest sessions first) and `maxMb` (evicting oldest blobs
 * until total bytes <= `maxMb * 1024 * 1024`), keeping newer sessions intact (`TC-33`).
 */
export function planAudioFifoEviction(
  items: AudioBlobMeta[],
  maxMb: number,
  maxSessions: number,
): AudioFifoEvictionPlan {
  if (items.length === 0 || !Number.isFinite(maxMb) || !Number.isFinite(maxSessions)) {
    return { evictIds: [], freedBytes: 0 };
  }

  const maxBytes = Math.max(0, maxMb) * BYTES_PER_MB;
  const normalizedMaxSessions = Math.max(0, Math.floor(maxSessions));

  const sortedItems = [...items].sort(compareBlobOldestFirst);
  const sessionEarliestAt = new Map<string, number>();
  for (const item of sortedItems) {
    const existing = sessionEarliestAt.get(item.sessionId);
    if (existing === undefined || item.createdAt < existing) {
      sessionEarliestAt.set(item.sessionId, item.createdAt);
    }
  }

  const sessionsOldestFirst = Array.from(sessionEarliestAt.entries()).sort((a, b) => {
    if (a[1] !== b[1]) {
      return a[1] - b[1];
    }
    return a[0].localeCompare(b[0]);
  });

  const evictedIdSet = new Set<string>();
  const evictIds: string[] = [];
  let freedBytes = 0;

  const evictItem = (item: AudioBlobMeta): void => {
    if (evictedIdSet.has(item.id)) {
      return;
    }
    evictedIdSet.add(item.id);
    evictIds.push(item.id);
    freedBytes += safeSizeBytes(item.sizeBytes);
  };

  // Phase 1: Evict oldest sessions completely while distinct session count exceeds maxSessions.
  const excessSessions = Math.max(0, sessionsOldestFirst.length - normalizedMaxSessions);
  if (excessSessions > 0) {
    const sessionsToEvict = new Set(
      sessionsOldestFirst.slice(0, excessSessions).map(([sessionId]) => sessionId),
    );
    for (const item of sortedItems) {
      if (sessionsToEvict.has(item.sessionId)) {
        evictItem(item);
      }
    }
  }

  // Phase 2: Evict oldest remaining blobs until total retained bytes <= maxBytes.
  let remainingBytes = sortedItems.reduce(
    (sum, item) => (evictedIdSet.has(item.id) ? sum : sum + safeSizeBytes(item.sizeBytes)),
    0,
  );

  for (const item of sortedItems) {
    if (remainingBytes <= maxBytes) {
      break;
    }
    if (evictedIdSet.has(item.id)) {
      continue;
    }
    evictItem(item);
    remainingBytes -= safeSizeBytes(item.sizeBytes);
  }

  return { evictIds, freedBytes };
}
