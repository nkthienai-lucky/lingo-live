import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { endStageSession } from './helpers/endStageSession';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';
import { stubMicrophoneOnWebkit } from './helpers/stubMicrophone';

/**
 * UX-1.5 visual snapshots (`WP-1.5-0`, `SPEC-UX-VIS-01` §6.0): full-page screenshots of Home,
 * Library, Settings, Stage and Debrief in both themes, for a before/after comparison of the visual
 * work. Opt-in only (`UX_SNAPSHOT=1`): it asserts nothing about the pixels and never runs in CI.
 * Files: `.ux-snapshots/<UX_SNAPSHOT_LABEL>/<project>-<theme>-<screen>.png` at the repo root, outside
 * Playwright's `test-results/` (emptied on every run) so a baseline survives later runs.
 */
test.skip(!process.env.UX_SNAPSHOT, 'chỉ chạy khi UX_SNAPSHOT=1');
// No service worker: its one-off "ready offline" toast would cover part of every picture.
test.use({ serviceWorkers: 'block' });

const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];
type Screen = 'home' | 'library' | 'settings' | 'stage' | 'debrief';

const THEME_MIRROR_KEY = 'lingo.theme.v1';
const SNAPSHOT_DIR = `.ux-snapshots/${process.env.UX_SNAPSHOT_LABEL ?? 'unlabeled'}`;
const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_E2E_SNAPSHOTS_5555';

const MODELS_BODY = JSON.stringify({
  models: [
    { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
  ],
});

const EVALUATION_TEXT = JSON.stringify({
  overallBand: '6.5',
  cefrEquivalent: 'B2',
  dimensions: [
    { key: 'fluency', labelVi: 'Độ trôi chảy', score: 7, maxScore: 9 },
    { key: 'lexical', labelVi: 'Từ vựng', score: 6, maxScore: 9 },
    { key: 'grammar', labelVi: 'Ngữ pháp', score: 5, maxScore: 9 },
    { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 9 },
  ],
  audioPronunciationNotesVi: 'Nói khá trôi chảy. Âm cuối cần rõ hơn.',
  contextualFillerCount: 1,
  upgradeLadder: [
    {
      userSaid: 'I go to work by bus yesterday.',
      naturalTargetBand: 'I went to work by bus yesterday.',
      plusOneBand: 'I took the bus to work yesterday.',
      whyBetterVi: 'Dùng thì quá khứ đơn.',
    },
  ],
  extractedMistakes: [
    {
      category: 'grammar_tense',
      patternSummary: 'Quên chia quá khứ',
      userUtterance: 'I go to work by bus yesterday.',
      correctedUtterance: 'I went to work by bus yesterday.',
      explanationVi: 'Mốc thời gian yesterday cần động từ quá khứ.',
    },
  ],
  resolvedMistakeIds: [],
});

/** Model discovery and the Evaluator REST call; everything else on the Gemini host is refused. */
async function mockGeminiRest(page: Page): Promise<void> {
  await page.route('https://generativelanguage.googleapis.com/v1beta/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/v1beta/models?') || url.endsWith('/v1beta/models')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: MODELS_BODY });
      return;
    }
    if (url.includes(':generateContent')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          candidates: [{ content: { parts: [{ text: EVALUATION_TEXT }] } }],
        }),
      });
      return;
    }
    await route.abort();
  });
}

/**
 * Seeds the pre-paint mirror before every navigation and emulates the matching OS preference, so
 * the boot shell already shows `theme`. After bootstrap the stored setting wins (a fresh install is
 * `'light'` since UX-1.5), so `pickTheme` then selects the theme in the app itself.
 */
async function forceTheme(page: Page, theme: Theme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(
    ({ key, value }) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Storage blocked: the emulated colour scheme still selects the theme.
      }
    },
    { key: THEME_MIRROR_KEY, value: theme },
  );
}

/** Cycles the header theme button (light → system → dark) until `<html data-theme>` is `theme`. */
async function pickTheme(page: Page, theme: Theme): Promise<void> {
  // Bootstrap applies the stored setting, so wait for it before reading the current theme.
  await expect(page.getByTestId('app-boot-skeleton')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: /^Đang dùng giao diện/ });
  const current = () => page.evaluate(() => document.documentElement.dataset.theme ?? '');
  for (let i = 0; i < 3; i += 1) {
    const before = await current();
    if (before === theme) return;
    await toggle.click();
    await expect.poll(current).not.toBe(before);
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

async function snap(page: Page, testInfo: TestInfo, theme: Theme, screen: Screen): Promise<void> {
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

async function goHome(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Bắt đầu ngay' })).toBeVisible();
  await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
  await page.waitForLoadState('networkidle');
}

for (const theme of THEMES) {
  test.describe(`UX-1.5 snapshots (${theme})`, () => {
    test('Home, Library and Settings', async ({ page }, testInfo) => {
      await forceTheme(page, theme);
      await goHome(page);
      await pickTheme(page, theme);
      await snap(page, testInfo, theme, 'home');

      await page.getByRole('button', { name: 'Thư viện' }).click();
      await expect(page.getByRole('tablist').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await snap(page, testInfo, theme, 'library');

      await page.getByRole('button', { name: 'Cài đặt' }).click();
      await expect(page.getByRole('textbox', { name: 'Gemini API Key' })).toBeVisible();
      await snap(page, testInfo, theme, 'settings');
    });

    test('Stage (roleplay, listening)', async ({ page }, testInfo) => {
      await forceTheme(page, theme);
      await mockGeminiRest(page);
      await stubMicrophoneOnWebkit(page);
      const wsMock = await setupMockLiveWs(page);
      await page.goto('/');
      await pickTheme(page, theme);
      await seedActiveKeyViaUi(page, 'Key Snapshots', MOCK_KEY);
      await page.getByLabel('Chế độ').selectOption('roleplay');
      await page.getByRole('button', { name: /Warm-up 30s/i }).click();
      await page.getByRole('button', { name: 'Bỏ qua' }).click();
      const ws = await wsMock.waitForSession(0);
      ws.sendJson({ setupComplete: {} });
      await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');
      ws.sendJson({
        serverContent: { inputTranscription: { text: 'I go to work by bus yesterday.' } },
      });
      await expect(page.getByText('I go to work by bus yesterday.')).toBeVisible();
      await snap(page, testInfo, theme, 'stage');
    });

    test('Debrief (graded)', async ({ page, browserName }, testInfo) => {
      await forceTheme(page, theme);
      await installWebKitAudioMockIfNeeded(page, browserName);
      // Turn WAV clips only exist when the mic gate opened, so the score is audio-graded.
      await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
      await mockGeminiRest(page);
      const wsMock = await setupMockLiveWs(page);
      await page.goto('/');
      await pickTheme(page, theme);
      await seedActiveKeyViaUi(page);

      await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
      const ws = await wsMock.waitForSession(0);
      ws.sendJson({ setupComplete: {} });
      await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');
      ws.sendJson({
        serverContent: { inputTranscription: { text: 'I go to work by bus yesterday.' } },
      });
      await expect(page.getByText('I go to work by bus yesterday.')).toBeVisible();
      await expect
        .poll(() => ws.sent.filter((m) => m.json.realtimeInput !== undefined).length, {
          message: 'mic audio frames reached the AI',
        })
        .toBeGreaterThanOrEqual(3);
      await endStageSession(page);

      await expect(page.getByTestId('debrief-hero-score')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('debrief-nba')).toBeVisible();
      await snap(page, testInfo, theme, 'debrief');
    });
  });
}
