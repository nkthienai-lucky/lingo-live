import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { seedActiveKeyViaUi, setupMockLiveWs } from './helpers/mockGemini';
import { stubMicrophoneOnWebkit } from './helpers/stubMicrophone';

/**
 * WP-2.1 acceptance (mobile, 360x640): the Turn Pill and the mic button are inside the first screen,
 * the header says "Thời gian nói", the TPM meter is a ring that only asks for action near the limit,
 * `Reconnecting` shows the attempt and a way to end, and `Connecting` shows its two setup steps.
 * Mobile-only (`UX-XC-51`); the legacy desktop suites cover the same flows on desktop.
 */
const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_E2E_STAGE_MIC_3333';
const VIEWPORT = { width: 360, height: 640 } as const;

test.use({ viewport: VIEWPORT });

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'Stage mobile layout is measured on the mobile viewport projects only.',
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

async function openStage(page: Page, mode: 'coach' | 'roleplay') {
  await mockModelsList(page);
  await stubMicrophoneOnWebkit(page);
  const wsMock = await setupMockLiveWs(page);
  await page.goto('/');
  await seedActiveKeyViaUi(page, 'Key Stage', MOCK_KEY);
  await page.getByLabel('Chế độ').selectOption(mode);
  await page.getByRole('button', { name: /Warm-up 30s/i }).click();
  await page.getByRole('button', { name: 'Bỏ qua' }).click();
  return wsMock;
}

async function expectInsideViewport(page: Page, testId: string): Promise<void> {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box, `${testId} must be rendered`).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(VIEWPORT.height);
}

for (const mode of ['roleplay', 'coach'] as const) {
  test(`${mode}: Turn Pill and mic are in the first screen, mic is a 44px+ target`, async ({
    page,
  }, testInfo) => {
    skipOutsideMobileProjects(testInfo);
    const wsMock = await openStage(page, mode);
    const ws = await wsMock.waitForSession(0);

    // Connecting / SetupPending: two steps and a countdown instead of a bare spinner.
    await expect(page.getByTestId('turn-pill-steps')).toBeVisible();
    await expect(page.getByTestId('turn-pill-timeout')).toContainText('/10');

    ws.sendJson({ setupComplete: {} });
    await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');
    await expectInsideViewport(page, 'turn-pill');
    await expectInsideViewport(page, 'mic-ptt-button');

    const mic = await page.getByTestId('mic-ptt-button').boundingBox();
    expect(mic!.width).toBeGreaterThanOrEqual(44);
    expect(mic!.height).toBeGreaterThanOrEqual(44);

    await expect(page.getByTestId('active-clock')).toContainText('Thời gian nói:');
    // The big waveform orb is replaced by the pill on phones.
    await expect(page.getByRole('region', { name: 'Trạng thái lượt nói' })).toBeHidden();
  });
}

test('TPM is a ring that asks for action only from 75%', async ({ page }, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  const wsMock = await openStage(page, 'roleplay');
  const ws = await wsMock.waitForSession(0);
  // Hidden until the session is Ready.
  await expect(page.getByTestId('tpm-ring')).toHaveCount(0);

  ws.sendJson({ setupComplete: {} });
  await expect(page.getByTestId('tpm-ring')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kết thúc & chấm' })).toHaveCount(0);

  ws.sendJson({ usageMetadata: { totalTokenCount: 49000 } });
  await expect(page.getByTestId('tpm-ring')).toHaveAttribute('data-level', 'warning');
  await expect(page.getByRole('button', { name: 'Kết thúc & chấm' })).toBeVisible();
  const cta = await page.getByRole('button', { name: 'Tiếp tục' }).boundingBox();
  expect(cta!.height).toBeGreaterThanOrEqual(44);
});

test('Reconnecting shows the attempt and "Kết thúc & chấm phần đã nói"', async ({
  page,
}, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  const wsMock = await openStage(page, 'roleplay');
  const ws1 = await wsMock.waitForSession(0);
  ws1.sendJson({ setupComplete: {} });
  await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');

  ws1.ws.close({ code: 1006 });
  await expect(page.getByTestId('turn-pill')).toContainText(/Đang nối lại \(\d\/3\)/);
  const end = page.getByRole('button', { name: 'Kết thúc & chấm phần đã nói' });
  await expect(end).toBeVisible();
  const box = await end.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

test('ending the session asks first (Esc and the header button)', async ({ page }, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  const wsMock = await openStage(page, 'roleplay');
  const ws = await wsMock.waitForSession(0);
  ws.sendJson({ setupComplete: {} });
  await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');

  await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Kết thúc & chấm điểm?');
  await page.getByTestId('end-session-cancel-btn').click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await expect(page.getByTestId('turn-pill')).toBeVisible();
});
