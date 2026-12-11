/**
 * Band → CEFR floor for speaking-journey anchors (`WP-1.5c`). Kept out of `LanguageRegistry` so it
 * ships in the lazy XP chunk rather than the entry bundle.
 */
import type { CefrLevel, LanguageCode } from '../storage/types';
import { BUILTIN_LANGUAGE_CODES } from '../storage/constants';
import {
  CEFR_TO_BAND_BY_LANGUAGE,
  getCatalogLevelsForLanguage,
  matchBandToCatalogLevel,
} from './LanguageRegistry';

const CEFR_ASCENDING: ReadonlyArray<CefrLevel> = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * Maps a target band (`IELTS 6.5`, `HSK 4`, `N3`, `J2`, `TOPIK II`, `B1+`, ...) to the lowest CEFR
 * it guarantees (`WP-1.5c` journey anchors): the highest CEFR whose `CEFR_TO_BAND_BY_LANGUAGE`
 * band sits at or below it in catalog order (ties keep the lower CEFR). Unknown bands and
 * non-built-in languages return `'A0'`.
 */
export function mapBandToCefrFloor(language: LanguageCode, band: string): CefrLevel {
  const lang = language.trim().toLowerCase();
  const table = BUILTIN_LANGUAGE_CODES.has(lang) ? CEFR_TO_BAND_BY_LANGUAGE[lang] : undefined;
  const level =
    table && matchBandToCatalogLevel(lang, band.trim().replace(/^([ABC][12])\+$/i, '$1'));
  if (!table || !level) {
    return 'A0';
  }
  const order = getCatalogLevelsForLanguage(lang).map((spec) => spec.key);
  const levelIndex = order.indexOf(level);
  let floor: CefrLevel = 'A0';
  let floorIndex = -1;
  for (const cefr of CEFR_ASCENDING) {
    const index = order.indexOf(matchBandToCatalogLevel(lang, table[cefr]) ?? '');
    if (index > floorIndex && index <= levelIndex) {
      floor = cefr;
      floorIndex = index;
    }
  }
  return floor;
}
