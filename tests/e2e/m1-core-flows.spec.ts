import { expect, test, type Download, type Page, type WebSocketRoute } from '@playwright/test';
import type { LingoAppError } from '../../src/core/errors/AppError';

const MOCK_KEY_PRIMARY = 'AIzaSyTEST_MOCK_KEY_E2E_PRIMARY_1111';
const MOCK_KEY_SECOND = 'AIzaSyTEST_MOCK_KEY_E2E_SECOND_2222';
const MOCK_KEY_INVALID = 'AIzaSyTEST_MOCK_KEY_E2E_INVALID_401';

interface MockWsMessage {
  raw: string;
  json: Record<string, unknown>;
}

interface MockWsSession {
  url: string;
  ws: WebSocketRoute;
  sent: MockWsMessage[];
  waitForSent(
    predicate: (msg: Record<string, unknown>) => boolean,
    timeoutMs?: number,
  ): Promise<Record<string, unknown>>;
  sendJson(payload: Record<string, unknown>): void;
}

interface MockRestController {
  setModelKeyValid(valid: boolean): void;
  setEvalMode(mode: 'ok' | '429'): void;
  setEvalScenario(scenario: 'default' | 'toeic_partial'): void;
  getEvalRequestCount(): number;
  getLookupRequestCount(): number;
  getLastEvalPayload(): Record<string, unknown> | null;
}

