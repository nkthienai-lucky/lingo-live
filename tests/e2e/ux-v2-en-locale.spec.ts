import { expect, test, type Page } from '@playwright/test';
import { openSettingsGroup } from './helpers/settingsGroups';

/**
 * WP-3.9 — English UI. Vietnamese stays the default; choosing English in Settings > Appearance
 * switches the whole UI (Home, Settings and a lazy screen) without raw keys or Vietnamese chrome,
 * `<html lang>` follows, and the choice survives a reload (restored before first paint).
 */

/** Accented letters that only Vietnamese uses (learning-pack content such as lesson titles is data, not chrome). */
const VIETNAMESE_LETTERS = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
/** A dictionary key rendered instead of copy, e.g. `uxSettings.groups.connect.title`. */
const RAW_KEY =
  /\b(?:app|nav|err|errors|exam|screens|shortcuts|components|ux[A-Z]\w*)\.[A-Za-z_]+\.[\w.]+/;

const nav = (page: Page, name: string) => page.getByRole('navigation', { name });

async function visibleChromeText(page: Page, selector: string): Promise<string> {
  return page.locator(selector).first().innerText();
}

/** The language selector shows each language in its own language on purpose. */
const SELF_NAMES = [/Tiếng Việt/g];
/** Learning content (study-path lesson titles from `public/packs`) is data and stays Vietnamese. */
const PACK_CONTENT = [/(?:Bài|Lesson) \d+:[^\n]*/g];

async function expectEnglishOnly(
  page: Page,
  selector: string,
  ignore: RegExp[] = [...SELF_NAMES, ...PACK_CONTENT],
): Promise<void> {
  let text = await visibleChromeText(page, selector);
  for (const pattern of ignore) {
    text = text.replace(pattern, '');
  }
  expect(text, `raw dictionary key in ${selector}`).not.toMatch(RAW_KEY);
  const vietnamese = text.split('\n').filter((line) => VIETNAMESE_LETTERS.test(line));
  expect(vietnamese, `Vietnamese left in ${selector}`).toEqual([]);
}

test.describe('English UI locale', () => {
  test('defaults to Vietnamese, switches to English everywhere and restores after a reload', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(nav(page, 'Điều hướng chính').getByRole('button')).toHaveText([
      'Nói',
      'Khám phá',
      'Ôn tập',
      'Cài đặt',
    ]);

    // Settings > Appearance > Interface language.
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openSettingsGroup(page, 'appearance');
    const language = page.getByTestId('ui-language-control');
    await expect(language.getByRole('radio', { name: 'Tiếng Việt' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await language.getByRole('radio', { name: 'English' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(nav(page, 'Main navigation').getByRole('button')).toHaveText([
      'Speak',
      'Explore',
      'Review',
      'Settings',
    ]);
    await expect(page).toHaveTitle('Settings · LingoLive');
    // Keyboard focus returns to the control after the screen re-renders in English.
    await expect(language.getByRole('radio', { name: 'English' })).toBeFocused();

    // Settings (a lazy screen): every group is open here, so scan the whole page.
    await expect(page.locator('section[id^="settings-group-"] [id$="-name"]')).toHaveText([
      'Connect AI',
      'Speaking',
      'Accessibility',
      'Appearance',
      'Data & sync',
      'My content',
      'Advanced',
      'Danger zone',
    ]);
    for (const id of ['speaking', 'a11y', 'data', 'content', 'advanced', 'danger'] as const) {
      await openSettingsGroup(page, id);
    }
    await expectEnglishOnly(page, 'main');
    await expect(page.getByRole('radio', { name: 'English' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Home.
    await page.getByTestId('nav-tab-home').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'What will you practice speaking today?',
    );
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
    await expectEnglishOnly(page, 'main');
    await expect(page).toHaveTitle('Home · LingoLive');

    // A lazy screen that is not Settings: Review (mistake log, phrasebook, progress, history).
    await page.getByTestId('nav-tab-review').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Review' })).toBeVisible();
    await expect(
      page.getByText('Your mistake log fills itself after your first session'),
    ).toBeVisible();
    await expectEnglishOnly(page, 'main');

    // Persisted: a reload paints in English straight away (restored before first paint).
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(nav(page, 'Main navigation')).toBeVisible();
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'What will you practice speaking today?',
    );

    // And back to Vietnamese.
    await page.getByTestId('nav-tab-settings').click();
    await openSettingsGroup(page, 'appearance');
    await page
      .getByTestId('ui-language-control')
      .getByRole('radio', { name: 'Tiếng Việt' })
      .click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(nav(page, 'Điều hướng chính').getByRole('button')).toHaveText([
      'Nói',
      'Khám phá',
      'Ôn tập',
      'Cài đặt',
    ]);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hôm nay luyện nói gì?');
  });
});
