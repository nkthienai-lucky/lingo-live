import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Page } from '@playwright/test';
import {
  installWebKitAudioMockIfNeeded,
  makePcm24kBase64,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';
import { endStageSession } from './helpers/endStageSession';
import { homeStartButton, setHomeAxes } from './helpers/homeSetup';
import { openAllSettingsGroups } from './helpers/settingsGroups';

const MOCK_KEY_PRIMARY = 'AIzaSyTEST_MOCK_KEY_E2E_PRIMARY_1111';
const MOCK_KEY_SECOND = 'AIzaSyTEST_MOCK_KEY_E2E_SECOND_2222';
const MOCK_KEY_INVALID = 'AIzaSyTEST_MOCK_KEY_E2E_INVALID_401';

interface MockRestController {
  setModelKeyValid(valid: boolean): void;
  setEvalMode(mode: 'ok' | '429'): void;
  setEvalScenario(scenario: 'default' | 'toeic_partial'): void;
  getEvalRequestCount(): number;
  getLookupRequestCount(): number;
  getLastEvalPayload(): Record<string, unknown> | null;
}

async function setupMockGeminiRest(page: Page): Promise<MockRestController> {
  let modelKeyValid = true;
  let evalMode: 'ok' | '429' = 'ok';
  let evalScenario: 'default' | 'toeic_partial' = 'default';
  let evalRequestCount = 0;
  let lookupRequestCount = 0;
  let lastEvalPayload: Record<string, unknown> | null = null;

  await page.route('https://generativelanguage.googleapis.com/v1beta/**', async (route) => {
    const request = route.request();
    const url = request.url();

    if (url.includes('/v1beta/models?') || url.endsWith('/v1beta/models')) {
      expect(url).not.toContain('key=');
      const apiKeyHeader = request.headers()['x-goog-api-key'];
      if (!modelKeyValid || !apiKeyHeader || apiKeyHeader === MOCK_KEY_INVALID) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 401, message: 'API key not valid' } }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          models: [
            {
              name: 'models/gemini-4-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-3.8-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-3.6-flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.5-flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      });
      return;
    }

    if (url.includes(':generateContent')) {
      const modelMatch = /\/models\/([^/:]+):generateContent/.exec(url);
      const requestedModel = modelMatch?.[1] ?? '';
      if (
        requestedModel === 'gemini-4-live' ||
        requestedModel === 'gemini-4-live-translate' ||
        requestedModel === 'gemini-3.8-live'
      ) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 404,
              message: `models/${requestedModel} only supports bidiGenerateContent, not generateContent.`,
            },
          }),
        });
        return;
      }

      const body = request.postDataJSON() as Record<string, unknown> | null;
      const genConfig = (body?.generationConfig ?? {}) as Record<string, unknown>;
      const schema = (genConfig.responseSchema ?? {}) as Record<string, unknown>;
      const props = (schema.properties ?? {}) as Record<string, unknown>;

      if ('meaningVi' in props) {
        lookupRequestCount += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        phrase: 'coffee',
                        phonetics: '/ˈkɒfi/',
                        meaningVi: 'cà phê',
                        example: 'I would like an iced coffee, please.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        });
        return;
      }

      evalRequestCount += 1;
      lastEvalPayload = body;
      if (evalMode === '429') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 429, message: 'Rate limit exceeded' } }),
        });
        return;
      }

      const evalPayload =
        evalScenario === 'toeic_partial'
          ? {
              overallBand: '160',
              cefrEquivalent: 'B2',
              dimensions: [
                { key: 'q8_q10', labelVi: 'Q8–Q10 Theo thông tin', score: 7, maxScore: 9 },
              ],
              audioPronunciationNotesVi: 'Trả lời đúng trọng tâm bảng thông tin.',
              contextualFillerCount: 0,
              upgradeLadder: [],
              extractedMistakes: [],
              resolvedMistakeIds: [],
            }
          : {
              overallBand: '7.0',
              cefrEquivalent: 'B2+',
              dimensions: [
                { key: 'fluency', labelVi: 'Độ trôi chảy', score: 7, maxScore: 10 },
                { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
                { key: 'grammar', labelVi: 'Ngữ pháp', score: 7, maxScore: 10 },
                { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 10 },
              ],
              audioPronunciationNotesVi: 'Âm cuối rõ ràng và ngữ điệu tự nhiên.',
              contextualFillerCount: 1,
              upgradeLadder: [
                {
                  userSaid: 'I usually take the bus to work every morning.',
                  naturalTargetBand: 'I normally commute to the office by bus each morning.',
                  plusOneBand: 'I generally rely on the morning bus for my daily commute.',
                  whyBetterVi: 'Dùng động từ commute và collocation tự nhiên hơn.',
                },
              ],
              extractedMistakes: [],
              resolvedMistakeIds: [],
            };

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify(evalPayload),
                  },
                ],
              },
            },
          ],
        }),
      });
      return;
    }

    await route.abort();
  });

  return {
    setModelKeyValid(valid) {
      modelKeyValid = valid;
    },
    setEvalMode(mode) {
      evalMode = mode;
    },
    setEvalScenario(scenario) {
      evalScenario = scenario;
    },
    getEvalRequestCount() {
      return evalRequestCount;
    },
    getLookupRequestCount() {
      return lookupRequestCount;
    },
    getLastEvalPayload() {
      return lastEvalPayload;
    },
  };
}

