const HANGUL_BASE = 0xac00;
const HANGUL_END = 0xd7a3;

// Index 19 ('l') is an internal sentinel for geminated liquid ㄹ after ㄹ/ㄴ (유음화).
const INITIALS = 'g,kk,n,d,tt,r,m,b,pp,s,ss,,j,jj,ch,k,t,p,h,l'.split(',');

const MEDIALS = 'a,ae,ya,yae,eo,e,yeo,ye,o,wa,wae,oe,yo,u,wo,we,wi,yu,eu,ui,i'.split(',');

const CODA_RR = ',k,k,k,n,n,n,t,l,k,m,l,l,l,p,l,m,p,p,t,t,ng,t,t,k,t,p,t'.split(',');

// Maps single coda indices (excluding ㅇ=21 and ㅎ=27) to their equivalent onset index for liaison.
const TAIL_TO_LEAD: Record<number, number> = {
  1: 0,
  2: 1,
  4: 2,
  7: 3,
  8: 5,
  16: 6,
  17: 7,
  19: 9,
  20: 10,
  22: 12,
  23: 14,
  24: 15,
  25: 16,
  26: 17,
};

// Maps double batchim indices to [remainingCodaTail, movedOnsetLead].
const DOUBLE_SPLIT: Record<number, readonly [number, number]> = {
  3: [1, 9], // ㄳ
  5: [4, 12], // ㄵ
  6: [4, 18], // ㄶ
  9: [8, 0], // ㄺ
  10: [8, 6], // ㄻ
  11: [8, 7], // ㄼ
  12: [8, 9], // ㄽ
  13: [8, 16], // ㄾ
  14: [8, 17], // ㄿ
  15: [8, 18], // ㅀ
  18: [17, 9], // ㅄ
};

const DOUBLE_TO_SINGLE_CODA: Record<number, number> = {
  3: 1,
  5: 4,
  6: 4,
  9: 1,
  10: 16,
  11: 8,
  12: 8,
  13: 8,
  14: 17,
  15: 8,
  18: 17,
};

const H_ASPIRATION_LEAD: Record<number, number> = {
  0: 15, // ㄱ -> ㅋ
  3: 16, // ㄷ -> ㅌ
  7: 17, // ㅂ -> ㅍ
  12: 14, // ㅈ -> ㅊ
  9: 10, // ㅅ -> ㅆ
};

const K_TAILS = new Set([1, 2, 24, 3]);
const T_TAILS = new Set([7, 19, 20, 22, 23, 25]);
const P_TAILS = new Set([17, 26, 18, 14]);

type Syllable = [lead: number, vowel: number, tail: number];

export interface KoPhonologyNote {
  rule: string;
  labelVi: string;
}

type KoPhonologyRuleKey =
  'liaison' | 'nasalization' | 'liquidization' | 'aspiration' | 'palatalization';

const PHONOLOGY_NOTE_BY_KEY: Record<KoPhonologyRuleKey, KoPhonologyNote> = {
  liaison: { rule: '연음', labelVi: 'Nối âm (연음)' },
  nasalization: { rule: '비음화', labelVi: 'Biến âm mũi (비음화)' },
  liquidization: { rule: '유음화', labelVi: 'Âm l/r (유음화)' },
  aspiration: { rule: '거센소리되기', labelVi: 'Âm bật hơi (거센소리)' },
  palatalization: { rule: '구개음화', labelVi: 'Âm vòm hóa (구개음화)' },
};

