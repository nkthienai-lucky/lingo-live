import '../../locales/lazy/components';
import type { MistakeCategory } from '../../core/storage/types';
import { t } from '../../locales';

const CATEGORY_LABEL_KEYS: Record<
  MistakeCategory,
  `components.mistakeBankPanel.categories.${MistakeCategory}`
> = {
  ending_sound: 'components.mistakeBankPanel.categories.ending_sound',
  tone: 'components.mistakeBankPanel.categories.tone',
  pitch_mora: 'components.mistakeBankPanel.categories.pitch_mora',
  particle: 'components.mistakeBankPanel.categories.particle',
  honorifics: 'components.mistakeBankPanel.categories.honorifics',
  grammar_tense: 'components.mistakeBankPanel.categories.grammar_tense',
  word_choice: 'components.mistakeBankPanel.categories.word_choice',
  fluency_filler: 'components.mistakeBankPanel.categories.fluency_filler',
};

/** Returns the localized Vietnamese label for a canonical `MistakeCategory`. */
export function getMistakeCategoryLabel(category: MistakeCategory): string {
  const key = CATEGORY_LABEL_KEYS[category];
  return key ? t(key) : category;
}
