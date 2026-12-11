import { expect, type Page } from '@playwright/test';

export type ThemeScheme = 'light' | 'dark';

/** localStorage mirror `public/theme-boot.js` applies before first paint (written by `App.tsx`). */
export const THEME_MIRROR_KEY = 'lingo.theme.v1';
const THEME_TOGGLE = 'header button[aria-label^="Đang dùng giao diện"]';

/**
 * Pre-paint half of forcing a theme: emulates the OS preference and seeds the mirror before every
 * navigation, so the boot shell already paints `scheme`. Call before the first `page.goto`.
 */
export async function seedThemeMirror(page: Page, scheme: ThemeScheme): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(
    ({ key, value }) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Storage blocked: the emulated colour scheme is all that is left.
      }
    },
    { key: THEME_MIRROR_KEY, value: scheme },
  );
}

function readTheme(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.dataset.theme ?? '');
}

function readStoredTheme(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const request = indexedDB.open('lingo_live_db');
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const db = request.result;
          try {
            const get = db.transaction('settings').objectStore('settings').get('default');
            get.onsuccess = () => {
              db.close();
              resolve((get.result as { theme?: string } | undefined)?.theme ?? null);
            };
            get.onerror = () => {
              db.close();
              resolve(null);
            };
          } catch {
            db.close();
            resolve(null);
          }
        };
      }),
  );
}

/**
 * In-app half: after the first boot the saved setting wins over the mirror (a fresh install is
 * `'light'` since UX-1.5), so a non-default scheme is chosen in the app itself (header cycle
 * light → system → dark; the button is `max-sm:hidden`, hence `dispatchEvent` instead of a
 * pointer click), persisted to IndexedDB, then the page reloads so the next boot paints `scheme`
 * from the first frame. Ends with `<html data-theme>` equal to `scheme`.
 */
export async function applyThemeInApp(page: Page, scheme: ThemeScheme): Promise<void> {
  await expect(page.getByTestId('app-boot-skeleton')).toHaveCount(0);
  if ((await readTheme(page)) !== scheme) {
    const toggle = page.locator(THEME_TOGGLE);
    for (let i = 0; i < 3 && (await readTheme(page)) !== scheme; i += 1) {
      const before = await readTheme(page);
      await toggle.dispatchEvent('click');
      await expect.poll(() => readTheme(page)).not.toBe(before);
    }
    await expect.poll(() => readStoredTheme(page), { message: 'theme saved' }).toBe(scheme);
    await page.reload();
    await expect(page.getByTestId('app-boot-skeleton')).toHaveCount(0);
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
}
