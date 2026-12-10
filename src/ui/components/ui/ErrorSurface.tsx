import { useEffect, useRef, useState } from 'react';
import type { AppError, RecoveryAction } from '../../../core/errors/AppError';
import { LingoAppError } from '../../../core/errors/AppError';
import { t, type LocaleKey } from '../../../locales';
import { useSessionPhase } from '../../../state/sessionPhase';
import type { SessionState } from '../../../state/sessionTypes';
import { resolveErrorMessage } from '../../utils/formatUiError';
import { canReloadNow } from '../../utils/reloadApp';
import { InlineAlert, type AlertTone } from './InlineAlert';

export type ErrorSurfaceKind = 'block' | 'banner' | 'pill';

export const ERROR_PILL_AUTO_HIDE_MS = 5_000;

const LIVE_SESSION_STATES: ReadonlySet<SessionState> = new Set([
  'Connecting',
  'SetupPending',
  'Ready',
  'Reconnecting',
]);

const BUSY_SESSION_STATES: ReadonlySet<SessionState> = new Set([
  'Connecting',
  'SetupPending',
  'Ready',
  'Reconnecting',
  'Evaluating',
]);

/**
 * Whether a recovery CTA can actually do something right now. Used both to decide if its button is
 * rendered and by the app's action handler, so a visible CTA is never a no-op (`BR-31`: nothing that
 * navigates, reloads or leaves the page while a session runs).
 */
export function isRecoveryActionAvailable(action: RecoveryAction): boolean {
  switch (action) {
    case 'NONE':
      return false;
    case 'RELOAD_PWA':
      return canReloadNow();
    case 'OPEN_HTTPS':
      return window.location.protocol === 'http:' && canReloadNow();
    case 'EXPORT_BACKUP':
    case 'CONFIGURE_SYNC':
      return !BUSY_SESSION_STATES.has(useSessionPhase.getState().sessionState);
    default:
      return true;
  }
}

const CTA_KEY: Record<Exclude<RecoveryAction, 'NONE'>, LocaleKey> = {
  SWITCH_KEY: 'uxShell.errorCta.switchKey',
  SELECT_MODEL: 'uxShell.errorCta.selectModel',
  RETRY: 'uxShell.errorCta.retry',
  CONFIGURE_SYNC: 'uxShell.errorCta.configureSync',
  OPEN_HTTPS: 'uxShell.errorCta.openHttps',
  REQUEST_MIC: 'uxShell.errorCta.requestMic',
  RELOAD_PWA: 'uxShell.errorCta.reloadPwa',
  EXPORT_BACKUP: 'uxShell.errorCta.exportBackup',
};

/**
 * Picks the surface for an error (`SPEC-ERR-01` §2, audit 06 §4): FATAL with a recovery path blocks,
 * RECOVERABLE/DEGRADED are banners, INFO and the already-recovered `LL-DB-601` are self-hiding pills.
 * A FATAL error with no recovery action, or whose CTA is unavailable right now, stays dismissible so the UI can never get stuck.
 */
export function resolveErrorSurface(
  error: Pick<AppError, 'code' | 'severity' | 'recoveryAction'>,
): ErrorSurfaceKind {
  if (error.code === 'LL-DB-601' || error.severity === 'INFO') {
    return 'pill';
  }
  if (error.severity === 'FATAL' && error.recoveryAction !== 'NONE') {
    return 'block';
  }
  return 'banner';
}

function resolveTone(error: AppError, kind: ErrorSurfaceKind): AlertTone {
  if (kind === 'pill') {
    return 'info';
  }
  return error.severity === 'DEGRADED' ? 'warning' : 'danger';
}

export interface ErrorSurfaceProps {
  error: AppError;
  /** Called with the error's `recoveryAction` when the CTA is pressed. Omit for no CTA. */
  onAction?: (action: RecoveryAction) => void;
  /** Close handler. Ignored (no close button) for blocking FATAL errors; called after a pill auto-hides. */
  onDismiss?: () => void;
  className?: string;
}

function CopyCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(code)?.then(
        () => setCopied(true),
        () => undefined,
      );
    } catch {
      // Clipboard is optional (insecure context / denied permission).
    }
  };
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1 text-xs text-[var(--text-secondary)]">
      <span>{t('uxShell.error.code', { code })}</span>
      <button
        type="button"
        aria-label={copied ? t('uxShell.error.copied') : t('uxShell.error.copyCode')}
        onClick={handleCopy}
        className="lingo-press lingo-focusable -my-2 inline-flex min-h-11 items-center rounded-lg px-2 font-medium underline underline-offset-2 hover:bg-[var(--bg-surface)]"
      >
        {copied ? t('uxShell.error.copied') : t('uxShell.error.copy')}
      </button>
    </span>
  );
}

/**
 * Single error surface (`UX-XC-27`, `UX-XC-29`): message first, small copyable code, CTA mapped to the
 * `recoveryAction`. Assertive only for FATAL, or RECOVERABLE outside a live session, so alerts never talk
 * over the AI voice. CTAs that cannot run now (`RELOAD_PWA`, `OPEN_HTTPS`, `EXPORT_BACKUP`, `CONFIGURE_SYNC` during a session, `BR-31`) are hidden.
 */
export function ErrorSurface({ error, onAction, onDismiss, className = '' }: ErrorSurfaceProps) {
  const sessionState = useSessionPhase((s) => s.sessionState);
  const [hidden, setHidden] = useState(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const kind = resolveErrorSurface(error);

  useEffect(() => {
    setHidden(false);
    if (kind !== 'pill') {
      return;
    }
    const timer = setTimeout(() => {
      setHidden(true);
      dismissRef.current?.();
    }, ERROR_PILL_AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [error, kind]);

  if (hidden) {
    return null;
  }

  const message = error instanceof LingoAppError ? resolveErrorMessage(error) : error.userMessageVi;
  const tone = resolveTone(error, kind);
  const live = LIVE_SESSION_STATES.has(sessionState);
  const assertive =
    kind === 'block' || error.severity === 'FATAL' || (error.severity === 'RECOVERABLE' && !live);
  const role = assertive ? 'alert' : 'status';

  const action = error.recoveryAction;
  const cta =
    onAction && action !== 'NONE' && isRecoveryActionAvailable(action) ? (
      <button
        type="button"
        onClick={() => onAction(action)}
        className="lingo-press lingo-focusable inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent-solid-bg)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)]"
      >
        {t(CTA_KEY[action])}
      </button>
    ) : null;

  const surfaceProps = {
    'data-testid': 'error-surface',
    'data-surface': kind,
    role,
  } as const;

  if (kind === 'pill') {
    return (
      <InlineAlert tone="info" className={`w-fit max-w-full ${className}`} {...surfaceProps}>
        {message}
      </InlineAlert>
    );
  }

  return (
    <InlineAlert
      tone={tone}
      actions={cta}
      // A blocking FATAL stays undismissable only while its CTA works; otherwise it needs a way out.
      onDismiss={kind === 'block' && cta ? undefined : onDismiss}
      className={`${kind === 'block' ? 'border-2 py-4 text-base' : ''} ${className}`.trim()}
      {...surfaceProps}
    >
      <p className="font-medium">{message}</p>
      <CopyCode code={error.code} />
    </InlineAlert>
  );
}
