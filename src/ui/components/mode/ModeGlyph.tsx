import type { TrainingMode } from '../../../core/storage/types';
import { MODE_ICONS } from './modeVisuals';

/**
 * Decorative icon of a mode (`UX-1.8`). Its own lazy chunk on the Stage so the twelve icons do not
 * count against the `StageScreen` budget; the disc around it is drawn before it arrives.
 */
export function ModeGlyph({ mode, className }: { mode: TrainingMode; className?: string }) {
  const Icon = MODE_ICONS[mode];
  return Icon ? <Icon aria-hidden="true" className={className} /> : null;
}

export default ModeGlyph;