function makePcm24kBase64(durationSec: number, amplitude = 4000): string {
  const sampleCount = Math.max(240, Math.floor(24000 * durationSec));
  const bytes = new Uint8Array(sampleCount * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / 24000) * amplitude);
    view.setInt16(i * 2, sample, true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function readDownloadText(download: Download): Promise<string> {
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) {
    chunks.push(chunk as unknown as Uint8Array);
  }
  const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function installWebKitAudioMockIfNeeded(page: Page, browserName: string): Promise<void> {
  if (browserName !== 'webkit') {
    return;
  }

  await page.addInitScript(() => {
    let micGateOpen = false;
    let playing = false;
    let playbackRate: 0.85 | 1.0 = 1.0;
    let captureTimer: ReturnType<typeof setInterval> | null = null;
    let drainTimer: ReturnType<typeof setTimeout> | null = null;

    const drainedListeners = new Set<() => void>();
    const interruptionListeners = new Set<(type: 'began' | 'ended') => void>();
    const routeListeners = new Set<(route: 'speaker') => void>();
    const errorListeners = new Set<(err: LingoAppError) => void>();

    const pcmSamples = new Int16Array(1600);
    for (let i = 0; i < pcmSamples.length; i += 1) {
      pcmSamples[i] = Math.round(Math.sin((2 * Math.PI * 300 * i) / 16000) * 3000);
    }
    const bytes = new Uint8Array(pcmSamples.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const pcmBase64 = btoa(binary);

    globalThis.__LINGO_TEST_ADAPTERS__ = {
      audio: {
        async requestPermission() {
          return true;
        },
        async initOnUserGesture() {
          return undefined;
        },
        async startCapture(onChunk) {
          if (captureTimer !== null) {
            clearInterval(captureTimer);
          }
          captureTimer = setInterval(() => {
            if (micGateOpen) {
              onChunk({
                pcm16kBase64: pcmBase64,
                pcm16k: pcmSamples.slice(),
                rmsEnergy: 0.001,
              });
            }
          }, 100);
        },
        async stopCapture() {
          if (captureTimer !== null) {
            clearInterval(captureTimer);
            captureTimer = null;
          }
        },
        setMicGate(open) {
          micGateOpen = open;
        },
        isMicGateOpen() {
          return micGateOpen;
        },
        getSampleRate() {
          return 16000;
        },
        setPlaybackRate(rate) {
          playbackRate = rate;
        },
        enqueuePlaybackPcm24k(base64Pcm) {
          if (!base64Pcm) {
            return;
          }
          playing = true;
          if (drainTimer !== null) {
            clearTimeout(drainTimer);
          }
          const decodedBytes = Math.floor((base64Pcm.length * 3) / 4);
          const durationMs = Math.max(
            80,
            Math.round((decodedBytes / 2 / 24000 / playbackRate) * 1000),
          );
          drainTimer = setTimeout(() => {
            playing = false;
            drainTimer = null;
            for (const cb of [...drainedListeners]) {
              cb();
            }
          }, durationMs);
        },
        async playStaticAudioUrl() {
          playing = true;
          await new Promise((r) => setTimeout(r, 40));
          playing = false;
          for (const cb of [...drainedListeners]) {
            cb();
          }
        },
        async playWavBytes() {
          playing = true;
          await new Promise((r) => setTimeout(r, 40));
          playing = false;
          for (const cb of [...drainedListeners]) {
            cb();
          }
        },
        async playPcm24kChunks(chunks) {
          if (!chunks || chunks.length === 0) return;
          playing = true;
          await new Promise((r) => setTimeout(r, 40));
          playing = false;
          for (const cb of [...drainedListeners]) {
            cb();
          }
        },
        flushPlayback() {
          if (drainTimer !== null) {
            clearTimeout(drainTimer);
            drainTimer = null;
          }
          playing = false;
        },
        isPlaying() {
          return playing;
        },
        onPlaybackDrained(cb) {
          drainedListeners.add(cb);
          return () => drainedListeners.delete(cb);
        },
        onInterruption(cb) {
          interruptionListeners.add(cb);
          return () => interruptionListeners.delete(cb);
        },
        onRouteChange(cb) {
          routeListeners.add(cb);
          return () => routeListeners.delete(cb);
        },
        onError(cb) {
          errorListeners.add(cb);
          return () => errorListeners.delete(cb);
        },
        async dispose() {
          await this.stopCapture();
          this.flushPlayback();
        },
      },
    };
  });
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

async function setupMockLiveWs(page: Page): Promise<{
  sessions: MockWsSession[];
  waitForSession(index: number, timeoutMs?: number): Promise<MockWsSession>;
}> {
  const sessions: MockWsSession[] = [];
  const waiters: Array<{
    index: number;
    resolve: (session: MockWsSession) => void;
  }> = [];

  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws) => {
    const sent: MockWsMessage[] = [];
    const sentWaiters: Array<{
      predicate: (msg: Record<string, unknown>) => boolean;
      resolve: (msg: Record<string, unknown>) => void;
    }> = [];

    const session: MockWsSession = {
      url: ws.url(),
      ws,
      sent,
      waitForSent(predicate, timeoutMs = 8000) {
        const existing = sent.find((item) => predicate(item.json));
        if (existing) {
          return Promise.resolve(existing.json);
        }
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('Timed out waiting for outbound WebSocket frame'));
          }, timeoutMs);
          sentWaiters.push({
            predicate,
            resolve(msg) {
              clearTimeout(timer);
              resolve(msg);
            },
          });
        });
      },
      sendJson(payload) {
        ws.send(JSON.stringify(payload));
      },
    };

    ws.onMessage((raw) => {
      const text =
        typeof raw === 'string' ? raw : new TextDecoder().decode(raw as unknown as Uint8Array);
      try {
        const json = JSON.parse(text) as Record<string, unknown>;
        sent.push({ raw: text, json });
        for (let i = sentWaiters.length - 1; i >= 0; i -= 1) {
          if (sentWaiters[i].predicate(json)) {
            const waiter = sentWaiters[i];
            sentWaiters.splice(i, 1);
            waiter.resolve(json);
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });

    sessions.push(session);
    const idx = sessions.length - 1;
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      if (waiters[i].index === idx) {
        const w = waiters[i];
        waiters.splice(i, 1);
        w.resolve(session);
      }
    }
  });

  return {
    sessions,
    waitForSession(index, timeoutMs = 8000) {
      if (sessions[index]) {
        return Promise.resolve(sessions[index]);
      }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for WebSocket session #${index}`));
        }, timeoutMs);
        waiters.push({
          index,
          resolve(session) {
            clearTimeout(timer);
            resolve(session);
          },
        });
      });
    },
  };
}

