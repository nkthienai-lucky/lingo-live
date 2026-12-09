import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { attachAxeSummary, scanAxe, type AxeScanSummary } from './helpers/axe';
import { homeStartButton } from './helpers/homeSetup';

/**
 * UX v2 accessibility smoke (`UX-XC-50`, `WP-1.0`): scans Home, Library and Settings on a phone
 * viewport with axe-core (WCAG 2.2 AA) and ratchets the number of `serious`/`critical` rules.
 * The baseline is measured, not aspirational: later work packages may only lower it.
 */
const SERIOUS_OR_CRITICAL_BASELINE: Record<string, number> = {
  // Home: `label-content-name-mismatch` on the 5 daily-goal buttons (aria-label hides visible text).
  home: 1,
  library: 0,
  settings: 0,
};

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'Axe baselines are measured on the mobile viewport projects only.',
  );
}

async function goHome(page: Page): Promise<void> {
  await page.goto('/');
  await expect(homeStartButton(page)).toBeVisible();
  // Bootstrap finished once the Home stat tiles render; scanning earlier misses lazy content.
  await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

async function scanAndRecord(
  page: Page,
  testInfo: TestInfo,
  label: string,
): Promise<AxeScanSummary> {
  const summary = await scanAxe(page, label);
  await attachAxeSummary(testInfo, summary);
  console.log(
    `[axe-baseline] ${testInfo.project.name}/${label}: rules=${summary.violations.length} serious+critical=${summary.seriousOrCritical} incomplete=${summary.incomplete} byImpact=${JSON.stringify(summary.byImpact)} ids=${summary.violations.map((v) => `${v.id}(${v.impact}x${v.nodes}:${v.targets.join('|')})`).join(',')}`,
  );
  expect(summary.passes).toBeGreaterThan(0);
  expect(summary.seriousOrCritical).toBeLessThanOrEqual(SERIOUS_OR_CRITICAL_BASELINE[label]);
  return summary;
}

test.describe('UX v2 axe smoke (mobile)', () => {
  test('Home has a measured axe baseline', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await goHome(page);
    await scanAndRecord(page, testInfo, 'home');
  });

  test('Library has a measured axe baseline', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await goHome(page);
    await page.getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await expect(page.getByRole('tablist').first()).toBeVisible();
    await scanAndRecord(page, testInfo, 'library');
  });

  test('Settings has a measured axe baseline', async ({ page }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await goHome(page);
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await expect(page.getByRole('textbox', { name: 'Gemini API Key' })).toBeVisible();
    await scanAndRecord(page, testInfo, 'settings');
  });
});
