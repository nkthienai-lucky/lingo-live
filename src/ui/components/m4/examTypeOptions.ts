import type { ExamPack, LanguageCode } from '../../../core/storage/types';
import type { LocaleKey } from '../../../locales';

export interface ExamTypeOption {
  examType: ExamPack['examType'];
  language: LanguageCode;
  /** `uxHome.aiExamModal.exam_type.*` entry (lazy `home` fragment, loaded with the AI exam modal). */
  labelKey: LocaleKey;
}

export const EXAM_TYPE_OPTIONS: ReadonlyArray<ExamTypeOption> = [
  {
    examType: 'toeic_speaking',
    language: 'en',
    labelKey: 'uxHome.aiExamModal.exam_type.toeic_speaking',
  },
  {
    examType: 'ielts_speaking',
    language: 'en',
    labelKey: 'uxHome.aiExamModal.exam_type.ielts_speaking',
  },
  { examType: 'hskk_basic', language: 'zh', labelKey: 'uxHome.aiExamModal.exam_type.hskk_basic' },
  { examType: 'hskk_inter', language: 'zh', labelKey: 'uxHome.aiExamModal.exam_type.hskk_inter' },
  { examType: 'hskk_adv', language: 'zh', labelKey: 'uxHome.aiExamModal.exam_type.hskk_adv' },
  {
    examType: 'topik_speaking',
    language: 'ko',
    labelKey: 'uxHome.aiExamModal.exam_type.topik_speaking',
  },
  { examType: 'bjt', language: 'ja', labelKey: 'uxHome.aiExamModal.exam_type.bjt' },
];
