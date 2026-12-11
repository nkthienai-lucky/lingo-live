import type { MistakeEntry } from '../core/storage/types';
import { requestAutoGoogleSync, useAppStore } from './appStore';

/** How long the "Hoàn tác" window stays open after reporting "not a mistake" (`UX-DBF-29`). */
export const DISMISS_UNDO_MS = 5_000;

async function writeDismissal(id: string, dismissedAt: number | null): Promise<boolean> {
  const { adapters, mistakes } = useAppStore.getState();
  const target = mistakes.find((entry) => entry.id === id);
  if (!adapters || !target) {
    return false;
  }
  const now = Date.now();
  const next: MistakeEntry = { ...target, updatedAt: now };
  if (dismissedAt === null) {
    delete next.dismissedAt;
  } else {
    next.dismissedAt = dismissedAt;
  }
  await adapters.localDb.upsertMistakes([next]);
  useAppStore.setState((state) => ({
    mistakes: state.mistakes.map((entry) => (entry.id === id ? next : entry)),
  }));
  requestAutoGoogleSync();
  return true;
}

/**
 * "Không phải lỗi (báo sai)": hides the entry and removes it from due lists and Live prompt
 * injection (`BR-18`). Kept in the database (not deleted) so Undo and sync stay lossless.
 */
export function dismissMistake(id: string): Promise<boolean> {
  return writeDismissal(id, Date.now());
}

/** Undo of {@link dismissMistake}. */
export function restoreDismissedMistake(id: string): Promise<boolean> {
  return writeDismissal(id, null);
}
