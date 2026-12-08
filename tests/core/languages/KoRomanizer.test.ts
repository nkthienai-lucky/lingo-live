import { describe, expect, it } from 'vitest';
import { romanizeKorean, romanizeKoreanWithRules } from '../../../src/core/languages/KoRomanizer';

describe('KoRomanizer (TC-25, FR-08)', () => {
  const GOLDEN_FIXTURE: ReadonlyArray<{ ko: string; rr: string; rule: string }> = [
    // Basic decomposition & vowel/consonant mapping
    { ko: '안녕하세요', rr: 'an-nyeong-ha-se-yo', rule: 'basic' },
    { ko: '바나나', rr: 'ba-na-na', rule: 'basic' },
    { ko: '커피', rr: 'keo-pi', rule: 'basic' },
    { ko: '영어', rr: 'yeong-eo', rule: 'ng-no-liaison' },

    // Rule 1: Liaison (연음) + double batchim + palatalization
    { ko: '한국어', rr: 'han-gu-geo', rule: 'liaison' },
    { ko: '음악', rr: 'eu-mak', rule: 'liaison' },
    { ko: '이름이 뭐예요?', rr: 'i-reu-mi mwo-ye-yo?', rule: 'liaison+punctuation' },
    { ko: '한국에 있어요', rr: 'han-gu-ge i-sseo-yo', rule: 'liaison' },
    { ko: '같이 가요', rr: 'ga-chi ga-yo', rule: 'liaison+palatalization' },
    { ko: '책을 읽어요', rr: 'chae-geul il-geo-yo', rule: 'double-batchim-liaison' },
    { ko: '시간이 없어요', rr: 'si-ga-ni eop-seo-yo', rule: 'double-batchim-liaison' },
    { ko: '앉아 주세요', rr: 'an-ja ju-se-yo', rule: 'double-batchim-liaison' },

    // Rule 2: Nasalization (비음화)
    { ko: '감사합니다', rr: 'gam-sa-ham-ni-da', rule: 'nasalization' },
    { ko: '한국말', rr: 'han-gung-mal', rule: 'nasalization' },
    { ko: '작년', rr: 'jang-nyeon', rule: 'nasalization' },
    { ko: '밥을 먹는다', rr: 'ba-beul meong-neun-da', rule: 'liaison+nasalization' },
    { ko: '국립 박물관', rr: 'gung-nip bang-mul-gwan', rule: 'nasalization-r-to-n' },

    // Rule 3: Liquid assimilation (유음화)
    { ko: '신라', rr: 'sil-la', rule: 'liquid-assimilation' },
    { ko: '연락 주세요', rr: 'yeol-lak ju-se-yo', rule: 'liquid-assimilation' },
    { ko: '칼날', rr: 'kal-lal', rule: 'liquid-assimilation' },

    // Rule 4: Aspiration (거센소리되기) + ㅎ deletion before vowel + ㄷ/ㅌ+히 palatalization
    { ko: '좋다', rr: 'jo-ta', rule: 'aspiration' },
    { ko: '축하합니다', rr: 'chu-ka-ham-ni-da', rule: 'aspiration+nasalization' },
    { ko: '어떻게 지내세요?', rr: 'eo-tteo-ke ji-nae-se-yo?', rule: 'aspiration' },
    { ko: '사람이 많다', rr: 'sa-ra-mi man-ta', rule: 'double-batchim-aspiration' },
    { ko: '닫히다', rr: 'da-chi-da', rule: 'd-hi-palatalization' },
    { ko: '굳히다', rr: 'gu-chi-da', rule: 'd-hi-palatalization' },
    { ko: '읊히다', rr: 'eul-pi-da', rule: 'lp-h-aspiration' },
    { ko: '좋아요! Seoul 2026', rr: 'jo-a-yo! Seoul 2026', rule: 'h-drop+non-hangul' },
  ];

  it('matches the 25-item golden Revised Romanization fixture (TC-25)', () => {
    expect(GOLDEN_FIXTURE.length).toBeGreaterThanOrEqual(20);
    for (const item of GOLDEN_FIXTURE) {
      expect(romanizeKorean(item.ko), `Failed on [${item.rule}] ${item.ko}`).toBe(item.rr);
    }
  });

  it('keeps empty strings, ASCII, numbers, and punctuation untouched', () => {
    expect(romanizeKorean('')).toBe('');
    expect(romanizeKorean('   ')).toBe('   ');
    expect(romanizeKorean('Hello, 123!')).toBe('Hello, 123!');
    expect(romanizeKorean('서울 -> 부산 (KTX)')).toBe('seo-ul -> bu-san (KTX)');
  });

  it('exposes triggered Korean phonological rules cleanly via romanizeKoreanWithRules', () => {
    const nasal = romanizeKoreanWithRules('감사합니다');
    expect(nasal.romanized).toBe('gam-sa-ham-ni-da');
    expect(nasal.rules.map((r) => r.rule)).toContain('비음화');

    const liaisonAndPalatal = romanizeKoreanWithRules('같이 가요');
    expect(liaisonAndPalatal.romanized).toBe('ga-chi ga-yo');
    expect(liaisonAndPalatal.rules.some((r) => r.rule === '구개음화')).toBe(true);

    const liquid = romanizeKoreanWithRules('연락 주세요');
    expect(liquid.rules.some((r) => r.rule === '유음화')).toBe(true);
  });
});
