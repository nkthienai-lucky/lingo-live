import { Languages, MessageSquare, Mic, Timer, type LucideIcon } from 'lucide-react';
import type { MistakeCategory } from '../../../core/storage/types';
import { getMistakeCategoryLabel } from '../../utils/mistakeLabels';

const CATEGORY_ICON: Record<MistakeCategory, LucideIcon> = {
  ending_sound: Mic,
  tone: Mic,
  pitch_mora: Mic,
  particle: Languages,
  honorifics: Languages,
  grammar_tense: Languages,
  word_choice: MessageSquare,
  fluency_filler: Timer,
};

/** Mistake-group chip: icon + label so the group never depends on colour alone (`UX-DBF-26`). */
export function CategoryChip({ category }: { category: MistakeCategory }) {
  const Icon = CATEGORY_ICON[category] ?? MessageSquare;
  return (
    <span
      data-testid="mistake-category-chip"
      className="inline-flex items-center gap-1 rounded-md bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]"
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {getMistakeCategoryLabel(category)}
    </span>
  );
}
