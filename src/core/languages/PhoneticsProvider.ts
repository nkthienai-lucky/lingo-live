import type { LanguageProfile } from '../storage/types';
import { type JaRubyParseResult, parseJaRuby, stripJaRubyAnnotations } from './JaRubyParser';

/** Subset of `pinyin-pro` exports required for tone-marked Mandarin Pinyin rendering. */
export interface PinyinProModule {
  pinyin: (text: string, options?: { toneType?: 'symbol' | 'num' | 'none' }) => string;
}

/** Lazy dynamic importer for `pinyin-pro` (must never be called statically at module load). */
export type PinyinProLoader = () => Promise<PinyinProModule>;

/** Strategy interface for language-specific phonetics rendering and word segmentation. */
export interface PhoneticsProvider {
  readonly mode: LanguageProfile['phoneticsMode'];
  /** Resolves phonetics notation for display, or `undefined` when none applies. */
  getPhonetics(text: string): Promise<string | undefined>;
  /** Segments transcript text into tappable words/phrases for `WordLookup` (`BR-34`). */
  segmentWords(text: string): string[];
}

function defaultWhitespaceSegment(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return [];
  }
  return trimmed.split(/\s+/);
}

export function segmentCjkWordsWithIntl(
  locale: 'zh' | 'ja' | 'ko',
  trimmed: string,
  fallback: (text: string) => string[],
): string[] {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
    const words: string[] = [];
    for (const part of segmenter.segment(trimmed)) {
      const segmentText = part.segment.trim();
      if (segmentText.length > 0 && part.isWordLike !== false) {
        words.push(segmentText);
      }
    }
    if (words.length > 0) {
      return words;
    }
  }
  return fallback(trimmed);
}

/** No-op phonetics provider used for Latin (`en`) or pre-annotated (`ruby_ast`) profiles. */
export class NoopPhoneticsProvider implements PhoneticsProvider {
  readonly mode: LanguageProfile['phoneticsMode'];

  constructor(mode: LanguageProfile['phoneticsMode'] = 'none') {
    this.mode = mode;
  }

  async getPhonetics(): Promise<string | undefined> {
    return undefined;
  }

  segmentWords(text: string): string[] {
    return defaultWhitespaceSegment(text);
  }
}

const defaultPinyinLoader: PinyinProLoader = () => import('pinyin-pro');

/**
 * Lazy-loaded Mandarin (`zh`) phonetics provider (`BR-10`, `ADR-004`).
 * Dynamically imports `pinyin-pro` only on first non-empty `getPhonetics()` call.
 */
export class LazyZhPinyinProvider implements PhoneticsProvider {
  readonly mode = 'pinyin_lazy' as const;
  private readonly loader: PinyinProLoader;
  private modulePromise: Promise<PinyinProModule> | null = null;

  constructor(loader: PinyinProLoader = defaultPinyinLoader) {
    this.loader = loader;
  }

  async getPhonetics(text: string): Promise<string | undefined> {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return undefined;
    }

    if (!this.modulePromise) {
      this.modulePromise = this.loader();
    }

    try {
      const mod = await this.modulePromise;
      return mod.pinyin(trimmed, { toneType: 'symbol' });
    } catch (err) {
      this.modulePromise = null;
      throw err;
    }
  }

  segmentWords(text: string): string[] {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return [];
    }

    return segmentCjkWordsWithIntl('zh', trimmed, (t) =>
      Array.from(t).filter((ch) => ch.trim().length > 0),
    );
  }
}

/**
 * Japanese (`ja`) ruby-AST phonetics provider (`BR-10`, `BR-11`, `ADR-004`).
 * Parses `{kanji|kana}` annotations via `JaRubyParser` without embedding `kuromoji`.
 */
export class JaRubyPhoneticsProvider implements PhoneticsProvider {
  readonly mode = 'ruby_ast' as const;

  /** Parses `{kanji|kana}` text into XSS-safe AST segments and `LL-CNT-705` warnings. */
  parseRuby(text: string): JaRubyParseResult {
    return parseJaRuby(text);
  }

  async getPhonetics(text: string): Promise<string | undefined> {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const parsed = parseJaRuby(trimmed);
    if (!parsed.segments.some((seg) => seg.type === 'ruby')) {
      return undefined;
    }
    return parsed.segments.map((seg) => (seg.type === 'ruby' ? seg.rt : seg.text)).join('');
  }

  segmentWords(text: string): string[] {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return [];
    }
    const plain = stripJaRubyAnnotations(trimmed);
    return segmentCjkWordsWithIntl('ja', plain, defaultWhitespaceSegment);
  }
}

/**
 * Korean (`ko`) Revised Romanization phonetics provider (`FR-08`, `TC-25`, `ADR-004`).
 * Uses pure-TS `romanizeKorean()` + `Intl.Segmenter('ko')` with whitespace fallback.
 */
export class KoRomanizerProvider implements PhoneticsProvider {
  readonly mode = 'hangul_rr' as const;

  async getPhonetics(text: string): Promise<string | undefined> {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const { romanizeKorean } = await import('./KoRomanizer');
    const romanized = romanizeKorean(trimmed);
    return romanized.length > 0 ? romanized : undefined;
  }

  segmentWords(text: string): string[] {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      return [];
    }
    return segmentCjkWordsWithIntl('ko', trimmed, defaultWhitespaceSegment);
  }
}
