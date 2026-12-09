import { AlertCircle, AlertTriangle, Check, Info, X } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { t } from '../../../locales';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Record<AlertTone, string> = {
  info: 'border-[var(--state-ai-speaking)]/45 bg-[var(--tint-ai-bg)] [--alert-accent:var(--state-ai-speaking)]',
  success:
    'border-[var(--state-success)]/45 bg-[var(--tint-success-bg)] [--alert-accent:var(--state-success)]',
  warning:
    'border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] [--alert-accent:var(--state-waiting)]',
  danger:
    'border-[var(--state-recording)]/60 bg-[var(--tint-rec-bg)] [--alert-accent:var(--state-recording)]',
};

const TONE_ICON = {
  info: Info,
  success: Check,
  warning: AlertTriangle,
  danger: AlertCircle,
} as const;

export interface InlineAlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'role'> {
  tone?: AlertTone;
  /** Defaults to `alert` for `danger` and `status` otherwise; keep `status` while the AI speaks. */
  role?: 'alert' | 'status';
  /** Action buttons rendered after the message (wrap onto their own row on narrow screens). */
  actions?: ReactNode;
  onDismiss?: () => void;
}

/**
 * Tone-based inline notice built on the tint tokens (`UX-DS-22`). Assertive only for `danger`
 * unless the caller overrides `role`, so stacked alerts do not talk over the AI voice.
 */
export function InlineAlert({
  tone = 'info',
  role,
  actions,
  onDismiss,
  className = '',
  children,
  ...rest
}: InlineAlertProps) {
  const Icon = TONE_ICON[tone];
  return (
    <div
      {...rest}
      role={role ?? (tone === 'danger' ? 'alert' : 'status')}
      data-tone={tone}
      className={`lingo-panel-in flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5 text-sm text-[var(--text-primary)] ${TONE_CLASS[tone]} ${className}`.trim()}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--alert-accent)]" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-48">{children}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      {onDismiss && (
        <button
          type="button"
          aria-label={t('uxShell.error.dismiss')}
          onClick={onDismiss}
          className="lingo-press lingo-focusable -my-1 -mr-1.5 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-[var(--bg-surface)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
