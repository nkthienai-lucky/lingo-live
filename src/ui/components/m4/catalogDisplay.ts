import { getCatalogLevelsForLanguage } from '../../../core/languages/LanguageRegistry';
import type {
  CatalogSituation,
  CefrLevel,
  ExamPack,
  LanguageCode,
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

export const DOMAIN_LABELS_VI: Record<SpeakingDomainId, string> = {
  daily_life: 'Sinh hoạt & Nhà cửa',
  food_shopping: 'Ăn uống & Mua sắm',
  travel_transport: 'Du lịch & Đi lại',
  health_emergency: 'Y tế & Khẩn cấp',
  social_friends: 'Kết bạn & Sở thích',
  study_campus: 'Trường lớp & Học tập',
  workplace_meetings: 'Công sở & Họp',
  job_interview: 'Phỏng vấn & Năng lực',
  business_negotiation: 'Đàm phán & Hợp đồng',
  tech_projects: 'Công nghệ & Kỹ thuật',
  culture_media: 'Văn hóa & Truyền thông',
  society_debate: 'Xã hội & Tranh luận',
};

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
    A0: 'A0 (Khởi đầu)',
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
  const table = LEVEL_LABELS_BY_LANG[language.trim().toLowerCase()];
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

export interface ExamTypeOption {
  examType: ExamPack['examType'];
  language: LanguageCode;
  labelVi: string;
}

export const EXAM_TYPE_OPTIONS: ReadonlyArray<ExamTypeOption> = [
  { examType: 'toeic_speaking', language: 'en', labelVi: 'TOEIC Speaking (Tiếng Anh)' },
  { examType: 'ielts_speaking', language: 'en', labelVi: 'IELTS Speaking (Tiếng Anh)' },
  { examType: 'hskk_basic', language: 'zh', labelVi: 'HSKK Sơ cấp (Tiếng Trung)' },
  { examType: 'hskk_inter', language: 'zh', labelVi: 'HSKK Trung cấp (Tiếng Trung)' },
  { examType: 'hskk_adv', language: 'zh', labelVi: 'HSKK Cao cấp (Tiếng Trung)' },
  { examType: 'topik_speaking', language: 'ko', labelVi: 'TOPIK Speaking (Tiếng Hàn)' },
  { examType: 'bjt', language: 'ja', labelVi: 'BJT Business Japanese (Tiếng Nhật)' },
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
