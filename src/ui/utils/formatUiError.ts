import {
  ERROR_CATALOG,
  LingoAppError,
  type AppError,
  type ErrorCatalogEntry,
} from '../../core/errors/AppError';
import { scrubSecrets } from '../../core/storage/DiagnosticsScrubber';
import { t, type LocaleKey } from '../../locales';

export interface UiErrorParts {
  /** Human sentence in the active UI locale: what happened, whether data is safe, what to do. */
  message: string;
  /** Canonical `LL-*` code, shown small and copyable. Absent for non-`AppError` failures. */
  code?: string;
}

/**
 * Resolves the user-facing sentence of any `AppError` in the ACTIVE UI locale. The `err.*` entry of
 * its `messageKey` (or, when the object carries none, of its catalog code) is used unless the error
 * carries context-specific copy: a `userMessageVi` that differs from the catalog text AND no
 * `messageKey` of its own. An override that brings its own `messageKey` is localized through that key.
 * `userMessageVi` (Vietnamese) is only the last fallback. Always scrubbed of key/token fragments
 * (`SPEC-ERR-01`).
 */
export function resolveErrorMessage(err: AppError): string {
  const catalog = ERROR_CATALOG[err.code] as ErrorCatalogEntry | undefined;
  const isOverride = catalog !== undefined && err.userMessageVi !== catalog.userMessageVi;
  const ownKey = err.messageKey !== undefined && err.messageKey !== catalog?.messageKey;
  const key = err.messageKey ?? catalog?.messageKey;
  if (key && (!isOverride || ownKey)) {
    const localized = t(key as LocaleKey);
    if (localized !== key) {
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
 * One-line alert string in the active UI locale: message first, technical code after it (`UX-NAV-48`).
 * Use `formatUiErrorParts` when the code needs its own (smaller, copyable) element.
 */
export function formatUiError(err: unknown, fallback = t('errors.generic')): string {
  const { message, code } = formatUiErrorParts(err, fallback);
  return code ? `${message} (${t('uxShell.error.code', { code })})` : message;
}