function applyPairwisePhonology(
  cur: Syllable,
  next: Syllable,
  triggeredRules?: Set<KoPhonologyRuleKey>,
): void {
  const t = cur[2];
  if (t === 0) {
    return;
  }
  const l = next[0];

  // 1. Liaison (연음) before vowel-initial ㅇ (lead === 11)
  if (l === 11) {
    if (t === 21) {
      return;
    }
    if (t === 27) {
      cur[2] = 0;
      return;
    }
    const split = DOUBLE_SPLIT[t];
    if (split) {
      if (split[1] === 18) {
        cur[2] = 0;
        next[0] = TAIL_TO_LEAD[split[0]];
      } else {
        cur[2] = split[0];
        next[0] = split[1];
      }
      triggeredRules?.add('liaison');
      return;
    }
    // Palatalization (구개음화): ㄷ/ㅌ + ㅣ -> ㅈ/ㅊ
    if (next[1] === 20 && (t === 7 || t === 25)) {
      cur[2] = 0;
      next[0] = t === 7 ? 12 : 14;
      triggeredRules?.add('palatalization');
      return;
    }
    const moved = TAIL_TO_LEAD[t];
    if (moved !== undefined) {
      cur[2] = 0;
      next[0] = moved;
      triggeredRules?.add('liaison');
    }
    return;
  }

  // 2a. Aspiration (거센소리되기): coda ㅎ/ㄶ/ㅀ + ㄱ/ㄷ/ㅂ/ㅈ/ㅅ
  if (t === 27 || t === 6 || t === 15) {
    const baseTail = t === 6 ? 4 : t === 15 ? 8 : 0;
    const aspirated = H_ASPIRATION_LEAD[l];
    if (aspirated !== undefined) {
      cur[2] = baseTail;
      next[0] = aspirated;
      triggeredRules?.add('aspiration');
      return;
    }
    if (l === 2) {
      if (t === 15) {
        cur[2] = 8;
        next[0] = 19; // ㅀ + ㄴ -> l-l
        triggeredRules?.add('liquidization');
      } else {
        cur[2] = 4; // ㅎ/ㄶ + ㄴ -> n-n
        if (t === 27) {
          triggeredRules?.add('nasalization');
        }
      }
      return;
    }
    cur[2] = baseTail;
  }

  // 2b. Aspiration (거센소리되기): coda stop + onset ㅎ (lead === 18)
  if (l === 18) {
    if (next[1] === 20 && (t === 7 || t === 25)) {
      cur[2] = 0;
      next[0] = 14; // ㄷ/ㅌ + 히 -> 치 (e.g., 닫히다 -> da-chi-da)
      triggeredRules?.add('aspiration');
      triggeredRules?.add('palatalization');
      return;
    }
    if (t === 9 || t === 5 || t === 11 || t === 14) {
      const split = DOUBLE_SPLIT[t];
      cur[2] = split[0];
      next[0] = t === 9 ? 15 : t === 5 ? 14 : 17;
      triggeredRules?.add('aspiration');
      return;
    }
    if (K_TAILS.has(t)) {
      cur[2] = 0;
      next[0] = 15;
      triggeredRules?.add('aspiration');
      return;
    }
    if (t === 22 || t === 23) {
      cur[2] = 0;
      next[0] = 14;
      triggeredRules?.add('aspiration');
      return;
    }
    if (T_TAILS.has(t)) {
      cur[2] = 0;
      next[0] = 16;
      triggeredRules?.add('aspiration');
      return;
    }
    if (P_TAILS.has(t)) {
      cur[2] = 0;
      next[0] = 17;
      triggeredRules?.add('aspiration');
      return;
    }
  }

  // Simplify remaining double batchims before non-ㅎ consonants
  if (cur[2] === 9 && l === 0) {
    cur[2] = 8; // ㄺ + ㄱ -> ㄹ + ㄱ
  } else if (DOUBLE_TO_SINGLE_CODA[cur[2]] !== undefined) {
    cur[2] = DOUBLE_TO_SINGLE_CODA[cur[2]];
  }

  const coda = cur[2];

  // 3. Nasalization (비음화) before ㄴ (2) or ㅁ (6), and Liquid assimilation (유음화) ㄹ+ㄴ
  if (l === 2 || l === 6) {
    if (K_TAILS.has(coda)) {
      cur[2] = 21;
      triggeredRules?.add('nasalization');
    } else if (T_TAILS.has(coda)) {
      cur[2] = 4;
      triggeredRules?.add('nasalization');
    } else if (P_TAILS.has(coda)) {
      cur[2] = 16;
      triggeredRules?.add('nasalization');
    } else if (coda === 8 && l === 2) {
      next[0] = 19; // ㄹ + ㄴ -> l-l
      triggeredRules?.add('liquidization');
    }
    return;
  }

  // 4. Liquid assimilation (유음화) & nasalization of ㄹ (lead === 5)
  if (l === 5) {
    if (coda === 4) {
      cur[2] = 8;
      next[0] = 19; // ㄴ + ㄹ -> l-l
      triggeredRules?.add('liquidization');
    } else if (coda === 8) {
      next[0] = 19; // ㄹ + ㄹ -> l-l
      triggeredRules?.add('liquidization');
    } else if (coda === 16 || coda === 21) {
      next[0] = 2; // ㅁ/ㅇ + ㄹ -> ㅁ/ㅇ + ㄴ
      triggeredRules?.add('nasalization');
    } else if (K_TAILS.has(coda)) {
      cur[2] = 21;
      next[0] = 2;
      triggeredRules?.add('nasalization');
    } else if (P_TAILS.has(coda)) {
      cur[2] = 16;
      next[0] = 2;
      triggeredRules?.add('nasalization');
    } else if (T_TAILS.has(coda)) {
      cur[2] = 4;
      next[0] = 2;
      triggeredRules?.add('nasalization');
    }
  }
}

