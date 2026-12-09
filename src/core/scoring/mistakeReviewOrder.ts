import { isMistakeDue } from './MistakeBankManager';
import type { MistakeEntry } from '../storage/types';

/**
 * Default review order for the Mistake Bank list (`UX-DBF-24`): due first, then open by
 * `occurrences` (most frequent first), then resolved; ties break on the most recent `lastSeenAt`.
 */
export function compareMistakesForReview(
  a: MistakeEntry,
  b: MistakeEntry,
  now = Date.now(),
): number {
  const rank = (entry: MistakeEntry): number =>
    isMistakeDue(entry, now) ? 0 : entry.status === 'open' ? 1 : 2;
  const rankDiff = rank(a) - rank(b);
  if (rankDiff !== 0) {
    return rankDiff;
  }
  if (rank(a) === 0 && (a.dueAt ?? 0) !== (b.dueAt ?? 0)) {
    return (a.dueAt ?? 0) - (b.dueAt ?? 0);
  }
  if (b.occurrences !== a.occurrences) {
    return b.occurrences - a.occurrences;
  }
  return b.lastSeenAt - a.lastSeenAt;
}
