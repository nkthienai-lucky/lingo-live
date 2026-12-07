import { describe, it, expect } from 'vitest';
import {
  EVALUATOR_RESPONSE_SCHEMA,
  buildDrill432InterRoundTipPrompt,
  buildEvaluatorRequest,
  compileLiveSystemInstruction,
} from '../../../src/core/gemini/PromptBuilder';
import type { MistakeEntry, ScenarioPack, TurnRecord } from '../../../src/core/storage/types';

function makeScenario(overrides: Partial<ScenarioPack> = {}): ScenarioPack {
  return {
    id: 'en-workplace-standup',
    language: 'en',
    track: 'workplace',
    minBand: 'B1',
    maxBand: 'C1',
    titleVi: 'Báo cáo Daily Standup',
    aiPersona: 'Engineering Lead facilitating a concise morning standup',
    openingPrompt: 'Morning! What did you ship yesterday and any blockers today?',
    objectiveChecklist: [
      'Summarize yesterday progress clearly',
      'Explain today plan and any blockers',
    ],
    warmupPhrases: [],
    templates: [],
    staticHints: ['Use past tense for completed tasks.'],
    ...overrides,
  };
}

function makeMistake(id: string, occurrences: number, patternSummary: string): MistakeEntry {
  return {
    id,
    language: 'en',
    category: 'grammar_tense',
    patternSummary,
    userUtterance: 'sample',
    correctedUtterance: 'corrected',
    explanationVi: 'giải thích',
    occurrences,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
  };
}

