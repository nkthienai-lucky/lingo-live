import { useEffect, useState } from 'react';
import type { SessionRecord } from '../../../core/storage/types';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { Badge } from '../ui/Badge';
import { loadTurnBlob } from '../debrief/playback/turnAudio';

/**
 * "Audio đã dọn" chip (`UX-DBF-40`, `BR-25`): the session recorded WAV clips but the oldest ones
 * were evicted (FIFO) to stay inside the storage budget, so it can no longer be re-graded or
 * replayed from audio. Checks one recorded clip; shows nothing while unknown or when the audio is
 * still there.
 */
/**
 * Answers already checked this session, keyed by session + turn (`UX-PERF-09`): reopening History
 * used to read a whole WAV clip per row again just to decide this badge. The cache is dropped when
 * the session list changes, since saving a session is what evicts old audio.
 */
const purgedCache = new Map<string, boolean>();
let purgedCacheSessions: unknown = null;

function cachedPurged(sessions: unknown, key: string): boolean | undefined {
  if (purgedCacheSessions !== sessions) {
    purgedCache.clear();
    purgedCacheSessions = sessions;
  }
  return purgedCache.get(key);
}

export function HistoryAudioStatus({ session }: { session: SessionRecord }) {
  const adapters = useAppStore((s) => s.adapters);
  const sessions = useAppStore((s) => s.sessions);
  const clipTurn = session.turns.find((turn) => turn.speaker === 'user' && turn.hasAudioClip);
  const cacheKey = clipTurn ? `${session.id}:${clipTurn.id}` : '';
  const [purged, setPurged] = useState(
    () => (cacheKey !== '' && cachedPurged(sessions, cacheKey)) === true,
  );

  useEffect(() => {
    let cancelled = false;
    if (!clipTurn || !adapters?.localDb) {
      setPurged(false);
      return;
    }
    const known = cachedPurged(sessions, cacheKey);
    if (known !== undefined) {
      setPurged(known);
      return;
    }
    setPurged(false);
    void loadTurnBlob(adapters.localDb, session.id, clipTurn.id).then((blob) => {
      purgedCache.set(cacheKey, blob === null);
      if (!cancelled && blob === null) {
        setPurged(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adapters, clipTurn, session.id, sessions, cacheKey]);

  if (!purged) {
    return null;
  }
  return (
    <Badge tone="neutral" data-testid="history-audio-purged" title={t('debriefTrust.audioPurged')}>
      {t('uxProgress.history.audioPurged')}
    </Badge>
  );
}
