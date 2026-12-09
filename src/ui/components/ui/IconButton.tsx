import type { ButtonHTMLAttributes } from 'react';
import { t } from '../../../locales';

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'aria-labelledby'
> {
  /** Mandatory accessible name: an icon-only control has no visible text. */
  'aria-label': string;
}

/** Icon-only button on `.ll-icon-btn` (≥ 44px hit area via `.lingo-hit`, `UX-DS-09`). */
export function IconButton({ className = '', type = 'button', ...rest }: IconButtonProps) {
  if (import.meta.env.DEV && !rest['aria-label'].trim()) {
    console.warn(t('uxPrimitives.iconButton.missingLabel'));
  }
  return (
    <button
      {...rest}
      type={type}
      className={`ll-icon-btn lingo-hit lingo-press lingo-focusable ${className}`.trim()}
    />
  );
}
