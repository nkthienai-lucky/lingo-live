import type { HTMLAttributes } from 'react';

export type CardLook = 'default' | 'sticker' | 'ink';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'li';
  interactive?: boolean;
  /** Opt-in UX-1.5 look (spec §5.3): `sticker` = ink border + offset shadow, `ink` = ink-filled card. */
  look?: CardLook;
}

const LOOK_CLASS: Record<CardLook, string> = {
  default: '',
  sticker: 'll-card--sticker',
  ink: 'll-card--ink',
};

/** Surface container on `.ll-card`; `interactive` adds the hover/press affordance. */
export function Card({
  as: Tag = 'div',
  interactive = false,
  look = 'default',
  className = '',
  ...rest
}: CardProps) {
  const cls = `ll-card ${interactive ? 'll-card--interactive' : ''} ${LOOK_CLASS[look]} ${className}`;
  return <Tag {...rest} className={cls.replace(/\s+/g, ' ').trim()} />;
}
