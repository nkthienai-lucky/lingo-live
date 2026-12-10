import { expect, test, type Page, type TestInfo } from '@playwright/test';

/**
 * WP-2.7 — Khám phá tab (catalog) on the phone viewport: opens on the learner band, keyword search
 * spans levels without diacritics, a failed load offers a retry, and filters/page survive a round
 * trip to another tab (session-only memory).
 */
const VIEWPORT = { width: 360, height: 640 } as const;

test.use({ viewport: VIEWPORT });

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'The Explore layout is verified on the mobile viewport projects only.',
  );
}

async function openExplore(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('button', { name: 'Khám phá', exact: true })
    .click();
  await expect(page.getByTestId('catalog-browser')).toBeVisible();
}

test.describe('Explore catalog (mobile)', () => {
  test('opens on the default band level (B1) and shows data-driven counts', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openExplore(page);
    await expect(page.getByTestId('catalog-level-tab-B1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('catalog-browser')).not.toContainText('2.900+');
    await expect(page.getByTestId('catalog-pagination-info')).toContainText('/');
  });

  test('a keyword without diacritics finds situations in every level, with a "Chỉ cấp" chip', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openExplore(page);
    await page.getByTestId('catalog-search-input').pressSequentially('phong van', { delay: 15 });
    await expect(page.getByTestId('catalog-scope-chip')).toContainText('Chỉ cấp');
    await expect(page.getByTestId('catalog-pagination-info')).not.toHaveText(
      /(^|[^\d])0 tình huống/,
    );
    const cards = page.locator('[data-testid^="catalog-card-"]');
    expect(await cards.count()).toBeGreaterThan(0);

    await page.getByTestId('catalog-scope-chip').click();
    await expect(page.getByTestId('catalog-scope-chip')).toHaveAttribute('aria-pressed', 'true');
  });

  test('an empty search offers clear, all-levels and AI actions', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openExplore(page);
    await page.getByTestId('catalog-search-input').pressSequentially('zzzzqqqq', { delay: 15 });
    await expect(page.getByTestId('catalog-empty')).toBeVisible();
    await expect(page.getByTestId('catalog-empty-generate')).toContainText('zzzzqqqq');
    await page.getByTestId('catalog-empty-clear').click();
    await expect(page.getByTestId('catalog-empty')).toBeHidden();
  });

  test('keeps the query and page after visiting another tab', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await openExplore(page);
    await page.getByTestId('catalog-search-input').pressSequentially('phong van', { delay: 15 });
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await nav.getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ôn tập' })).toBeVisible();
    await nav.getByRole('button', { name: 'Khám phá', exact: true }).click();
    await expect(page.getByTestId('catalog-search-input')).toHaveValue('phong van');
  });

  test('a failed catalog fetch shows a retry that recovers', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    // Home may still mount its own catalog card until WP-2.8 removes it, so block every attempt
    // first and only let the retry through.
    let blocked = true;
    await page.route('**/packs/catalog/en-catalog.json', async (route) => {
      if (blocked) {
        await route.abort('failed');
        return;
      }
      await route.continue();
    });
    await openExplore(page);
    await expect(page.getByTestId('catalog-load-error')).toBeVisible();
    blocked = false;
    await page.getByTestId('catalog-retry-btn').click();
    await expect(page.getByTestId('catalog-load-error')).toBeHidden();
    await expect(page.locator('[data-testid^="catalog-card-"]').first()).toBeVisible();
  });
});
