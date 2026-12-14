import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { homeStartButton, setHomeAxes } from './helpers/homeSetup';
import { SCENES, bootApp, enterScene, type Scheme } from './helpers/scenes';

/**
 * UX-1.5 visual snapshots (`WP-1.5-0`, `SPEC-UX-VIS-01` §6.0): full-page screenshots of Home,
 * Review (Ôn tập), Settings, Stage and Debrief in both themes, for a before/after comparison of the
 * visual work. Opt-in only (`UX_SNAPSHOT=1`): it asserts nothing about the pixels and never runs in
 * CI. The screens are the shared scenes of `helpers/scenes.ts` (same mocks and in-app theme as the
 * axe gate), so this spec follows the app's navigation instead of keeping its own copy.
 * Files: `.ux-snapshots/<UX_SNAPSHOT_LABEL>/<project>-<theme>-<screen>.png` at the repo root, outside
 * Playwright's `test-results/` (emptied on every run) so a baseline survives later runs.
 */
test.skip(!process.env.UX_SNAPSHOT, 'chỉ chạy khi UX_SNAPSHOT=1');
// No service worker: its one-off "ready offline" toast would cover part of every picture.
test.use({ serviceWorkers: 'block' });

const THEMES: Scheme[] = ['light', 'dark'];
/** Screenshot name → scene of `helpers/scenes.ts`. */
const SCREENS = {
  home: 'home',
  warmup: 'warmup',
  library: 'review',
  settings: 'settings',
  stage: 'stage',
  debrief: 'debrief',
} as const;
/** `UX-1.8` (`SPEC-UX-01` §4.20): drill Stages whose `PhaseBar` carries the mode family band. */
const DRILL_STAGES = { 'stage-reflex': 'reflex', 'stage-drill432': 'drill_432' } as const;
type Screen = keyof typeof SCREENS | keyof typeof DRILL_STAGES;

const SNAPSHOT_DIR = `.ux-snapshots/${process.env.UX_SNAPSHOT_LABEL ?? 'unlabeled'}`;

async function snap(page: Page, testInfo: TestInfo, theme: Scheme, screen: Screen): Promise<void> {
  // Let CSS transitions settle so the picture does not catch a half-faded surface.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );
  await page.screenshot({
    path: `${SNAPSHOT_DIR}/${testInfo.project.name}-${theme}-${screen}.png`,
    fullPage: true,
    animations: 'disabled',
  });
}

for (const theme of THEMES) {
  test.describe(`UX-1.5 snapshots (${theme})`, () => {
    for (const [screen, sceneName] of Object.entries(SCREENS) as [Screen, string][]) {
      test(screen, async ({ page }, testInfo) => {
        test.setTimeout(60_000);
        const scene = SCENES.find((candidate) => candidate.name === sceneName);
        if (!scene) {
          throw new Error(`missing scene ${sceneName}`);
        }
        await enterScene(page, theme, scene);
        if (screen === 'stage') {
          await expect(page.getByTestId('stage-scene-header').locator('svg')).toBeVisible();
        }
        await page.waitForLoadState('networkidle');
        await snap(page, testInfo, theme, screen);
      });
    }
  });
}

for (const theme of THEMES) {
  test.describe(`UX-1.8 drill stage snapshots (${theme})`, () => {
    for (const [screen, mode] of Object.entries(DRILL_STAGES) as [Screen, string][]) {
      test(screen, async ({ page }, testInfo) => {
        test.setTimeout(60_000);
        const { ws } = await bootApp(page, theme, { withKey: true });
        await setHomeAxes(page, { mode });
        await homeStartButton(page).click();
        const session = await ws.waitForSession(0);
        session.sendJson({ setupComplete: {} });
        await expect(page.getByTestId('turn-pill')).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId('stage-scene-header').locator('svg')).toBeVisible();
        // The mode PhaseBar is its own lazy chunk; wait for its family band before the picture.
        await expect(page.locator('[data-status][data-family]').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await snap(page, testInfo, theme, screen);
      });
    }
  });
}
