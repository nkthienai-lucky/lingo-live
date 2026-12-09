import type { ExtractedMistake, MistakeCategory } from '../../../core/storage/types';

const BY_TOKEN: ReadonlyArray<{ test: RegExp; categories: ReadonlyArray<MistakeCategory> }> = [
  { test: /^(fc|fluency|task|completion)$/, categories: ['fluency_filler'] },
  {
    test: /^(pr|pronunciation|batchim|intonation|tone)$/,
    categories: ['ending_sound', 'tone', 'pitch_mora'],
  },
  { test: /^(gra|grammar|particles?)$/, categories: ['grammar_tense', 'particle'] },
  { test: /^(lr|vocab|lexical|word)$/, categories: ['word_choice'] },
  {
    test: /^(honorifics|keigo|register|appropriateness)$/,
    categories: ['honorifics', 'particle'],
  },
];

/**
 * Mistake categories that bear on one rubric criterion (`UX-DBF-05/08`), from its `key`
 * (`FC`, `grammar_particles`, `keigo_accuracy`, ...). The Evaluator does not cite evidence per
 * criterion, so the Debrief shows the learner's own quoted mistakes of the matching categories.
 */
export function categoriesForDimension(key: string): MistakeCategory[] {
  const found = new Set<MistakeCategory>();
  for (const token of key.toLowerCase().split(/[^a-z]+/)) {
    for (const rule of BY_TOKEN) {
      if (rule.test.test(token)) {
        rule.categories.forEach((category) => found.add(category));
      }
    }
  }
  return [...found];
}

/** Up to `limit` extracted mistakes (with a quote) relevant to the criterion, in transcript order. */
export function evidenceForDimension(
  key: string,
  mistakes: ReadonlyArray<ExtractedMistake>,
  limit = 2,
): ExtractedMistake[] {
  const categories = new Set(categoriesForDimension(key));
  if (categories.size === 0) {
    return [];
  }
  return mistakes
    .filter((mistake) => categories.has(mistake.category) && mistake.userUtterance.trim() !== '')
    .slice(0, limit);
}
