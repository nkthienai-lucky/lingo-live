import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import type { LingoAppError } from '../../src/core/errors/AppError';

const MOCK_KEY_PRIMARY = 'AIzaSyTEST_MOCK_KEY_M2_PRIMARY_1111';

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
  setByoMode(mode: 'ok' | '429'): void;
  getGenerateContentCount(): number;
  getByoRequestCount(): number;
  getLastByoPayload(): Record<string, unknown> | null;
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

/**
 * Installs a deterministic mock AudioEngineAdapter in `window.__LINGO_TEST_ADAPTERS__`
 * when needed (WebKit headless without fake-audio flags, or tests that need guaranteed
 * `>= 6s` `activeSpeakingSec` without waiting 7+ wall-clock seconds on Chromium fake mic).
 */
async function installDeterministicAudioMock(
  page: Page,
  options: { chunkIntervalMs?: number; rmsEnergy?: number } = {},
): Promise<void> {
  const chunkIntervalMs = options.chunkIntervalMs ?? 20;
  const rmsEnergy = options.rmsEnergy ?? 0.15;

  await page.addInitScript(
    ({ intervalMs, rms }) => {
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
        pcmSamples[i] = Math.round(Math.sin((2 * Math.PI * 300 * i) / 16000) * 6000);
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
                  rmsEnergy: rms,
                });
              }
            }, intervalMs);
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
              60,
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
            await new Promise((r) => setTimeout(r, 80));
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
    },
    { intervalMs: chunkIntervalMs, rms: rmsEnergy },
  );
}

