import type {
  CefrLevel,
  ExamPack,
  LanguageCode,
  SpeakingDomainId,
} from '../../../core/storage/types';

export const CEFR_LEVELS: ReadonlyArray<CefrLevel> = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];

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
  },
  zh: {
    A0: 'A0 (Khởi đầu)',
    A1: 'A1 (HSK 1)',
    A2: 'A2 (HSK 2)',
    B1: 'B1 (HSK 3-4)',
    B2: 'B2 (HSK 5)',
    C1: 'C1 (HSK 6)',
  },
  ja: {
    A0: 'A0 (Kana)',
    A1: 'A1 (N5)',
    A2: 'A2 (N4)',
    B1: 'B1 (N3)',
    B2: 'B2 (N2)',
    C1: 'C1 (N1)',
  },
  ko: {
    A0: 'A0 (Hangul)',
    A1: 'A1 (TOPIK 1)',
    A2: 'A2 (TOPIK 2)',
    B1: 'B1 (TOPIK 3)',
    B2: 'B2 (TOPIK 4-5)',
    C1: 'C1 (TOPIK 6)',
  },
};

export function formatLevelBadge(language: LanguageCode, level: CefrLevel): string {
  const table = LEVEL_LABELS_BY_LANG[language.toLowerCase()];
  return table ? table[level] : level;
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
