import { describe, expect, it } from 'vitest';
import {
  buildEvaluatorRequest,
  EVALUATOR_RESPONSE_SCHEMA,
} from '../../src/core/gemini/PromptBuilder';
import { EvaluationResultSchema } from '../../src/core/storage/schemas';

const base = {
  overallBand: 'B1',
  cefrEquivalent: 'B1',
  dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 6, maxScore: 10 }],
  audioPronunciationNotesVi: 'Ổn.',
  upgradeLadder: [
    {
      userSaid: 'I go yesterday',
      naturalTargetBand: 'I went yesterday',
      plusOneBand: 'I headed there yesterday',
      whyBetterVi: 'Quá khứ.',
    },
  ],
  extractedMistakes: [
    {
      category: 'grammar_tense',
      patternSummary: 'Quá khứ đơn',
      userUtterance: 'I go yesterday',
      correctedUtterance: 'I went yesterday',
      explanationVi: 'Dùng went.',
    },
  ],
  resolvedMistakeIds: [],
};

type Props = Record<
  string,
  { items?: { properties?: Record<string, unknown>; required?: string[] } }
>;

describe('Evaluator turnIndex contract (UX-DBF-19, SPEC-API-01 delta)', () => {
  it('parses old records without turnIndex and leaves it undefined', () => {
    const parsed = EvaluationResultSchema.parse(base);
    expect(parsed.extractedMistakes[0]!.turnIndex).toBeUndefined();
    expect(parsed.upgradeLadder[0]!.turnIndex).toBeUndefined();
  });

  it('keeps a valid 1-based turnIndex on mistakes and upgrades', () => {
    const parsed = EvaluationResultSchema.parse({
      ...base,
      upgradeLadder: [{ ...base.upgradeLadder[0], turnIndex: 5 }],
      extractedMistakes: [{ ...base.extractedMistakes[0], turnIndex: 3 }],
    });
    expect(parsed.extractedMistakes[0]!.turnIndex).toBe(3);
    expect(parsed.upgradeLadder[0]!.turnIndex).toBe(5);
  });

  it.each([0, -2, 1.5, 'abc', null])(
    'drops a malformed turnIndex (%s) instead of rejecting the whole evaluation',
    (bad) => {
      const parsed = EvaluationResultSchema.parse({
        ...base,
        extractedMistakes: [{ ...base.extractedMistakes[0], turnIndex: bad }],
      });
      expect(parsed.extractedMistakes[0]!.turnIndex).toBeUndefined();
      expect(parsed.extractedMistakes[0]!.patternSummary).toBe('Quá khứ đơn');
    },
  );

  it('declares turnIndex as an optional INTEGER in the responseSchema (not in required)', () => {
    const props = EVALUATOR_RESPONSE_SCHEMA.properties as Props;
    for (const field of ['extractedMistakes', 'upgradeLadder'] as const) {
      const items = props[field]!.items!;
      expect(items.properties!.turnIndex).toEqual({ type: 'INTEGER' });
      expect(items.required).not.toContain('turnIndex');
    }
  });

  it('asks the Evaluator to number USER lines and to omit the index when unsure', () => {
    const { promptText } = buildEvaluatorRequest({
      language: 'en',
      track: 'everyday',
      targetBand: 'B1',
      mode: 'roleplay',
      turns: [],
    });
    const text = promptText;
    expect(text).toContain('turnIndex');
    expect(text).toContain('omit turnIndex');
  });
});
