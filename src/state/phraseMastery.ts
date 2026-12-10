import type { PhraseMastery, PhrasebookEntry } from '../core/storage/types';
import { requestAutoGoogleSync, useAppStore } from './appStore';

/**
 * Status shown for a phrase (`UX-BM-13`): the learner's explicit choice, otherwise "practicing"
 * once it has been drilled and "new" before that. Browsing or revealing a phrase never changes it.
 */
export function getPhraseMastery(
  entry: Pick<PhrasebookEntry, 'mastery' | 'practiceCount'>,
): PhraseMastery {
  return entry.mastery ?? ((entry.practiceCount ?? 0) > 0 ? 'practicing' : 'new');
}

/** Persists the learner's explicit choice of phrase status. */
export async function setPhraseMastery(id: string, mastery: PhraseMastery): Promise<boolean> {
  const { adapters, phrasebook } = useAppStore.getState();
  const target = phrasebook.find((entry) => entry.id === id);
  if (!adapters || !target) {
    return false;
  }
  const next: PhrasebookEntry = { ...target, mastery, updatedAt: Date.now() };
  await adapters.localDb.savePhrase(next);
  useAppStore.setState((state) => ({
    phrasebook: state.phrasebook.map((entry) => (entry.id === id ? next : entry)),
  }));
  requestAutoGoogleSync();
  return true;
}
