import { getCatalogLevelsForLanguage } from '../../../core/languages/LanguageRegistry';
import type { CefrLevel, LanguageCode, SpeakingDomainId } from '../../../core/storage/types';
import { t } from '../../../locales';
import { CEFR_LEVELS } from './catalogDisplay';

/**
 * Locale-aware catalog labels (`components.catalogDisplay.*`, lazy `components` fragment). Kept apart
 * from `catalogDisplay.ts` so importers that need no labels (Explore, the AI exam modal) do not have
 * to register that fragment.
 */

/** Display label of a speaking domain in the active UI locale (`components.catalogDisplay.domain.*`). */
export function formatDomainLabel(domain: SpeakingDomainId): string {
  return t(`components.catalogDisplay.domain.${domain}`);
}

const LEVEL_LABELS_BY_LANG: Record<string, Record<CefrLevel, string>> = {
  en: {
    A0: 'A0',
    A1: 'A1',
    A2: 'A2',
    B1: 'B1',
    B2: 'B2',
    C1: 'C1',
    C2: 'C2',
  },
  zh: {
    A0: 'A0', // localized in `formatLevelBadge` (`components.catalogDisplay.level_a0_zh`)
    A1: 'A1 (HSK 1)',
    A2: 'A2 (HSK 2)',
    B1: 'B1 (HSK 3-4)',
    B2: 'B2 (HSK 5)',
    C1: 'C1 (HSK 6)',
    C2: 'C2 (HSK 7–9)',
  },
  ja: {
    A0: 'A0 (Kana)',
    A1: 'A1 (N5)',
    A2: 'A2 (N4)',
    B1: 'B1 (N3)',
    B2: 'B2 (N2)',
    C1: 'C1 (N1)',
    C2: 'C2 (N1+ / J1+)',
  },
  ko: {
    A0: 'A0 (Hangul)',
    A1: 'A1 (TOPIK 1)',
    A2: 'A2 (TOPIK 2)',
    B1: 'B1 (TOPIK 3-4)',
    B2: 'B2 (TOPIK 5)',
    C1: 'C1 (TOPIK 6)',
    C2: 'C2 (TOPIK 6)',
  },
};

export function formatLevelBadge(language: LanguageCode, level: CefrLevel): string {
  const lang = language.trim().toLowerCase();
  if (lang === 'zh' && level === 'A0') {
    return t('components.catalogDisplay.level_a0_zh');
  }
  const table = LEVEL_LABELS_BY_LANG[lang];
  return table?.[level] ?? level;
}

/** Formats a catalog level key (`HSK 4`, `N1+`, `TOPIK 3`, `A0`) or CEFR code into its UI display label. */
export function formatCatalogLevelBadge(language: LanguageCode, levelOrNative: string): string {
  const normalized = levelOrNative.trim();
  const specs = getCatalogLevelsForLanguage(language);
  const byKey = specs.find((spec) => spec.key === normalized);
  if (byKey) {
    return byKey.label;
  }
  const upper = normalized.toUpperCase();
  const byCaseInsensitiveKey = specs.find((spec) => spec.key.toUpperCase() === upper);
  if (byCaseInsensitiveKey) {
    return byCaseInsensitiveKey.label;
  }
  const byCefr = specs.find((spec) => spec.cefr === upper);
  if (byCefr) {
    return byCefr.label;
  }
  if ((CEFR_LEVELS as ReadonlyArray<string>).includes(upper)) {
    return formatLevelBadge(language, upper as CefrLevel);
  }
  return levelOrNative;
}
