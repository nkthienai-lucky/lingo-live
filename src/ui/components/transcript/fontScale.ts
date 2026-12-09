import type { TranscriptFontScale } from '../../../core/storage/types';

const TEXT_CLASS_BY_SCALE: Record<TranscriptFontScale, { latest: string; older: string }> = {
  sm: {
    latest: 'text-sm sm:text-[15px] leading-relaxed text-[var(--text-primary)]',
    older: 'text-[13px] sm:text-sm leading-relaxed text-[var(--text-primary)]',
  },
  md: {
    latest: 'text-[15px] sm:text-base leading-relaxed text-[var(--text-primary)]',
    older: 'text-sm sm:text-[15px] leading-relaxed text-[var(--text-primary)]',
  },
  lg: {
    latest: 'text-xl sm:text-2xl leading-relaxed text-[var(--text-primary)]',
    older: 'text-lg sm:text-xl leading-relaxed text-[var(--text-primary)]',
  },
};

/** Text size of a transcript line for the user's `transcriptFontScale` (`UX-STG-21`). */
export function getTranscriptTextClass(scale: TranscriptFontScale, isLatest: boolean): string {
  const entry = TEXT_CLASS_BY_SCALE[scale] ?? TEXT_CLASS_BY_SCALE.md;
  return isLatest ? entry.latest : entry.older;
}
