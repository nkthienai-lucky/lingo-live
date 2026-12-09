import {
  getCatalogLevelsForLanguage,
  mapBandToCatalogLevel,
} from '../../../core/languages/LanguageRegistry';
import type { LanguageCode } from '../../../core/storage/types';

/**
 * `true` for A0-A2 (and their HSK/JLPT/TOPIK equivalents). Those learners keep the Vietnamese
 * scaffold visible by default; from B1 it is folded behind a tap (`UX-BM-12`, `BR-08`).
 */
export function isScaffoldBand(language: LanguageCode, band: string): boolean {
  const key = mapBandToCatalogLevel(language, band);
  const cefr = getCatalogLevelsForLanguage(language).find((spec) => spec.key === key)?.cefr ?? key;
  return cefr === 'A0' || cefr === 'A1' || cefr === 'A2';
}
