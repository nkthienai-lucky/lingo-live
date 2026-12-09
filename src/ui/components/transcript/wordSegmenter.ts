import { segmentSentenceWords } from '../../../core/gemini/WordLookup';
import { stripJaRubyAnnotations } from '../../../core/languages/JaRubyParser';
import type { LanguageCode } from '../../../core/storage/types';

const LEADING_PUNCT_RE =
  /^([\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]*)(.*?)([\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]*)$/;

const segmenterByLanguage = new Map<string, Intl.Segmenter>();

function isCjk(language: LanguageCode): language is 'zh' | 'ja' | 'ko' {
  return language === 'zh' || language === 'ja' || language === 'ko';
}

/** One `Intl.Segmenter` per language for the whole app lifetime (`UX-STG-14`, `UX-XC-36`). */
function getWordSegmenter(language: LanguageCode): Intl.Segmenter | null {
  if (!isCjk(language) || typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
    return null;
  }
  let segmenter = segmenterByLanguage.get(language);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(language, { granularity: 'word' });
    segmenterByLanguage.set(language, segmenter);
  }
  return segmenter;
}

/** A clickable word with the punctuation that surrounds it, or a plain text run. */
export type WordPart =
  { kind: 'word'; lead: string; core: string; trail: string } | { kind: 'text'; text: string };

/** Splits `text` into lookup-able words and passthrough runs while keeping every character. */
export function splitWordParts(language: LanguageCode, text: string): WordPart[] {
  const segmenter = getWordSegmenter(language);
  if (segmenter) {
    const parts: WordPart[] = [];
    for (const part of segmenter.segment(text)) {
      if (part.segment.trim().length > 0 && part.isWordLike !== false) {
        parts.push({ kind: 'word', lead: '', core: part.segment.trim(), trail: '' });
      } else {
        parts.push({ kind: 'text', text: part.segment });
      }
    }
    return parts;
  }
  return text.split(/(\s+)/).flatMap((chunk): WordPart[] => {
    if (!chunk) {
      return [];
    }
    if (/^\s+$/.test(chunk)) {
      return [{ kind: 'text', text: chunk }];
    }
    const match = chunk.match(LEADING_PUNCT_RE);
    const core = match?.[2] ?? chunk;
    if (!core) {
      return [{ kind: 'text', text: chunk }];
    }
    return [{ kind: 'word', lead: match?.[1] ?? '', core, trail: match?.[3] ?? '' }];
  });
}

/** Word list for the "tap a word" level; mirrors `segmentSentenceWords` but reuses the cached segmenter. */
export function tokenizeWords(language: LanguageCode, text: string): string[] {
  const segmenter = getWordSegmenter(language);
  if (!segmenter) {
    return segmentSentenceWords(language, text);
  }
  const trimmed = text.trim();
  const input = language === 'ja' ? stripJaRubyAnnotations(trimmed) : trimmed;
  const words: string[] = [];
  for (const part of segmenter.segment(input)) {
    const word = part.segment.trim();
    if (word.length > 0 && part.isWordLike !== false) {
      words.push(word);
    }
  }
  return words.length > 0 ? words : segmentSentenceWords(language, text);
}