describe('PromptBuilder', () => {
  describe('compileLiveSystemInstruction', () => {
    it('injects strictly top 2 highest-occurrence open mistakes (TC-21, BR-18)', () => {
      const mistakes: MistakeEntry[] = [
        makeMistake('m1', 2, 'missing plural -s'),
        makeMistake('m2', 8, 'past tense -ed endings'),
        makeMistake('m3', 4, 'preposition in/on/at'),
        makeMistake('m4', 6, 'polite deadline excuses'),
        { ...makeMistake('m5', 99, 'resolved high occ'), status: 'resolved', resolvedCount: 3 },
        { ...makeMistake('m6', 50, 'zh tone 3'), language: 'zh' },
      ];

      const instruction = compileLiveSystemInstruction({
        language: 'en',
        track: 'workplace',
        targetBand: 'B2',
        mode: 'roleplay',
        scenario: makeScenario(),
        injectedMistakes: mistakes,
      });

      expect(instruction).toContain('past tense -ed endings');
      expect(instruction).toContain('polite deadline excuses');
      expect(instruction).not.toContain('missing plural -s');
      expect(instruction).not.toContain('preposition in/on/at');
      expect(instruction).not.toContain('resolved high occ');
      expect(instruction).not.toContain('zh tone 3');
      expect(instruction).toContain('Engineering Lead');
      expect(instruction).toContain('B2');
    });

    it('enforces Coach behavior: max 1-2 core corrections, read corrected sentence, invite repeat (TC-38, BR-32)', () => {
      const instruction = compileLiveSystemInstruction({
        language: 'en',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'coach',
        scenario: makeScenario({ track: 'everyday' }),
      });

      expect(instruction).toMatch(/1[–-]2/);
      expect(instruction).toMatch(/corrected sentence|model/i);
      expect(instruction).toMatch(/repeat|retry/i);
    });

    it('enforces Exam Sim strict examiner rules without praise, hints, or corrections (BR-05)', () => {
      const instruction = compileLiveSystemInstruction({
        language: 'en',
        track: 'exam',
        targetBand: 'IELTS 6.5',
        mode: 'exam_sim',
        examPack: {
          id: 'ielts-sample',
          examType: 'ielts_speaking',
          language: 'en',
          titleVi: 'IELTS Speaking Full Test',
          questions: [
            {
              qNum: 1,
              partId: 'part_1',
              prepSeconds: 0,
              speakSeconds: 30,
              hasScratchpad: false,
              promptText: 'Tell me about your hometown.',
            },
          ],
        },
        injectedMistakes: [makeMistake('m1', 5, 'past tense -ed endings')],
      });

      expect(instruction).toMatch(/examiner/i);
      expect(instruction).toMatch(/no praise|do not praise/i);
      expect(instruction).toMatch(/no hints|no corrections|do not correct/i);
      // Exam Sim must not inject practice steering
      expect(instruction).not.toContain('past tense -ed endings');
    });

    it('enforces Beginner A0 Anti-Accent-Bleed forbidding Vietnamese on AI audio stream (BR-08, TC-30)', () => {
      const instruction = compileLiveSystemInstruction({
        language: 'zh',
        track: 'beginner',
        targetBand: 'A0',
        mode: 'roleplay',
      });

      expect(instruction).toMatch(/3[–-]5\s*word/i);
      expect(instruction).toMatch(/PURE/i);
      expect(instruction).toMatch(
        /NEVER speak Vietnamese|prohibit.*Vietnamese|do not.*Vietnamese/i,
      );
    });

    it('enforces Shadowing verbatim reading and C1 idiom calibration (BR-28)', () => {
      const shadowingInstruction = compileLiveSystemInstruction({
        language: 'en',
        track: 'everyday',
        targetBand: 'C1',
        mode: 'shadowing',
        injectedMistakes: [makeMistake('m1', 5, 'past tense -ed endings')],
      });

      expect(shadowingInstruction).toMatch(/verbatim/i);
      expect(shadowingInstruction).toMatch(/idioms|collocations/i);
      expect(shadowingInstruction).not.toContain('past tense -ed endings');

      const interpretInstruction = compileLiveSystemInstruction({
        language: 'ko',
        track: 'workplace',
        targetBand: 'B2',
        mode: 'interpret',
      });
      expect(interpretInstruction).toMatch(/interpreter/i);
    });

    it('instructs {kanji|kana} ruby notation for ja written notes while keeping live audio pure Japanese', () => {
      const jaInstruction = compileLiveSystemInstruction({
        language: 'ja',
        track: 'workplace',
        targetBand: 'N3',
        mode: 'roleplay',
      });

      expect(jaInstruction).toContain('{kanji|kana}');
      expect(jaInstruction).toContain('Japanese');
      expect(jaInstruction).toContain('PURE Japanese');
    });

    it('calibrates JA and KO band anchors for foundational, upper-intermediate, and advanced bands', () => {
      for (const band of ['N5', 'TOPIK 1']) {
        const res = compileLiveSystemInstruction({
          language: band === 'N5' ? 'ja' : 'ko',
          track: 'everyday',
          targetBand: band,
          mode: 'roleplay',
        });
        expect(res).toContain('short, simple sentences');
      }

      for (const band of ['N2', 'J2', 'TOPIK 4', 'TOPIK 5']) {
        const res = compileLiveSystemInstruction({
          language: band.startsWith('TOPIK') ? 'ko' : 'ja',
          track: 'workplace',
          targetBand: band,
          mode: 'roleplay',
        });
        expect(res).toContain('varied sentence structures');
      }

      for (const band of ['N1', 'J1+', 'TOPIK 6']) {
        const res = compileLiveSystemInstruction({
          language: band.startsWith('TOPIK') ? 'ko' : 'ja',
          track: 'exam',
          targetBand: band,
          mode: 'exam_sim',
        });
        expect(res).toMatch(/idioms, collocations/i);
      }
    });
  });

  describe('EVALUATOR_RESPONSE_SCHEMA & buildEvaluatorRequest', () => {
    it('defines strict DOC-05 schema including contextualFillerCount (SPEC-SCORE-01 §2.3)', () => {
      const props = EVALUATOR_RESPONSE_SCHEMA.properties as Record<string, unknown>;
      expect(props).toHaveProperty('overallBand');
      expect(props).toHaveProperty('cefrEquivalent');
      expect(props).toHaveProperty('scaledNumericScore');
      expect(props).toHaveProperty('dimensions');
      expect(props).toHaveProperty('audioPronunciationNotesVi');
      expect(props).toHaveProperty('contextualFillerCount');
      expect((props.contextualFillerCount as { type: string }).type).toBe('INTEGER');
      expect(props).toHaveProperty('upgradeLadder');
      expect(props).toHaveProperty('extractedMistakes');
      expect(props).toHaveProperty('resolvedMistakeIds');
      expect(EVALUATOR_RESPONSE_SCHEMA.required).toEqual([
        'overallBand',
        'cefrEquivalent',
        'dimensions',
        'audioPronunciationNotesVi',
        'upgradeLadder',
        'extractedMistakes',
        'resolvedMistakeIds',
      ]);
    });

    it('builds evaluator prompt with rubric, contextual filler guidance, injectedMistakeIds, and ja {kanji|kana} rule (BR-11)', () => {
      const turns: TurnRecord[] = [
        {
          id: 't1',
          speaker: 'ai',
          text: '会議の時間について確認してもいいですか。',
          durationSec: 3,
          hasAudioClip: false,
          timestampMs: 1_000,
        },
        {
          id: 't2',
          speaker: 'user',
          text: 'あの、明日の会議は十時です。',
          durationSec: 4,
          hasAudioClip: true,
          timestampMs: 5_000,
        },
      ];

      const req = buildEvaluatorRequest({
        language: 'ja',
        track: 'exam',
        targetBand: 'J3',
        mode: 'exam_sim',
        examType: 'bjt',
        turns,
        clips: [{ turnId: 't2', wavBase64: 'UklGRg==', wasTrimmed: false }],
        injectedMistakeIds: ['m-ja-1'],
        injectedMistakes: [
          {
            id: 'm-ja-1',
            category: 'honorifics',
            patternSummary: 'Use Keigo instead of plain form',
          },
        ],
      });

      expect(req.responseSchema).toBe(EVALUATOR_RESPONSE_SCHEMA);
      expect(req.clips).toHaveLength(1);
      expect(req.promptText).toContain('contextualFillerCount');
      expect(req.promptText).toContain('{kanji|kana}');
      expect(req.promptText).toContain('audioPronunciationNotesVi');
      expect(req.promptText).toContain('upgradeLadder');
      expect(req.promptText).toContain('extractedMistakes');
      expect(req.promptText).toContain('m-ja-1');
      expect(req.promptText).toContain('bjt');
      expect(req.promptText).toContain('明日の会議は十時です');
    });

    it('builds text-fallback track rubric prompt without {kanji|kana} rule for non-ja sessions', () => {
      const req = buildEvaluatorRequest({
        language: 'en',
        track: 'everyday',
        targetBand: 'A2',
        mode: 'roleplay',
        topicTitle: 'Ordering Coffee',
        turns: [],
        textOnlyFallback: true,
      });

      expect(req.clips).toEqual([]);
      expect(req.promptText).toContain('text_fallback');
      expect(req.promptText).toContain('Ordering Coffee');
      expect(req.promptText).not.toContain('{kanji|kana}');
      expect(req.promptText).toContain('resolvedMistakeIds as []');
    });

    it('merges partial injectedMistakes with remaining injectedMistakeIds without dropping IDs', () => {
      const req = buildEvaluatorRequest({
        language: 'en',
        track: 'workplace',
        targetBand: 'B2',
        mode: 'roleplay',
        turns: [],
        injectedMistakeIds: ['m-1', 'm-2'],
        injectedMistakes: [
          {
            id: 'm-1',
            category: 'grammar_tense',
            patternSummary: 'Use past simple for finished tasks',
          },
        ],
      });

      expect(req.promptText).toContain('- m-1 [grammar_tense]: Use past simple for finished tasks');
      expect(req.promptText).toContain('- m-2');
    });

    it('uses custom languageLabel and bcp47 metadata in Live and Evaluator prompts for custom profiles', () => {
      const liveInstruction = compileLiveSystemInstruction({
        language: 'fr',
        languageLabel: 'Tiếng Pháp',
        bcp47: 'fr-FR',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'roleplay',
      });
      expect(liveInstruction).toContain('Tiếng Pháp (fr / fr-FR)');

      const evalReq = buildEvaluatorRequest({
        language: 'fr',
        languageLabel: 'Tiếng Pháp',
        bcp47: 'fr-FR',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'roleplay',
        turns: [],
      });
      expect(evalReq.promptText).toContain('Tiếng Pháp (fr / fr-FR)');
    });

    it('omits Japanese ruby brace rule in shadowing mode and enforces single-pipe rule in evaluator prompt', () => {
      const shadowingJa = compileLiveSystemInstruction({
        language: 'ja',
        track: 'everyday',
        targetBand: 'N4',
        mode: 'shadowing',
      });
      expect(shadowingJa).not.toContain('Japanese Ruby Notation Rule');
      expect(shadowingJa).toMatch(/XML tags/i);

      const bjtEval = buildEvaluatorRequest({
        language: 'ja',
        track: 'exam',
        targetBand: 'J2',
        mode: 'exam_sim',
        examType: 'bjt',
        turns: [],
      });
      expect(bjtEval.promptText).toContain('EXACTLY one "|"');
      expect(bjtEval.promptText).toContain('{変更|へんこう}');
    });

    it('builds Daily Voice Diary silent monologue + rewrite schema, Debate opposing stance, and 4-3-2 tip prompts', () => {
      const diaryLive = compileLiveSystemInstruction({
        language: 'en',
        track: 'everyday',
        targetBand: 'B2',
        mode: 'diary',
      });
      expect(diaryLive).toContain('Listen SILENTLY');
      expect(diaryLive).toContain('120 seconds');

      const props = EVALUATOR_RESPONSE_SCHEMA.properties as Record<string, unknown>;
      expect(props).toHaveProperty('diaryNaturalRewrite');
      expect(props).toHaveProperty('diaryPlusOneRewrite');

      const diaryEval = buildEvaluatorRequest({
        language: 'en',
        track: 'everyday',
        targetBand: 'B2',
        mode: 'diary',
        turns: [],
      });
      expect(diaryEval.promptText).toContain('diaryNaturalRewrite');
      expect(diaryEval.promptText).toContain('diaryPlusOneRewrite');

      const debateLive = compileLiveSystemInstruction({
        language: 'en',
        track: 'workplace',
        targetBand: 'C1',
        mode: 'debate',
        debateConfig: {
          motion: 'AI code assistants raise junior developer standards',
          userStance: 'pro',
        },
      });
      expect(debateLive).toContain('AI code assistants raise junior developer standards');
      expect(debateLive).toContain('Learner stance: PRO');
      expect(debateLive).toContain('AI stance (MANDATORY OPPOSING): CON');

      const tipPrompt = buildDrill432InterRoundTipPrompt({
        language: 'en',
        roundIndex: 1,
        transcript: 'Today I want to talk about my daily routine in the office.',
        speedMetric: 92,
        speedUnit: 'wpm',
      });
      expect(tipPrompt.promptText).toContain('Round 1');
      expect(tipPrompt.promptText).toContain('120s');
      expect(tipPrompt.promptText).toContain('92 wpm');
      expect(tipPrompt.responseSchema).toMatchObject({ required: ['tips'] });
    });
  });
});
