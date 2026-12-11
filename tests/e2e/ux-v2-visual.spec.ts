import { expect, test } from '@playwright/test';
import { SCENES, enterScene, type Scheme } from './helpers/scenes';

/**
 * WP-3.5 visual baselines (`UX-XC-51`): one screenshot per scene x colour scheme x viewport. Only
 * Chromium renders them (font rasterisation differs per engine), animations are frozen by the
 * scene helper, and run-dependent regions (timers, waveform, dates) are masked. Refresh with
 * `UX_VISUAL=1 npx playwright test --project=chromium ux-v2-visual --update-snapshots` after an intended change.
 * The comparison is opt-in (`UX_VISUAL=1`) because pixel output depends on the exact Chromium build.
 */
const VIEWPORTS = {
  phone: { width: 360, height: 640 },
  desktop: { width: 1280, height: 720 },
} as const;
const SCHEMES: Scheme[] = ['light', 'dark'];
// No service worker: its one-off "ready offline" toast (timing-dependent) would cover part of a picture.
test.use({ serviceWorkers: 'block' });

for (const [viewportName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`UX v2 visual baseline (${viewportName})`, () => {
    test.use({ viewport });

    for (const scheme of SCHEMES) {
      for (const scene of SCENES) {
        test(`${scene.name} (${scheme})`, async ({ page }, testInfo) => {
          test.skip(testInfo.project.name !== 'chromium', 'Visual baselines are Chromium-only.');
          // Opt-in: baselines were generated with one Chromium build; another build (e.g. CI's) can differ by
          // a few pixels. Run with `UX_VISUAL=1` (and refresh with `--update-snapshots`) on the same build.
          test.skip(!process.env.UX_VISUAL, 'Set UX_VISUAL=1 to compare visual baselines.');
          test.setTimeout(60_000);
          await enterScene(page, scheme, scene);
          await page.waitForLoadState('networkidle');
          await expect(page).toHaveScreenshot(`${scene.name}-${scheme}-${viewportName}.png`, {
            // The Home hero lesson is picked by the planner (varies between runs): always masked.
            mask: [page.getByTestId('home-hero'), ...(scene.mask?.(page) ?? [])],
            animations: 'disabled',
            caret: 'hide',
            maxDiffPixelRatio: 0.01,
          });
        });
      }
    }
  });
}
