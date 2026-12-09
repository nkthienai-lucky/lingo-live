import { describe, expect, it } from 'vitest';
import { compileLiveSystemInstruction } from '../../src/core/gemini/PromptBuilder';

const VI_TIP_PHRASE = /Vietnamese tip/i;

function pronunciation(over: { track: 'beginner' | 'everyday'; targetBand: string }) {
  return compileLiveSystemInstruction({
    language: 'en',
    track: over.track,
    targetBand: over.targetBand,
    mode: 'pronunciation',
  });
}

describe('UX-MODE-18 / OD-06: Pronunciation audio is pure target language for A0 (BR-08)', () => {
  it.each([
    ['beginner track', { track: 'beginner', targetBand: 'A1' }],
    ['A0 band', { track: 'everyday', targetBand: 'A0' }],
  ] as const)('%s: no instruction to add a Vietnamese tip to the audio', (_label, over) => {
    const prompt = pronunciation(over);
    expect(prompt).not.toMatch(VI_TIP_PHRASE);
    expect(prompt).not.toContain('in parentheses');
    expect(prompt).toContain('Output PURE English only on the AI audio stream');
    expect(prompt).toMatch(/NEVER speak Vietnamese/);
    expect(prompt).toContain('<read_aloud>');
  });

  it('A0: the Vietnamese tip is declared as UI-only text', () => {
    expect(pronunciation({ track: 'beginner', targetBand: 'A0' })).toMatch(
      /Vietnamese .*UI text only/i,
    );
  });

  it('B1 keeps the ultra-short Vietnamese tip unchanged', () => {
    const prompt = pronunciation({ track: 'everyday', targetBand: 'B1' });
    expect(prompt).toContain('add 1 ultra-short Vietnamese tip in parentheses');
    expect(prompt).toContain('[4. Pronunciation Audio & Tip Rule]');
  });
});