function romanizeHangulRun(run: string, triggeredRules?: Set<KoPhonologyRuleKey>): string {
  const syls: Syllable[] = [];
  for (let i = 0; i < run.length; i += 1) {
    const offset = run.charCodeAt(i) - HANGUL_BASE;
    const lead = Math.floor(offset / 588);
    const vowel = Math.floor((offset % 588) / 28);
    const tail = offset % 28;
    syls.push([lead, vowel, tail]);
  }

  for (let i = 0; i < syls.length - 1; i += 1) {
    applyPairwisePhonology(syls[i], syls[i + 1], triggeredRules);
  }

  return syls
    .map(([lead, vowel, tail]) => `${INITIALS[lead]}${MEDIALS[vowel]}${CODA_RR[tail] ?? ''}`)
    .join('-');
}

/**
 * Converts Hangul text to Revised Romanization while returning deduplicated
 * phonological rules (`연음`, `비음화`, `유음화`, `거센소리되기`, `구개음화`) triggered across syllable boundaries.
 */
export function romanizeKoreanWithRules(text: string): {
  romanized: string;
  rules: KoPhonologyNote[];
} {
  if (text.length === 0) {
    return { romanized: '', rules: [] };
  }

  const triggeredRules = new Set<KoPhonologyRuleKey>();
  let out = '';
  let runStart = -1;

  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    const isHangul = code >= HANGUL_BASE && code <= HANGUL_END;

    if (isHangul) {
      if (runStart === -1) {
        runStart = i;
      }
      continue;
    }

    if (runStart !== -1) {
      out += romanizeHangulRun(text.slice(runStart, i), triggeredRules);
      runStart = -1;
    }
    out += text[i];
  }

  if (runStart !== -1) {
    out += romanizeHangulRun(text.slice(runStart), triggeredRules);
  }

  return {
    romanized: out,
    rules: Array.from(triggeredRules, (key) => PHONOLOGY_NOTE_BY_KEY[key]),
  };
}

/**
 * Pure TypeScript Hangul-to-Revised-Romanization (국립국어원) converter (`FR-08`, `TC-25`, `ADR-004`).
 * Supports liaison (`연음`), nasalization (`비음화`), liquid assimilation (`유음화`),
 * and aspiration (`거센소리되기`), while leaving non-Hangul text untouched.
 */
export function romanizeKorean(text: string): string {
  return romanizeKoreanWithRules(text).romanized;
}
