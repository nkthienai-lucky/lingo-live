import { useCallback, useMemo, useState } from 'react';
import type { LanguageCode } from '../../core/storage/types';
import { useAppStore } from '../../state/appStore';
import { formatUiError } from '../utils/formatUiError';

export interface PinInput {
  phrase: string;
  meaningVi: string;
  contextNote: string;
  phonetics?: string;
}

function normalize(text: string): string {
  return text
    .replace(/\{([^|{}]+)\|[^|{}]+\}/g, '$1')
    .trim()
    .toLowerCase();
}

/**
 * One implementation of "Ghim vào Sổ cụm câu" for Debrief coaching, mode summaries and
 * interpret pairs (`UX-DBF-46`). `isPinned` is true for phrases already in the phrasebook and
 * for ones pinned in this view before the store round-trips.
 */
export function usePinPhrase(language: LanguageCode) {
  const phrasebook = useAppStore((s) => s.phrasebook);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const [pinningKey, setPinningKey] = useState<string | null>(null);
  const [justPinned, setJustPinned] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  const pinnedSet = useMemo(() => {
    const set = new Set<string>(justPinned);
    for (const entry of phrasebook) {
      if (entry.deletedAt == null && entry.language === language) {
        set.add(normalize(entry.phrase));
      }
    }
    return set;
  }, [justPinned, language, phrasebook]);

  const isPinned = useCallback((phrase: string) => pinnedSet.has(normalize(phrase)), [pinnedSet]);

  const pin = useCallback(
    async (key: string, input: PinInput): Promise<boolean> => {
      const phrase = input.phrase.trim();
      if (!phrase || pinningKey === key) {
        return false;
      }
      setPinningKey(key);
      setError(null);
      try {
        await pinPhrase({
          language,
          phrase,
          meaningVi: input.meaningVi.trim() || phrase,
          contextNote: input.contextNote,
          ...(input.phonetics ? { phonetics: input.phonetics } : {}),
        });
        setJustPinned((prev) => new Set(prev).add(normalize(phrase)));
        return true;
      } catch (err) {
        setError(formatUiError(err));
        return false;
      } finally {
        setPinningKey((current) => (current === key ? null : current));
      }
    },
    [language, pinPhrase, pinningKey],
  );

  return { isPinned, pin, pinningKey, error };
}
