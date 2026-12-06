import type { LanguageCode, SessionRecord } from '../storage/types';

export const MIN_ACTIVE_SPEAKING_SEC_FOR_SPEED = 6;

const HANZI_REGEX = /[\u4e00-\u9fff]/g;
const HANGUL_REGEX = /[\uac00-\ud7af]/g;
const JAPANESE_KANA_KANJI_REGEX = /[\u3041-\u309f\u30a1-\u30fa\u30fc\u4e00-\u9fff]/g;
const WORD_CHAR_REGEX = /[\p{L}\p{N}]/u;

/** Computed speaking speed metric (`WPM` / `SPM` / `CPM`) and unit count. */
export interface SpeedMetricResult {
  speedMetric: number | null;
  speedUnit: SessionRecord['speedUnit'];
  tokenCount: number;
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

/** Counts spoken units (`words`, `Hanzi/Hangul syllables`, or `Kana+Kanji chars`) per `SPEC-SCORE-01` §2.2. */
export function countSpeechTokens(language: LanguageCode, transcriptText: string): number {
  const text = transcriptText.trim();
  if (text.length === 0) {
    return 0;
  }

  const normalized = language.toLowerCase();
  if (normalized === 'zh') {
    return text.match(HANZI_REGEX)?.length ?? 0;
  }
  if (normalized === 'ko') {
    return text.match(HANGUL_REGEX)?.length ?? 0;
  }
  if (normalized === 'ja') {
    return text.match(JAPANESE_KANA_KANJI_REGEX)?.length ?? 0;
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
