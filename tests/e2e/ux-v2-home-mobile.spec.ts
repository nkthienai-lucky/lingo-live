import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { attachAxeSummary, scanAxe } from './helpers/axe';
import { seedActiveKeyViaUi } from './helpers/mockGemini';

/**
 * WP-2.8 — Home v2 on the phone viewport projects (360x640 class): the hero CTA is inside the first
 * screen, it is the only primary button, "Đổi bài" leaves for Explore, the setup sheet edits a draft
 * and the CTA explains itself offline instead of being disabled. Not run in the dev sandbox
 * (no Playwright browsers); executed by the integration gate.
 */
const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_UXV2_HOME_1111';

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'Home v2 layout is verified on the mobile viewport projects only.',
  );
}

async function mockModelDiscovery(page: Page): Promise<void> {
  await page.route('https://generativelanguage.googleapis.com/v1beta/models*', async (route) => {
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

test.describe('Home v2 (mobile)', () => {
  test('puts one primary "Nói ngay" in the first screen and passes the axe ratchet', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelDiscovery(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Home Key', MOCK_KEY);

    const cta = page.getByTestId('start-session-btn');
    await expect(cta).toBeVisible();
    await expect(cta).toBeInViewport({ ratio: 1 });
    await expect(page.locator('main .ll-btn--primary')).toHaveCount(1);
    await expect(page.getByTestId('home-first-session')).toBeVisible();

    const box = await cta.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

    const summary = await scanAxe(page, 'home-v2');
    await attachAxeSummary(testInfo, summary);
    expect(summary.seriousOrCritical).toBe(0);
  });

  test('keeps the CTA enabled and explains why when offline', async ({
    page,
    context,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelDiscovery(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Home Key', MOCK_KEY);

    // The hero is lazy: let it render before cutting the network so its chunk is not fetched offline.
    const cta = page.getByTestId('start-session-btn');
    await expect(cta).toBeVisible();
    await expect(page.getByTestId('start-blocked-sheet')).toHaveCount(0);
    await context.setOffline(true);
    await expect(cta).toBeEnabled();
    await cta.click();
    const dialog = page.getByTestId('start-blocked-sheet');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Cần có mạng để nói với AI');
    await dialog.getByRole('button', { name: 'Đóng' }).first().click();
    await context.setOffline(false);
  });

  test('setup sheet applies a draft, and cancel leaves the setup untouched', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelDiscovery(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Home Key', MOCK_KEY);

    const chip = page.getByTestId('home-config-chip');
    await expect(chip).toBeVisible();
    // The chip first mirrors the stored setup, then today's suggestion once the plan has loaded.
    await expect(page.getByTestId('home-hero')).toContainText('Bài hôm nay');
    const before = await chip.innerText();

    await chip.click();
    const sheet = page.getByTestId('setup-sheet');
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Chế độ', { exact: true }).selectOption('coach');
    await sheet.getByTestId('setup-cancel-btn').click();
    await expect(sheet).toBeHidden();
    await expect(chip).toHaveText(before);

    await chip.click();
    await sheet.getByLabel('Chế độ', { exact: true }).selectOption('coach');
    await sheet.getByTestId('setup-apply-btn').click();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('home-hero')).toContainText('Coach');
  });

  test('"Đổi bài" opens the Explore tab', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelDiscovery(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Home Key', MOCK_KEY);

    await page.getByTestId('home-change-lesson-btn').click();
    await expect(page.getByTestId('catalog-browser')).toBeVisible();
  });
});
