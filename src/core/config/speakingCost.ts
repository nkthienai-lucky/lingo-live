/**
 * Speaking-time to token conversion used to show cost in "phút nói" instead of raw tokens
 * (`UX-BM-07`). The numbers are configuration, not logic: update them here when Google changes
 * Gemini audio tokenisation or pricing. Nothing in this file is a billing guarantee.
 */

/** Audio is counted at a fixed rate per second of audio. */
export const AUDIO_TOKENS_PER_SECOND = 25;

/**
 * Provenance of `AUDIO_TOKENS_PER_SECOND`. Google's Gemini API token documentation has stated both
 * 32 and 25 tokens/second for audio; we use the lower figure and show every result with "≈".
 * Re-verify against the current documentation before each release.
 */
export const AUDIO_TOKENS_SOURCE = {
  value: AUDIO_TOKENS_PER_SECOND,
  checkedOn: '2026-12-09',
  reference: 'Gemini API docs: Live API pricing and "Understand and count tokens" (audio)',
  alternativeFigure: 32,
} as const;

/** Tokens consumed by one minute of the learner speaking (input audio only). */
export const TOKENS_PER_SPEAKING_MINUTE = AUDIO_TOKENS_PER_SECOND * 60;

/** Minutes of speaking the given token budget covers (never negative, one decimal place). */
export function tokensToSpeakingMinutes(tokens: number): number {
  if (!Number.isFinite(tokens) || tokens <= 0) {
    return 0;
  }
  return Math.round((tokens / TOKENS_PER_SPEAKING_MINUTE) * 10) / 10;
}

/** Rough token cost of `minutes` of speaking (`UX-BM-07`: "1 phiên 10 phút ≈ N token"). */
export function speakingMinutesToTokens(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return 0;
  }
  return Math.round(minutes * TOKENS_PER_SPEAKING_MINUTE);
}
