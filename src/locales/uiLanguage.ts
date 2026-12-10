import type { AppSettings } from '../core/storage/types';
import { getLocale, isUiLocale, loadLocale, type UiLocale } from './index';

/**
 * UI language plumbing (`WP-3.9`): the saved choice lives in `AppSettings.uiLanguage`; a small
 * `localStorage` mirror lets the next boot start loading `en` before IndexedDB answers (same idea as
 * the theme mirror, `UX-DS-10`). The mirror carries no learner data and survives "erase data".
 */
export const LOCALE_MIRROR_KEY = 'lingo.locale.v1';

/** Max time boot waits for the mirrored locale before painting in `vi` (it still switches on arrival). */
export const BOOT_LOCALE_TIMEOUT_MS = 3000;

export function readLocaleMirror(): UiLocale | null {
  try {
    const value = globalThis.localStorage?.getItem(LOCALE_MIRROR_KEY);
    return isUiLocale(value) ? value : null;
  } catch {
    return null;
  }
}

function writeLocaleMirror(locale: UiLocale): void {
  try {
    globalThis.localStorage?.setItem(LOCALE_MIRROR_KEY, locale);
  } catch {
    // Storage can be unavailable (private mode); the language still applies for this visit.
  }
}

/** The language a settings record asks for (`vi` when absent or unknown). */
export function resolveUiLanguage(settings: Pick<AppSettings, 'uiLanguage'>): UiLocale {
  return isUiLocale(settings.uiLanguage) ? settings.uiLanguage : 'vi';
}

/**
 * Loads (if needed), activates and mirrors `language`. `waitForLazy` follows `loadLocale`: a user
 * switch waits for every fragment; boot/sync reconciliation does not. Resolves `false` on failure,
 * leaving the current language untouched.
 */
export async function applyUiLanguage(
  language: UiLocale,
  options: { waitForLazy?: boolean } = {},
): Promise<boolean> {
  const ok = await loadLocale(language, options);
  if (ok) {
    writeLocaleMirror(language);
  }
  return ok;
}

/**
 * Boot helper for `main.tsx`: resolves once the mirrored locale is active (or after
 * `BOOT_LOCALE_TIMEOUT_MS`), so the first paint is already in the saved language. Returns `null`
 * when nothing needs loading (the `vi` default), so that path mounts synchronously. Never rejects.
 */
export function prepareBootLocale(): Promise<void> | null {
  const mirrored = readLocaleMirror();
  if (!mirrored || mirrored === getLocale()) {
    return null;
  }
  const load = applyUiLanguage(mirrored, { waitForLazy: false }).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, BOOT_LOCALE_TIMEOUT_MS));
  return Promise.race([load, timeout]);
}
