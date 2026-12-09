import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { seedActiveKeyViaUi, setupMockLiveWs } from './helpers/mockGemini';

/**
 * Desktop 1280x720 (a common laptop): the mic dock is one compact row, so the Stage content area
 * is not squeezed into nested scrollers. A 230px dock left ~249px for the exam card and the
 * transcript; WebKit then shifted content between mousedown and mouseup and swallowed the click
 * on "Bỏ qua chuẩn bị" (CI, `TC-29`).
 */
const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_E2E_DESKTOP_DOCK_4444';

test.use({ viewport: { width: 1280, height: 720 } });

function skipOnMobileProjects(testInfo: TestInfo): void {
  test.skip(
    testInfo.project.name.startsWith('mobile-'),
    'Desktop dock layout is measured on the desktop projects only.',
  );
}

async function openCoachStage(page: Page): Promise<void> {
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
  const wsMock = await setupMockLiveWs(page);
  await page.goto('/');
  await seedActiveKeyViaUi(page, 'Key Desktop Dock', MOCK_KEY);
  await page.getByLabel('Chế độ').selectOption('coach');
  await page.getByRole('button', { name: /Warm-up 30s/i }).click();
  await page.getByRole('button', { name: 'Bỏ qua' }).click();
  const ws = await wsMock.waitForSession(0);
  ws.sendJson({ setupComplete: {} });
  await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');
}

test('desktop 1280x720: the mic dock is a compact row and the content area does not scroll', async ({
  page,
}, testInfo) => {
  skipOnMobileProjects(testInfo);
  await openCoachStage(page);

  const dock = await page.getByTestId('stage-mic-dock').boundingBox();
  expect(dock, 'mic dock must be rendered').not.toBeNull();
  expect(dock!.height).toBeLessThanOrEqual(150);

  const region = await page.getByTestId('stage-scroll-region').evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
  }));
  expect(region.scrollHeight).toBeLessThanOrEqual(region.clientHeight + 1);
  expect(region.clientHeight).toBeGreaterThanOrEqual(336);

  const log = await page.getByRole('log').boundingBox();
  expect(log!.height).toBeGreaterThanOrEqual(160);

  // The mic, its label and the mode switch stay inside the viewport.
  for (const id of ['mic-ptt-button', 'mic-mode-pill-group']) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box!.y + box!.height, `${id} must be inside the viewport`).toBeLessThanOrEqual(720);
  }
});
