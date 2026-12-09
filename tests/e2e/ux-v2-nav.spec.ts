import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { seedActiveKeyViaUi, setupMockLiveWs } from './helpers/mockGemini';
import { stubMicrophoneOnWebkit } from './helpers/stubMicrophone';

/**
 * WP-2.7 — IA 4 tab, history/Back and deep links on the phone viewport (360x640). The bottom bar
 * has Nói · Khám phá · Ôn tập · Cài đặt, Back from a tab lands on Nói, Back during a live session
 * only asks (`BR-31`) and deep links pre-select without starting a session (`ADR-002`).
 */
const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_E2E_NAV_V2_4444';
const VIEWPORT = { width: 360, height: 640 } as const;

test.use({ viewport: VIEWPORT });

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'The 4-tab bottom bar is verified on the mobile viewport projects only.',
  );
}

async function mockModelsList(page: Page): Promise<void> {
  await page.route('https://generativelanguage.googleapis.com/v1beta/models**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        models: [
          { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
          { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    });
  });
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });

test.describe('4-tab navigation (mobile)', () => {
  test('bottom bar shows four tabs with 12px+ labels and 44px+ targets inside the first screen', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await page.goto('/');
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();

    const tabs = nav(page).getByRole('button');
    await expect(tabs).toHaveText(['Nói', 'Khám phá', 'Ôn tập', 'Cài đặt']);
    for (let index = 0; index < 4; index += 1) {
      const tab = tabs.nth(index);
      const box = await tab.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.y + box!.height).toBeLessThanOrEqual(VIEWPORT.height);
      const fontSize = await tab.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(fontSize).toBeGreaterThanOrEqual(12);
    }
  });

  test('Back from a tab returns to Nói, and tab-to-tab moves do not stack history', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await page.goto('/');
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();

    await nav(page).getByRole('button', { name: 'Khám phá', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Khám phá/ })).toBeVisible();
    await nav(page).getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Ôn tập' })).toBeVisible();

    await page.goBack();
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
    await expect(nav(page).getByRole('button', { name: 'Nói', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('keeps the header to the logo and status (no theme button, no sign-in before a session)', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await page.goto('/');
    await expect(page.getByTestId('home-stat-sessions')).toBeVisible();
    await expect(page.getByRole('button', { name: /giao diện/i })).toBeHidden();
    await expect(page.getByTestId('header-google-signin-btn')).toHaveCount(0);
  });
});

test.describe('deep links (mobile)', () => {
  test('?tab=explore&level=B1 opens Khám phá on B1 and starts nothing', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await page.goto('/?tab=explore&level=B1');
    await expect(page.getByRole('heading', { level: 1, name: /Khám phá/ })).toBeVisible();
    await expect(page.getByTestId('catalog-level-tab-B1')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('turn-pill')).toHaveCount(0);
    expect(new URL(page.url()).search).toBe('');
  });

  test('?screen=library still opens Ôn tập, and ?screen=settings still opens Cài đặt', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await page.goto('/?screen=library');
    await expect(page.getByRole('heading', { level: 1, name: 'Ôn tập' })).toBeVisible();
    await page.goto('/?screen=settings');
    await expect(page.getByRole('textbox', { name: 'Gemini API Key', exact: true })).toBeVisible();
  });
});

test.describe('Back during a live session (mobile)', () => {
  test('asks before ending, keeps the session on "Ở lại buổi nói" and never reloads (BR-31)', async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    await mockModelsList(page);
    await stubMicrophoneOnWebkit(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Key Nav', MOCK_KEY);
    await page.getByLabel('Chế độ').selectOption('coach');
    await page.getByRole('button', { name: /Warm-up 30s/i }).click();
    await page.getByRole('button', { name: 'Bỏ qua' }).click();
    const ws = await wsMock.waitForSession(0);
    ws.sendJson({ setupComplete: {} });
    await expect(page.getByTestId('turn-pill')).toBeVisible();

    let reloaded = false;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && frame.url().includes('reload')) {
        reloaded = true;
      }
    });

    await page.goBack();
    const dialog = page.getByRole('alertdialog', { name: 'Rời khỏi buổi nói?' });
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('turn-pill')).toBeVisible();

    await dialog.getByRole('button', { name: 'Ở lại buổi nói' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('turn-pill')).toBeVisible();
    expect(reloaded).toBe(false);
  });
});
