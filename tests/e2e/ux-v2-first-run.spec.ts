import { expect, test, type Page } from '@playwright/test';
import { attachAxeSummary, scanAxe } from './helpers/axe';
import { installWebKitAudioMockIfNeeded, setupMockLiveWs } from './helpers/mockGemini';

/**
 * WP-3.1 — first-run onboarding. NOT RUN in the dev sandbox (shared Playwright port 4173); it is
 * executed by the integration gate. Covers: wizard reaches `Connecting` in <= 5 taps with a mocked
 * Gemini, saving a key never auto-starts the session (ADR-002), the keyless trial makes no network
 * request to Google, and the Warm-up has one primary CTA.
 */
const MOCK_KEY = `AIza${'c'.repeat(35)}`;

async function mockModelDiscovery(page: Page): Promise<void> {
  await page.route('https://generativelanguage.googleapis.com/v1beta/models*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        models: [
          { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
          { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
        ],
      }),
    });
  });
}

test.describe('First-run onboarding (WP-3.1)', () => {
  test('wizard: language, paste, save, level, Nói ngay in 5 taps to Connecting', async ({
    page,
    context,
    browserName,
  }, testInfo) => {
    // The clipboard permission API (and a scripted `readText`) is Chromium-only; Safari asks the user to
    // tap a "Paste" bubble, which Playwright WebKit cannot drive. The paste button is covered on Chromium.
    test.skip(browserName !== 'chromium', 'Clipboard permissions are Chromium-only.');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await installWebKitAudioMockIfNeeded(page, browserName);
    await mockModelDiscovery(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await page.evaluate((key) => navigator.clipboard.writeText(key), MOCK_KEY);

    let taps = 0;
    const tap = async (locator: ReturnType<typeof page.getByTestId>) => {
      taps += 1;
      await locator.click();
    };

    await page.getByTestId('first-run-wizard-btn').click(); // opening the wizard is not one of the 5
    const wizard = page.getByTestId('first-run-wizard');
    await expect(wizard).toBeVisible();

    await tap(wizard.getByTestId('wizard-language-en'));
    await expect(wizard.getByLabel('Gemini API Key')).toBeFocused();
    await tap(wizard.getByTestId('key-paste-btn'));
    await expect(wizard.getByTestId('key-format-hint')).toContainText('hợp lệ');
    await tap(wizard.getByRole('button', { name: 'Kiểm tra & Lưu Key' }));
    await tap(wizard.getByTestId('wizard-level-A2'));

    // Saving the key must not have started a session by itself.
    expect(wsMock.sessions.length).toBe(0);

    await tap(wizard.getByTestId('wizard-start-btn'));
    expect(taps).toBe(5);
    const session = await wsMock.waitForSession(0);
    await session.waitForSent((m) => 'setup' in m);

    const summary = await scanAxe(page, 'first-run-wizard');
    await attachAxeSummary(testInfo, summary);
    expect(summary.seriousOrCritical).toBe(0);
  });

  test('trial: records and plays back locally with zero Google requests', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    const googleRequests: string[] = [];
    page.on('request', (request) => {
      if (/googleapis\.com|generativelanguage/.test(request.url())) {
        googleRequests.push(request.url());
      }
    });
    await page.goto('/');

    await page.getByTestId('try-without-key-btn').click();
    const dialog = page.getByTestId('try-without-key');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('trial-record-btn').click();
    await expect(dialog.getByTestId('trial-stop-btn')).toBeVisible();
    await page.waitForTimeout(1200);
    await dialog.getByTestId('trial-stop-btn').click();
    await expect(dialog.getByTestId('trial-playback-btn')).toBeVisible();
    await dialog.getByTestId('trial-playback-btn').click();
    expect(googleRequests).toEqual([]);

    await dialog.getByTestId('trial-add-key-cta').click();
    await expect(page.getByRole('dialog', { name: 'Kết nối Gemini API Key' })).toBeVisible();
  });

  test('tapping Nói without a key opens the vault; saving does not start, the next tap does', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await mockModelDiscovery(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await page.getByTestId('first-run-later-btn').click();
    await page.getByTestId('start-session-btn').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Gemini API Key')).toBeFocused();
    await dialog.getByLabel('Gemini API Key').fill(MOCK_KEY);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
    const cont = dialog.getByTestId('key-vault-continue-btn');
    await expect(cont).toContainText('Tiếp tục:');

    await page.waitForTimeout(500);
    expect(wsMock.sessions.length).toBe(0);
    await cont.click();
    await wsMock.waitForSession(0);
  });

  test('Warm-up has a single primary CTA and works without a key', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await page.goto('/');
    await page.getByTestId('first-run-later-btn').click();
    await page
      .getByRole('button', { name: /^Khám phá$/ })
      .first()
      .click();
    // Open any lesson's Warm-up from Explore, then check the CTA bar.
    await page.locator('[data-testid^="catalog-warmup-btn-"]').first().click();
    await expect(page.getByRole('button', { name: 'Vào nói', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bỏ qua' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Về trang chủ' })).toBeVisible();
  });
});
