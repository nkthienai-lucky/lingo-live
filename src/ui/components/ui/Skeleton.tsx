import type { HTMLAttributes } from 'react';

/** Loading placeholder (reuses `.lingo-shimmer`); hidden from AT, so the parent owns `aria-busy`. */
export function Skeleton({ className = 'h-4 w-full', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} aria-hidden="true" className={`lingo-shimmer rounded-md ${className}`.trim()} />
  );
}
