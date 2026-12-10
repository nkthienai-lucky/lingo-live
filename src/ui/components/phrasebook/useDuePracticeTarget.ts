import { useMemo } from 'react';
import { isPhraseDue, selectDuePhrasesForPractice } from '../../../core/scoring/MistakeBankManager';
import type { PhrasebookEntry } from '../../../core/storage/types';

/** Up to 3 phrases due for a quick coach drill: the filtered (or preferred) language first, else any. */
export function useDuePracticeTarget(
  activePhrases: PhrasebookEntry[],
  languageFilter: string,
  preferredLanguage: string,
) {
  return useMemo(() => {
    const candidateLang = languageFilter !== 'all' ? languageFilter : preferredLanguage;
    const forPreferred = selectDuePhrasesForPractice(activePhrases, candidateLang, 3);
    if (forPreferred.length > 0) {
      return { language: candidateLang, entries: forPreferred };
    }
    if (languageFilter === 'all') {
      const anyDue = activePhrases.find((entry) => isPhraseDue(entry));
      if (anyDue) {
        return {
          language: anyDue.language,
          entries: selectDuePhrasesForPractice(activePhrases, anyDue.language, 3),
        };
      }
    }
    return { language: candidateLang, entries: [] };
  }, [activePhrases, languageFilter, preferredLanguage]);
}