async function seedActiveKeyViaUi(
  page: Page,
  label = 'E2E Primary',
  rawKey = MOCK_KEY_PRIMARY,
  customModel?: string,
): Promise<void> {
  const emptyCta = page.getByTestId('empty-key-vault-cta');
  if (await emptyCta.isVisible()) {
    await emptyCta.click();
  } else {
    await page.getByRole('button', { name: /Key Vault/i }).click();
  }

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Tên gợi nhớ').fill(label);
  await dialog.getByLabel('Gemini API Key').fill(rawKey);
  if (customModel) {
    await dialog.getByLabel('Custom Model ID (tùy chọn)').fill(customModel);
  }
  await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
  await expect(dialog.getByText('Đang dùng')).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toBeHidden();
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

    // Key guard: Start is disabled until at least 1 API key exists
    await expect(page.getByRole('button', { name: 'Bắt đầu ngay' })).toBeDisabled();

    await page.getByTestId('empty-key-vault-cta').click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('[inert]')).toHaveCount(1);

    // TC-02: Invalid 401 key displays error and is not saved
    await dialog.getByLabel('Tên gợi nhớ').fill('Bad Key');
    await dialog.getByLabel('Gemini API Key').fill(MOCK_KEY_INVALID);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
    await expect(dialog.getByRole('alert')).toContainText('LL-AUTH-102');
    await expect(dialog.getByText('Chưa có API key nào được lưu.')).toBeVisible();

    // TC-01 & TC-03: Add valid key with custom Live model override
    await dialog.getByLabel('Tên gợi nhớ').fill('Key Chinh');
    await dialog.getByLabel('Gemini API Key').fill(MOCK_KEY_PRIMARY);
    await dialog.getByLabel('Custom Model ID (tùy chọn)').fill('gemini-4-live');
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();

    await expect(dialog.getByText('Key Chinh')).toBeVisible();
    await expect(dialog.getByText('Đang dùng')).toBeVisible();
    await expect(dialog.getByLabel('Live Model', { exact: true })).toHaveValue('gemini-4-live');
    await expect(dialog.getByLabel('Evaluator Model', { exact: true })).toHaveValue(
      'gemini-3.6-flash',
    );

    // Also test manual Live override field
    await dialog.getByLabel('Ghi đè Live Model thủ công').fill('gemini-4-live');
    await dialog.getByRole('button', { name: 'Áp dụng' }).click();
    await expect(dialog.getByLabel('Live Model', { exact: true })).toHaveValue('gemini-4-live');

    // TC-04: Save second key and 1-tap switch back to Key Chinh
    await dialog.getByLabel('Tên gợi nhớ').fill('Key Phu');
    await dialog.getByLabel('Gemini API Key').fill(MOCK_KEY_SECOND);
    await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();

    await expect(dialog.getByText('Key Phu')).toBeVisible();
    const keyChinhRow = dialog.locator('li', { hasText: 'Key Chinh' });
    await keyChinhRow.getByRole('button', { name: 'Chọn dùng' }).click();
    await expect(keyChinhRow.getByText('Đang dùng')).toBeVisible();

    // Verify raw API key is never rendered in the DOM
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('AIzaSyTEST_MOCK_KEY');

    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Bắt đầu ngay' })).toBeEnabled();

    // Warmup "Về trang chủ" returns to Home cleanly
    await page.getByRole('button', { name: /Warm-up 30s/i }).click();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.getByRole('heading', { name: 'Chọn cấu hình luyện nói' })).toBeVisible();

    // ErrorFallback recovery for LL-NET-207 (SELECT_MODEL) shows Key Vault CTA instead of WebSocket disconnect
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
    const wsErr = await wsMock.waitForSession(0);
    wsErr.ws.close({ code: 1007, reason: 'Model not found' });
    await expect(page.getByRole('alert')).toContainText('LL-NET-207');
    await expect(page.getByText('Mất kết nối WebSocket')).toBeHidden();
    await page.getByRole('button', { name: 'Mở Key Vault' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.getByRole('heading', { name: 'Chọn cấu hình luyện nói' })).toBeVisible();
  });

  test('TC-05..07, 10..11, 15..16, 31, 38: Coach live controls, TPM warning, goAway reconnect, barge-in, hint, slow mode, and phrasebook pin', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page, 'Key Live', MOCK_KEY_PRIMARY, 'gemini-4-live');

    // Select Coach mode (TC-38) and enter Stage via Warm-up "Bỏ qua"
    await page.getByLabel('Chế độ').selectOption('coach');
    await page.getByRole('button', { name: /Warm-up 30s/i }).click();
    await page.getByRole('button', { name: 'Bỏ qua' }).click();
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

    // TC-06: TPM warning at >= 75% (49,000 / 65,000)
    ws1.sendJson({ usageMetadata: { totalTokenCount: 49000 } });
    await expect(page.getByText('49,000 / 65,000')).toBeVisible();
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

    // Configure Push-to-Talk in Library Settings
    await page.getByRole('button', { name: 'Thư viện & Cài đặt' }).click();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await page.getByRole('button', { name: 'Trang chủ' }).click();

    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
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
    await page.goto('/');

    await expect(page.getByRole('alert')).toContainText('LL-AUD-301');
    await expect(page.getByRole('button', { name: 'Bắt đầu ngay' })).toBeDisabled();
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
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
    const wsEn = await wsMock.waitForSession(0);
    wsEn.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect.poll(() => jsResponses.length).toBeGreaterThan(0);
    expect(jsResponses.some((item) => item.hasPinyinCode)).toBe(false);

    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByText('Chưa ghi nhận lượt nói nào')).toBeVisible();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // Switch to ZH and enter Stage: pinyin-pro chunk loads on demand and Pinyin renders
    await page.getByLabel('Ngôn ngữ').selectOption('zh');
    await expect(page.getByLabel('Tình huống')).toContainText('nhà hàng');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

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
    test.setTimeout(45_000);
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    await page.getByLabel('Chủ đề').selectOption('exam');
    await page.getByLabel('Phần thi TOEIC').selectOption('picture');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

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
    await page.getByLabel('Chủ đề').selectOption('exam');
    await page.getByLabel('Phần thi TOEIC').selectOption('info');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsInfo = await wsMock.waitForSession(1);
    wsInfo.sendJson({ setupComplete: {} });
    await expect(
      page.getByRole('heading', { name: 'Northside Product Design Summit' }),
    ).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Badge Pickup & Morning Coffee' })).toBeVisible();
    await expect(
      page.getByRole('cell', { name: 'Panel: Voice AI in Everyday Apps' }),
    ).toBeVisible();

    await wsInfo.waitForSent((m) => 'clientContent' in m);
    await expect(page.getByText('Đang đọc đề...')).toBeVisible();
    wsInfo.sendJson({ serverContent: { turnComplete: true } });

    const q8Scratchpad = page.locator('#scratchpad-q-8');
    await expect(q8Scratchpad).toBeVisible();
    await expect(q8Scratchpad).not.toHaveAttribute('readonly', '');
    await q8Scratchpad.fill('Harborview Hall B 08:30');
    await expect(q8Scratchpad).toHaveValue('Harborview Hall B 08:30');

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

    // End Q9 early -> verify TOEIC partial-part warning badge in Debrief, then Q11 Opinion
    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByText('Ước lượng theo Part — mẫu nhỏ')).toBeVisible();
    await expect(page.getByText('TOEIC Speaking: 160/200')).toBeVisible();
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    rest.setEvalScenario('default');

    await page.getByLabel('Chủ đề').selectOption('exam');
    await page.getByLabel('Phần thi TOEIC').selectOption('opinion');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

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
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
    const wsEmpty = await wsMock.waitForSession(0);
    wsEmpty.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByText('Chưa ghi nhận lượt nói nào')).toBeVisible();
    expect(rest.getEvalRequestCount()).toBe(0);
    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // Switch to PTT and configure Evaluator 429 for TC-19
    await page.getByRole('button', { name: 'Thư viện & Cài đặt' }).click();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await page.getByRole('button', { name: 'Trang chủ' }).click();

    rest.setEvalMode('429');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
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

    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByText(/Chấm nhanh từ transcript \(dự phòng 429\/503\)/)).toBeVisible();
    const retryBtn = page.getByRole('button', { name: 'Chấm lại bằng Audio' });
    await expect(retryBtn).toBeEnabled();

    // Switch Evaluator to 200 OK and click Retry
    rest.setEvalMode('ok');
    await retryBtn.click();
    await expect(page.getByText('Âm cuối rõ ràng và ngữ điệu tự nhiên.')).toBeVisible();
    await expect(page.getByText('7.0').first()).toBeVisible();
    await expect(page.getByText(/Chấm nhanh từ transcript/)).toBeHidden();

    // TC-34 & TC-40: Backup Export (omit key default) & Diagnostics Export (scrubSecrets)
    await page.getByRole('button', { name: 'Mở Sổ lỗi sai' }).click();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();

    const includeKeysCheckbox = page.getByLabel('Bao gồm API Keys (mã hóa bằng mật khẩu)');
    await expect(includeKeysCheckbox).not.toBeChecked();

    const [backupDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Xuất Backup JSON' }).click(),
    ]);
    const backupJson = await readDownloadText(backupDownload);
    const parsedBackup = JSON.parse(backupJson) as Record<string, unknown>;
    expect(parsedBackup.includeApiKeys).toBe(false);
    expect(parsedBackup.encryptedApiKeys).toBeUndefined();
    expect(backupJson).not.toContain('AIzaSyTEST_MOCK_KEY');

    const [diagDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Xuất gói chẩn đoán' }).click(),
    ]);
    const diagJson = await readDownloadText(diagDownload);
    const parsedDiag = JSON.parse(diagJson) as { events: unknown[]; appVersion: string };
    expect(Array.isArray(parsedDiag.events)).toBe(true);
    expect(parsedDiag.events.length).toBeGreaterThan(0);
    expect(diagJson).not.toContain('AIzaSyTEST_MOCK_KEY');
    expect(diagJson).not.toMatch(/\?key=[^&\s"']+/);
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

    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();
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
    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByText('Đã có bản cập nhật mới')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tải lại ngay' })).toBeVisible();
  });

  test('TC-41..42: Cloud Sync delta push/pull and graceful 401 / 503 degradation', async ({
    page,
  }) => {
    await setupMockGeminiRest(page);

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
    await page.getByRole('button', { name: 'Thư viện & Cài đặt' }).click();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();

    await page.getByLabel('Mã SYNC_TOKEN').fill('sync-token-e2e-secret');
    await page.getByRole('button', { name: 'Lưu Token' }).click();
    await expect(page.getByText('Đã cấu hình SYNC_TOKEN')).toBeVisible();

    const syncToggle = page.getByLabel('Bật đồng bộ Cloud Sync');
    await syncToggle.click();
    await expect(syncToggle).toBeChecked();
    await page.getByRole('button', { name: 'Kiểm tra kết nối' }).click();
    await expect(page.getByText('Kết nối Cloud Sync thành công.')).toBeVisible();

    await page.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(page.getByText(/Đẩy lên: \d+ · Kéo về: 1/)).toBeVisible();

    // TC-41: Verify 2-way delta pull persisted pulled phrasebook entry and renders in UI Phrasebook
    await page.getByRole('tab', { name: 'Sổ tay cụm câu' }).click();
    await expect(page.getByText('hit the ground running')).toBeVisible();
    await expect(page.getByText('bắt tay vào việc ngay lập tức và hiệu quả')).toBeVisible();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();

    const syncPanel = page.getByRole('region', { name: /Đồng bộ đám mây/i });

    // 401 -> LL-SYNC-801
    syncBehavior = '401';
    await page.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(syncPanel.getByRole('alert')).toContainText('LL-SYNC-801');

    // 503 -> LL-SYNC-802 while local app remains functional
    syncBehavior = '503';
    await page.getByRole('button', { name: 'Đồng bộ ngay' }).click();
    await expect(syncPanel.getByRole('alert')).toContainText('LL-SYNC-802');

    await page.getByRole('button', { name: 'Trang chủ' }).click();
    await expect(page.getByRole('heading', { name: 'Chọn cấu hình luyện nói' })).toBeVisible();
  });
});