async function setupMockGeminiRest(page: Page): Promise<MockRestController> {
  let byoMode: 'ok' | '429' = 'ok';
  let generateContentCount = 0;
  let byoRequestCount = 0;
  let lastByoPayload: Record<string, unknown> | null = null;

  await page.route('https://generativelanguage.googleapis.com/v1beta/**', async (route) => {
    const request = route.request();
    const url = request.url();

    if (url.includes('/v1beta/models?') || url.endsWith('/v1beta/models')) {
      expect(url).not.toContain('key=');
      const apiKeyHeader = request.headers()['x-goog-api-key'];
      if (!apiKeyHeader) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 401, message: 'API key missing' } }),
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
          ],
        }),
      });
      return;
    }

    if (url.includes(':generateContent')) {
      generateContentCount += 1;
      const body = request.postDataJSON() as Record<string, unknown> | null;
      const genConfig = (body?.generationConfig ?? {}) as Record<string, unknown>;
      const schema = (genConfig.responseSchema ?? {}) as Record<string, unknown>;
      const props = (schema.properties ?? {}) as Record<string, unknown>;

      if ('meaningVi' in props) {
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
                        phrase: '{会議|かいぎ}',
                        phonetics: 'かいぎ',
                        meaningVi: 'cuộc họp',
                        example: '{今日|きょう}の{会議|かいぎ}は2{時|じ}です。',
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

      if ('openingPrompt' in props && 'warmupPhrases' in props) {
        byoRequestCount += 1;
        lastByoPayload = body;
        if (byoMode === '429') {
          await route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({ error: { code: 429, message: 'Rate limit exceeded' } }),
          });
          return;
        }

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
                        id: 'byo-e2e-sprint-1',
                        language: 'en',
                        track: 'byo',
                        minBand: 'B1',
                        maxBand: 'B2',
                        titleVi: 'BYO: Sprint Planning Discussion',
                        aiPersona: 'Calm engineering manager reviewing Sprint goals.',
                        openingPrompt: 'Hi! Could you summarize the Q4 sprint priorities?',
                        objectiveChecklist: [
                          'Nêu 2 mục tiêu chính trong quý',
                          'Giải thích 1 rủi ro kỹ thuật',
                        ],
                        warmupPhrases: [
                          {
                            phrase: 'API migration',
                            phonetics: '/ˌeɪ.piːˈaɪ maɪˈɡreɪ.ʃən/',
                            meaningVi: 'chuyển đổi API',
                            example: 'We scheduled the API migration for next sprint.',
                          },
                          {
                            phrase: 'key milestone',
                            meaningVi: 'cột mốc quan trọng',
                            example: 'Shipping v0.3.0 is our key milestone.',
                          },
                          {
                            phrase: 'mitigate risk',
                            meaningVi: 'giảm thiểu rủi ro',
                            example: 'Let us mitigate risk with automated tests.',
                          },
                          {
                            phrase: 'release velocity',
                            meaningVi: 'tốc độ phát hành',
                            example: 'Our release velocity improved this month.',
                          },
                          {
                            phrase: 'scope creep',
                            meaningVi: 'phát sinh phạm vi',
                            example: 'We must avoid scope creep before code freeze.',
                          },
                        ],
                        templates: [
                          {
                            pattern: 'Our top priority this sprint is [goal].',
                            hintVi: 'Nêu ưu tiên hàng đầu của sprint',
                          },
                          {
                            pattern: 'One potential blocker is [risk].',
                            hintVi: 'Trình bày rủi ro có thể gặp phải',
                          },
                        ],
                        staticHints: [
                          'Chia câu trả lời thành 2 ý ngắn gọn.',
                          'Nêu rõ thời hạn hoặc hành động cụ thể.',
                          'Giữ giọng bình tĩnh và rõ ràng.',
                        ],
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

      if ('recommendedLevel' in props) {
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
                        recommendedLevel: 'A1',
                        rationaleVi: 'Phản xạ cơ bản ổn định.',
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

      const rawPrompt = JSON.stringify(body ?? {});
      let evalPayload: Record<string, unknown>;

      if (rawPrompt.includes('examType=ielts_speaking')) {
        evalPayload = {
          overallBand: '7.0',
          cefrEquivalent: 'C1',
          dimensions: [
            { key: 'fc', labelVi: 'Lưu loát & Mạch lạc (FC)', score: 7, maxScore: 9 },
            { key: 'lr', labelVi: 'Vốn từ vựng (LR)', score: 7, maxScore: 9 },
            { key: 'gra', labelVi: 'Ngữ pháp (GRA)', score: 7, maxScore: 9 },
            { key: 'pr', labelVi: 'Phát âm (PR)', score: 7, maxScore: 9 },
          ],
          audioPronunciationNotesVi: 'Ngữ điệu Part 2 tự nhiên và phát triển ý rõ ràng.',
          contextualFillerCount: 0,
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        };
      } else if (rawPrompt.includes('examType=hskk_basic')) {
        evalPayload = {
          overallBand: '80 (Đạt)',
          cefrEquivalent: 'A2',
          dimensions: [
            {
              key: 'tone_pronunciation',
              labelVi: 'Thanh điệu & Phát âm',
              score: 80,
              maxScore: 100,
            },
            { key: 'fluency', labelVi: 'Độ lưu loát', score: 80, maxScore: 100 },
            { key: 'grammar_vocab', labelVi: 'Ngữ pháp & Từ vựng', score: 80, maxScore: 100 },
            { key: 'task_completion', labelVi: 'Hoàn thành nhiệm vụ', score: 80, maxScore: 100 },
          ],
          audioPronunciationNotesVi: 'Thanh 3 và thanh 4 phân biệt rõ ràng.',
          contextualFillerCount: 0,
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        };
      } else if (rawPrompt.includes('examType=topik_speaking')) {
        evalPayload = {
          overallBand: '160 (Cấp 5)',
          cefrEquivalent: 'C1',
          dimensions: [
            { key: 'honorifics_register', labelVi: 'Kính ngữ (높임말)', score: 40, maxScore: 50 },
            { key: 'grammar_particles', labelVi: 'Ngữ pháp & Tiểu từ', score: 40, maxScore: 50 },
            { key: 'pronunciation_batchim', labelVi: 'Phát âm & Batchim', score: 40, maxScore: 50 },
            { key: 'fluency_task', labelVi: 'Lưu loát & Hoàn thành đề', score: 40, maxScore: 50 },
          ],
          audioPronunciationNotesVi: 'Sử dụng đuôi kính ngữ -습니다/-ㅂ니다 nhất quán.',
          contextualFillerCount: 0,
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        };
      } else if (rawPrompt.includes('examType=bjt')) {
        evalPayload = {
          overallBand: '490 (J2)',
          cefrEquivalent: 'B2',
          dimensions: [
            { key: 'keigo_accuracy', labelVi: 'Kính ngữ (Keigo)', score: 130, maxScore: 200 },
            {
              key: 'business_appropriateness',
              labelVi: 'Ứng xử công sở',
              score: 120,
              maxScore: 200,
            },
            { key: 'fluency', labelVi: 'Độ lưu loát', score: 120, maxScore: 200 },
            { key: 'pronunciation', labelVi: 'Phát âm & Mora', score: 120, maxScore: 200 },
          ],
          audioPronunciationNotesVi: '{敬語|けいご}と{発音|はつおん}が{自然|しぜん}です。',
          contextualFillerCount: 0,
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        };
      } else {
        evalPayload = {
          overallBand: 'N4',
          cefrEquivalent: 'A2',
          dimensions: [
            { key: 'fluency', labelVi: 'Độ trôi chảy', score: 7.5, maxScore: 10 },
            { key: 'lexical', labelVi: 'Từ vựng', score: 7.5, maxScore: 10 },
            { key: 'grammar', labelVi: 'Ngữ pháp', score: 7.5, maxScore: 10 },
            { key: 'pronunciation', labelVi: 'Phát âm', score: 7.5, maxScore: 10 },
          ],
          audioPronunciationNotesVi: 'Nhịp phát âm ổn định.',
          contextualFillerCount: 0,
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        };
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(evalPayload) }],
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
    setByoMode(mode) {
      byoMode = mode;
    },
    getGenerateContentCount() {
      return generateContentCount;
    },
    getByoRequestCount() {
      return byoRequestCount;
    },
    getLastByoPayload() {
      return lastByoPayload;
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

async function seedActiveKeyViaUi(page: Page, rawKey = MOCK_KEY_PRIMARY): Promise<void> {
  const emptyCta = page.getByTestId('empty-key-vault-cta');
  if (await emptyCta.isVisible()) {
    await emptyCta.click();
  } else {
    await page.getByRole('button', { name: /Key Vault/i }).click();
  }

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Tên gợi nhớ').fill('M2 Key');
  await dialog.getByLabel('Gemini API Key').fill(rawKey);
  await dialog.getByRole('button', { name: 'Kiểm tra & Lưu Key' }).click();
  await expect(dialog.getByText('Đang dùng')).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toBeHidden();
}

test.describe('M2 Full 4-Lang, Beginner A0, Exams, BYO & Shadowing E2E Flows', () => {
  test('TC-24, TC-25: JA <ruby> XSS safety + CPM & KO Revised Romanization + SPM', async ({
    page,
  }) => {
    let dialogFired = false;
    page.on('dialog', async (dialog) => {
      dialogFired = true;
      await dialog.dismiss();
    });

    await installDeterministicAudioMock(page, { chunkIntervalMs: 15, rmsEnergy: 0.15 });
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    // Enable PTT in Library Settings so we control active speaking chunks cleanly
    await page.getByRole('button', { name: 'Thư viện & Cài đặt' }).click();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await page.getByRole('button', { name: 'Trang chủ' }).click();

    // 1. Japanese (JA): <ruby> XSS safety + CPM
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsJa = await wsMock.waitForSession(0);
    wsJa.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    // Hold Space to accumulate >= 6.0s activeSpeakingSec (100ms per mock chunk at 15ms interval)
    await page.keyboard.down('Space');
    await expect(page.getByText(/Đang ghi: 00:0[6-9] Active Speaking/)).toBeVisible({
      timeout: 5000,
    });
    await page.keyboard.up('Space');

    wsJa.sendJson({
      serverContent: {
        inputTranscription: {
          text: '今日の会議の準備をしました。よろしくお願いします。',
        },
        outputTranscription: {
          text: '{会議|かいぎ}<img src=x onerror=alert(1)>',
        },
        turnComplete: true,
      },
    });

    // Verify <ruby>/<rt> renders safely and XSS payload renders as escaped text with 0 img / 0 dialogs
    const transcriptRegion = page.getByRole('region', { name: 'Hội thoại' });
    await expect(transcriptRegion.locator('ruby rt', { hasText: 'かいぎ' })).toBeVisible();
    await expect(transcriptRegion).toContainText('<img src=x onerror=alert(1)>');
    await expect(transcriptRegion.locator('img')).toHaveCount(0);
    expect(dialogFired).toBe(false);

    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByTestId('debrief-speed-metric')).toContainText('CPM');

    // 2. Korean (KO): Revised Romanization + SPM
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Ngôn ngữ').selectOption('ko');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ko');
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsKo = await wsMock.waitForSession(1);
    wsKo.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    await page.keyboard.down('Space');
    await expect(page.getByText(/Đang ghi: 00:0[6-9] Active Speaking/)).toBeVisible({
      timeout: 5000,
    });
    await page.keyboard.up('Space');

    wsKo.sendJson({
      serverContent: {
        inputTranscription: {
          text: '안녕하세요 오늘 회의 준비를 잘 했습니다 감사합니다',
        },
        outputTranscription: {
          text: '감사합니다',
        },
        turnComplete: true,
      },
    });

    // Verify Hangul Revised Romanization renders in TranscriptPane
    await expect(page.getByText('gam-sa-ham-ni-da', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByTestId('debrief-speed-metric')).toContainText('SPM');
    expect(dialogFired).toBe(false);
  });

  test('TC-30, TC-37: Quick Placement skip & < 2s capture -> A0 (0 REST calls) + GuidedTemplatesBar on Stage', async ({
    page,
    browserName,
  }) => {
    if (browserName === 'webkit') {
      await installDeterministicAudioMock(page, { chunkIntervalMs: 100, rmsEnergy: 0.15 });
    }
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);
    const initialRestCalls = rest.getGenerateContentCount();

    // 1. Capture < 2s on JA -> assigns A0 locally with 0 REST generateContent calls (LL-AUD-307)
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await page.getByRole('button', { name: /Kiểm tra trình độ \(3 phút\)/i }).click();

    const placementDialog = page.getByRole('dialog');
    await expect(placementDialog).toBeVisible();
    await placementDialog.getByRole('button', { name: 'Bắt đầu nói nấc này' }).click();
    await page.waitForTimeout(250);
    await placementDialog.getByRole('button', { name: 'Lưu lượt nói' }).click();
    await placementDialog.getByRole('button', { name: 'Hoàn tất đánh giá' }).click();

    await expect(placementDialog.getByText('Trình độ đề xuất: A0')).toBeVisible();
    await expect(placementDialog.getByText('Xếp trình độ cục bộ (0 REST call)')).toBeVisible();
    expect(rest.getGenerateContentCount()).toBe(initialRestCalls);

    await placementDialog.getByRole('button', { name: 'Áp dụng & Đóng' }).click();
    await expect(placementDialog).toBeHidden();
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await expect(page.getByLabel('Trình độ mục tiêu')).toHaveValue('A0');

    // 2. Skip [Bỏ qua — Xếp A0] on KO -> assigns A0 with 0 REST calls & updates Home axis to beginner / A0
    await page.getByLabel('Ngôn ngữ').selectOption('ko');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ko');
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await page.getByRole('button', { name: /Kiểm tra trình độ \(3 phút\)/i }).click();

    await expect(placementDialog).toBeVisible();
    await placementDialog.getByRole('button', { name: 'Bỏ qua — Xếp A0' }).click();
    await expect(placementDialog.getByText('Trình độ đề xuất: A0')).toBeVisible();
    await expect(placementDialog.getByText('Xếp trình độ cục bộ (0 REST call)')).toBeVisible();
    expect(rest.getGenerateContentCount()).toBe(initialRestCalls);

    await placementDialog.getByRole('button', { name: 'Áp dụng & Đóng' }).click();
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await expect(page.getByLabel('Trình độ mục tiêu')).toHaveValue('A0');

    // Switch back to JA beginner A0 to verify both GuidedTemplatesBar + <ruby> + anti-accent-bleed prompt
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsBeg = await wsMock.waitForSession(0);
    const setupMsg = await wsBeg.waitForSent((m) => 'setup' in m);
    const sysInstructionText = JSON.stringify(
      (setupMsg.setup as Record<string, unknown>).systemInstruction,
    );
    expect(sysInstructionText).toContain('Beginner A0');

    wsBeg.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    const templatesRegion = page.getByRole('region', { name: /Khung câu gợi ý/i });
    await expect(templatesRegion).toBeVisible();
    await expect(templatesRegion.locator('ruby').first()).toBeVisible();
    await expect(templatesRegion).toContainText('trợ từ');
  });

  test('TC-29: Exam Suite (IELTS P1-P3 flexible_ptt + Part 2 cueCard, HSKK .m4a static_audio, TOPIK Q1-Q6, BJT J5-J1+ & Ruby)', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(60_000);
    if (browserName === 'webkit') {
      await installDeterministicAudioMock(page, { chunkIntervalMs: 100, rmsEnergy: 0.15 });
    }
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);

    const staticAudioResponses: Array<{ url: string; status: number; byteLength: number }> = [];
    page.on('response', async (resp) => {
      if (resp.url().includes('/packs/audio/')) {
        const body = await resp.body().catch(() => new Uint8Array(0));
        staticAudioResponses.push({
          url: resp.url(),
          status: resp.status(),
          byteLength: body.byteLength,
        });
      }
    });

    await page.goto('/');
    await seedActiveKeyViaUi(page);

    // 1. IELTS Speaking (Part 1 flexible_ptt + Part 2 60s prep & cueCardBullets)
    await page.getByLabel('Ngôn ngữ').selectOption('en');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('en');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('ielts-speaking-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('ielts-speaking-01');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsIelts = await wsMock.waitForSession(0);
    wsIelts.sendJson({ setupComplete: {} });

    // Part 1 Q1..Q4 use flexible_ptt + [Xong câu trả lời]
    for (let q = 1; q <= 4; q += 1) {
      await expect(page.getByText(new RegExp(`Câu ${q} / 8`))).toBeVisible();
      await wsIelts.waitForSent(
        (m) =>
          'clientContent' in m && JSON.stringify(m.clientContent).includes(`Exam Question ${q}.`),
      );
      await expect(page.getByText('Đang đọc đề...')).toBeVisible();
      wsIelts.sendJson({ serverContent: { turnComplete: true } });
      await expect(page.getByText('Trả lời linh hoạt (PTT)')).toBeVisible();
      const finishTurnBtn = page.getByRole('button', { name: 'Xong câu trả lời' });
      await expect(finishTurnBtn).toBeVisible();
      if (q === 1) {
        wsIelts.sendJson({
          serverContent: {
            inputTranscription: { text: 'I really enjoy living in Hanoi because of the parks.' },
          },
        });
      }
      await finishTurnBtn.click();
    }

    // Part 2 (Q5): 60s prep scratchpad & cueCardBullets
    await expect(page.getByText(/Câu 5 \/ 8 · Q5/)).toBeVisible();
    await wsIelts.waitForSent(
      (m) => 'clientContent' in m && JSON.stringify(m.clientContent).includes('Exam Question 5.'),
    );
    wsIelts.sendJson({ serverContent: { turnComplete: true } });
    await expect(page.getByText('Chuẩn bị', { exact: true })).toBeVisible();
    await expect(page.getByTestId('exam-countdown-timer')).toHaveText(/01:00|00:59/);
    await expect(page.getByText('Thẻ gợi ý (Cue Card)')).toBeVisible();
    await expect(page.getByText('What the skill is and when you learned it')).toBeVisible();
    const q5Scratchpad = page.locator('#scratchpad-q-5');
    await expect(q5Scratchpad).not.toHaveAttribute('readonly', '');
    await q5Scratchpad.fill('Learned TypeScript refactoring from tech lead');

    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await expect(page.getByText('Đang trả lời')).toBeVisible();
    await expect(q5Scratchpad).toHaveAttribute('readonly', '');

    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByText('IELTS Speaking: 7.0 / 9.0')).toBeVisible();

    // 2. HSKK Basic (.m4a static_audio <= 40KB + mic locked before speak)
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Ngôn ngữ').selectOption('zh');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('zh');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('hskk-basic-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('hskk-basic-01');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsHskk = await wsMock.waitForSession(1);
    wsHskk.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('exam-static-audio-badge')).toBeVisible();
    await expect(page.getByTestId('mic-ptt-button')).toBeDisabled();
    await expect.poll(() => staticAudioResponses.length).toBeGreaterThanOrEqual(1);
    expect(staticAudioResponses[0].url).toContain('/packs/audio/hskk-basic-q1.m4a');
    expect(staticAudioResponses[0].status).toBe(200);
    expect(staticAudioResponses[0].byteLength).toBeGreaterThan(0);
    expect(staticAudioResponses[0].byteLength).toBeLessThanOrEqual(40_960);

    // Wait for static_audio playback (3.08s or fallback) to reach speak phase
    await expect(page.getByText('Đang trả lời')).toBeVisible({ timeout: 8000 });
    wsHskk.sendJson({
      serverContent: {
        inputTranscription: { text: '今天天气真好，我们去公园散步吧。' },
      },
    });
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByText(/HSKK Sơ cấp: 80\/100 · Đạt/)).toBeVisible();

    // 3. TOPIK Speaking (Q1–Q6 + Cấp 1–6 badge)
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Ngôn ngữ').selectOption('ko');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ko');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('topik-speaking-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('topik-speaking-01');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsTopik = await wsMock.waitForSession(2);
    wsTopik.sendJson({ setupComplete: {} });
    await expect(page.getByText(/Câu 1 \/ 6 · Q1/)).toBeVisible();
    await wsTopik.waitForSent(
      (m) => 'clientContent' in m && JSON.stringify(m.clientContent).includes('Exam Question 1.'),
    );
    wsTopik.sendJson({ serverContent: { turnComplete: true } });
    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await expect(page.getByText('Đang trả lời')).toBeVisible();
    wsTopik.sendJson({
      serverContent: {
        inputTranscription: { text: '저는 여가 시간에 공원에서 산책하는 것을 좋아합니다.' },
      },
    });
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByText('TOPIK Speaking: 160/200')).toBeVisible();
    await expect(page.getByText('160 (Cấp 5)')).toBeVisible();

    // 4. BJT Business Japanese (J5–J1+ & {kanji|kana} <ruby> rendering)
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('bjt-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('bjt-01');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const wsBjt = await wsMock.waitForSession(3);
    wsBjt.sendJson({ setupComplete: {} });
    const examHeader = page.getByRole('region', { name: /BJT Business Japanese/i });
    await expect(examHeader.locator('ruby rt').first()).toBeVisible();
    await wsBjt.waitForSent(
      (m) => 'clientContent' in m && JSON.stringify(m.clientContent).includes('Exam Question 1.'),
    );
    wsBjt.sendJson({ serverContent: { turnComplete: true } });
    await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
    await expect(page.getByText('Đang trả lời')).toBeVisible();
    wsBjt.sendJson({
      serverContent: {
        inputTranscription: { text: '応接室へご案内いたします。少々お待ちください。' },
      },
    });
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByText('BJT Business Japanese: 490/800')).toBeVisible();
    await expect(page.getByText('490 (J2)')).toBeVisible();
  });

  test('TC-32, TC-39: BYO Content 4,001-char LL-CNT-704 block, <untrusted_user_content> REST creation, and 429 fallback notice', async ({
    page,
  }) => {
    const rest = await setupMockGeminiRest(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    await page.getByRole('button', { name: /Tạo bài từ nội dung của bạn/i }).click();
    const byoDialog = page.getByRole('dialog');
    await expect(byoDialog).toBeVisible();

    // 4,001 chars -> LL-CNT-704 & submit disabled
    const contentBox = byoDialog.getByLabel(/Nội dung bài đọc/i);
    const submitBtn = byoDialog.getByRole('button', { name: 'Tạo bài luyện nói' });
    await contentBox.fill('a'.repeat(4001));
    await expect(byoDialog.getByTestId('byo-char-counter')).toHaveText('4,001 / 4,000');
    await expect(byoDialog.getByRole('alert')).toContainText('LL-CNT-704');
    await expect(submitBtn).toBeDisabled();

    // Valid BYO paste -> REST called with <untrusted_user_content> and scenario created & selected
    await byoDialog.getByLabel(/Chủ đề/i).fill('Sprint Planning');
    await contentBox.fill('Review Q4 milestones and API migration risks.');
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(byoDialog).toBeHidden();
    expect(rest.getByoRequestCount()).toBe(1);
    expect(JSON.stringify(rest.getLastByoPayload())).toContain('<untrusted_user_content>');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('byo');
    await expect(page.getByLabel('Tình huống')).toContainText('BYO: Sprint Planning Discussion');

    // Mocked 429 -> local fallback keeps modal open with byo-fallback-notice
    rest.setByoMode('429');
    await page.getByRole('button', { name: /Tạo bài từ nội dung của bạn/i }).click();
    await expect(byoDialog).toBeVisible();
    await byoDialog.getByLabel(/Chủ đề/i).fill('Offline Fallback Topic');
    await byoDialog.getByLabel(/Nội dung bài đọc/i).fill('Practice short status update.');
    await byoDialog.getByRole('button', { name: 'Tạo bài luyện nói' }).click();

    await expect(byoDialog.getByTestId('byo-fallback-notice')).toContainText('LL-EVAL-503');
    await byoDialog.getByRole('button', { name: 'Đóng & Mở bài học' }).click();
    await expect(byoDialog).toBeHidden();
    await expect(page.getByTestId('quicksetup-byo-fallback')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bắt đầu ngay' })).toBeEnabled();
  });

  test('TC-35: Shadowing Drill (ShadowingModel -> ShadowingUser PTT -> ShadowingCompare A/B replay & 0.85x slow toggle)', async ({
    page,
    browserName,
  }) => {
    if (browserName === 'webkit') {
      await installDeterministicAudioMock(page, { chunkIntervalMs: 30, rmsEnergy: 0.15 });
    }
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page);

    await page.getByLabel('Chế độ').selectOption('shadowing');
    await page.getByRole('button', { name: 'Bắt đầu ngay' }).click();

    const ws = await wsMock.waitForSession(0);
    ws.sendJson({ setupComplete: {} });

    const readAloudFrame = await ws.waitForSent((m) => 'clientContent' in m);
    expect(JSON.stringify(readAloudFrame.clientContent)).toContain('<read_aloud>');

    // ShadowingModel phase: PTT & A/B Compare disabled
    const shadowingRegion = page.getByRole('region', { name: /Luyện Shadowing/i });
    await expect(shadowingRegion).toBeVisible();
    const pttBtn = page.getByTestId('shadowing-ptt-button');
    const abBtn = shadowingRegion.getByRole('button', { name: 'So sánh A/B' });
    await expect(pttBtn).toBeDisabled();
    await expect(abBtn).toBeDisabled();

    // Send model 24kHz audio + turnComplete -> drains into ShadowingUser
    ws.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.12) } },
          ],
        },
        outputTranscription: { text: 'Hello, nice to meet you.' },
        turnComplete: true,
      },
    });

    await expect(pttBtn).toBeEnabled({ timeout: 5000 });
    await expect(abBtn).toBeDisabled();

    // Hold PTT on ShadowingStage -> record user WAV -> transitions to ShadowingCompare
    await pttBtn.scrollIntoViewIfNeeded();
    const box = await pttBtn.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect(pttBtn).toContainText('Đang thu');
    await expect
      .poll(
        () =>
          ws.sent.filter(
            (m) =>
              typeof m.json.realtimeInput === 'object' &&
              m.json.realtimeInput !== null &&
              'audio' in (m.json.realtimeInput as Record<string, unknown>),
          ).length,
      )
      .toBeGreaterThanOrEqual(3);
    await page.mouse.up();
    await expect(pttBtn).toContainText('Giữ để nhại lại');

    await expect(abBtn).toBeEnabled({ timeout: 5000 });

    // Toggle 0.85x slow speed and trigger A/B comparison replay
    const speedBtn = shadowingRegion.getByRole('button', { name: /Tốc độ:/i });
    await speedBtn.click();
    await expect(speedBtn).toContainText('0.85x');
    await expect(speedBtn).toHaveAttribute('aria-pressed', 'true');

    await abBtn.click();
    await expect(shadowingRegion).toBeVisible();
  });

  test('FR-08: Custom LanguageProfile JSON registration, reload persistence & built-in code rejection (LL-CNT-702)', async ({
    page,
  }) => {
    await setupMockGeminiRest(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Ngôn ngữ tùy chỉnh' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const jsonBox = dialog.getByLabel('Dán JSON LanguageProfile');
    const registerBtn = dialog.getByRole('button', { name: 'Đăng ký ngôn ngữ' });

    // Built-in code override ('en') must be rejected with LL-CNT-702
    await jsonBox.fill(
      JSON.stringify({
        code: 'en',
        nameVi: 'Override EN',
        bcp47: 'en-US',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Puck',
        bandOptions: ['A2', 'B1'],
        availableTracks: ['everyday'],
      }),
    );
    await registerBtn.click();
    await expect(dialog.getByRole('alert')).toContainText('LL-CNT-702');

    // Valid custom 'fr' profile registers and persists across page reload
    await jsonBox.fill(
      JSON.stringify({
        code: 'fr',
        nameVi: 'Tiếng Pháp',
        bcp47: 'fr-FR',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Aoede',
        bandOptions: ['A0', 'A2', 'B1'],
        availableTracks: ['beginner', 'everyday'],
      }),
    );
    await registerBtn.click();
    await expect(dialog.getByText('Đã đăng ký ngôn ngữ Tiếng Pháp (fr).')).toBeVisible();
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(dialog).toBeHidden();

    const langSelect = page.getByLabel('Ngôn ngữ');
    await expect(langSelect.locator('option[value="fr"]')).toHaveText('FR — Tiếng Pháp');
    await langSelect.selectOption('fr');
    await expect(langSelect).toHaveValue('fr');

    await page.reload();
    await expect(page.getByLabel('Ngôn ngữ').locator('option[value="fr"]')).toHaveText(
      'FR — Tiếng Pháp',
    );
  });
});
