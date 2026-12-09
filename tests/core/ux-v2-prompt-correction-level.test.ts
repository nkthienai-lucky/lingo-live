import { describe, expect, it } from 'vitest';
import { compileLiveSystemInstruction } from '../../src/core/gemini/PromptBuilder';
import type { CorrectionLevel, TrainingMode } from '../../src/core/storage/types';

function compile(mode: TrainingMode, correctionLevel?: CorrectionLevel) {
  return compileLiveSystemInstruction({
    language: 'en',
    track: 'everyday',
    targetBand: 'B1',
    mode,
    ...(correctionLevel ? { correctionLevel } : {}),
  });
}

describe('UX-BM-03: correction level per mode', () => {
  it('Roleplay + light: implicit recast inside the reply, everything else deferred to Debrief', () => {
    const prompt = compile('roleplay', 'light');
    expect(prompt).toContain('[Correction Policy]');
    expect(prompt).toMatch(/recast/i);
    expect(prompt).toMatch(/never interrupt/i);
    expect(prompt).toMatch(/Debrief/);
    expect(prompt).not.toMatch(/retry/i);
  });

  it('Roleplay + none: no recast at all', () => {
    const prompt = compile('roleplay', 'none');
    expect(prompt).toContain('[Correction Policy]');
    expect(prompt).toMatch(/Do NOT correct or recast/);
  });

  it('Roleplay + thorough: recasts every notable error but still never interrupts', () => {
    const prompt = compile('roleplay', 'thorough');
    expect(prompt).toMatch(/every notable error/i);
    expect(prompt).toMatch(/never interrupt/i);
  });

  it('Coach + light: elicitation, asks the learner to retry exactly once', () => {
    const prompt = compile('coach', 'light');
    expect(prompt).toContain('[Correction Policy]');
    expect(prompt).toMatch(/retry (it )?ONCE/i);
  });

  it('Coach + none: no correction request', () => {
    expect(compile('coach', 'none')).toMatch(/Do NOT correct or recast/);
  });

  it('Coach + thorough: up to two errors, one retry each', () => {
    expect(compile('coach', 'thorough')).toMatch(/up to 2 errors/i);
  });

  it.each(['none', 'light', 'thorough'] as const)(
    'Exam Sim never corrects, whatever the setting (%s)',
    (level) => {
      const prompt = compile('exam_sim', level);
      expect(prompt).not.toContain('[Correction Policy]');
      expect(prompt).toContain('NO error corrections');
    },
  );

  it('modes that do not correct live get no policy block', () => {
    for (const mode of ['diary', 'drill_432', 'retell', 'shadowing', 'interpret'] as const) {
      expect(compile(mode, 'thorough')).not.toContain('[Correction Policy]');
    }
  });

  it('without a level the prompt is unchanged (backward compatible)', () => {
    expect(compile('coach')).not.toContain('[Correction Policy]');
  });
});
