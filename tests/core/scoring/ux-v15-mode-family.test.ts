import { describe, expect, it } from 'vitest';
import type { TrainingMode } from '../../../src/core/storage/types';
import { modeFamilyOf, type ModeFamily } from '../../../src/core/scoring/modeFamily';

/** Spec §5.1 mode family table (visual-v3), verbatim. Checkpoint will map to 'exam'. */
const EXPECTED: Record<TrainingMode, ModeFamily> = {
  roleplay: 'talk',
  debate: 'talk',
  diary: 'talk',
  coach: 'sound',
  pronunciation: 'sound',
  shadowing: 'sound',
  exam_sim: 'exam',
  placement: 'exam',
  drill_432: 'reflex',
  reflex: 'reflex',
  retell: 'reflex',
  interpret: 'reflex',
};

describe('modeFamilyOf (spec §5.1)', () => {
  it('modeFamilyOf covers every TrainingMode', () => {
    expect(modeFamilyOf('roleplay')).toBe('talk');
    expect(modeFamilyOf('pronunciation')).toBe('sound');
    expect(modeFamilyOf('placement')).toBe('exam');
    expect(modeFamilyOf('interpret')).toBe('reflex');
  });

  it('maps all 12 modes exactly as the family table', () => {
    expect(Object.keys(EXPECTED)).toHaveLength(12);
    for (const [mode, family] of Object.entries(EXPECTED) as [TrainingMode, ModeFamily][]) {
      expect(modeFamilyOf(mode), mode).toBe(family);
    }
  });
});
