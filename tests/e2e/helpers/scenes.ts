import { expect, type Locator, type Page } from '@playwright/test';
import { endStageSession } from './endStageSession';
import { homeStartButton, setHomeAxes } from './homeSetup';
import {
  installMockAudioAdapter,
  seedActiveKeyViaUi,
  setupMockLiveWs,
  type MockWsSession,
} from './mockGemini';
import { setupEvaluatorRest } from './mockEvaluator';
import { stubMicrophoneOnWebkit } from './stubMicrophone';
import { applyThemeInApp, seedThemeMirror } from './theme';

/**
 * Shared "scenes" for the cross-screen specs (`ux-v2-a11y`, `ux-v2-visual`, WP-3.5): each scene
 * drives the real app (mocked Gemini WebSocket/REST, stubbed audio) to one stable screen or dialog.
 */
export type Scheme = 'light' | 'dark';

export interface SceneContext {
  page: Page;
  ws: Awaited<ReturnType<typeof setupMockLiveWs>>;
}

export interface Scene {
  name: string;
  /** Needs a saved key (everything but the first-run wizard). */
  withKey?: boolean;
  /** Elements that change between runs (timers, waveform, dates); masked by the visual spec. */
  mask?: (page: Page) => Locator[];
  run: (ctx: SceneContext) => Promise<void>;
  /** Restricts the axe/visual `include` scope to a dialog. */
  scope?: string;
}

/**
 * Headless browsers grant or deny the screen wake lock at random; a denial shows a toast that
 * outlives the session and covers part of the Debrief picture. Grant it, so every run is the same.
 */
async function grantWakeLock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const sentinel = {
      released: false,
      release: async () => undefined,
      addEventListener: () => undefined,
    };
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: async () => sentinel },
    });
  });
}

/**
 * Boots the app with mocks, the colour scheme and (optionally) a saved key; lands on Home. The
 * scheme is applied in the app (saved setting + pre-paint mirror), not only as the OS preference:
 * the default theme is `'light'` since UX-1.5, so `emulateMedia` alone would render every scheme light.
 */
export async function bootApp(
  page: Page,
  scheme: Scheme,
  options: { withKey: boolean },
): Promise<SceneContext> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seedThemeMirror(page, scheme);
  await grantWakeLock(page);
  await stubMicrophoneOnWebkit(page);
  await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
  await setupEvaluatorRest(page);
  const ws = await setupMockLiveWs(page);
  await page.goto('/');
  await applyThemeInApp(page, scheme);
  if (options.withKey) {
    await seedActiveKeyViaUi(page);
    await expect(homeStartButton(page)).toBeVisible();
  }
  return { page, ws };
}

export async function openTab(page: Page, name: string): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('button', { name, exact: true })
    .click();
}

async function freezeMotion(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;caret-color:transparent!important}',
  });
}

async function startStage(ctx: SceneContext): Promise<MockWsSession> {
  await setHomeAxes(ctx.page, {});
  await homeStartButton(ctx.page).click();
  const session = await ctx.ws.waitForSession(0);
  session.sendJson({ setupComplete: {} });
  await expect(ctx.page.getByTestId('turn-pill')).toContainText('Lượt của bạn', {
    timeout: 15_000,
  });
  return session;
}

export const SCENES: Scene[] = [
  {
    name: 'first-run',
    run: async ({ page }) => {
      await expect(page.getByTestId('first-run-later-btn')).toBeVisible();
    },
  },
  {
    name: 'home',
    withKey: true,
    run: async ({ page }) => {
      await expect(page.getByTestId('home-hero')).toBeVisible();
    },
  },
  {
    name: 'setup-sheet',
    withKey: true,
    scope: '[data-testid="setup-sheet"]',
    run: async ({ page }) => {
      await page.getByTestId('home-config-chip').click();
      await expect(page.getByTestId('setup-sheet')).toBeVisible();
    },
  },
  {
    name: 'explore',
    withKey: true,
    run: async ({ page }) => {
      await openTab(page, 'Khám phá');
      await expect(page.getByTestId('catalog-browser')).toBeVisible();
    },
  },
  {
    name: 'review',
    withKey: true,
    run: async ({ page }) => {
      await openTab(page, 'Ôn tập');
      await expect(page.getByRole('tablist').first()).toBeVisible();
    },
  },
  {
    name: 'settings',
    withKey: true,
    run: async ({ page }) => {
      await openTab(page, 'Cài đặt');
      // With a key the groups start collapsed: open "Kết nối AI" so its form is scanned too.
      const connect = page.getByRole('button', { name: /^Kết nối AI/ });
      if ((await connect.getAttribute('aria-expanded')) === 'false') {
        await connect.click();
      }
      await expect(page.getByRole('textbox', { name: 'Gemini API Key' })).toBeVisible();
    },
  },
  {
    name: 'placement-modal',
    withKey: true,
    scope: '[role="dialog"]',
    run: async ({ page }) => {
      await page.getByRole('button', { name: 'Kiểm tra trình độ (3 phút)' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    name: 'warmup',
    withKey: true,
    run: async ({ page }) => {
      await openTab(page, 'Khám phá');
      await page.locator('[data-testid^="catalog-warmup-btn-"]').first().click();
      await expect(page.getByRole('button', { name: 'Vào nói', exact: true })).toBeVisible();
    },
  },
  {
    name: 'stage',
    withKey: true,
    mask: (page) => [
      page.getByTestId('session-timer'),
      page.locator('canvas'),
      page.getByTestId('waveform-stage'),
    ],
    run: async (ctx) => {
      await startStage(ctx);
    },
  },
  {
    name: 'end-session-dialog',
    withKey: true,
    scope: '[role="alertdialog"]',
    mask: (page) => [page.getByTestId('session-timer'), page.locator('canvas')],
    run: async (ctx) => {
      await startStage(ctx);
      await ctx.page.getByRole('button', { name: 'Kết thúc phiên' }).click();
      await expect(ctx.page.getByTestId('end-session-confirm-btn')).toBeVisible();
    },
  },
  {
    name: 'debrief',
    withKey: true,
    mask: (page) => [page.getByTestId('debrief-hero-meta'), page.locator('time')],
    run: async (ctx) => {
      const ws = await startStage(ctx);
      ws.sendJson({
        serverContent: { inputTranscription: { text: 'I go to work by bus yesterday.' } },
      });
      await expect(ctx.page.getByText('I go to work by bus yesterday.')).toBeVisible();
      await expect
        .poll(() => ws.sent.filter((m) => m.json.realtimeInput !== undefined).length)
        .toBeGreaterThanOrEqual(3);
      await endStageSession(ctx.page);
      await expect(ctx.page.getByTestId('debrief-hero-score')).toBeVisible({ timeout: 15_000 });
    },
  },
];

/** Runs a scene, then waits for layout/fonts/animations to settle. */
export async function enterScene(page: Page, scheme: Scheme, scene: Scene): Promise<SceneContext> {
  const ctx = await bootApp(page, scheme, { withKey: scene.withKey === true });
  await scene.run(ctx);
  // Proves the scheme is the one rendered (dark and light baselines must differ).
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
  await freezeMotion(page);
  await page.evaluate(() => document.fonts.ready);
  return ctx;
}
