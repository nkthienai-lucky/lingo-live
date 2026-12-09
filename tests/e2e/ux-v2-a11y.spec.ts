import { expect, test } from '@playwright/test';
import { attachAxeSummary, scanAxe } from './helpers/axe';
import { SCENES, enterScene, type Scheme } from './helpers/scenes';

/**
 * WP-3.5 accessibility gate (`UX-XC-50`): every main screen and primary dialog has zero
 * `serious`/`critical` axe-core (WCAG 2.2 AA) violations in both colour schemes, on the desktop and
 * phone viewports. The ratchet in `ux-v2-a11y-smoke.spec.ts` stays as the cheap early signal.
 */
const SCHEMES: Scheme[] = ['dark', 'light'];

test.describe('UX v2 axe gate: 0 serious/critical on every main screen', () => {
  for (const scheme of SCHEMES) {
    for (const scene of SCENES) {
      test(`${scene.name} (${scheme})`, async ({ page }, testInfo) => {
        test.setTimeout(60_000);
        await enterScene(page, scheme, scene);
        await page.waitForLoadState('networkidle');
        const summary = await scanAxe(
          page,
          `${scene.name}-${scheme}`,
          scene.scope ? { include: [scene.scope] } : {},
        );
        await attachAxeSummary(testInfo, summary);
        const serious = summary.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(serious, JSON.stringify(serious)).toEqual([]);
        expect(summary.passes).toBeGreaterThan(0);
      });
    }
  }
});
