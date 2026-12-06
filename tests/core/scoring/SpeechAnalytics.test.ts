import { describe, expect, it } from 'vitest';
import { ActiveSpeakingCalculator } from '../../../src/core/scoring/ActiveSpeakingCalculator';
import {
  calculateSpeedMetric,
  countSpeechTokens,
  getSpeedUnitForLanguage,
} from '../../../src/core/scoring/WpmSpmCpmCalculator';

describe('ActiveSpeakingCalculator (TC-14, Review Focus #4)', () => {
  it('does not inflate noiseFloor on initial 0-200ms loud speech at PTT down and accumulates activeSpeakingSec', () => {
    const calc = new ActiveSpeakingCalculator();
    expect(calc.noiseFloor).toBeCloseTo(0.004, 6);
    expect(calc.speechThreshold).toBeCloseTo(0.01, 6);

    // Initial 0-200ms (2 x 100ms frames) loud speech right at PTT down (rmsEnergy = 0.25 >= 0.05)
    expect(calc.pushFrame({ rmsEnergy: 0.25, isMicGateOpen: true, isAiPlaying: false })).toBe(true);
    expect(calc.pushFrame({ rmsEnergy: 0.25, isMicGateOpen: true, isAiPlaying: false })).toBe(true);

    // noiseFloor must remain uninflated (still 0.004, strictly <= 0.04)
    expect(calc.noiseFloor).toBeCloseTo(0.004, 6);
    expect(calc.noiseFloor).toBeLessThanOrEqual(0.04);

    // Next 8 frames of normal speech (rmsEnergy = 0.03) should still exceed speechThreshold and accumulate 1.0s total
    for (let i = 0; i < 8; i += 1) {
      expect(calc.pushFrame({ rmsEnergy: 0.03, isMicGateOpen: true, isAiPlaying: false })).toBe(
        true,
      );
    }

    expect(calc.noiseFloor).toBeLessThanOrEqual(0.04);
    expect(calc.activeSpeakingSec).toBeCloseTo(1.0, 5);
    expect(calc.activeSpeakingMinutes).toBeCloseTo(1.0 / 60, 6);
  });

  it('clamps adaptive noiseFloor EMA strictly within [0.002, 0.04]', () => {
    const lowCalc = new ActiveSpeakingCalculator();
    for (let i = 0; i < 200; i += 1) {
      lowCalc.pushFrame({ rmsEnergy: 0.0001, isMicGateOpen: true, isAiPlaying: false });
    }
    expect(lowCalc.noiseFloor).toBeGreaterThanOrEqual(0.002);
    expect(lowCalc.noiseFloor).toBeCloseTo(0.002, 4);
    expect(lowCalc.speechThreshold).toBeCloseTo(0.01, 6);

    const highCalc = new ActiveSpeakingCalculator();
    for (let i = 0; i < 400; i += 1) {
      highCalc.pushFrame({ rmsEnergy: 0.049, isMicGateOpen: true, isAiPlaying: false });
    }
    expect(highCalc.noiseFloor).toBeLessThanOrEqual(0.04);
    expect(highCalc.noiseFloor).toBeCloseTo(0.04, 4);
    expect(highCalc.speechThreshold).toBeCloseTo(0.1, 4);
  });

  it('applies 300ms hangover debounce and resets hangover to 0 immediately on !isMicGateOpen or isAiPlaying', () => {
    const calc = new ActiveSpeakingCalculator();

    // 1 active frame starts 300ms hangover
    expect(calc.pushFrame({ rmsEnergy: 0.08, isMicGateOpen: true, isAiPlaying: false })).toBe(true);
    expect(calc.hangoverMs).toBe(300);

    // 3 quiet frames (300ms) stay active via hangover
    expect(calc.pushFrame({ rmsEnergy: 0.003, isMicGateOpen: true, isAiPlaying: false })).toBe(
      true,
    );
    expect(calc.hangoverMs).toBe(200);
    expect(calc.pushFrame({ rmsEnergy: 0.003, isMicGateOpen: true, isAiPlaying: false })).toBe(
      true,
    );
    expect(calc.hangoverMs).toBe(100);
    expect(calc.pushFrame({ rmsEnergy: 0.003, isMicGateOpen: true, isAiPlaying: false })).toBe(
      true,
    );
    expect(calc.hangoverMs).toBe(0);

    // 4th quiet frame is outside hangover
    expect(calc.pushFrame({ rmsEnergy: 0.003, isMicGateOpen: true, isAiPlaying: false })).toBe(
      false,
    );
    expect(calc.activeSpeakingSec).toBeCloseTo(0.4, 5);

    // Re-trigger hangover then interrupt with isAiPlaying === true
    expect(calc.pushFrame({ rmsEnergy: 0.08, isMicGateOpen: true, isAiPlaying: false })).toBe(true);
    expect(calc.hangoverMs).toBe(300);
    expect(calc.pushFrame({ rmsEnergy: 0.08, isMicGateOpen: true, isAiPlaying: true })).toBe(false);
    expect(calc.hangoverMs).toBe(0);

    // Once AI stops, quiet frame must NOT bleed over from previous hangover
    expect(calc.pushFrame({ rmsEnergy: 0.003, isMicGateOpen: true, isAiPlaying: false })).toBe(
      false,
    );

    // Re-trigger hangover then close mic gate
    expect(calc.pushFrame({ rmsEnergy: 0.08, isMicGateOpen: true, isAiPlaying: false })).toBe(true);
    expect(calc.hangoverMs).toBe(300);
    expect(calc.pushFrame({ rmsEnergy: 0.08, isMicGateOpen: false, isAiPlaying: false })).toBe(
      false,
    );
    expect(calc.hangoverMs).toBe(0);

    // Total should be 0.4 + 0.1 + 0.1 = 0.6s
    expect(calc.activeSpeakingSec).toBeCloseTo(0.6, 5);
  });
});

