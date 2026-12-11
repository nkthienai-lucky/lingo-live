import type {
  CatalogSituation,
  CefrLevel,
  ExamPack,
  SpeakingDomainId,
  TrainingMode,
} from '../../../core/storage/types';

export const CEFR_LEVELS: ReadonlyArray<CefrLevel> = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const SPEAKING_DOMAINS: ReadonlyArray<SpeakingDomainId> = [
  'daily_life',
  'food_shopping',
  'travel_transport',
  'health_emergency',
  'social_friends',
  'study_campus',
  'workplace_meetings',
  'job_interview',
  'business_negotiation',
  'tech_projects',
  'culture_media',
  'society_debate',
];

/** Band an exam pack is practiced at (shared by Explore, Home and the AI exam generator). */
export const DEFAULT_BAND_BY_EXAM_TYPE: Record<ExamPack['examType'], string> = {
  toeic_speaking: 'TOEIC 140+',
  ielts_speaking: 'IELTS 6.5',
  hskk_basic: 'HSK 1',
  hskk_inter: 'HSK 3',
  hskk_adv: 'HSK 5',
  topik_speaking: 'TOPIK 2',
  bjt: 'J3',
};

/**
 * Lower-cases and strips combining marks (plus `đ -> d`) so Vietnamese search ignores diacritics
 * (`UX-NAV-27`). Recomposes to NFC so Hangul/kana stay comparable.
 */
export function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFC')
    .toLowerCase();
}

/** Modes a catalog card can start without extra setup (a debate needs a motion, a drill a timer...). */
const CARD_START_MODES: ReadonlySet<TrainingMode> = new Set(['roleplay', 'coach']);

/**
 * Mode a catalog card starts with (`UX-NAV-23`): the situation's own first recommended mode, not
 * whatever mode was last picked elsewhere. Falls back to the current mode, then to roleplay.
 */
export function pickCardMode(
  situation: Pick<CatalogSituation, 'recommendedModes'>,
  fallback: TrainingMode,
): 'roleplay' | 'coach' {
  const first = situation.recommendedModes?.[0];
  if (first && CARD_START_MODES.has(first)) {
    return first as 'roleplay' | 'coach';
  }
  return CARD_START_MODES.has(fallback) ? (fallback as 'roleplay' | 'coach') : 'roleplay';
}
