import { createAppError } from '../errors/AppError';
import { stripJaRubyAnnotations } from '../languages/JaRubyParser';
import { segmentCjkWordsWithIntl } from '../languages/PhoneticsProvider';
import { WordLookupResultSchema, parseWithSchema } from '../storage/schemas';
import type {
  LanguageCode,
  PhrasebookEntry,
  WarmupPhrase,
  WordLookupResult,
} from '../storage/types';
import type { GeminiRestClient } from './RestClient';

/** Word/phrase lookup result tagged with whether it resolved locally or via Gemini REST (`BR-34`). */
export interface WordLookupResponse extends WordLookupResult {
  source: 'local' | 'rest';
}

/** Parameters for `lookupWordPhrase()`, checking local caches before falling back to REST. */
export interface WordLookupParams {
  language: LanguageCode;
  phrase: string;
  contextSentence?: string;
  warmupPhrases?: WarmupPhrase[];
  phrasebook?: PhrasebookEntry[];
  apiKey?: string;
  modelId?: string;
  restClient?: Pick<GeminiRestClient, 'evaluateJson'>;
}

const WORD_LOOKUP_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    phrase: { type: 'STRING' },
    phonetics: { type: 'STRING' },
    meaningVi: { type: 'STRING' },
    example: { type: 'STRING' },
  },
  required: ['phrase', 'meaningVi'],
};

const OUTER_PUNCTUATION_RE =
  /^[\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]+|[\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]+$/g;

function stripOuterPunctuation(token: string): string {
  return token.replace(OUTER_PUNCTUATION_RE, '');
}

function normalizeLookupKey(text: string): string {
  const plain = stripJaRubyAnnotations(text);
  return stripOuterPunctuation(plain).trim().toLowerCase().replace(/\s+/g, ' ');
}

function whitespaceSegment(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .map(stripOuterPunctuation)
    .filter((token) => token.length > 0);
}

/**
 * Segments a sentence into clickable word tokens (`TC-31`).
 * Uses `Intl.Segmenter` (`granularity: 'word'`) for `zh`, `ja`, and `ko` with graceful whitespace fallback.
 */
export function segmentSentenceWords(language: LanguageCode, text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return [];
  }

  if (language === 'zh' || language === 'ja' || language === 'ko') {
    const input = language === 'ja' ? stripJaRubyAnnotations(trimmed) : trimmed;
    return segmentCjkWordsWithIntl(language, input, whitespaceSegment);
  }

  return whitespaceSegment(trimmed);
}

function findLocalWarmupMatch(
  normalizedKey: string,
  warmupPhrases: WarmupPhrase[],
): WordLookupResponse | null {
  for (const item of warmupPhrases) {
    if (normalizeLookupKey(item.phrase) === normalizedKey) {
      return {
        phrase: item.phrase,
        phonetics: item.phonetics,
        meaningVi: item.meaningVi,
        example: item.example,
        source: 'local',
      };
    }
  }
  return null;
}

function findLocalPhrasebookMatch(
  normalizedKey: string,
  language: LanguageCode,
  phrasebook: PhrasebookEntry[],
): WordLookupResponse | null {
  for (const entry of phrasebook) {
    if (entry.deletedAt || entry.language !== language) {
      continue;
    }
    if (normalizeLookupKey(entry.phrase) === normalizedKey) {
      return {
        phrase: entry.phrase,
        phonetics: entry.phonetics,
        meaningVi: entry.meaningVi,
        example: entry.contextNote,
        source: 'local',
      };
    }
  }
  return null;
}

function buildLookupPrompt(params: WordLookupParams, cleanPhrase: string): string {
  const phoneticsHint =
    params.language === 'zh'
      ? 'Include concise tone-marked Pinyin in phonetics (max 40 chars, pronunciation only).'
      : params.language === 'ja'
        ? 'Annotate Kanji words in {kanji|kana} notation using EXACTLY one "|" per brace (e.g., {会議|かいぎ}, never {会|かい|議|ぎ}) in phrase, phonetics, and example (BR-11).'
        : params.language === 'ko'
          ? 'Include only concise Korean Revised Romanization in phonetics (max 40 chars, no explanations).'
          : 'Include concise IPA or practical phonetics only (max 40 chars, no explanations).';

  const contextPart = params.contextSentence
    ? ` Context sentence: "${params.contextSentence}".`
    : '';

  return (
    `Explain the ${params.language} word or phrase "${cleanPhrase}" for a Vietnamese learner.${contextPart} ` +
    `Return JSON with phrase, optional phonetics, concise Vietnamese meaningVi, and one short natural example sentence. ${phoneticsHint}`
  );
}

/**
 * Looks up a word/phrase by checking `warmupPhrases` and `phrasebook` first (`source: 'local'`, 0 REST calls)
 * before falling back to `GeminiRestClient.evaluateJson()` validated by `WordLookupResultSchema` (`BR-34`, `TC-31`).
 */
export async function lookupWordPhrase(params: WordLookupParams): Promise<WordLookupResponse> {
  const normalizedKey = normalizeLookupKey(params.phrase);
  if (normalizedKey.length === 0) {
    throw createAppError('LL-EVAL-502', {
      safeContext: { reason: 'empty_lookup_phrase' },
    });
  }

  const phraseWithoutRuby =
    params.language === 'ja' ? stripJaRubyAnnotations(params.phrase) : params.phrase;
  const cleanPhrase = stripOuterPunctuation(phraseWithoutRuby).trim() || phraseWithoutRuby.trim();

  const warmupMatch = findLocalWarmupMatch(normalizedKey, params.warmupPhrases ?? []);
  if (warmupMatch) {
    return warmupMatch;
  }

  const phrasebookMatch = findLocalPhrasebookMatch(
    normalizedKey,
    params.language,
    params.phrasebook ?? [],
  );
  if (phrasebookMatch) {
    return phrasebookMatch;
  }

  if (!params.apiKey?.trim()) {
    throw createAppError('LL-AUTH-101');
  }
  if (!params.modelId?.trim()) {
    throw createAppError('LL-NET-207');
  }
  if (!params.restClient) {
    throw createAppError('LL-EVAL-506', {
      safeContext: { operation: 'lookupWordPhrase', reason: 'missing_rest_client' },
    });
  }

  const rawResult = await params.restClient.evaluateJson<unknown>({
    apiKey: params.apiKey,
    modelId: params.modelId,
    promptText: buildLookupPrompt(params, cleanPhrase),
    responseSchema: WORD_LOOKUP_RESPONSE_SCHEMA,
  });

  const validated = parseWithSchema(WordLookupResultSchema, rawResult, 'LL-EVAL-502');
  return {
    ...validated,
    source: 'rest',
  };
}
