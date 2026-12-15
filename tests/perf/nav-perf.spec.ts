import { test, type Page } from '@playwright/test';

/**
 * Measures what a learner feels when moving around the app on a mid-range phone (`UX-PERF-10`):
 * Pixel 7 viewport, CPU slowed 4x. For each bottom-bar tap it records when the new screen's
 * content first shows, when it has settled (no skeleton/shimmer, entrance animations done; decorative loops ignored),
 * whether a loading skeleton flashed, and main-thread long tasks. It also scrolls the catalog and
 * counts slow frames. Results are printed as one JSON line prefixed with `PERF_RESULT`.
 */

type TabId = 'home' | 'explore' | 'review' | 'settings';

const MARKER: Record<TabId, string> = {
  home: '[data-testid="home-stat-sessions"]',
  explore: '[data-testid="explore-stats"]',
  review: '[id^="library-panel-"]',
  settings: '[data-testid^="settings-group-toggle-"]',
};

const SEQUENCE: TabId[] = ['explore', 'review', 'settings', 'home', 'explore', 'review', 'home'];

interface SwitchResult {
  tab: TabId;
  visit: number;
  firstContentMs: number;
  settledMs: number;
  skeletonShown: boolean;
  longTaskMs: number;
}

async function measureSwitch(page: Page, tab: TabId): Promise<Omit<SwitchResult, 'visit'>> {
  return page.evaluate(
    async ({ tab, marker }) => {
      const longTasks: number[] = [];
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          longTasks.push(entry.duration - 50);
        }
      });
      try {
        observer.observe({ type: 'longtask', buffered: false });
      } catch {
        // longtask unsupported: report 0.
      }
      let skeletonShown = false;
      const mo = new MutationObserver(() => {
        if (document.querySelector('[data-testid="screen-skeleton"]')) {
          skeletonShown = true;
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });

      const button = document.querySelector<HTMLButtonElement>(`[data-testid="nav-tab-${tab}"]`);
      if (!button) {
        throw new Error(`nav tab ${tab} not found`);
      }
      const t0 = performance.now();
      button.click();

      const ENTRANCE = new Set(['lingo-screen-fade', 'lingo-panel-in', 'lingo-rise']);
      const shell = () => document.querySelector('main')?.parentElement?.parentElement ?? document;
      const contentShown = () => {
        const el = document.querySelector(marker);
        return Boolean(el) && !document.querySelector('[data-screen-pending]');
      };
      const settled = () => {
        if (!contentShown()) {
          return false;
        }
        const root = shell();
        if (root.querySelector('.lingo-shimmer, [data-testid="screen-skeleton"]')) {
          return false;
        }
        // Entrance motion only: decorative loops (mascot float, path pulse) do not hold content.
        return !document
          .getAnimations()
          .some(
            (animation) =>
              animation.playState === 'running' &&
              ENTRANCE.has((animation as CSSAnimation).animationName ?? ''),
          );
      };

      let firstContentMs = -1;
      let settledMs = -1;
      await new Promise<void>((resolve) => {
        const tick = () => {
          const now = performance.now() - t0;
          if (firstContentMs < 0 && contentShown()) {
            firstContentMs = now;
          }
          if (firstContentMs >= 0 && settled()) {
            settledMs = now;
            resolve();
            return;
          }
          if (now > 15_000) {
            resolve();
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      // Let the observer deliver tasks that ended in the last frame.
      await new Promise((r) => setTimeout(r, 100));
      observer.disconnect();
      mo.disconnect();
      return {
        tab,
        firstContentMs: Math.round(firstContentMs),
        settledMs: Math.round(settledMs),
        skeletonShown,
        longTaskMs: Math.round(longTasks.reduce((sum, ms) => sum + Math.max(0, ms), 0)),
      };
    },
    { tab, marker: MARKER[tab] },
  );
}

async function measureScroll(
  page: Page,
): Promise<{ frames: number; slowFrames: number; p95Ms: number }> {
  return page.evaluate(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const deltas: number[] = [];
    let last = performance.now();
    await new Promise<void>((resolve) => {
      let frame = 0;
      const step = () => {
        const now = performance.now();
        deltas.push(now - last);
        last = now;
        window.scrollBy(0, frame < 90 ? 14 : -14);
        frame += 1;
        if (frame >= 180) {
          resolve();
          return;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const sorted = [...deltas].sort((a, b) => a - b);
    return {
      frames: deltas.length,
      slowFrames: deltas.filter((ms) => ms > 25).length,
      p95Ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    };
  });
}

test('tab switches and catalog scroll on a slowed phone', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await page.goto('/');
  await page.locator(MARKER.home).waitFor({ state: 'visible', timeout: 30_000 });
  // A learner reads Home for a few seconds before the first tap; background prefetch may run here.
  await page.waitForTimeout(8_000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  const visits: Partial<Record<TabId, number>> = {};
  const switches: SwitchResult[] = [];
  for (const tab of SEQUENCE) {
    visits[tab] = (visits[tab] ?? 0) + 1;
    const result = await measureSwitch(page, tab);
    switches.push({ ...result, visit: visits[tab]! });
    await page.waitForTimeout(600);
  }

  await measureSwitch(page, 'explore');
  await page.locator('[data-testid^="catalog-card-"]').first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800);
  const scroll = await measureScroll(page);

  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`PERF_RESULT ${JSON.stringify({ switches, scroll })}`);
});
