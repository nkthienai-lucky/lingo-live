import type { HTMLAttributes } from 'react';

export type BadgeTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

/** Small status pill on `.ll-badge`; pair colour with text, never colour alone (`WCAG 1.4.1`). */
export function Badge({ tone = 'neutral', className = '', ...rest }: BadgeProps) {
  return <span {...rest} className={`ll-badge ll-badge--${tone} ${className}`.trim()} />;
}
