import type { CefrLevel, LanguageCode, SessionRecord } from '../storage/types';

export const MIN_ACTIVE_SPEAKING_SEC_FOR_SPEED = 6;

const HANZI_REGEX = /[\u4e00-\u9fff]/g;
const HANGUL_REGEX = /[\uac00-\ud7af]/g;
const JAPANESE_KANA_KANJI_REGEX = /[\u3041-\u309f\u30a1-\u30fa\u30fc\u4e00-\u9fff]/g;
const LATIN_OR_DIGIT_TOKEN_REGEX = /[A-Za-z0-9]+(?:'[A-Za-z0-9]+)?/g;
const WORD_CHAR_REGEX = /[\p{L}\p{N}]/u;

/** Computed speaking speed metric (`WPM` / `SPM` / `CPM`) and unit count. */
export interface SpeedMetricResult {
  speedMetric: number | null;
  speedUnit: SessionRecord['speedUnit'];
  tokenCount: number;
}

/** CEFR-calibrated speaking pace benchmark range (`minOptimal..maxOptimal`). */
export interface PaceBenchmark {
  minOptimal: number;
  maxOptimal: number;
  unit: 'wpm' | 'spm' | 'cpm';
  cefr: CefrLevel;
}

const PACE_BENCHMARKS: Record<'en' | 'zh' | 'ko' | 'ja', Record<CefrLevel, [number, number]>> = {
  en: {
    A0: [50, 90],
    A1: [70, 110],
    A2: [90, 130],
    B1: [110, 155],
    B2: [125, 170],
    C1: [135, 185],
    C2: [145, 195],
  },
  zh: {
    A0: [70, 120],
    A1: [95, 145],
    A2: [120, 175],
    B1: [145, 205],
    B2: [165, 230],
    C1: [180, 255],
    C2: [195, 270],
  },
  ko: {
    A0: [65, 115],
    A1: [90, 140],
    A2: [115, 170],
    B1: [140, 200],
    B2: [165, 225],
    C1: [180, 250],
    C2: [195, 265],
  },
  ja: {
    A0: [90, 160],
    A1: [130, 200],
    A2: [170, 245],
    B1: [210, 295],
    B2: [245, 340],
    C1: [270, 375],
    C2: [295, 405],
  },
};

/** Maps any native band label (`A1`, `N3`, `HSK 4`, `TOPIK 5`, `IELTS 6.5`, etc.) to canonical `CefrLevel`. */
export function mapTargetBandToCefr(targetBandOrCefr: string): CefrLevel {
  const norm = targetBandOrCefr.trim().toUpperCase();
  if (!norm) {
    return 'B1';
  }
  if (norm === 'A0') return 'A0';
  if (
    norm === 'A1' ||
    norm === 'N5' ||
    norm === 'TOPIK 1' ||
    norm === 'TOPIK I' ||
    norm === 'HSK 1' ||
    norm === 'HSK 1-2' ||
    norm === 'J5'
  ) {
    return 'A1';
  }
  if (norm === 'A2' || norm === 'N4' || norm === 'TOPIK 2' || norm === 'HSK 2' || norm === 'J4') {
    return 'A2';
  }
  if (
    norm === 'B1' ||
    norm === 'B1+' ||
    norm === 'N3' ||
    norm === 'TOPIK 3' ||
    norm === 'TOPIK 4' ||
    norm === 'TOPIK II' ||
    norm === 'HSK 3' ||
    norm === 'HSK 4' ||
    norm === 'IELTS 5.5' ||
    norm === 'TOEIC 140+' ||
    norm === 'J3'
  ) {
    return 'B1';
  }
  if (
    norm === 'B2' ||
    norm === 'N2' ||
    norm === 'TOPIK 5' ||
    norm === 'HSK 5' ||
    norm === 'IELTS 6.5' ||
    norm === 'J2'
  ) {
    return 'B2';
  }
  if (
    norm === 'C1' ||
    norm === 'N1' ||
    norm === 'TOPIK 6' ||
    norm === 'HSK 6' ||
    norm === 'IELTS 7.5' ||
    norm === 'TOEIC 180+' ||
    norm === 'J1'
  ) {
    return 'C1';
  }
  if (
    norm === 'C2' ||
    norm === 'N1+' ||
    norm === 'J1+' ||
    norm === 'HSK 7' ||
    norm === 'HSK 8' ||
    norm === 'HSK 9' ||
    norm === 'HSK 7-9' ||
    norm === 'HSK 7–9' ||
    norm === 'IELTS 8.0' ||
    norm === 'IELTS 8.5' ||
    norm.startsWith('IELTS 8.') ||
    norm.startsWith('IELTS 9.') ||
    norm.startsWith('8.') ||
    norm.startsWith('9.')
  ) {
    return 'C2';
  }
  return 'B1';
}

/** Returns optimal speaking pace range for `(language, targetBandOrCefr)`. */
export function getCefrPaceBenchmark(
  language: LanguageCode,
  targetBandOrCefr: string,
): PaceBenchmark {
  const cefr = mapTargetBandToCefr(targetBandOrCefr);
  const unit = getSpeedUnitForLanguage(language);
  const normLang = language.trim().toLowerCase();
  const tableKey: 'en' | 'zh' | 'ko' | 'ja' =
    normLang === 'zh' || normLang === 'ko' || normLang === 'ja' ? normLang : 'en';
  const [minOptimal, maxOptimal] = PACE_BENCHMARKS[tableKey][cefr];
  return { minOptimal, maxOptimal, unit, cefr };
}

/** Classifies a computed speaking rate (`WPM`/`SPM`/`CPM`) against a CEFR `PaceBenchmark`. */
export function classifyPaceAgainstBenchmark(
  speed: number | null,
  benchmark: PaceBenchmark,
): 'slow' | 'optimal' | 'fast' | null {
  if (speed === null || !Number.isFinite(speed)) {
    return null;
  }
  if (speed < benchmark.minOptimal) {
    return 'slow';
  }
  if (speed > benchmark.maxOptimal) {
    return 'fast';
  }
  return 'optimal';
}

/** Maps a target language code to its canonical speaking rate unit (`wpm`, `spm`, or `cpm`). */
export function getSpeedUnitForLanguage(language: LanguageCode): SessionRecord['speedUnit'] {
  const normalized = language.toLowerCase();
  if (normalized === 'zh' || normalized === 'ko') {
    return 'spm';
  }
  if (normalized === 'ja') {
    return 'cpm';
  }
  return 'wpm';
}

/** Counts spoken units (`words`, `Hanzi/Hangul syllables + code-switched Latin/digits`, or `Kana+Kanji chars`) per `SPEC-SCORE-01` §2.2. */
export function countSpeechTokens(language: LanguageCode, transcriptText: string): number {
  const text = transcriptText.trim();
  if (text.length === 0) {
    return 0;
  }

  const normalized = language.toLowerCase();
  if (normalized === 'zh') {
    const hanziCount = text.match(HANZI_REGEX)?.length ?? 0;
    const latinOrDigitCount = text.match(LATIN_OR_DIGIT_TOKEN_REGEX)?.length ?? 0;
    return hanziCount + latinOrDigitCount;
  }
  if (normalized === 'ko') {
    const hangulCount = text.match(HANGUL_REGEX)?.length ?? 0;
    const latinOrDigitCount = text.match(LATIN_OR_DIGIT_TOKEN_REGEX)?.length ?? 0;
    return hangulCount + latinOrDigitCount;
  }
  if (normalized === 'ja') {
    const kanaKanjiCount = text.match(JAPANESE_KANA_KANJI_REGEX)?.length ?? 0;
    const latinOrDigitCount = text.match(LATIN_OR_DIGIT_TOKEN_REGEX)?.length ?? 0;
    return kanaKanjiCount + latinOrDigitCount;
  }

  return text.split(/\s+/).filter((token) => WORD_CHAR_REGEX.test(token)).length;
}

/**
 * Calculates speaking rate (`WPM` for `en`, `SPM` for `zh`/`ko`, `CPM` for `ja`).
 * Returns `speedMetric: null` when `activeSpeakingSec < 6` to prevent small-denominator distortion.
 */
export function calculateSpeedMetric(
  language: LanguageCode,
  transcriptText: string,
  activeSpeakingSec: number,
  speedUnitOverride?: SessionRecord['speedUnit'],
): SpeedMetricResult {
  const speedUnit = speedUnitOverride ?? getSpeedUnitForLanguage(language);
  const tokenCount = countSpeechTokens(language, transcriptText);

  if (
    !Number.isFinite(activeSpeakingSec) ||
    activeSpeakingSec < MIN_ACTIVE_SPEAKING_SEC_FOR_SPEED
  ) {
    return {
      speedMetric: null,
      speedUnit,
      tokenCount,
    };
  }

  const rate = Math.round((tokenCount * 60) / activeSpeakingSec);
  return {
    speedMetric: rate,
    speedUnit,
    tokenCount,
  };
}
