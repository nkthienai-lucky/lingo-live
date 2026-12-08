import { describe, it, expect, vi, afterEach } from 'vitest';
import { LingoAppError } from '../../../src/core/errors/AppError';
import {
  fetchEdgeDictionaryLookup,
  lookupWordPhrase,
  segmentSentenceWords,
} from '../../../src/core/gemini/WordLookup';
import {
  clearWordLookupCache,
  getCachedWordLookup,
  setCachedWordLookup,
} from '../../../src/core/gemini/WordLookupCache';
import type { PhrasebookEntry, WarmupPhrase } from '../../../src/core/storage/types';

describe('WordLookup', () => {
  const originalSegmenter = Intl.Segmenter;

  afterEach(() => {
    Object.defineProperty(Intl, 'Segmenter', {
      value: originalSegmenter,
      configurable: true,
      writable: true,
    });
  });

  describe('segmentSentenceWords (TC-31)', () => {
    it('segments Chinese sentences into word tokens via Intl.Segmenter("zh")', () => {
      const words = segmentSentenceWords('zh', '我想喝一杯冰美式咖啡。');
      expect(words.length).toBeGreaterThanOrEqual(4);
      expect(words).not.toContain('。');
      expect(words.join('')).toBe('我想喝一杯冰美式咖啡');
    });

    it('falls back gracefully to whitespace segmentation when Intl.Segmenter is unavailable', () => {
      Object.defineProperty(Intl, 'Segmenter', {
        value: undefined,
        configurable: true,
        writable: true,
      });

      expect(segmentSentenceWords('zh', '你好 世界！')).toEqual(['你好', '世界']);
      expect(segmentSentenceWords('zh', '')).toEqual([]);
    });

    it('segments English sentences into words while stripping outer punctuation', () => {
      expect(segmentSentenceWords('en', 'Could I get an oat-milk latte, please?')).toEqual([
        'Could',
        'I',
        'get',
        'an',
        'oat-milk',
        'latte',
        'please',
      ]);
      expect(segmentSentenceWords('en', "  It's great!  ")).toEqual(["It's", 'great']);
      expect(segmentSentenceWords('en', '   ')).toEqual([]);
    });

    it('segments Japanese and Korean sentences into word tokens with Intl.Segmenter and whitespace fallback', () => {
      const jaWords = segmentSentenceWords('ja', '明日の会議は十時です。');
      expect(jaWords.length).toBeGreaterThanOrEqual(4);
      expect(jaWords).not.toContain('。');
      expect(jaWords.join('')).toBe('明日の会議は十時です');

      const jaRubyWords = segmentSentenceWords('ja', '{明日|あした}の{会議|かいぎ}です。');
      expect(jaRubyWords.join('')).toBe('明日の会議です');

      const koWords = segmentSentenceWords('ko', '안녕하세요, 한국어 공부가 재미있어요!');
      expect(koWords).toEqual(['안녕하세요', '한국어', '공부가', '재미있어요']);

      Object.defineProperty(Intl, 'Segmenter', {
        value: undefined,
        configurable: true,
        writable: true,
      });

      expect(segmentSentenceWords('ja', '明日 会議')).toEqual(['明日', '会議']);
      expect(segmentSentenceWords('ko', '한국어 공부!')).toEqual(['한국어', '공부']);
    });
  });

  describe('lookupWordPhrase (TC-31, BR-34)', () => {
    const warmupPhrases: WarmupPhrase[] = [
      {
        phrase: 'oat milk latte',
        phonetics: '/oʊt mɪlk ˈlɑːteɪ/',
        meaningVi: 'cà phê sữa yến mạch',
        example: 'Could I have an iced oat milk latte?',
      },
    ];

    const phrasebook: PhrasebookEntry[] = [
      {
        id: 'pb-1',
        language: 'zh',
        phrase: '冰美式',
        phonetics: 'bīng měishì',
        meaningVi: 'Cà phê Americano đá',
        targetBand: 'HSK 3',
        contextNote: '我要一杯冰美式。',
        createdAt: 1_000,
        updatedAt: 1_000,
      },
      {
        id: 'pb-deleted',
        language: 'en',
        phrase: 'deleted phrase',
        meaningVi: 'đã xóa',
        targetBand: 'B1',
        createdAt: 1_000,
        updatedAt: 1_000,
        deletedAt: 2_000,
      },
    ];

    it('resolves from warmupPhrases locally with zero REST calls', async () => {
      const evaluateJson = vi.fn();

      const result = await lookupWordPhrase({
        language: 'en',
        phrase: '  Oat Milk Latte! ',
        warmupPhrases,
        phrasebook,
        apiKey: 'test-key',
        modelId: 'gemini-3.8-flash',
        restClient: { evaluateJson },
      });

      expect(evaluateJson).not.toHaveBeenCalled();
      expect(result).toEqual({
        phrase: 'oat milk latte',
        phonetics: '/oʊt mɪlk ˈlɑːteɪ/',
        meaningVi: 'cà phê sữa yến mạch',
        example: 'Could I have an iced oat milk latte?',
        source: 'local',
      });
    });

    it('resolves from local phrasebook when not in warmupPhrases with zero REST calls', async () => {
      const evaluateJson = vi.fn();

      const result = await lookupWordPhrase({
        language: 'zh',
        phrase: '冰美式',
        warmupPhrases,
        phrasebook,
        restClient: { evaluateJson },
      });

      expect(evaluateJson).not.toHaveBeenCalled();
      expect(result).toEqual({
        phrase: '冰美式',
        phonetics: 'bīng měishì',
        meaningVi: 'Cà phê Americano đá',
        example: '我要一杯冰美式。',
        source: 'local',
      });
    });

    it('falls back to REST evaluateJson validated by WordLookupResultSchema when missing locally', async () => {
      const evaluateJson = vi.fn().mockResolvedValue({
        phrase: 'decaf',
        phonetics: '/ˈdiːkæf/',
        meaningVi: 'cà phê khử caffeine',
        example: 'Do you serve decaf espresso?',
      });

      const result = await lookupWordPhrase({
        language: 'en',
        phrase: 'decaf',
        contextSentence: 'Can I get a decaf espresso?',
        warmupPhrases,
        phrasebook,
        apiKey: 'test-key',
        modelId: 'gemini-3.8-flash',
        restClient: { evaluateJson },
      });

      expect(evaluateJson).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        phrase: 'decaf',
        phonetics: '/ˈdiːkæf/',
        meaningVi: 'cà phê khử caffeine',
        example: 'Do you serve decaf espresso?',
        source: 'rest',
      });
    });

    it('throws LL-EVAL-502 when REST lookup payload violates WordLookupResultSchema', async () => {
      const evaluateJson = vi.fn().mockResolvedValue({
        phrase: 'decaf',
        meaningVi: '',
      });

      await expect(
        lookupWordPhrase({
          language: 'en',
          phrase: 'decaf',
          warmupPhrases,
          phrasebook,
          apiKey: 'test-key',
          modelId: 'gemini-3.8-flash',
          restClient: { evaluateJson },
        }),
      ).rejects.toThrow(LingoAppError);

      try {
        await lookupWordPhrase({
          language: 'en',
          phrase: 'decaf',
          warmupPhrases,
          phrasebook,
          apiKey: 'test-key',
          modelId: 'gemini-3.8-flash',
          restClient: { evaluateJson },
        });
      } catch (err) {
        expect((err as LingoAppError).code).toBe('LL-EVAL-502');
      }
    });

    it('throws LL-AUTH-101 when REST fallback is needed without an active API key', async () => {
      const evaluateJson = vi.fn();

      await expect(
        lookupWordPhrase({
          language: 'en',
          phrase: 'deleted phrase',
          warmupPhrases,
          phrasebook,
          modelId: 'gemini-3.8-flash',
          restClient: { evaluateJson },
        }),
      ).rejects.toMatchObject({ code: 'LL-AUTH-101' });
    });

    it('immediately throws LL-EVAL-502 for punctuation-only or whitespace-only phrases without local cache or REST calls', async () => {
      const evaluateJson = vi.fn();
      const emptyWarmup: WarmupPhrase[] = [
        {
          phrase: '...',
          meaningVi: 'dấu ba chấm',
          example: '...',
        },
      ];

      for (const badPhrase of ['   ', '...', '！？、']) {
        await expect(
          lookupWordPhrase({
            language: 'en',
            phrase: badPhrase,
            warmupPhrases: emptyWarmup,
            phrasebook,
            apiKey: 'test-key',
            modelId: 'gemini-3.8-flash',
            restClient: { evaluateJson },
          }),
        ).rejects.toMatchObject({
          code: 'LL-EVAL-502',
          safeContext: { reason: 'empty_lookup_phrase' },
        });
      }

      expect(evaluateJson).not.toHaveBeenCalled();
    });

    it('instructs {kanji|kana} notation in REST prompt for Japanese and matches local ruby-annotated warmup entries', async () => {
      const evaluateJson = vi.fn().mockResolvedValue({
        phrase: '{会議|かいぎ}',
        phonetics: 'かいぎ ({会議|かいぎ})',
        meaningVi: 'cuộc họp',
        example: '明日の{会議|かいぎ}は十時です。',
      });

      const restResult = await lookupWordPhrase({
        language: 'ja',
        phrase: '{会議|かいぎ}。',
        contextSentence: '明日の会議は十時です。',
        apiKey: 'test-key',
        modelId: 'gemini-3.8-flash',
        restClient: { evaluateJson },
      });

      expect(evaluateJson).toHaveBeenCalledTimes(1);
      const sentPrompt = evaluateJson.mock.calls[0][0].promptText as string;
      expect(sentPrompt).toContain('{kanji|kana}');
      expect(sentPrompt).toContain('"会議"');
      expect(restResult.source).toBe('rest');
      expect(restResult.phrase).toBe('{会議|かいぎ}');

      const localEvaluateJson = vi.fn();
      const localResult = await lookupWordPhrase({
        language: 'ja',
        phrase: '会議',
        warmupPhrases: [
          {
            phrase: '{会議|かいぎ}',
            phonetics: 'かいぎ',
            meaningVi: 'cuộc họp',
            example: '{会議|かいぎ}を始めます。',
          },
        ],
        restClient: { evaluateJson: localEvaluateJson },
      });

      expect(localEvaluateJson).not.toHaveBeenCalled();
      expect(localResult.source).toBe('local');
      expect(localResult.phrase).toBe('{会議|かいぎ}');
    });

    it('bounds interactive lookup wait with timeoutMs=12000, retryOnTimeout=false, maxOutputTokens, and signal forwarding', async () => {
      const evaluateJson = vi.fn().mockResolvedValue({
        phrase: 'commute',
        meaningVi: 'đi làm hằng ngày',
      });
      const controller = new AbortController();

      await lookupWordPhrase({
        language: 'en',
        phrase: 'commute',
        apiKey: 'test-key',
        modelId: 'gemini-2.5-flash',
        restClient: { evaluateJson },
        signal: controller.signal,
      });

      expect(evaluateJson).toHaveBeenCalledWith(
        expect.objectContaining({
          timeoutMs: 12_000,
          retryOnTimeout: false,
          maxOutputTokens: 480,
          signal: controller.signal,
        }),
      );
    });
  });

  describe('WordLookupCache & fetchEdgeDictionaryLookup', () => {
    afterEach(() => {
      clearWordLookupCache();
    });

    it('stores, normalizes, and retrieves cached lookups at 0ms', () => {
      expect(getCachedWordLookup('en', 'oat milk')).toBeNull();
      setCachedWordLookup(
        'en',
        'Oat-Milk!',
        {
          phrase: 'Oat-Milk',
          phonetics: '/oʊt mɪlk/',
          meaningVi: 'sữa yến mạch',
          definitionL2: 'A plant milk derived from whole oat grains.',
        },
        'dictionary',
      );
      const hit = getCachedWordLookup('en', '  oat-milk? ');
      expect(hit).not.toBeNull();
      expect(hit?.source).toBe('cache');
      expect(hit?.meaningVi).toBe('sữa yến mạch');
      expect(hit?.definitionL2).toBe('A plant milk derived from whole oat grains.');
    });

    it('fetches /api/dictionary gracefully and returns null on non-ok or non-JSON responses', async () => {
      const okFetch = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              phrase: 'reschedule',
              phonetics: '/ˌriːˈskɛdʒuːl/',
              partOfSpeech: 'Động từ',
              meaningVi: 'lên lịch lại',
              definitionL2: 'Change the time of a planned event.',
              example: 'We had to reschedule the meeting.',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      );
      const hit = await fetchEdgeDictionaryLookup({
        language: 'en',
        phrase: 'reschedule!',
        fetchFn: okFetch as unknown as typeof fetch,
      });
      expect(hit?.source).toBe('dictionary');
      expect(hit?.definitionL2).toBe('Change the time of a planned event.');

      const htmlFetch = vi.fn(
        async () =>
          new Response('<!doctype html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          }),
      );
      const missHtml = await fetchEdgeDictionaryLookup({
        language: 'en',
        phrase: 'reschedule',
        fetchFn: htmlFetch as unknown as typeof fetch,
      });
      expect(missHtml).toBeNull();

      const errFetch = vi.fn(async () => {
        throw new Error('network down');
      });
      const missErr = await fetchEdgeDictionaryLookup({
        language: 'en',
        phrase: 'reschedule',
        fetchFn: errFetch as unknown as typeof fetch,
      });
      expect(missErr).toBeNull();
    });
  });
});
