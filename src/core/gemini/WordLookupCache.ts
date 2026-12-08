import { stripJaRubyAnnotations } from '../languages/JaRubyParser';
import type { LanguageCode, WordLookupResult } from '../storage/types';

export const WORD_LOOKUP_CACHE_KEY = 'lingo.wordLookupCache.v1';
const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type WordLookupOriginSource = 'dictionary' | 'rest';

export interface CachedWordLookupRecord {
  key: string;
  originSource: WordLookupOriginSource;
  updatedAt: number;
  result: WordLookupResult;
}

const OUTER_PUNCT_RE =
  /^[\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]+|[\s.,!?;:'"“”‘’()[\]{}<>«»、。！？；：「」『』（）【】《》—–-]+$/g;

const memoryFallbackCache = new Map<string, CachedWordLookupRecord>();

function normalizeCachePhrase(text: string): string {
  const plain = stripJaRubyAnnotations(text);
  return plain.replace(OUTER_PUNCT_RE, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function makeCacheKey(language: LanguageCode, phrase: string): string {
  const normalized = normalizeCachePhrase(phrase);
  return normalized ? `${language}::${normalized}` : '';
}

function getStorageSafe(): Storage | null {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
  return null;
}

function isValidCachedResult(raw: unknown): raw is WordLookupResult {
  if (!raw || typeof raw !== 'object') {
    return false;
  }
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.phrase === 'string' &&
    obj.phrase.trim().length > 0 &&
    typeof obj.meaningVi === 'string' &&
    obj.meaningVi.trim().length > 0
  );
}

function readAllRecords(): CachedWordLookupRecord[] {
  const storage = getStorageSafe();
  if (!storage) {
    return Array.from(memoryFallbackCache.values());
  }
  try {
    const raw = storage.getItem(WORD_LOOKUP_CACHE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const now = Date.now();
    const valid: CachedWordLookupRecord[] = [];
    for (const item of parsed) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as CachedWordLookupRecord).key !== 'string' ||
        typeof (item as CachedWordLookupRecord).updatedAt !== 'number' ||
        now - (item as CachedWordLookupRecord).updatedAt > CACHE_TTL_MS ||
        !isValidCachedResult((item as CachedWordLookupRecord).result)
      ) {
        continue;
      }
      const originSource: WordLookupOriginSource =
        (item as CachedWordLookupRecord).originSource === 'rest' ? 'rest' : 'dictionary';
      valid.push({
        key: (item as CachedWordLookupRecord).key,
        originSource,
        updatedAt: (item as CachedWordLookupRecord).updatedAt,
        result: (item as CachedWordLookupRecord).result,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

function writeAllRecords(records: CachedWordLookupRecord[]): void {
  const trimmed = records.slice(0, MAX_CACHE_ENTRIES);
  memoryFallbackCache.clear();
  for (const rec of trimmed) {
    memoryFallbackCache.set(rec.key, rec);
  }
  const storage = getStorageSafe();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(WORD_LOOKUP_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota exceeded errors; in-memory fallback remains warm
  }
}

/**
 * Returns a cached `WordLookupResult` (`source: 'cache'`) from local storage/memory if unexpired,
 * updating its LRU position.
 */
export function getCachedWordLookup(
  language: LanguageCode,
  phrase: string,
): (WordLookupResult & { source: 'cache' }) | null {
  const cacheKey = makeCacheKey(language, phrase);
  if (!cacheKey) {
    return null;
  }
  const now = Date.now();
  const storage = getStorageSafe();
  if (!storage) {
    const hit = memoryFallbackCache.get(cacheKey);
    if (!hit || now - hit.updatedAt > CACHE_TTL_MS) {
      memoryFallbackCache.delete(cacheKey);
      return null;
    }
    hit.updatedAt = now;
    return { ...hit.result, source: 'cache' };
  }

  const records = readAllRecords();
  const idx = records.findIndex((rec) => rec.key === cacheKey);
  if (idx === -1) {
    return null;
  }
  const hit = records[idx]!;
  if (idx > 0) {
    const next = [{ ...hit, updatedAt: now }, ...records.filter((_, i) => i !== idx)];
    writeAllRecords(next);
  }
  return { ...hit.result, source: 'cache' };
}

/**
 * Persists a resolved dictionary or Gemini lookup entry in the bounded local LRU cache.
 */
export function setCachedWordLookup(
  language: LanguageCode,
  phrase: string,
  entry: WordLookupResult,
  originSource: WordLookupOriginSource = 'dictionary',
): void {
  const cacheKey = makeCacheKey(language, phrase);
  if (!cacheKey || !isValidCachedResult(entry)) {
    return;
  }
  const nextRecord: CachedWordLookupRecord = {
    key: cacheKey,
    originSource,
    updatedAt: Date.now(),
    result: entry,
  };
  const existing = readAllRecords().filter((rec) => rec.key !== cacheKey);
  writeAllRecords([nextRecord, ...existing]);
}

/** Clears both persistent and in-memory word lookup caches (used in tests and reset flows). */
export function clearWordLookupCache(): void {
  memoryFallbackCache.clear();
  const storage = getStorageSafe();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(WORD_LOOKUP_CACHE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

(
  globalThis as { __LINGO_CLEAR_WORD_LOOKUP_CACHE__?: () => void }
).__LINGO_CLEAR_WORD_LOOKUP_CACHE__ = clearWordLookupCache;
