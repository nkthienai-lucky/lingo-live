import { test, type Page } from '@playwright/test';

/**
 * Measures what a learner feels when moving around the app on a mid-range phone (`UX-PERF-10`):
 * Pixel 7 viewport, CPU slowed 4x. For each bottom-bar tap it records when the new screen's
 * content first shows, when it has settled (no skeleton/shimmer, entrance animations done; decorative loops ignored),
 * whether a loading skeleton flashed, and main-thread long tasks. It also scrolls the catalog and
 * counts slow frames. Results are printed as one JSON line prefixed with `PERF_RESULT`.
 *
 * `tapMs` is the time the tap's own task blocks the main thread (nothing can paint meanwhile). The
 * profile is seeded with 150 mistakes so Review is measured with a realistic bank (`UX-PERF-19`), and
 * a marker only counts once it is visible (tabs kept mounted stay in the DOM while hidden).
 */

type TabId = 'home' | 'explore' | 'review' | 'settings';

const MARKER: Record<TabId, string> = {
  home: '[data-testid="home-stat-sessions"]',
  explore: '[data-testid="explore-stats"]',
  review: '[id^="library-panel-"]',
  settings: '[data-testid^="settings-group-toggle-"]',
};

const SEQUENCE: TabId[] = [
  'explore',
  'review',
  'settings',
  'home',
  'explore',
  'review',
  'settings',
  'home',
];

const SEEDED_MISTAKES = 150;

async function seedMistakes(page: Page): Promise<void> {
  await page.evaluate(async (count) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lingo_live_db');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const categories = ['ending_sound', 'grammar_tense', 'word_choice', 'fluency_filler'];
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('mistakes', 'readwrite');
      const store = tx.objectStore('mistakes');
      for (let i = 0; i < count; i += 1) {
        store.put({
          id: `perf-mistake-${i}`,
          language: 'en',
          category: categories[i % categories.length],
          patternSummary: `Pattern ${i}: past tense after "yesterday"`,
          userUtterance: `Yesterday I go to the market and buy ${i} apples.`,
          correctedUtterance: `Yesterday I went to the market and bought ${i} apples.`,
          explanationVi: 'Có "yesterday" thì động từ chia ở quá khứ.',
          occurrences: 1 + (i % 4),
          resolvedCount: 0,
          status: 'open',
          lastSeenAt: now - i * 60_000,
          updatedAt: now - i * 60_000,
          dueAt: now - 3_600_000,
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, SEEDED_MISTAKES);
}

interface SwitchResult {
  tab: TabId;
  visit: number;
  tapMs: number;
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
      const tapMs = performance.now() - t0;

      const ENTRANCE = new Set(['lingo-screen-fade', 'lingo-panel-in', 'lingo-rise']);
      const shell = () =>
        document.querySelector('[data-screen-active]') ??
        document.querySelector('main')?.parentElement?.parentElement ??
        document;
      const isVisible = (el: Element) =>
        typeof (el as HTMLElement).checkVisibility === 'function'
          ? (el as HTMLElement).checkVisibility()
          : (el as HTMLElement).offsetParent !== null;
      const contentShown = () =>
        Array.from(document.querySelectorAll(marker)).some(isVisible) &&
        !document.querySelector('[data-screen-pending]');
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
        tapMs: Math.round(tapMs),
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
  await seedMistakes(page);
  await page.reload();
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
