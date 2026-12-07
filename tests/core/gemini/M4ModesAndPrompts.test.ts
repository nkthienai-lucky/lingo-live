import { describe, expect, it } from 'vitest';
import { createModeStrategy } from '../../../src/core/gemini/ModeStrategy';
import {
  EVALUATOR_RESPONSE_SCHEMA,
  buildEvaluatorRequest,
  compileLiveSystemInstruction,
} from '../../../src/core/gemini/PromptBuilder';
import {
  MAX_AUDIO_BASE64_BYTES,
  selectAndTrimEvaluatorClips,
  type TurnAudioInput,
} from '../../../src/core/gemini/RestClient';
import {
  applyResolvedMistakes,
  findMistakeByExtractedPattern,
  makeMistakeKey,
} from '../../../src/core/scoring/MistakeBankManager';
import type { MistakeEntry, ScenarioPack, TurnRecord } from '../../../src/core/storage/types';

function makePcm(sampleCount: number, seed = 1): Int16Array {
  const pcm = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    pcm[i] = ((i * 19 + seed) % 50000) - 25000;
  }
  return pcm;
}

function makeMistake(overrides: Partial<MistakeEntry> & { id: string }): MistakeEntry {
  return {
    language: 'en',
    category: 'grammar_tense',
    patternSummary: 'Past tense -ed endings',
    userUtterance: 'Yesterday I go home',
    correctedUtterance: 'Yesterday I went home',
    explanationVi: 'Dùng quá khứ đơn cho sự việc đã xảy ra.',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeScenario(overrides: Partial<ScenarioPack> = {}): ScenarioPack {
  return {
    id: 'en-a1-001',
    language: 'en',
    track: 'everyday',
    minBand: 'A1',
    maxBand: 'A1',
    titleVi: 'Đặt cà phê buổi sáng',
    aiPersona: 'Friendly cafe barista',
    openingPrompt: 'Hi, what can I get for you today?',
    objectiveChecklist: ['Order a drink', 'Specify size', 'Confirm total'],
    warmupPhrases: [],
    templates: [],
    staticHints: ['Start with Could I get...'],
    ...overrides,
  };
}

describe('M4 ModeStrategy, PromptBuilder, RestClient 8-clip cap & MistakeBankManager', () => {
  describe('ModeStrategy for reflex, pronunciation, retell', () => {
    it('configures reflex with auto-VAD enabled and pronunciation/retell with disableAutoVad: true', () => {
      const reflex = createModeStrategy('reflex');
      expect(reflex.disableAutoVadDefault).toBe(false);
      expect(reflex.allowClientContent).toBe(true);
      expect(reflex.tpmLimit).toBe(65_000);
      expect(reflex.buildSetupPatch()).toEqual({
        tpmLimit: 65_000,
        allowClientContent: true,
        disableAutoVad: false,
      });

      for (const mode of ['pronunciation', 'retell'] as const) {
        const strategy = createModeStrategy(mode);
        expect(strategy.disableAutoVadDefault).toBe(true);
        expect(strategy.allowClientContent).toBe(true);
        expect(strategy.tpmLimit).toBe(65_000);
        expect(strategy.buildSetupPatch()).toEqual({
          tpmLimit: 65_000,
          allowClientContent: true,
          disableAutoVad: true,
        });
      }
    });
  });

  describe('PromptBuilder M4 partner controls, Retry Drill bypass & evaluator schema', () => {
    it('injects correctionIntensity, aiPaceStyle, and personaMood in speaking modes while skipping them in exam_sim', () => {
      const prompt = compileLiveSystemInstruction({
        language: 'en',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'reflex',
        scenario: makeScenario(),
        correctionIntensity: 'strict',
        aiPaceStyle: 'fast_challenging',
        personaMood: 'skeptical',
      });

      expect(prompt).toContain('Mode Reflex');
      expect(prompt).toContain('Correction Intensity (strict)');
      expect(prompt).toContain('Speaking Pace (fast_challenging)');
      expect(prompt).toContain('Partner Mood (skeptical)');

      const examPrompt = compileLiveSystemInstruction({
        language: 'en',
        track: 'exam',
        targetBand: 'IELTS 6.5',
        mode: 'exam_sim',
        correctionIntensity: 'gentle',
        aiPaceStyle: 'slow_clear',
        personaMood: 'friendly',
      });

      expect(examPrompt).not.toContain('Correction Intensity (gentle)');
      expect(examPrompt).not.toContain('Partner Mood (friendly)');
    });

    it('[CRIT-4] bypasses top-2 truncation when targetMistakeIds is passed for Retry Drill (up to 5 open mistakes)', () => {
      const mistakes: MistakeEntry[] = [
        makeMistake({ id: 'm-high-1', occurrences: 50, patternSummary: 'High non-targeted 1' }),
        makeMistake({ id: 'm-high-2', occurrences: 40, patternSummary: 'High non-targeted 2' }),
        makeMistake({
          id: 'm-target-1',
          occurrences: 1,
          patternSummary: 'Target ending /t/',
          correctedUtterance: 'I worked late',
        }),
        makeMistake({
          id: 'm-target-2',
          occurrences: 2,
          patternSummary: 'Target article the',
          correctedUtterance: 'At the office',
        }),
        makeMistake({
          id: 'm-target-3',
          occurrences: 1,
          patternSummary: 'Target preposition on',
          correctedUtterance: 'On Monday morning',
        }),
        makeMistake({
          id: 'm-target-4',
          occurrences: 1,
          patternSummary: 'Target third person -s',
          correctedUtterance: 'She prefers tea',
        }),
        makeMistake({
          id: 'm-resolved',
          occurrences: 10,
          status: 'resolved',
          resolvedCount: 3,
          patternSummary: 'Already resolved',
        }),
      ];

      const instruction = compileLiveSystemInstruction({
        language: 'en',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'pronunciation',
        injectedMistakes: mistakes,
        targetMistakeIds: ['m-target-1', 'm-target-2', 'm-target-3', 'm-target-4', 'm-resolved'],
        targetSentences: ['I worked late at the office.', 'She prefers tea on Monday morning.'],
      });

      expect(instruction).toContain('Target ending /t/');
      expect(instruction).toContain('Target article the');
      expect(instruction).toContain('Target preposition on');
      expect(instruction).toContain('Target third person -s');
      expect(instruction).toContain('I worked late at the office.');
      expect(instruction).not.toContain('High non-targeted 1');
      expect(instruction).not.toContain('High non-targeted 2');
      expect(instruction).not.toContain('Already resolved');
    });

    it('keeps pronunciationSentenceResults and retellKeyPointsCovered optional in EVALUATOR_RESPONSE_SCHEMA', () => {
      const props = EVALUATOR_RESPONSE_SCHEMA.properties as Record<string, unknown>;
      expect(props).toHaveProperty('pronunciationSentenceResults');
      expect(props).toHaveProperty('retellKeyPointsCovered');
      expect(EVALUATOR_RESPONSE_SCHEMA.required).toEqual([
        'overallBand',
        'cefrEquivalent',
        'dimensions',
        'audioPronunciationNotesVi',
        'upgradeLadder',
        'extractedMistakes',
        'resolvedMistakeIds',
      ]);
      expect(EVALUATOR_RESPONSE_SCHEMA.required).not.toContain('pronunciationSentenceResults');
      expect(EVALUATOR_RESPONSE_SCHEMA.required).not.toContain('retellKeyPointsCovered');
    });

    it('includes pronunciationTargetSentences, targetPromptText annotations, and retellKeyPoints in evaluator prompt', () => {
      const turns: TurnRecord[] = [
        {
          id: 'u1',
          speaker: 'user',
          text: 'Could I get an iced latte?',
          targetPromptText: 'Could I get an iced latte?',
          durationSec: 2.5,
          hasAudioClip: true,
          timestampMs: 1_000,
        },
      ];

      const pronReq = buildEvaluatorRequest({
        language: 'en',
        track: 'everyday',
        targetBand: 'A2',
        mode: 'pronunciation',
        turns,
        pronunciationTargetSentences: ['Could I get an iced latte?', 'Make it a large please.'],
      });
      expect(pronReq.promptText).toContain('pronunciationSentenceResults');
      expect(pronReq.promptText).toContain('Make it a large please.');
      expect(pronReq.promptText).toContain('[target: "Could I get an iced latte?"]');

      const retellReq = buildEvaluatorRequest({
        language: 'en',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'retell',
        turns,
        retellKeyPoints: ['Minh dậy muộn 10 phút', 'Anh ấy đi xe buýt thay tàu'],
      });
      expect(retellReq.promptText).toContain('retellKeyPointsCovered');
      expect(retellReq.promptText).toContain('Minh dậy muộn 10 phút');
    });
  });

  describe('[HIGH-3] RestClient 8-clip pronunciation cap & latest-per-sentence selection', () => {
    it('keeps up to 8 latest clips per sentence partId while strictly capping total Base64 <= 5_500_000 bytes', () => {
      const turns: TurnAudioInput[] = [
        // Sentence 0 attempted twice: earlier attempt is LONGER, later attempt is SHORTER -> must keep latest!
        { turnId: 's0-attempt1', partId: 'sentence-0', pcm16k: makePcm(6 * 16_000, 1) },
        { turnId: 's0-attempt2', partId: 'sentence-0', pcm16k: makePcm(2 * 16_000, 2) },
        { turnId: 's1', partId: 'sentence-1', pcm16k: makePcm(2 * 16_000, 3) },
        { turnId: 's2', partId: 'sentence-2', pcm16k: makePcm(2 * 16_000, 4) },
        { turnId: 's3', partId: 'sentence-3', pcm16k: makePcm(2 * 16_000, 5) },
        { turnId: 's4', partId: 'sentence-4', pcm16k: makePcm(2 * 16_000, 6) },
        { turnId: 's5', partId: 'sentence-5', pcm16k: makePcm(2 * 16_000, 7) },
        { turnId: 's6', partId: 'sentence-6', pcm16k: makePcm(2 * 16_000, 8) },
        { turnId: 's7', partId: 'sentence-7', pcm16k: makePcm(2 * 16_000, 9) },
      ];

      const res = selectAndTrimEvaluatorClips(turns, {
        maxClips: 8,
        preferLatestPerPart: true,
      });

      expect(res.clips).toHaveLength(8);
      expect(res.clips.map((c) => c.turnId)).toEqual([
        's0-attempt2',
        's1',
        's2',
        's3',
        's4',
        's5',
        's6',
        's7',
      ]);
      const totalB64 = res.clips.reduce((sum, c) => sum + c.wavBase64.length, 0);
      expect(totalB64).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);
    });

    it('equitably trims 8 oversized pronunciation clips to stay <= 5_500_000 Base64 bytes with LL-EVAL-501', () => {
      const turns: TurnAudioInput[] = Array.from({ length: 8 }, (_, idx) => ({
        turnId: `heavy-${idx}`,
        partId: `sentence-${idx}`,
        pcm16k: makePcm(25 * 16_000, idx + 1),
      }));

      const res = selectAndTrimEvaluatorClips(turns, {
        maxClips: 8,
        preferLatestPerPart: true,
      });
      expect(res.warningCode).toBe('LL-EVAL-501');
      expect(res.clips).toHaveLength(8);
      const totalB64 = res.clips.reduce((sum, c) => sum + c.wavBase64.length, 0);
      expect(totalB64).toBeLessThanOrEqual(MAX_AUDIO_BASE64_BYTES);
    });
  });

  describe('MistakeBankManager exports (makeMistakeKey, findMistakeByExtractedPattern, applyResolvedMistakes)', () => {
    it('matches normalized pattern keys and increments resolvedCount up to BR-19 threshold 3', () => {
      expect(makeMistakeKey('en', 'ending_sound', '  Missing   Final -ed ')).toBe(
        'en::ending_sound::missing final -ed',
      );

      const mistakes: MistakeEntry[] = [
        makeMistake({
          id: 'm-deleted',
          category: 'ending_sound',
          patternSummary: 'Missing final -ed',
          deletedAt: 1_700_000_001_000,
        }),
        makeMistake({
          id: 'm-open',
          category: 'ending_sound',
          patternSummary: 'Missing final -ed',
          resolvedCount: 2,
        }),
      ];

      const found = findMistakeByExtractedPattern(
        mistakes,
        'en',
        'ending_sound',
        '  missing   final -ed ',
      );
      expect(found?.id).toBe('m-open');

      const resolved = applyResolvedMistakes(mistakes, ['m-open', 'm-deleted'], 1_700_000_002_000);
      const updatedOpen = resolved.find((m) => m.id === 'm-open');
      expect(updatedOpen?.resolvedCount).toBe(3);
      expect(updatedOpen?.status).toBe('resolved');
      expect(resolved.find((m) => m.id === 'm-deleted')?.resolvedCount).toBe(0);
    });
  });
});
