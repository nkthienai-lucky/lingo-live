import type { HTMLAttributes } from 'react';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'li';
  interactive?: boolean;
}

/** Surface container on `.ll-card`; `interactive` adds the hover/press affordance. */
export function Card({ as: Tag = 'div', interactive = false, className = '', ...rest }: CardProps) {
  const cls = `ll-card ${interactive ? 'll-card--interactive' : ''} ${className}`;
  return <Tag {...rest} className={cls.replace(/\s+/g, ' ').trim()} />;
}
