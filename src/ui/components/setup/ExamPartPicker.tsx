import type { ExamPack } from '../../../core/storage/types';
import { t, type LocaleKey } from '../../../locales';
import { SelectField } from '../ui/SelectField';

interface PartOption {
  value: string;
  labelKey: LocaleKey;
}

interface PartConfig {
  labelKey: LocaleKey;
  options: ReadonlyArray<PartOption>;
}

const HSKK_LABEL = 'uxHome.setup.examPartLabel.hskk' as const;

/** Exam part filters per exam type (`BR-05` keeps every part available; "all" is the default). */
const EXAM_PART_CONFIG: Partial<Record<ExamPack['examType'], PartConfig>> = {
  toeic_speaking: {
    labelKey: 'components.quickSetupBar.examPartLabel',
    options: [
      { value: 'all', labelKey: 'components.quickSetupBar.examParts.all' },
      { value: 'read_aloud', labelKey: 'components.quickSetupBar.examParts.read_aloud' },
      { value: 'picture', labelKey: 'components.quickSetupBar.examParts.picture' },
      { value: 'questions', labelKey: 'components.quickSetupBar.examParts.questions' },
      { value: 'info', labelKey: 'components.quickSetupBar.examParts.info' },
      { value: 'opinion', labelKey: 'components.quickSetupBar.examParts.opinion' },
    ],
  },
  ielts_speaking: {
    labelKey: 'uxHome.setup.examPartLabel.ielts_speaking',
    options: [
      { value: 'all', labelKey: 'uxHome.examParts.ielts_speaking.all' },
      { value: 'part1', labelKey: 'uxHome.examParts.ielts_speaking.part1' },
      { value: 'part2', labelKey: 'uxHome.examParts.ielts_speaking.part2' },
      { value: 'part3', labelKey: 'uxHome.examParts.ielts_speaking.part3' },
    ],
  },
  hskk_basic: {
    labelKey: HSKK_LABEL,
    options: [
      { value: 'all', labelKey: 'uxHome.examParts.hskk_basic.all' },
      { value: 'repeat', labelKey: 'uxHome.examParts.hskk_basic.repeat' },
      { value: 'quick_answer', labelKey: 'uxHome.examParts.hskk_basic.quick_answer' },
      { value: 'open_question', labelKey: 'uxHome.examParts.hskk_basic.open_question' },
    ],
  },
  hskk_inter: {
    labelKey: HSKK_LABEL,
    options: [
      { value: 'all', labelKey: 'uxHome.examParts.hskk_inter.all' },
      { value: 'repeat', labelKey: 'uxHome.examParts.hskk_inter.repeat' },
      { value: 'picture', labelKey: 'uxHome.examParts.hskk_inter.picture' },
      { value: 'open_question', labelKey: 'uxHome.examParts.hskk_inter.open_question' },
    ],
  },
  hskk_adv: {
    labelKey: HSKK_LABEL,
    options: [
      { value: 'all', labelKey: 'uxHome.examParts.hskk_adv.all' },
      { value: 'repeat_passage', labelKey: 'uxHome.examParts.hskk_adv.repeat_passage' },
      { value: 'read_aloud', labelKey: 'uxHome.examParts.hskk_adv.read_aloud' },
      { value: 'open_question', labelKey: 'uxHome.examParts.hskk_adv.open_question' },
    ],
  },
  topik_speaking: {
    labelKey: 'uxHome.setup.examPartLabel.topik_speaking',
    options: [
      { value: 'all', labelKey: 'uxHome.examParts.topik_speaking.all' },
      { value: 'q1_answer', labelKey: 'uxHome.examParts.topik_speaking.q1_answer' },
      { value: 'q2_picture', labelKey: 'uxHome.examParts.topik_speaking.q2_picture' },
      { value: 'q3_situation', labelKey: 'uxHome.examParts.topik_speaking.q3_situation' },
      { value: 'q4_data', labelKey: 'uxHome.examParts.topik_speaking.q4_data' },
      { value: 'q5_opinion_1', labelKey: 'uxHome.examParts.topik_speaking.q5_opinion_1' },
      { value: 'q6_opinion_2', labelKey: 'uxHome.examParts.topik_speaking.q6_opinion_2' },
    ],
  },
  bjt: {
    labelKey: 'uxHome.setup.examPartLabel.bjt',
    options: [
      { value: 'all', labelKey: 'uxHome.examParts.bjt.all' },
      { value: 'greeting_response', labelKey: 'uxHome.examParts.bjt.greeting_response' },
      { value: 'schedule_info', labelKey: 'uxHome.examParts.bjt.schedule_info' },
      { value: 'apology_proposal', labelKey: 'uxHome.examParts.bjt.apology_proposal' },
      { value: 'business_opinion', labelKey: 'uxHome.examParts.bjt.business_opinion' },
    ],
  },
};

export interface ExamPartPickerProps {
  examType: ExamPack['examType'] | undefined;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Part filter for one exam type; renders nothing for exam types without selectable parts. */
export function ExamPartPicker({ examType, value, onChange, disabled }: ExamPartPickerProps) {
  const config = examType ? EXAM_PART_CONFIG[examType] : undefined;
  if (!config) {
    return null;
  }
  const label = t(config.labelKey);
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
      <SelectField
        aria-label={label}
        value={config.options.some((opt) => opt.value === value) ? value : 'all'}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {config.options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {t(opt.labelKey)}
          </option>
        ))}
      </SelectField>
    </label>
  );
}
