import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { attachAxeSummary, scanAxe } from './helpers/axe';
import { openAllSettingsGroups } from './helpers/settingsGroups';
import { readStoredSettings } from './helpers/storedSettings';

/**
 * WP-2.4 — Settings v2 on the phone viewport projects: ordered groups, accessibility switches that
 * survive a reload, honest key copy, form-level key errors and the guarded Danger Zone.
 */
const VALID_KEY = 'AIzaSyTEST_MOCK_KEY_UXV2_SETTINGS_1';
const INVALID_KEY = 'AIzaSyTEST_MOCK_KEY_UXV2_INVALID_401';

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'Settings v2 layout is verified on the mobile viewport projects only.',
  );
}

async function mockModelDiscovery(page: Page): Promise<void> {
  await page.route('https://generativelanguage.googleapis.com/v1beta/models*', async (route) => {
    const apiKey = route.request().headers()['x-goog-api-key'];
    if (!apiKey || apiKey === INVALID_KEY) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 401, message: 'API key not valid' } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        models: [
          { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
          { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    });
  });
}

async function openSettings(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
  await page.getByRole('button', { name: 'Cài đặt' }).click();
  await openAllSettingsGroups(page);
  await expect(page.getByRole('textbox', { name: 'Gemini API Key', exact: true })).toBeVisible();
}

test.describe('Settings v2 (mobile)', () => {
  test('renders the eight groups in priority order and passes the axe ratchet', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openSettings(page);

    await expect(page.locator('section[id^="settings-group-"] [id$="-name"]')).toHaveText([
      'Kết nối AI',
      'Luyện nói',
      'Trợ năng',
      'Giao diện',
      'Dữ liệu & Đồng bộ',
      'Nội dung của tôi',
      'Nâng cao',
      'Vùng nguy hiểm',
    ]);

    const summary = await scanAxe(page, 'settings-v2');
    await attachAxeSummary(testInfo, summary);
    expect(summary.seriousOrCritical).toBe(0);
  });

  test('persists Tap-to-Toggle PTT and the silence threshold across a reload', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openSettings(page);

    const tapToggle = page.getByRole('switch', { name: 'Chạm một lần để bật/tắt mic' });
    await expect(tapToggle).toHaveAttribute('aria-checked', 'false');
    await tapToggle.click();
    await page.getByRole('radio', { name: /Thong thả/ }).click();
    await expect(tapToggle).toHaveAttribute('aria-checked', 'true');
    // Reloading right after the click can beat the save: wait until both values are really stored.
    await expect
      .poll(async () => {
        const stored = await readStoredSettings(page);
        return [stored?.a11yTapToTogglePtt, stored?.vadSilenceMs];
      })
      .toEqual([true, 2500]);

    await page.reload();
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);
    await expect(page.getByRole('switch', { name: 'Chạm một lần để bật/tắt mic' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByRole('radio', { name: /Thong thả/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('explains where the key is stored and where data goes', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openSettings(page);

    await expect(page.getByTestId('key-vault-sync-note')).toContainText(
      'Đang lưu: chỉ trên máy này',
    );
    const explainer = page.locator('details', { hasText: 'Dữ liệu của bạn đi đâu?' });
    await explainer.locator('summary').click();
    await expect(explainer.getByText(/đi thẳng từ máy bạn tới Google/)).toBeVisible();
    await expect(explainer.getByRole('link', { name: /Điều khoản/ })).toHaveAttribute(
      'href',
      /ai\.google\.dev/,
    );
  });

  test('keeps an invalid-key error inside the form without a global banner', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelDiscovery(page);
    await openSettings(page);

    await page.getByRole('textbox', { name: 'Gemini API Key', exact: true }).fill(INVALID_KEY);
    await page.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();

    await expect(page.getByRole('alert')).toHaveCount(1);
    await expect(page.getByRole('alert')).toContainText('LL-AUTH-102');
    await expect(page.getByTestId('error-surface')).toHaveCount(0);
  });

  test('Danger Zone asks for confirmation and Cancel keeps the data', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelDiscovery(page);
    await openSettings(page);
    await page.getByRole('textbox', { name: 'Gemini API Key', exact: true }).fill(VALID_KEY);
    await page.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
    await expect(page.getByText('Đang dùng', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Xóa toàn bộ dữ liệu trên máy này' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('không thể hoàn tác');
    await expect(dialog.getByRole('button', { name: 'Xuất bản sao lưu trước' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Giữ lại dữ liệu' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText('Đang dùng', { exact: true })).toBeVisible();
  });
});
