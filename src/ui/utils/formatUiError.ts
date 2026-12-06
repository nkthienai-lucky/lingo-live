import { LingoAppError } from '../../core/errors/AppError';
import { scrubSecrets } from '../../core/storage/DiagnosticsScrubber';
import { t } from '../../locales';

/**
 * Formats an unknown error thrown by an async UI action into a concise Vietnamese alert string,
 * scrubbing any accidental API keys, query secrets, or Bearer tokens before display.
 */
export function formatUiError(err: unknown, fallback = t('errors.generic')): string {
  if (err instanceof LingoAppError) {
    return `${err.code}: ${scrubSecrets(err.userMessageVi)}`;
  }
  if (err instanceof Error && err.message.trim()) {
    return scrubSecrets(err.message);
  }
  return fallback;
}
