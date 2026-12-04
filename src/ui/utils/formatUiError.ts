import { LingoAppError } from '../../core/errors/AppError';
import { t } from '../../locales';

/**
 * Formats an unknown error thrown by an async UI action into a concise Vietnamese alert string.
 */
export function formatUiError(err: unknown, fallback = t('errors.generic')): string {
  if (err instanceof LingoAppError) {
    return `${err.code}: ${err.userMessageVi}`;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}