test.describe('M1 Core Web/PWA E2E Flows', () => {
  test('TC-01..04: Key Vault validation, 401 rejection, custom model override, 1-tap switch, single-instance modal, Warmup home, and ErrorFallback recovery', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    // Key guard (Home v2: the CTA is never disabled): without any API key it opens the Key Vault
    // instead of starting a session, and there is no header Key Vault button
    await homeStartButton(page).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(wsMock.sessions).toHaveLength(0);
    await expect(page.getByRole('button', { name: /Key Vault/i })).toHaveCount(0);

    await page.getByTestId('empty-key-vault-cta').click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // Background is inert (portal modal masks #root; App's own wrapper may also be inert) and
    // the dialog itself is never inside an inert subtree.
    await expect(page.locator('#root')).toHaveAttribute('inert', '');
    await expect(page.locator('[inert] [role="dialog"]')).toHaveCount(0);
    await expect(dialog.getByLabel(/Custom Model ID/i)).toHaveCount(0);

    // TC-02: Invalid 401 key displays error and is not saved
    await dialog.getByLabel('Tên gợi nhớ').fill('Bad Key');
    await dialog
      .getByRole('textbox', { name: 'Gemini API Key', exact: true })
      .fill(MOCK_KEY_INVALID);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
    await expect(dialog.getByRole('alert')).toContainText('LL-AUTH-102');
    await expect(dialog.getByText('Chưa có API key nào được lưu.')).toBeVisible();

    // TC-01: Add valid key and verify automatic model selection read-only
    await dialog.getByLabel('Tên gợi nhớ').fill('Key Chinh');
    await dialog
      .getByRole('textbox', { name: 'Gemini API Key', exact: true })
      .fill(MOCK_KEY_PRIMARY);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();

    await expect(dialog.getByText('Key Chinh')).toBeVisible();
    await expect(dialog.getByText('Đang dùng', { exact: true })).toBeVisible();
    await expect(dialog.getByText(/Model Gemini tự động:/i)).toBeVisible();

    // TC-04: Save second key and 1-tap switch back to Key Chinh
    await dialog.getByLabel('Tên gợi nhớ').fill('Key Phu');
    await dialog
      .getByRole('textbox', { name: 'Gemini API Key', exact: true })
      .fill(MOCK_KEY_SECOND);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();

    await expect(dialog.getByText('Key Phu')).toBeVisible();
    const keyChinhRow = dialog.locator('li', { hasText: 'Key Chinh' });
    await keyChinhRow.getByRole('button', { name: 'Chọn dùng' }).click();
    await expect(keyChinhRow.getByText('Đang dùng', { exact: true })).toBeVisible();

    // Verify raw API key is never rendered in the DOM
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('AIzaSyTEST_MOCK_KEY');

    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(dialog).toBeHidden();
    await expect(homeStartButton(page)).toBeEnabled();

    // Warmup "Về trang chủ" returns to Home cleanly (Warm-up now starts from a Khám phá card)
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Khám phá', exact: true })
      .click();
    await page.locator('[data-testid^="catalog-warmup-btn-"]').first().click();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.getByRole('heading', { name: 'Hôm nay luyện nói gì?' })).toBeVisible();

    // ErrorFallback recovery for LL-NET-207 (SELECT_MODEL) after automatic Live fallback exhaustion
    // The hero starts today's suggestion; pin the stored default axes (EN · A2 · Roleplay) first.
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const wsErr0 = await wsMock.waitForSession(0);
    wsErr0.ws.close({ code: 1007, reason: 'Model not found' });
    const wsErr1 = await wsMock.waitForSession(1);
    wsErr1.ws.close({ code: 1007, reason: 'Fallback model not found' });
    await expect(page.getByRole('alert')).toContainText('LL-NET-207');
    await expect(page.getByText('Mất kết nối WebSocket')).toBeHidden();
    await page.getByRole('button', { name: 'Đổi API Key' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.getByRole('heading', { name: 'Hôm nay luyện nói gì?' })).toBeVisible();
  });

  test('TC-05..07, 10..11, 15..16, 31, 38: Coach live controls, TPM warning, goAway reconnect, barge-in, hint, slow mode, and phrasebook pin', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page, 'Key Live', MOCK_KEY_PRIMARY);

    // Select Coach mode (TC-38) and enter Stage via Warm-up "Bỏ qua"
    await setHomeAxes(page, { mode: 'coach' });
    await homeStartButton(page).click();
    await expect(page.getByText('R: Nói lại chậm hơn')).toBeVisible();

    const ws1 = await wsMock.waitForSession(0);
    const setupMsg = await ws1.waitForSent((m) => 'setup' in m);
    const setup = setupMsg.setup as Record<string, unknown>;
    expect(setup.model).toBe('models/gemini-4-live');
    expect(setup.contextWindowCompression).toEqual({ slidingWindow: {} });
    expect(setup.sessionResumption).toEqual({});
    const sysText = JSON.stringify(setup.systemInstruction);
    expect(sysText).toContain('Mode Coach');

    // TC-05: Before setupComplete, mic button stays disabled and zero realtimeInput sent
    const micBtn = page.getByTestId('mic-ptt-button');
    await expect(micBtn).toBeDisabled();
    expect(ws1.sent.some((m) => 'realtimeInput' in m.json)).toBe(false);

    // Send setupComplete
    ws1.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
    await expect(micBtn).toBeEnabled();

    // TC-10: Hands-Free pause sends audioStreamEnd without closing WS
    await micBtn.click();
    await ws1.waitForSent(
      (m) =>
        typeof m.realtimeInput === 'object' &&
        m.realtimeInput !== null &&
        (m.realtimeInput as Record<string, unknown>).audioStreamEnd === true,
    );
    await expect(page.getByText('Micro rảnh tay đang tạm dừng')).toBeVisible();
    await micBtn.click();
    await expect(page.getByText('Micro rảnh tay đang bật')).toBeVisible();

    // TC-06: TPM warning at >= 75% (49.000 / 65.000)
    ws1.sendJson({ usageMetadata: { totalTokenCount: 49000 } });
    await expect(page.getByText('49.000 / 65.000')).toBeVisible();
    await expect(page.getByText(/Đã đạt 75% giới hạn TPM/)).toBeVisible();

    // TC-07: Valid handle preserved across resumable:false + goAway triggers reconnect
    ws1.sendJson({ sessionResumptionUpdate: { resumable: true, newHandle: 'handle-valid-123' } });
    ws1.sendJson({ sessionResumptionUpdate: { resumable: false, newHandle: '' } });
    ws1.sendJson({ goAway: { timeLeft: '5s' } });

    const ws2 = await wsMock.waitForSession(1);
    const reconnectSetup = await ws2.waitForSent((m) => 'setup' in m);
    expect((reconnectSetup.setup as Record<string, unknown>).sessionResumption).toEqual({
      handle: 'handle-valid-123',
    });
    ws2.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    // TC-11: Barge-in flushes active AI playback
    ws2.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.8) } },
          ],
        },
        outputTranscription: { text: 'Wait let me explain' },
      },
    });
    await expect(page.getByText('AI đang nói...')).toBeVisible();
    ws2.sendJson({ serverContent: { interrupted: true } });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    // Complete AI turn for Replay + Word Lookup (TC-15, TC-31)
    ws2.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.12) } },
          ],
        },
        outputTranscription: { text: 'Please order your coffee' },
        turnComplete: true,
      },
    });
    const replayBtn = page.getByRole('button', { name: 'Nghe lại câu AI vừa nói' });
    await expect(replayBtn).toBeVisible();
    await expect(page.getByText('AI đang nói...')).toBeHidden();
    // The "AI đang nói..." label alone no longer marks the end of the AI turn (UX-2: the Turn Pill
    // shows "AI đang hoàn tất…" until playback drains and the 150ms guard passes). Wait for the
    // real hand-over, otherwise keyboard shortcuts (R) fire while the AI audio lock is still held.
    await expect(page.getByTestId('turn-pill')).not.toContainText('AI đang hoàn tất');
    await expect(replayBtn).toBeEnabled();

    // TC-15: Hint opens < 50ms locally without REST calls (measured in-browser without Playwright IPC)
    const lookupCountBeforeHint = rest.getLookupRequestCount();
    const hintElapsedMs = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const t0 = performance.now();
          const observer = new MutationObserver(() => {
            if (document.body.textContent?.includes('Gợi ý có sẵn')) {
              observer.disconnect();
              resolve(performance.now() - t0);
            }
          });
          observer.observe(document.body, { childList: true, subtree: true });
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
          if (document.body.textContent?.includes('Gợi ý có sẵn')) {
            observer.disconnect();
            resolve(performance.now() - t0);
          }
        }),
    );
    await expect(page.getByText('Gợi ý có sẵn')).toBeVisible();
    expect(hintElapsedMs).toBeLessThan(50);
    expect(rest.getLookupRequestCount()).toBe(lookupCountBeforeHint);

    // TC-16: Slow Mode 0.85x toggle & Slow Repeat (R) sends clientContent
    await page.getByRole('button', { name: /Tốc độ phát AI/i }).click();
    await expect(page.getByRole('button', { name: /Tốc độ phát AI/i })).toContainText('0.85x');
    await page.keyboard.press('r');
    const slowRepeatMsg = await ws2.waitForSent((m) => 'clientContent' in m);
    expect(JSON.stringify(slowRepeatMsg.clientContent)).toContain('more slowly');

    // TC-31: Transcript 4 levels (T) -> level 3 -> click word -> pin to Phrasebook
    await page.keyboard.press('t'); // 2 -> 3
    await expect(
      page.getByText('Chạm vào bất kỳ từ nào để tra nghĩa & ghim Phrasebook'),
    ).toBeVisible();
    await page.keyboard.press('t'); // 3 -> 0
    await expect(page.getByText(/Transcript đang ẩn/)).toBeVisible();
    await page.keyboard.press('t'); // 0 -> 1
    await page.keyboard.press('t'); // 1 -> 2
    await page.keyboard.press('t'); // 2 -> 3

    await page.getByRole('button', { name: 'coffee', exact: true }).click();
    const lookupDialog = page.getByRole('dialog');
    await expect(lookupDialog).toBeVisible();
    await expect(lookupDialog.getByText('cà phê')).toBeVisible();
    await lookupDialog.getByRole('button', { name: 'Ghim Phrasebook' }).click();
    await expect(lookupDialog.getByText('Đã ghim vào Phrasebook')).toBeVisible();
    await lookupDialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(lookupDialog).toBeHidden();
  });

  test('TC-08, TC-09: PTT activityStart/activityEnd and 4.5s SilenceNudgeBanner', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    // Configure Push-to-Talk in Settings
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await page.getByRole('button', { name: 'Nói', exact: true }).click();

    // The hero starts today's suggestion; pin the stored default axes (EN · A2 · Roleplay) first.
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const ws = await wsMock.waitForSession(0);
    const setupMsg = await ws.waitForSent((m) => 'setup' in m);
    expect(
      (
        (setupMsg.setup as Record<string, unknown>).realtimeInputConfig as {
          automaticActivityDetection: { disabled: boolean };
        }
      ).automaticActivityDetection.disabled,
    ).toBe(true);

    ws.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    // Hold Space -> activityStart, capture audio, release Space -> activityEnd
    await page.keyboard.down('Space');
    await ws.waitForSent(
      (m) =>
        typeof m.realtimeInput === 'object' &&
        m.realtimeInput !== null &&
        'activityStart' in (m.realtimeInput as Record<string, unknown>),
    );
    await ws.waitForSent(
      (m) =>
        typeof m.realtimeInput === 'object' &&
        m.realtimeInput !== null &&
        'audio' in (m.realtimeInput as Record<string, unknown>),
    );
    await page.keyboard.up('Space');
    await ws.waitForSent(
      (m) =>
        typeof m.realtimeInput === 'object' &&
        m.realtimeInput !== null &&
        'activityEnd' in (m.realtimeInput as Record<string, unknown>),
    );

    // TC-08: After 4.5s in WaitingAI, SilenceNudgeBanner appears and sends clientContent
    const nudgeBtn = page.getByRole('button', { name: 'Nhắc AI trả lời' });
    await expect(nudgeBtn).toBeVisible({ timeout: 7000 });
    await nudgeBtn.click();
    const nudgeMsg = await ws.waitForSent((m) => 'clientContent' in m);
    expect(JSON.stringify(nudgeMsg.clientContent)).toContain('respond naturally');
  });

  test('TC-12: Non-HTTPS secure context blocks Start and renders LL-AUD-301 warning', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'isSecureContext', {
        value: false,
        configurable: true,
      });
    });

    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    // Home v2: the CTA is never disabled; it explains LL-AUD-301 in a sheet and starts nothing.
    await homeStartButton(page).click();
    await expect(page.getByTestId('start-blocked-sheet')).toContainText('LL-AUD-301');
    await expect(page.getByTestId('start-blocked-sheet')).toBeVisible();
    expect(wsMock.sessions).toHaveLength(0);
  });

  test('TC-23: Lazy-loads pinyin-pro chunk only when switching to ZH and renders tone-marked Pinyin', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);

    const jsResponses: Array<{ url: string; hasPinyinCode: boolean }> = [];
    page.on('response', async (response) => {
      const url = response.url();
      if (!url.endsWith('.js')) {
        return;
      }
      try {
        const text = await response.text();
        jsResponses.push({
          url,
          hasPinyinCode:
            text.includes('getNumOfTone') ||
            text.includes('addDict') ||
            text.includes('pinyin-pro'),
        });
      } catch {
        // Ignore responses whose body is unavailable on navigation/abort
      }
    });

    await page.goto('/');
    await seedActiveKeyViaUi(page);

    // Start and end a quick EN session: zero pinyin-pro chunk loaded
    // The hero starts today's suggestion; pin the stored default axes (EN · A2 · Roleplay) first.
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const wsEn = await wsMock.waitForSession(0);
    wsEn.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect.poll(() => jsResponses.length).toBeGreaterThan(0);
    expect(jsResponses.some((item) => item.hasPinyinCode)).toBe(false);

    await endStageSession(page);
    await expect(page.getByText('Chưa ghi nhận lượt nói nào')).toBeVisible();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // Switch to ZH and enter Stage: pinyin-pro chunk loads on demand and Pinyin renders
    await setHomeAxes(page, { language: 'zh' });
    await expect(page.getByTestId('home-hero-title')).toContainText('nhà hàng');
    await homeStartButton(page).click();

    const wsZh = await wsMock.waitForSession(1);
    wsZh.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    wsZh.sendJson({
      serverContent: {
        outputTranscription: { text: '你好欢迎光临' },
        turnComplete: true,
      },
    });

    await expect(page.getByText('你好欢迎光临')).toBeVisible();
    await expect(page.getByText(/nǐ\s*hǎo/i)).toBeVisible();
    await expect.poll(() => jsResponses.some((item) => item.hasPinyinCode)).toBe(true);
  });

  test('TC-26..28: TOEIC Exam Sim Q3 picture + scratchpad readOnly lock, Q8->Q9 scratchpad persistence & partial-part warning', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(60_000);
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    await setHomeAxes(page, { track: 'exam', examPart: 'picture' });
    await homeStartButton(page).click();

    const wsPic = await wsMock.waitForSession(0);
    const setupMsg = await wsPic.waitForSent((m) => 'setup' in m);
    expect(
      (
        (setupMsg.setup as Record<string, unknown>).realtimeInputConfig as {
          automaticActivityDetection: { disabled: boolean };
        }
      ).automaticActivityDetection.disabled,
    ).toBe(true);

    wsPic.sendJson({ setupComplete: {} });

    // Q3 picture & ReadingPrompt
    await expect(page.getByAltText('Hình ảnh câu hỏi 3')).toBeVisible();
    const q3ContentMsg = await wsPic.waitForSent((m) => 'clientContent' in m);
    const q3Payload = JSON.stringify(q3ContentMsg.clientContent);
    expect(q3Payload).toContain('image/webp');

    // ReadingPrompt must wait for turnComplete before starting Prep timer
    await expect(page.getByText('Đang đọc đề...')).toBeVisible();
    wsPic.sendJson({ serverContent: { turnComplete: true } });

    await expect(page.getByText('Chuẩn bị', { exact: true })).toBeVisible();
    await expect(page.getByTestId('mic-ptt-button')).toBeDisabled();

    // Scratchpad editable during Prep, then readOnly during Speak
    const scratchpad = page.locator('#scratchpad-q-3');
    await expect(scratchpad).toBeVisible();
    await expect(scratchpad).not.toHaveAttribute('readonly', '');
    await scratchpad.fill('Two colleagues reviewing charts');
    await expect(scratchpad).toHaveValue('Two colleagues reviewing charts');

    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await expect(page.getByText('Đang trả lời')).toBeVisible();
    await expect(scratchpad).toHaveAttribute('readonly', '');
    await wsPic.waitForSent(
      (m) =>
        typeof m.realtimeInput === 'object' &&
        m.realtimeInput !== null &&
        'activityStart' in (m.realtimeInput as Record<string, unknown>),
    );

    // Submit early -> ConfirmEndExamModal -> Debrief -> Home
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // Q8 Info Card HTML table + sharedPrepGroupId scratchpad Q8 -> Q9 readOnly persistence
    await setHomeAxes(page, { track: 'exam', examPart: 'info' });
    await homeStartButton(page).click();

    const wsInfo = await wsMock.waitForSession(1);
    wsInfo.sendJson({ setupComplete: {} });
    await expect(
      page.getByRole('heading', { name: 'Northside Product Design Summit' }),
    ).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Badge Pickup & Morning Coffee' })).toBeVisible();
    await expect(
      page.getByRole('cell', { name: 'Panel: Voice AI in Everyday Apps' }),
    ).toBeVisible();

    const q8Scratchpad = page.locator('#scratchpad-q-8');
    await expect(q8Scratchpad).toBeVisible();
    await expect(q8Scratchpad).not.toHaveAttribute('readonly', '');
    await q8Scratchpad.fill('Harborview Hall B 08:30');
    await expect(q8Scratchpad).toHaveValue('Harborview Hall B 08:30');

    // Authentic TOEIC Q8: 45s silent table reading ('info') precedes reading the spoken Q8 prompt
    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await wsInfo.waitForSent((m) => 'clientContent' in m);
    await expect(page.getByText('Đang đọc đề...')).toBeVisible();
    wsInfo.sendJson({ serverContent: { turnComplete: true } });

    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await expect(page.getByText('Đang trả lời')).toBeVisible();
    await expect(q8Scratchpad).toHaveAttribute('readonly', '');
    wsInfo.sendJson({
      serverContent: {
        inputTranscription: {
          text: 'The summit is at Harborview Convention Center and registration opens at 8:30 AM.',
        },
      },
    });

    // Wait for Q8 15s speak timer -> advances to Q9, preserving Q8 scratchpad in readOnly mode
    const q9Scratchpad = page.locator('#scratchpad-q-9');
    await expect(q9Scratchpad).toBeVisible({ timeout: 20_000 });
    await expect(q9Scratchpad).toHaveAttribute('readonly', '');
    await expect(q9Scratchpad).toHaveValue('Harborview Hall B 08:30');

    rest.setEvalScenario('toeic_partial');

    // End Q9 early ("Nộp bài (nộp sớm)" replaces "Kết thúc phiên" in exams, WP-2.5) -> verify TOEIC
    // partial-part warning badge in Debrief, then Q11 Opinion
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByText('Ước lượng theo Part — mẫu nhỏ')).toBeVisible();
    await expect(page.getByText('TOEIC Speaking: 160/200')).toBeVisible();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    rest.setEvalScenario('default');

    await setHomeAxes(page, { track: 'exam', examPart: 'opinion' });
    await homeStartButton(page).click();

    const wsOpinion = await wsMock.waitForSession(2);
    wsOpinion.sendJson({ setupComplete: {} });
    await wsOpinion.waitForSent((m) => 'clientContent' in m);
    await expect(page.getByText('Đang đọc đề...')).toBeVisible();
    wsOpinion.sendJson({ serverContent: { turnComplete: true } });

    await expect(page.getByText('Chuẩn bị', { exact: true })).toBeVisible();
    await expect(page.getByTestId('exam-countdown-timer')).toHaveText('00:45');
    await expect(page.locator('#scratchpad-q-11')).toBeVisible();

    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await expect(page.getByText('Đang trả lời')).toBeVisible();
    await expect(page.getByTestId('exam-countdown-timer')).toHaveText('01:00');
  });

  test('TC-19, 20, 34, 40: Empty debrief, 429 fallback + audio retry, safe Backup export, and scrubbed Diagnostics export', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    // TC-20: Empty session produces LL-EVAL-505 with 0 Evaluator REST requests
    // The hero starts today's suggestion; pin the stored default axes (EN · A2 · Roleplay) first.
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const wsEmpty = await wsMock.waitForSession(0);
    wsEmpty.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
    await endStageSession(page);
    await expect(page.getByText('Chưa ghi nhận lượt nói nào')).toBeVisible();
    expect(rest.getEvalRequestCount()).toBe(0);
    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // Switch to PTT and configure Evaluator 429 for TC-19
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await page.getByRole('button', { name: 'Nói', exact: true }).click();

    rest.setEvalMode('429');
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const wsActive = await wsMock.waitForSession(1);
    wsActive.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    // Record real/mock PCM turn via PTT
    await page.keyboard.down('Space');
    await expect
      .poll(
        () =>
          wsActive.sent.filter(
            (m) =>
              typeof m.json.realtimeInput === 'object' &&
              m.json.realtimeInput !== null &&
              'audio' in (m.json.realtimeInput as Record<string, unknown>),
          ).length,
      )
      .toBeGreaterThanOrEqual(3);
    await page.keyboard.up('Space');
    wsActive.sendJson({
      serverContent: {
        inputTranscription: { text: 'I usually take the bus to work every morning.' },
      },
    });
    await expect(page.getByText('I usually take the bus to work every morning.')).toBeVisible();

    // UX-XC-31: a 429 asks for a key change first and backs the audio re-grade off for 60s.
    await page.clock.install();
    await endStageSession(page);
    await expect(page.getByText(/key đã hết hạn mức nên mình chấm nhanh bằng chữ/)).toBeVisible();
    await expect(page.getByTestId('debrief-nba-primary')).toHaveText('Đổi API key');
    const retryBtn = page.getByRole('button', { name: /Chấm lại bằng Audio|Thử lại sau/ });
    await expect(retryBtn).toBeDisabled();
    await page.clock.runFor(61_000);
    const retryBtnReady = page.getByRole('button', { name: 'Chấm lại bằng Audio' });
    await expect(retryBtnReady).toBeEnabled();

    // Switch Evaluator to 200 OK and click Retry
    rest.setEvalMode('ok');
    await retryBtnReady.click();
    await expect(page.getByText('Âm cuối rõ ràng và ngữ điệu tự nhiên.')).toBeVisible();
    await expect(page.getByText('7.0').first()).toBeVisible();
    await expect(page.getByText(/chấm nhanh bằng chữ/)).toBeHidden();

    // WP-2.4: Settings is organised in ordered groups; no legacy sync-token clutter
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);
    const settingsGroups = [
      'Kết nối AI',
      'Luyện nói',
      'Trợ năng',
      'Giao diện',
      'Dữ liệu & Đồng bộ',
      'Nội dung của tôi',
      'Nâng cao',
      'Vùng nguy hiểm',
    ];
    await expect(page.locator('section[id^="settings-group-"] [id$="-name"]')).toHaveText(
      settingsGroups,
    );
    await expect(
      page.getByRole('region', { name: /Tài khoản Google & Đồng bộ đám mây/i }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: /Kết nối Gemini API Key/i })).toBeVisible();
    await expect(page.getByTestId('legacy-sync-token-details')).toHaveCount(0);

    // HF-02: "Dữ liệu & sao lưu" group is present with Backup + Diagnostics exports
    await expect(page.getByRole('region', { name: 'Dữ liệu & sao lưu' })).toBeVisible();
    const backupBtn = page.getByRole('button', { name: 'Xuất bản sao lưu' });
    const diagBtn = page.getByRole('button', { name: 'Xuất gói chẩn đoán' });
    await expect(backupBtn).toBeVisible();
    await expect(diagBtn).toBeVisible();

    const readDownload = async (download: Download): Promise<string> => {
      const path = await download.path();
      return readFile(path, 'utf8');
    };

    // TC-34 / BR-22: default Backup export is valid JSON and omits the raw API key
    const backupDownloadPromise = page.waitForEvent('download');
    await backupBtn.click();
    const backupDownload = await backupDownloadPromise;
    expect(backupDownload.suggestedFilename()).toMatch(/\.json$/);
    const backupText = await readDownload(backupDownload);
    const backupJson = JSON.parse(backupText) as Record<string, unknown>;
    expect(Array.isArray(backupJson.sessions)).toBe(true);
    expect(backupJson.includeApiKeys).toBeFalsy();
    expect(backupText).not.toContain(MOCK_KEY_PRIMARY);
    expect(backupText).not.toContain('encryptedApiKeys');

    // TC-40: Diagnostics export is scrubbed (no key, no `?key=`, no transcript)
    const diagDownloadPromise = page.waitForEvent('download');
    await diagBtn.click();
    const diagDownload = await diagDownloadPromise;
    expect(diagDownload.suggestedFilename()).toMatch(/\.json$/);
    const diagText = await readDownload(diagDownload);
    expect(diagText.length).toBeGreaterThan(2);
    expect(() => JSON.parse(diagText) as unknown).not.toThrow();
    expect(diagText).not.toContain(MOCK_KEY_PRIMARY);
    expect(diagText).not.toContain('?key=');
    expect(diagText).not.toContain('I usually take the bus to work every morning.');
  });

  test('TC-36: BR-31 defers PWA update banner during active speaking session and reveals it in Debrief', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    // The hero starts today's suggestion; pin the stored default axes (EN · A2 · Roleplay) first.
    await setHomeAxes(page, {});
    await homeStartButton(page).click();
    const ws = await wsMock.waitForSession(0);
    ws.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as { __E2E_SESSION_GUARD__?: string }).__E2E_SESSION_GUARD__ = 'alive';
      window.dispatchEvent(new CustomEvent('lingo:pwa-need-refresh'));
    });

    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
    const guardStillAlive = await page.evaluate(
      () => (window as unknown as { __E2E_SESSION_GUARD__?: string }).__E2E_SESSION_GUARD__,
    );
    expect(guardStillAlive).toBe('alive');
    await expect(page.getByText('Đã có bản cập nhật mới')).toBeHidden();

    // End session -> Debrief reveals PwaUpdateBanner
    await endStageSession(page);
    await expect(page.getByText('Đã có bản cập nhật mới')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tải lại ngay' })).toBeVisible();
  });

  test('TC-41..42: Google OAuth Cloud Sync delta push/pull and graceful 401 / 503 degradation', async ({
    page,
  }) => {
    await setupMockGeminiRest(page);

    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          configured: true,
          dbReady: true,
          authenticated: true,
          user: {
            id: 'google:e2e-user-1',
            email: 'e2e@example.com',
            name: 'Minh E2E',
          },
        }),
      });
    });

    let syncBehavior: '200' | '401' | '503' = '200';
    let pulledPhraseDelivered = false;
    const pulledPhraseUpdatedAt = 1_733_300_000_000;
    const pulledPhraseEnvelope = {
      entityType: 'phrasebook',
      entityId: 'phrase-sync-e2e-1',
      payloadJson: JSON.stringify({
        id: 'phrase-sync-e2e-1',
        language: 'en',
        phrase: 'hit the ground running',
        phonetics: '/hɪt ðə ɡraʊnd ˈrʌnɪŋ/',
        meaningVi: 'bắt tay vào việc ngay lập tức và hiệu quả',
        targetBand: '7.5',
        createdAt: pulledPhraseUpdatedAt,
        updatedAt: pulledPhraseUpdatedAt,
        deletedAt: null,
      }),
      updatedAt: pulledPhraseUpdatedAt,
      serverUpdatedAt: pulledPhraseUpdatedAt + 100,
      deletedAt: null,
    };

    await page.route('**/api/sync', async (route) => {
      if (syncBehavior === '401') {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Unauthorized' }),
        });
        return;
      }
      if (syncBehavior === '503') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Service Unavailable' }),
        });
        return;
      }

      const body = route.request().postDataJSON() as {
        cursor?: string | null;
        limit?: number;
        upserts?: unknown[];
      } | null;
      const shouldDeliverPull = !pulledPhraseDelivered && body?.limit !== 1;
      if (shouldDeliverPull) {
        pulledPhraseDelivered = true;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          serverTime: Date.now(),
          changes: shouldDeliverPull ? [pulledPhraseEnvelope] : [],
          conflicts: [],
          appliedCount: Array.isArray(body?.upserts) ? body.upserts.length : 0,
          nextCursor: 'cursor-e2e-1',
          hasMore: false,
        }),
      });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);

    await expect(page.getByText('Đã kết nối Google')).toBeVisible();
    await expect(page.getByText('e2e@example.com')).toBeVisible();
    await expect(page.getByTestId('legacy-sync-token-details')).toHaveCount(0);
    // BR-35 / OD-07: key sync is opt-in (off by default), so signing in must NOT claim the key is synced.
    await expect(page.getByTestId('google-key-sync-badge')).toContainText(
      'Đồng bộ API key đang tắt',
    );
    await expect(page.getByTestId('key-sync-enable-btn')).toBeVisible();

    await page.getByTestId('google-sync-now-btn').click();
    await expect(page.getByText(/Đẩy lên: \d+ · Kéo về: 1/)).toBeVisible();

    // TC-41: Verify 2-way delta pull persisted pulled phrasebook entry and renders in UI Phrasebook
    await page.getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await page.getByRole('tab', { name: 'Sổ tay cụm câu' }).click();
    await expect(page.getByText('hit the ground running')).toBeVisible();
    await expect(page.getByText('bắt tay vào việc ngay lập tức và hiệu quả')).toBeVisible();
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);

    const syncPanel = page.getByRole('region', { name: /Đồng bộ đám mây/i });

    // 401 -> LL-SYNC-801
    syncBehavior = '401';
    await page.getByTestId('google-sync-now-btn').click();
    await expect(syncPanel.getByRole('alert')).toContainText('LL-SYNC-801');

    // 503 -> LL-SYNC-802 while local app remains functional
    syncBehavior = '503';
    await page.getByTestId('google-sync-now-btn').click();
    await expect(syncPanel.getByRole('alert')).toContainText('LL-SYNC-802');

    await page.getByRole('button', { name: 'Nói', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hôm nay luyện nói gì?' })).toBeVisible();
  });
});
