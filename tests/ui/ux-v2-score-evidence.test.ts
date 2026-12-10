import { describe, expect, it } from 'vitest';
import type { ExtractedMistake } from '../../src/core/storage/types';
import {
  categoriesForDimension,
  evidenceForDimension,
} from '../../src/ui/components/debrief/scoreEvidence';

describe('scoreEvidence', () => {
  it.each([
    ['FC', ['fluency_filler']],
    ['GRA', ['grammar_tense', 'particle']],
    ['grammar_particles', ['grammar_tense', 'particle']],
    ['grammar_vocab', ['grammar_tense', 'particle', 'word_choice']],
    ['pronunciation_batchim', ['ending_sound', 'tone', 'pitch_mora']],
    ['keigo_accuracy', ['honorifics', 'particle']],
    ['mystery', []],
  ])('%s maps to %j', (key, expected) => {
    expect(categoriesForDimension(key).sort()).toEqual([...expected].sort());
  });

  it('keeps at most two non-empty quotes of the matching categories in order', () => {
    const mk = (category: ExtractedMistake['category'], said: string): ExtractedMistake => ({
      category,
      patternSummary: 'p',
      userUtterance: said,
      correctedUtterance: 'c',
      explanationVi: 'e',
    });
    const result = evidenceForDimension('GRA', [
      mk('word_choice', 'skip me'),
      mk('particle', 'first'),
      mk('grammar_tense', '  '),
      mk('grammar_tense', 'second'),
      mk('grammar_tense', 'third'),
    ]);
    expect(result.map((m) => m.userUtterance)).toEqual(['first', 'second']);
  });
});
