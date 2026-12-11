import { describe, expect, it } from 'vitest';
import {
  BUILTIN_EN_PROFILE,
  BUILTIN_JA_PROFILE,
  BUILTIN_KO_PROFILE,
  BUILTIN_ZH_PROFILE,
} from '../../../src/core/languages/LanguageRegistry';
import { mapBandToCefrFloor } from '../../../src/core/languages/bandCefrFloor';
import type { CefrLevel } from '../../../src/core/storage/types';

describe('mapBandToCefrFloor (WP-1.5c)', () => {
  it('maps the brief reference bands', () => {
    expect(mapBandToCefrFloor('en', 'IELTS 6.5')).toBe('B2');
    expect(mapBandToCefrFloor('en', 'TOEIC 140+')).toBe('B1');
    expect(mapBandToCefrFloor('zh', 'HSK 4')).toBe('B1'); // between HSK 3 (B1) and HSK 5 (B2) -> floor
    expect(mapBandToCefrFloor('ja', 'N3')).toBe('B1');
    expect(mapBandToCefrFloor('ko', 'TOPIK 6')).toBe('C1');
    expect(mapBandToCefrFloor('en', 'B1+')).toBe('B1');
    expect(mapBandToCefrFloor('vi-custom', 'whatever')).toBe('A0');
  });

  const TABLE: Record<'en' | 'zh' | 'ja' | 'ko', Record<string, CefrLevel>> = {
    en: {
      A0: 'A0',
      A1: 'A1',
      A2: 'A2',
      B1: 'B1',
      B2: 'B2',
      C1: 'C1',
      C2: 'C2',
      'IELTS 5.5': 'B1',
      'IELTS 6.5': 'B2',
      'IELTS 7.5': 'C1',
      'IELTS 8.5': 'C2',
      'TOEIC 140+': 'B1',
      'TOEIC 180+': 'C1',
    },
    zh: {
      A0: 'A0',
      'HSK 1': 'A1',
      'HSK 2': 'A2',
      'HSK 3': 'B1',
      'HSK 4': 'B1',
      'HSK 5': 'B2',
      'HSK 6': 'C1',
      'HSK 7': 'C2',
      'HSK 8': 'C2',
      'HSK 9': 'C2',
    },
    ja: {
      A0: 'A0',
      N5: 'A1',
      N4: 'A2',
      N3: 'B1',
      N2: 'B2',
      N1: 'C1',
      'N1+': 'C2',
      J5: 'A1',
      J4: 'A2',
      J3: 'B1',
      J2: 'B2',
      J1: 'C1',
      'J1+': 'C2',
    },
    ko: {
      A0: 'A0',
      'TOPIK 1': 'A1',
      'TOPIK 2': 'A2',
      'TOPIK 3': 'B1',
      'TOPIK 4': 'B1',
      'TOPIK 5': 'B2',
      'TOPIK 6': 'C1',
    },
  };

  it('covers every built-in band option with the explicit floor table', () => {
    const profiles = [
      BUILTIN_EN_PROFILE,
      BUILTIN_ZH_PROFILE,
      BUILTIN_JA_PROFILE,
      BUILTIN_KO_PROFILE,
    ];
    for (const profile of profiles) {
      const expected = TABLE[profile.code as keyof typeof TABLE];
      expect(Object.keys(expected).sort()).toEqual([...profile.bandOptions].sort());
      for (const band of profile.bandOptions) {
        expect([profile.code, band, mapBandToCefrFloor(profile.code, band)]).toEqual([
          profile.code,
          band,
          expected[band],
        ]);
      }
    }
  });

  it('takes the lowest CEFR for range labels and aliases', () => {
    expect(mapBandToCefrFloor('zh', 'HSK 1-2')).toBe('A1');
    expect(mapBandToCefrFloor('zh', 'HSK 7-9')).toBe('C2');
    expect(mapBandToCefrFloor('zh', 'HSK 7–9')).toBe('C2');
    expect(mapBandToCefrFloor('ko', 'TOPIK I')).toBe('A1');
    expect(mapBandToCefrFloor('ko', 'TOPIK II')).toBe('B1');
    expect(mapBandToCefrFloor('en', 'IELTS 8.0')).toBe('C2');
  });

  it('accepts plain CEFR codes (incl. B1+) for every built-in language', () => {
    expect(mapBandToCefrFloor('zh', 'B1+')).toBe('B1');
    expect(mapBandToCefrFloor('ja', 'B2')).toBe('B2');
    expect(mapBandToCefrFloor('ko', 'C2')).toBe('C1'); // TOPIK tops out at TOPIK 6 = C1 floor
    expect(mapBandToCefrFloor('ja', 'C2')).toBe('C2');
  });

  it('is case/whitespace tolerant on both language and band', () => {
    expect(mapBandToCefrFloor(' ZH ', ' hsk 5 ')).toBe('B2');
    expect(mapBandToCefrFloor('EN', 'ielts 7.5')).toBe('C1');
  });

  it('returns A0 for unknown bands and custom languages instead of a mid-level default', () => {
    expect(mapBandToCefrFloor('en', 'whatever')).toBe('A0');
    expect(mapBandToCefrFloor('zh', 'HSK 99')).toBe('A0');
    expect(mapBandToCefrFloor('ja', 'N6')).toBe('A0');
    expect(mapBandToCefrFloor('ko', '')).toBe('A0');
    expect(mapBandToCefrFloor('vi-custom', 'B2')).toBe('A0');
    expect(mapBandToCefrFloor('__proto__', 'B2')).toBe('A0');
  });
});
