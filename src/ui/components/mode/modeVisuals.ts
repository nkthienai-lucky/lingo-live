import {
  AudioLines,
  BookOpenText,
  ClipboardCheck,
  Gauge,
  GraduationCap,
  Languages,
  MessagesSquare,
  NotebookPen,
  Repeat,
  Scale,
  Timer,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { modeFamilyOf, type ModeFamily } from '../../../core/scoring/modeFamily';
import type { TrainingMode } from '../../../core/storage/types';

/**
 * Visual identity of a speaking mode (`UX-1.8`, `SPEC-UX-01` §4.20): one icon per mode plus its
 * family colour. The icon is decorative (`aria-hidden`); the mode name is always written next to it.
 */
export const MODE_ICONS: Record<TrainingMode, LucideIcon> = {
  roleplay: MessagesSquare,
  debate: Scale,
  diary: NotebookPen,
  coach: GraduationCap,
  pronunciation: AudioLines,
  shadowing: Repeat,
  exam_sim: ClipboardCheck,
  placement: Gauge,
  drill_432: Timer,
  reflex: Zap,
  retell: BookOpenText,
  interpret: Languages,
};

export function modeVisual(mode: TrainingMode): { icon: LucideIcon; family: ModeFamily } {
  return { icon: MODE_ICONS[mode] ?? MessagesSquare, family: modeFamilyOf(mode) };
}
