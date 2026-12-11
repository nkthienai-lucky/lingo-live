import type { ReactNode } from 'react';

/** Shared props of every Bóng pose (spec §5.4). */
export interface BongProps {
  /** Rendered width in px; height keeps the 120×110 view box ratio. */
  size?: number;
  className?: string;
  /** Adds `ll-mascot--bounce` (3 × 900 ms, neutralised by reduced motion in `tokens.css`). */
  animate?: boolean;
}

/** Outline, eyes and mouth: ink in light, cream in dark. */
export const INK = 'var(--sticker-border-color)';
/** Fixed ink for faces on a fill that stays light in both themes (the yellow wave pose). */
export const FIXED_INK = '#1E2A44';

/** Speech-bubble body: rounded box from `top` to `bottom`, tail dropping `tail` px below it. */
export function bubblePath(top: number, bottom: number, tail = 18): string {
  return `M20 ${top}h80a10 10 0 0 1 10 10v${bottom - top - 20}a10 10 0 0 1-10 10H52l-22 ${tail}V${bottom}H20a10 10 0 0 1-10-10V${top + 10}a10 10 0 0 1 10-10z`;
}

interface BongBaseProps extends BongProps {
  /** Bubble fill, a theme token (`var(--…)`). */
  fill: string;
  /** Bubble path from `bubblePath`. */
  body: string;
  /** Drawn before the bubble (e.g. confetti behind it). */
  behind?: ReactNode;
  children: ReactNode;
}

/**
 * Decorative only: always `aria-hidden`, never focusable, no text nodes, never voiced or sent to
 * Live. Pure JSX SVG (no innerHTML, no external file) so it stays inside CSP `default-src 'self'`.
 */
export function BongBase({
  size = 96,
  className,
  animate = false,
  fill,
  body,
  behind,
  children,
}: BongBaseProps) {
  const classes = ['ll-mascot', animate && 'll-mascot--bounce', className]
    .filter(Boolean)
    .join(' ');
  return (
    <svg
      viewBox="0 0 120 110"
      width={size}
      height={Math.round((size * 110) / 120)}
      aria-hidden="true"
      focusable="false"
      className={classes}
      fill="none"
      strokeLinecap="round"
    >
      {behind}
      <path d={body} fill={fill} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      {children}
    </svg>
  );
}
