import { expect, test } from '@playwright/test';
import { homeStartButton, setHomeAxes } from './helpers/homeSetup';
import { bootApp } from './helpers/scenes';

/**
 * Regression: on phones the transcript region once collapsed to 0px (`max-height` on an auto-height
 * parent whose child is `flex-1 min-h-0`), so the whole conversation was clipped while the DOM still
 * held the text. `toBeVisible()` cannot see that, so assert the real box and that the newest turn
 * sits inside the region.
 */
const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
];

for (const vp of VIEWPORTS) {
  test(`the conversation stays visible while talking to the AI (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const ctx = await bootApp(page, 'light', { withKey: true });
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const ws = await ctx.ws.waitForSession(0);
    ws.sendJson({ setupComplete: {} });
    await expect(page.getByTestId('turn-pill')).toBeVisible({ timeout: 15_000 });

    ws.sendJson({
      serverContent: { inputTranscription: { text: 'I go to work by bus yesterday.' } },
    });
    ws.sendJson({
      serverContent: { outputTranscription: { text: 'Nice! Which bus do you take?' } },
    });
    ws.sendJson({ serverContent: { turnComplete: true } });

    const region = page.getByTestId('stage-transcript-region');
    await expect(page.getByText('Nice! Which bus do you take?')).toBeVisible();
    await expect
      .poll(async () => (await region.boundingBox())?.height ?? 0, { timeout: 5_000 })
      .toBeGreaterThan(120);

    for (const text of ['I go to work by bus yesterday.', 'Nice! Which bus do you take?']) {
      const turn = page.getByText(text).first();
      const inside = await turn.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const box = el.closest('[data-testid="stage-transcript-region"]')!.getBoundingClientRect();
        return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && box.height > 0;
      });
      expect(inside, `"${text}" must sit inside the visible transcript region`).toBe(true);
    }
  });
}
