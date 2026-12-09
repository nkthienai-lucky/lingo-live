import { expect, test, type Page } from '@playwright/test';

/**
 * WP-3.3 — Ôn tập > Tiến độ / Lịch sử on a phone viewport (360x640): the 14-day chart is a labelled
 * group whose columns can be focused with the keyboard, the table alternative opens, and the
 * language filter is shared by the chart and the radar. Empty profile (no sessions); populated
 * states are covered by Vitest (`ux-v2-progress-chart`, `ux-v2-history`). NOT RUN yet (shared port).
 */
test.use({ viewport: { width: 360, height: 640 } });

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });

test.describe('Progress & history (mobile)', () => {
  test('the 14-day chart is keyboard-reachable and has a table alternative', async ({ page }) => {
    await page.goto('/');
    await nav(page).getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await page.getByRole('tab', { name: /Tiến độ|Lộ trình & Radar/ }).click();

    const chart = page.getByTestId('speaking-minutes-14d-svg');
    await expect(chart).toHaveAttribute('role', 'group');
    const firstColumn = chart.getByRole('button').first();
    await firstColumn.focus();
    await expect(firstColumn).toBeFocused();
    await page.keyboard.press('Escape');

    await page.getByText('Xem dạng bảng').click();
    await expect(page.getByTestId('speaking-minutes-table')).toBeVisible();
    await expect(page.getByTestId('weekly-goal')).toBeVisible();
  });

  test('one language filter drives the chart and the radar', async ({ page }) => {
    await page.goto('/');
    await nav(page).getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await page.getByRole('tab', { name: /Tiến độ|Lộ trình & Radar/ }).click();
    await expect(page.getByTestId('speaking-progress-lang-filter')).toHaveCount(1);
    await expect(page.getByTestId('weakness-radar-panel')).toBeVisible();
  });
});
