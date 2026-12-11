import type { HTMLAttributes } from 'react';

export type BadgeTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export type BadgeFamily = 'talk' | 'sound' | 'exam' | 'reflex';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Opt-in mode-family chip colour (`ll-badge--family-*`, spec §5.1); identification only. */
  family?: BadgeFamily;
}

/** Small status pill on `.ll-badge`; pair colour with text, never colour alone (`WCAG 1.4.1`). */
export function Badge({ tone = 'neutral', family, className = '', ...rest }: BadgeProps) {
  const familyClass = family ? ` ll-badge--family-${family}` : '';
  return (
    <span {...rest} className={`ll-badge ll-badge--${tone}${familyClass} ${className}`.trim()} />
  );
}
