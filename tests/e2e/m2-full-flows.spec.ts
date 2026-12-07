import { expect, test, type Page } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  makePcm24kBase64,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';

const MOCK_KEY_PRIMARY = 'AIzaSyTEST_MOCK_KEY_M2_PRIMARY_1111';

interface MockRestController {
  setByoMode(mode: 'ok' | '429'): void;
  getGenerateContentCount(): number;
  getByoRequestCount(): number;
  getLastByoPayload(): Record<string, unknown> | null;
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
          inappropriateBanmal: true,
          honorificPenaltyApplied: false,
          dimensions: [
            { key: 'honorifics_register', labelVi: 'Kính ngữ (높임말)', score: 40, maxScore: 50 },
            { key: 'grammar_particles', labelVi: 'Ngữ pháp & Tiểu từ', score: 40, maxScore: 50 },
            { key: 'pronunciation_batchim', labelVi: 'Phát âm & Batchim', score: 40, maxScore: 50 },
            { key: 'fluency_task', labelVi: 'Lưu loát & Hoàn thành đề', score: 40, maxScore: 50 },
          ],
          audioPronunciationNotesVi: 'Dùng 반말 ở câu trả lời cuối nên bị trừ điểm kính ngữ.',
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

test.describe('M2 Full 4-Lang, Beginner A0, Exams, BYO & Shadowing E2E Flows', () => {
  test('TC-24, TC-25: JA <ruby> XSS safety + CPM & KO Revised Romanization + SPM', async ({
    page,
  }) => {
    let dialogFired = false;
    page.on('dialog', async (dialog) => {
      dialogFired = true;
      await dialog.dismiss();
    });

    await installMockAudioAdapter(page, { chunkIntervalMs: 15, rmsEnergy: 0.15, amplitude: 6000 });
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page, 'M2 Key', MOCK_KEY_PRIMARY);

    await page.getByRole('button', { name: 'Thư viện & Cài đặt' }).click();
    await page.getByRole('tab', { name: 'Cài đặt & Dữ liệu' }).click();
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await page.getByRole('button', { name: 'Trang chủ' }).click();

    // 1. Japanese (JA): <ruby> XSS safety + CPM
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await page.getByTestId('start-session-btn').click();

    const wsJa = await wsMock.waitForSession(0);
    wsJa.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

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
    await page.getByTestId('start-session-btn').click();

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

    await expect(page.getByText('gam-sa-ham-ni-da', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByTestId('debrief-speed-metric')).toContainText('SPM');
    expect(dialogFired).toBe(false);
  });

  test('TC-30, TC-37: Quick Placement skip & < 2s -> A0 (0 REST calls), >= 2s -> REST A1, + GuidedTemplatesBar on Stage', async ({
    page,
  }) => {
    // 40ms interval * 100ms per frame -> <250ms stays <2s, while ~1.1s accumulates >= 2.0s active speech
    await installMockAudioAdapter(page, { chunkIntervalMs: 40, rmsEnergy: 0.15, amplitude: 6000 });
    const rest = await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page, 'M2 Key', MOCK_KEY_PRIMARY);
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
    await page.waitForTimeout(120);
    await placementDialog.getByRole('button', { name: 'Lưu lượt nói' }).click();
    await placementDialog.getByRole('button', { name: 'Hoàn tất đánh giá' }).click();

    await expect(placementDialog.getByText('Trình độ đề xuất: A0')).toBeVisible();
    await expect(placementDialog.getByText('Xếp trình độ cục bộ (0 REST call)')).toBeVisible();
    expect(rest.getGenerateContentCount()).toBe(initialRestCalls);

    await placementDialog.getByRole('button', { name: 'Áp dụng & Đóng' }).click();
    await expect(placementDialog).toBeHidden();
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await expect(page.getByLabel('Trình độ mục tiêu')).toHaveValue('A0');

    // 2. Non-silent >= 2s capture on EN -> invokes REST Evaluator and assigns A1 -> beginner / A1
    await page.getByLabel('Ngôn ngữ').selectOption('en');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('en');
    await page.getByRole('button', { name: /Kiểm tra trình độ \(3 phút\)/i }).click();
    await expect(placementDialog).toBeVisible();
    await placementDialog.getByRole('button', { name: 'Bắt đầu nói nấc này' }).click();
    await expect(placementDialog.getByText(/00:0[1-9]/)).toBeVisible({ timeout: 3000 });
    await page.waitForTimeout(100);
    await placementDialog.getByLabel(/Ghi chú câu trả lời/i).fill('Hello I am Minh from Hanoi.');
    await placementDialog.getByRole('button', { name: 'Lưu lượt nói' }).click();
    await placementDialog.getByRole('button', { name: 'Hoàn tất đánh giá' }).click();

    await expect(placementDialog.getByText('Trình độ đề xuất: A1')).toBeVisible();
    expect(rest.getGenerateContentCount()).toBe(initialRestCalls + 1);
    await placementDialog.getByRole('button', { name: 'Áp dụng & Đóng' }).click();
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await expect(page.getByLabel('Trình độ mục tiêu')).toHaveValue('A1');

    // 3. Skip [Bỏ qua — Xếp A0] on KO -> assigns A0 with 0 REST calls & updates Home axis to beginner / A0
    const restBeforeSkip = rest.getGenerateContentCount();
    await page.getByLabel('Ngôn ngữ').selectOption('ko');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ko');
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await page.getByRole('button', { name: /Kiểm tra trình độ \(3 phút\)/i }).click();

    await expect(placementDialog).toBeVisible();
    await placementDialog.getByRole('button', { name: 'Bỏ qua — Xếp A0' }).click();
    await expect(placementDialog.getByText('Trình độ đề xuất: A0')).toBeVisible();
    await expect(placementDialog.getByText('Xếp trình độ cục bộ (0 REST call)')).toBeVisible();
    expect(rest.getGenerateContentCount()).toBe(restBeforeSkip);

    await placementDialog.getByRole('button', { name: 'Áp dụng & Đóng' }).click();
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await expect(page.getByLabel('Trình độ mục tiêu')).toHaveValue('A0');

    // Switch back to JA beginner A0 to verify GuidedTemplatesBar + <ruby> + anti-accent-bleed prompt
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('beginner');
    await page.getByTestId('start-session-btn').click();

    const wsBeg = await wsMock.waitForSession(0);
    const setupMsg = await wsBeg.waitForSent((m) => 'setup' in m);
    const sysInstructionText = JSON.stringify(
      (setupMsg.setup as Record<string, unknown>).systemInstruction,
    );
    expect(sysInstructionText).toContain('Beginner A0');

    wsBeg.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible({ timeout: 10_000 });

    const templatesRegion = page.getByRole('region', { name: /Khung câu gợi ý/i });
    await expect(templatesRegion).toBeVisible();
    await expect(templatesRegion.locator('ruby').first()).toBeVisible();
    await expect(templatesRegion).toContainText('trợ từ');
  });

  test('TC-29: Exam Suite (IELTS P1-P3 flexible_ptt + Part 2 cueCard, HSKK .m4a static_audio, TOPIK Q1-Q6 + -15% banmal, BJT J5-J1+ & Ruby)', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(60_000);
    await installWebKitAudioMockIfNeeded(page, browserName, {
      chunkIntervalMs: 100,
      rmsEnergy: 0.15,
    });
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
    await seedActiveKeyViaUi(page, 'M2 Key', MOCK_KEY_PRIMARY);

    // 1. IELTS Speaking (Part 1 flexible_ptt + Part 2 60s prep & cueCardBullets)
    await page.getByLabel('Ngôn ngữ').selectOption('en');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('en');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('ielts-speaking-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('ielts-speaking-01');
    await page.getByTestId('start-session-btn').click();

    const wsIelts = await wsMock.waitForSession(0);
    wsIelts.sendJson({ setupComplete: {} });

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
    await page.getByTestId('start-session-btn').click();

    const wsHskk = await wsMock.waitForSession(1);
    wsHskk.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('exam-static-audio-badge')).toBeVisible();
    await expect(page.getByTestId('mic-ptt-button')).toBeDisabled();
    await expect.poll(() => staticAudioResponses.length).toBeGreaterThanOrEqual(1);
    expect(staticAudioResponses[0].url).toContain('/packs/audio/hskk-basic-q1.m4a');
    expect(staticAudioResponses[0].status).toBe(200);
    expect(staticAudioResponses[0].byteLength).toBeGreaterThan(0);
    expect(staticAudioResponses[0].byteLength).toBeLessThanOrEqual(40_960);

    await expect(page.getByText('Đang trả lời')).toBeVisible({ timeout: 8000 });
    wsHskk.sendJson({
      serverContent: {
        inputTranscription: { text: '今天天气真好，我们去公园散步吧。' },
      },
    });
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByText(/HSKK Sơ cấp: 80\/100 · Đạt/)).toBeVisible();

    // 3. TOPIK Speaking (Q1–Q6 + Cấp 1–6 badge + -15% honorifics banmal penalty)
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Ngôn ngữ').selectOption('ko');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ko');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('topik-speaking-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('topik-speaking-01');
    await page.getByTestId('start-session-btn').click();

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
        inputTranscription: { text: '저는 여가 시간에 공원에서 산책하는 것을 좋아해.' },
      },
    });
    await page.getByRole('button', { name: 'Nộp sớm' }).click();
    await page.getByRole('button', { name: 'Xác nhận chấm phần đã làm' }).click();
    await expect(page.getByText('TOPIK Speaking: 154/200')).toBeVisible();
    await expect(page.getByText('154 (Cấp 5)')).toBeVisible();
    await expect(page.getByText('Đã áp dụng trừ điểm kính ngữ (-15%)')).toBeVisible();

    // 4. BJT Business Japanese (J5–J1+ & {kanji|kana} <ruby> rendering)
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Ngôn ngữ').selectOption('ja');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('ja');
    await page.getByLabel('Chủ đề').selectOption('exam');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('exam');
    await page.getByLabel('Đề thi chuẩn').selectOption('bjt-01');
    await expect(page.getByLabel('Đề thi chuẩn')).toHaveValue('bjt-01');
    await page.getByTestId('start-session-btn').click();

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
    await seedActiveKeyViaUi(page, 'M2 Key', MOCK_KEY_PRIMARY);

    await page.getByRole('button', { name: /Tạo bài từ nội dung của bạn/i }).click();
    const byoDialog = page.getByRole('dialog');
    await expect(byoDialog).toBeVisible();

    const contentBox = byoDialog.getByLabel(/Nội dung bài đọc/i);
    const submitBtn = byoDialog.getByRole('button', { name: 'Tạo bài luyện nói' });
    await contentBox.fill('a'.repeat(4001));
    await expect(byoDialog.getByTestId('byo-char-counter')).toHaveText('4,001 / 4,000');
    await expect(byoDialog.getByRole('alert')).toContainText('LL-CNT-704');
    await expect(submitBtn).toBeDisabled();

    await byoDialog.getByLabel(/Chủ đề/i).fill('Sprint Planning');
    await contentBox.fill('Review Q4 milestones and API migration risks.');
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    await expect(byoDialog).toBeHidden();
    expect(rest.getByoRequestCount()).toBe(1);
    expect(JSON.stringify(rest.getLastByoPayload())).toContain('<untrusted_user_content>');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('byo');
    await expect(page.getByLabel('Tình huống')).toContainText('BYO: Sprint Planning Discussion');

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
    await expect(page.getByTestId('start-session-btn')).toBeEnabled();
  });

  test('TC-35: Shadowing Drill (ShadowingModel -> ShadowingUser PTT -> ShadowingCompare A/B, Stop, Câu 2 Nghe mẫu & 0.85x)', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName, {
      chunkIntervalMs: 30,
      rmsEnergy: 0.15,
    });
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page, 'M2 Key', MOCK_KEY_PRIMARY);

    await page.getByLabel('Chế độ').selectOption('shadowing');
    await expect(page.getByLabel('Chế độ')).toHaveValue('shadowing');
    await page.getByTestId('start-session-btn').click();

    const ws = await wsMock.waitForSession(0);
    ws.sendJson({ setupComplete: {} });

    const readAloudFrame1 = await ws.waitForSent((m) => 'clientContent' in m);
    expect(JSON.stringify(readAloudFrame1.clientContent)).toContain('<read_aloud>');

    const shadowingRegion = page.getByRole('region', { name: /Luyện Shadowing/i });
    await expect(shadowingRegion).toBeVisible();
    const playModelBtn = shadowingRegion.getByRole('button', { name: 'Nghe mẫu' });
    const pttBtn = page.getByTestId('shadowing-ptt-button');
    const abBtn = shadowingRegion.getByRole('button', { name: 'So sánh A/B' });
    const stopBtn = shadowingRegion.getByRole('button', { name: 'Dừng' });

    await expect(pttBtn).toBeDisabled();
    await expect(abBtn).toBeDisabled();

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
    await expect(playModelBtn).toBeEnabled();

    // Toggle 0.85x slow speed and run A/B comparison replay, then verify buttons return enabled
    const speedBtn = shadowingRegion.getByRole('button', { name: /Tốc độ:/i });
    await speedBtn.click();
    await expect(speedBtn).toContainText('0.85x');
    await expect(speedBtn).toHaveAttribute('aria-pressed', 'true');

    await abBtn.click();
    await expect(abBtn).toBeEnabled({ timeout: 5000 });
    await expect(playModelBtn).toBeEnabled({ timeout: 5000 });

    // Click Stop, switch to Câu 2, verify Nghe mẫu is enabled on Câu 2 and fetches model prompt
    await stopBtn.click();
    await shadowingRegion.getByRole('button', { name: 'Câu 2' }).click();
    await expect(playModelBtn).toBeEnabled();
    const clientContentBeforeQ2 = ws.sent.filter((m) => 'clientContent' in m.json).length;
    await playModelBtn.click();
    await expect
      .poll(() => ws.sent.filter((m) => 'clientContent' in m.json).length)
      .toBeGreaterThan(clientContentBeforeQ2);
  });

  test('FR-08: Custom LanguageProfile JSON registration, reload persistence, built-in rejection (LL-CNT-702), BYO & free conversation start', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await setupMockGeminiRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');

    await seedActiveKeyViaUi(page, 'M2 Key', MOCK_KEY_PRIMARY);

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
    await page.getByLabel('Ngôn ngữ').selectOption('fr');
    await expect(page.getByLabel('Ngôn ngữ')).toHaveValue('fr');

    // Custom language universally offers BYO and allows starting free conversation on 'everyday'
    await expect(page.getByLabel('Chủ đề').locator('option[value="byo"]')).toBeEnabled();
    await page.getByLabel('Chủ đề').selectOption('everyday');
    await expect(page.getByLabel('Chủ đề')).toHaveValue('everyday');
    await expect(page.getByTestId('invalid-combo-notice')).toBeHidden();
    await expect(page.getByTestId('start-session-btn')).toBeEnabled();

    await page.getByTestId('start-session-btn').click();
    const wsFr = await wsMock.waitForSession(0);
    const setupFr = await wsFr.waitForSent((m) => 'setup' in m);
    expect(JSON.stringify((setupFr.setup as Record<string, unknown>).systemInstruction)).toContain(
      'Tiếng Pháp (fr / fr-FR)',
    );
    wsFr.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();
  });
});
