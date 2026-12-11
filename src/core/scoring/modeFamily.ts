import type { TrainingMode } from '../storage/types';

/** Visual mode family (spec visual-v3 §5.1): colour for identification only, never state. */
export type ModeFamily = 'talk' | 'sound' | 'exam' | 'reflex';

/**
 * Maps a `TrainingMode` to its family (spec §5.1 table). Exhaustive: adding a mode without a
 * family fails to compile. A future Checkpoint belongs to `'exam'`.
 */
export function modeFamilyOf(mode: TrainingMode): ModeFamily {
  switch (mode) {
    case 'roleplay':
    case 'debate':
    case 'diary':
      return 'talk';
    case 'coach':
    case 'pronunciation':
    case 'shadowing':
      return 'sound';
    case 'exam_sim':
    case 'placement':
      return 'exam';
    case 'drill_432':
    case 'reflex':
    case 'retell':
    case 'interpret':
      return 'reflex';
    default: {
      const unreachable: never = mode;
      throw new Error(`Unknown training mode: ${String(unreachable)}`);
    }
  }
}