describe('WpmSpmCpmCalculator (TC-18)', () => {
  it('returns null speedMetric when activeSpeakingSec < 6', () => {
    const res = calculateSpeedMetric('en', 'one two three four five six seven eight', 4);
    expect(res.speedMetric).toBeNull();
    expect(res.speedUnit).toBe('wpm');
    expect(res.tokenCount).toBe(8);

    expect(calculateSpeedMetric('ja', '今日はいい天気ですね', 5.9).speedMetric).toBeNull();
    expect(calculateSpeedMetric('zh', '你好世界', 0).speedMetric).toBeNull();
  });

  it('computes WPM for English, SPM for Chinese/Korean, and CPM for Japanese', () => {
    // EN: 25 words in 10s -> 150 WPM
    const enText = Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(' ');
    const enRes = calculateSpeedMetric('en', enText, 10);
    expect(enRes).toEqual({ speedMetric: 150, speedUnit: 'wpm', tokenCount: 25 });

    // ZH: 30 Hanzi in 10s -> 180 SPM (punctuation ignored)
    const zhText = `${'你好世界中国'.repeat(5)}，！`; // 6 * 5 = 30 Hanzi
    const zhRes = calculateSpeedMetric('zh', zhText, 10);
    expect(zhRes).toEqual({ speedMetric: 180, speedUnit: 'spm', tokenCount: 30 });

    // KO: 20 Hangul syllables in 10s -> 120 SPM
    const koText = `${'안녕하세요'.repeat(4)}!`; // 5 * 4 = 20 Hangul
    const koRes = calculateSpeedMetric('ko', koText, 10);
    expect(koRes).toEqual({ speedMetric: 120, speedUnit: 'spm', tokenCount: 20 });

    // JA: 40 Kana+Kanji in 10s -> 240 CPM (punctuation ignored)
    const jaText = `${'今日はいい天気ですね'.repeat(4)}。`; // 10 * 4 = 40 Kana+Kanji
    const jaRes = calculateSpeedMetric('ja', jaText, 10);
    expect(jaRes).toEqual({ speedMetric: 240, speedUnit: 'cpm', tokenCount: 40 });
  });

  it('exposes unit lookup and token counter helpers', () => {
    expect(getSpeedUnitForLanguage('en')).toBe('wpm');
    expect(getSpeedUnitForLanguage('zh')).toBe('spm');
    expect(getSpeedUnitForLanguage('ko')).toBe('spm');
    expect(getSpeedUnitForLanguage('ja')).toBe('cpm');
    expect(countSpeechTokens('en', '   ...  ')).toBe(0);
    expect(countSpeechTokens('ja', 'コーヒーを飲みます。')).toBe(9);
  });

  it('respects optional speedUnitOverride for custom LanguageProfile configurations', () => {
    const res = calculateSpeedMetric('fr', 'bonjour tout le monde ici', 10, 'cpm');
    expect(res).toEqual({ speedMetric: 30, speedUnit: 'cpm', tokenCount: 5 });
  });
});
