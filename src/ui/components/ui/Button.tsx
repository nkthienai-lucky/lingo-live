import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Opt-in UX-1.5 sticker look: adds `ll-btn--sticker` next to the variant class (spec §5.3). */
  sticker?: boolean;
}

/**
 * Styled button over the `.ll-btn` class contract (`UX-DS-13`). `onClick` is passed straight to the
 * DOM element so it runs synchronously inside the user gesture (AudioContext, `ADR-002`).
 * `loading` uses `aria-disabled` and swallows clicks in the handler instead of setting `disabled`, so a
 * focused button keeps keyboard focus while it spins (a `disabled` button drops focus to `<body>`).
 * `sticker` is opt-in so Stage/Debrief keep today's shape when it is omitted.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  sticker = false,
  disabled,
  className = '',
  type = 'button',
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={
        loading
          ? (event) => {
              event.preventDefault();
            }
          : onClick
      }
      className={`ll-btn ll-btn--${variant} ll-btn--${size}${sticker ? ' ll-btn--sticker' : ''} lingo-press lingo-focusable ${className}`.trim()}
    />
  );
}
