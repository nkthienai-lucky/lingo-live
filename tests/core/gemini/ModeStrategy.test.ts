import { describe, it, expect } from 'vitest';
import { createModeStrategy } from '../../../src/core/gemini/ModeStrategy';

describe('ModeStrategy', () => {
  it('configures roleplay and coach with 65K TPM, clientContent enabled, and auto-VAD enabled', () => {
    for (const mode of ['roleplay', 'coach'] as const) {
      const strategy = createModeStrategy(mode);
      expect(strategy.mode).toBe(mode);
      expect(strategy.tpmLimit).toBe(65_000);
      expect(strategy.allowClientContent).toBe(true);
      expect(strategy.disableAutoVadDefault).toBe(false);

      const patch = strategy.buildSetupPatch();
      expect(patch).toEqual({
        tpmLimit: 65_000,
        allowClientContent: true,
        disableAutoVad: false,
      });
      expect(patch.translationConfig).toBeUndefined();
    }
  });

  it('disables auto-VAD by default for exam_sim (BR-05) and shadowing (BR-28)', () => {
    for (const mode of ['exam_sim', 'shadowing'] as const) {
      const strategy = createModeStrategy(mode);
      expect(strategy.mode).toBe(mode);
      expect(strategy.tpmLimit).toBe(65_000);
      expect(strategy.allowClientContent).toBe(true);
      expect(strategy.disableAutoVadDefault).toBe(true);
      expect(strategy.buildSetupPatch()).toEqual({
        tpmLimit: 65_000,
        allowClientContent: true,
        disableAutoVad: true,
      });
    }
  });

  it('configures interpret mode with 20K TPM, clientContent disabled, and translationConfig (BR-30)', () => {
    const strategy = createModeStrategy('interpret');
    expect(strategy.mode).toBe('interpret');
    expect(strategy.tpmLimit).toBe(20_000);
    expect(strategy.allowClientContent).toBe(false);
    expect(strategy.disableAutoVadDefault).toBe(false);

    expect(strategy.buildSetupPatch({ targetBcp47: 'cmn-CN' })).toEqual({
      tpmLimit: 20_000,
      allowClientContent: false,
      disableAutoVad: false,
      translationConfig: {
        targetLanguageCode: 'cmn-CN',
        echoTargetLanguage: true,
      },
    });

    expect(strategy.buildSetupPatch()).toEqual({
      tpmLimit: 20_000,
      allowClientContent: false,
      disableAutoVad: false,
      translationConfig: {
        targetLanguageCode: 'en-US',
        echoTargetLanguage: true,
      },
    });
  });

  it('provides sensible 65K defaults for remaining modes including diary auto-VAD lock', () => {
    const diary = createModeStrategy('diary');
    expect(diary.tpmLimit).toBe(65_000);
    expect(diary.allowClientContent).toBe(true);
    expect(diary.disableAutoVadDefault).toBe(true);
    expect(diary.buildSetupPatch().disableAutoVad).toBe(true);

    for (const mode of ['placement', 'drill_432', 'debate'] as const) {
      const strategy = createModeStrategy(mode);
      expect(strategy.mode).toBe(mode);
      expect(strategy.tpmLimit).toBe(65_000);
      expect(strategy.allowClientContent).toBe(true);
      expect(strategy.disableAutoVadDefault).toBe(false);
      expect(strategy.buildSetupPatch()).toEqual({
        tpmLimit: 65_000,
        allowClientContent: true,
        disableAutoVad: false,
      });
    }
  });
});
