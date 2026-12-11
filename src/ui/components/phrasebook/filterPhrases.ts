import type { PhraseMastery, PhrasebookEntry } from '../../../core/storage/types';
import { getPhraseMastery } from '../../../state/phraseMastery';

export type MasteryFilter = 'all' | PhraseMastery;

/** Language, text and status filter of the Phrasebook list (`UX-BM-13`). */
export function filterPhrases(
  entries: PhrasebookEntry[],
  filters: { language: string; query: string; mastery: MasteryFilter },
): PhrasebookEntry[] {
  const query = filters.query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filters.language !== 'all' && entry.language !== filters.language) {
      return false;
    }
    if (filters.mastery !== 'all' && getPhraseMastery(entry) !== filters.mastery) {
      return false;
    }
    if (!query) {
      return true;
    }
    return (
      entry.phrase.toLowerCase().includes(query) ||
      entry.meaningVi.toLowerCase().includes(query) ||
      (entry.phonetics?.toLowerCase().includes(query) ?? false)
    );
  });
}
