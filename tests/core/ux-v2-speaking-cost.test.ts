import { describe, expect, it } from 'vitest';
import {
  AUDIO_TOKENS_PER_SECOND,
  AUDIO_TOKENS_SOURCE,
  speakingMinutesToTokens,
  tokensToSpeakingMinutes,
  TOKENS_PER_SPEAKING_MINUTE,
} from '../../src/core/config/speakingCost';

describe('WP-3.1 speakingCost (UX-BM-07)', () => {
  it('carries its source and the date it was checked', () => {
    expect(AUDIO_TOKENS_SOURCE.value).toBe(AUDIO_TOKENS_PER_SECOND);
    expect(AUDIO_TOKENS_SOURCE.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(AUDIO_TOKENS_SOURCE.reference.length).toBeGreaterThan(10);
  });

  it('converts between tokens and speaking minutes', () => {
    expect(TOKENS_PER_SPEAKING_MINUTE).toBe(AUDIO_TOKENS_PER_SECOND * 60);
    expect(speakingMinutesToTokens(10)).toBe(10 * TOKENS_PER_SPEAKING_MINUTE);
    expect(tokensToSpeakingMinutes(TOKENS_PER_SPEAKING_MINUTE * 3)).toBe(3);
    expect(tokensToSpeakingMinutes(750)).toBe(0.5);
  });

  it('is safe for zero, negative and non-finite inputs', () => {
    expect(tokensToSpeakingMinutes(-5)).toBe(0);
    expect(tokensToSpeakingMinutes(Number.NaN)).toBe(0);
    expect(speakingMinutesToTokens(0)).toBe(0);
    expect(speakingMinutesToTokens(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
