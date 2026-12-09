import { useEffect, useState } from 'react';
import type { LocalDbAdapter } from '../../../../core/storage/ports';
import { useAppStore } from '../../../../state/appStore';

/** Loads a turn WAV from IndexedDB (`<sessionId>:<turnId>` first, then the bare turn id). */
export async function loadTurnBlob(
  db: Pick<LocalDbAdapter, 'getAudioBlob'> | undefined,
  sessionId: string,
  turnId: string,
): Promise<Blob | null> {
  if (!db) {
    return null;
  }
  try {
    const primary = await db.getAudioBlob(`${sessionId}:${turnId}`);
    const record = primary ?? (await db.getAudioBlob(turnId));
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

/** Blob of a turn clip: the in-session copy when present, otherwise lazily read from local DB. */
export function useTurnBlob(
  sessionId: string,
  turnId: string,
  hasAudioClip: boolean,
  storeBlob: Blob | null,
): Blob | null {
  const adapters = useAppStore((s) => s.adapters);
  const [lazyBlob, setLazyBlob] = useState<Blob | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLazyBlob(null);
    if (storeBlob || !hasAudioClip || !adapters) {
      return;
    }
    void loadTurnBlob(adapters.localDb, sessionId, turnId).then((blob) => {
      if (!cancelled) {
        setLazyBlob(blob);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adapters, hasAudioClip, sessionId, storeBlob, turnId]);
  return storeBlob ?? lazyBlob;
}
