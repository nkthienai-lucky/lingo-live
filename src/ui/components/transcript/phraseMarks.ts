import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import type { PhraseMastery, PhrasebookEntry } from '../../../core/storage/types';
import { getPhraseMastery } from '../../../state/phraseMastery';

export interface PhraseMark {
  id: string;
  phrase: string;
  mastery: PhraseMastery;
}

function normalize(text: string): string {
  return stripJaRubyAnnotations(text).trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Target Phrasebook entries the learner actually said in this turn, with their status (`UX-BM-13`).
 * Same normalisation as the post-session phrase detection, so the live mark and the Debrief agree.
 */
export function findPhraseMarks(
  turnText: string,
  targets: ReadonlyArray<PhrasebookEntry>,
): PhraseMark[] {
  if (targets.length === 0) {
    return [];
  }
  const haystack = normalize(turnText);
  if (!haystack) {
    return [];
  }
  const marks: PhraseMark[] = [];
  for (const entry of targets) {
    const needle = normalize(entry.phrase);
    if (needle && haystack.includes(needle)) {
      marks.push({ id: entry.id, phrase: entry.phrase, mastery: getPhraseMastery(entry) });
    }
  }
  return marks;
}

/** Tone classes per status: new = neutral, practicing = amber, usable = green (never colour alone: the label is shown). */
export const PHRASE_MARK_TONE: Record<PhraseMastery, string> = {
  new: 'border-[var(--border-control)] bg-[var(--bg-surface)] text-[var(--text-secondary)]',
  practicing:
    'border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]',
  usable:
    'border-[var(--state-success)]/50 bg-[var(--tint-success-bg)] text-[var(--state-success)]',
};
