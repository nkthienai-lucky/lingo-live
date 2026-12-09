import { ERROR_CATALOG, LingoAppError } from '../../core/errors/AppError';
import { scrubSecrets } from '../../core/storage/DiagnosticsScrubber';
import { t, type LocaleKey } from '../../locales';

export interface UiErrorParts {
  /** Human sentence in Vietnamese: what happened, whether data is safe, what to do. */
  message: string;
  /** Canonical `LL-*` code, shown small and copyable. Absent for non-`AppError` failures. */
  code?: string;
}

/**
 * Resolves the user-facing sentence of an `AppError`: an explicit `userMessageVi` override
 * (context-specific copy) wins; otherwise the `err.*` locale entry of its `messageKey`; the catalog
 * text is the last fallback. Always scrubbed of key/token fragments (`SPEC-ERR-01`).
 */
export function resolveErrorMessage(err: LingoAppError): string {
  const isOverride = err.userMessageVi !== ERROR_CATALOG[err.code].userMessageVi;
  if (!isOverride && err.messageKey) {
    const localized = t(err.messageKey as LocaleKey);
    if (localized !== err.messageKey) {
      return scrubSecrets(localized);
    }
  }
  return scrubSecrets(err.userMessageVi);
}

/**
 * Splits an unknown error into `{ message, code? }`. Non-`AppError` values never expose their raw
 * `message` (e.g. "Failed to fetch"); they map to `fallback` (default `errors.generic`).
 */
export function formatUiErrorParts(err: unknown, fallback = t('errors.generic')): UiErrorParts {
  if (err instanceof LingoAppError) {
    return { message: resolveErrorMessage(err), code: err.code };
  }
  return { message: fallback };
}

/**
 * One-line Vietnamese alert string: message first, technical code after it (`UX-NAV-48`).
 * Use `formatUiErrorParts` when the code needs its own (smaller, copyable) element.
 */
export function formatUiError(err: unknown, fallback = t('errors.generic')): string {
  const { message, code } = formatUiErrorParts(err, fallback);
  return code ? `${message} (${t('uxShell.error.code', { code })})` : message;
}
