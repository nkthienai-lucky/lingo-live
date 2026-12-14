import type { ModeFamily } from '../../core/scoring/modeFamily';

/*
 * Mode-family colour classes shared by Explore (`UX-1.7`) and the speaking screens (`UX-1.8`).
 * Text sits only on the checked `--family-*-fg` / `--family-*-bg` pairs; colour never carries state.
 */

/** Tailwind classes for one family pair (all literal so the Tailwind scanner keeps them). */
export const FAMILY_CLASSES: Record<
  ModeFamily,
  { pair: string; fg: string; bg: string; fill: string }
> = {
  talk: {
    pair: 'bg-[var(--family-talk-bg)] text-[var(--family-talk-fg)]',
    fg: 'text-[var(--family-talk-fg)]',
    bg: 'bg-[var(--family-talk-bg)]',
    fill: 'bg-[var(--family-talk-fg)]',
  },
  sound: {
    pair: 'bg-[var(--family-sound-bg)] text-[var(--family-sound-fg)]',
    fg: 'text-[var(--family-sound-fg)]',
    bg: 'bg-[var(--family-sound-bg)]',
    fill: 'bg-[var(--family-sound-fg)]',
  },
  exam: {
    pair: 'bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)]',
    fg: 'text-[var(--family-exam-fg)]',
    bg: 'bg-[var(--family-exam-bg)]',
    fill: 'bg-[var(--family-exam-fg)]',
  },
  reflex: {
    pair: 'bg-[var(--family-reflex-bg)] text-[var(--family-reflex-fg)]',
    fg: 'text-[var(--family-reflex-fg)]',
    bg: 'bg-[var(--family-reflex-bg)]',
    fill: 'bg-[var(--family-reflex-fg)]',
  },
};

/** Sticker outline + offset shadow used by the Explore cards and tiles. */
export const STICKER_FRAME =
  'border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] [box-shadow:var(--shadow-sticker)]';
