import type { ReactNode } from 'react';

export interface HighlightProps {
  children: ReactNode;
  className?: string;
}

/**
 * Keyword highlight on `.ll-highlight` (yellow, ink text). Renders `children` as React nodes
 * inside `<mark>`; never `dangerouslySetInnerHTML`. Carries no own strings.
 */
export function Highlight({ children, className = '' }: HighlightProps) {
  return <mark className={`ll-highlight ${className}`.trim()}>{children}</mark>;
}
