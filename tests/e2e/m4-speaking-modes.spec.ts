import { expect, test, type Page } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  makePcm24kBase64,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';
import { endStageSession } from './helpers/endStageSession';
import { setHomeAxes } from './helpers/homeSetup';

const MOCK_KEY_M4B = 'AIzaSyTEST_MOCK_KEY_M4B_PRIMARY_2222';

async function setupM4BMockRest(page: Page) {
  let evalCallCount = 0;

  await page.route('https://generativelanguage.googleapis.com/v1beta/**', async (route) => {
    const request = route.request();
    const url = request.url();

    if (url.includes('/v1beta/models?') || url.endsWith('/v1beta/models')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          models: [
            { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
      });
      return;
    }

    if (url.includes(':generateContent')) {
      const body = request.postDataJSON() as Record<string, unknown> | null;
      const genConfig = (body?.generationConfig ?? {}) as Record<string, unknown>;
      const schema = (genConfig.responseSchema ?? {}) as Record<string, unknown>;
      const props = (schema.properties ?? {}) as Record<string, unknown>;

      // RetellPassage generator request
      if ('storyText' in props && 'keyPoints' in props) {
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
                        titleVi: 'Chuyến giao hàng buổi sáng',
                        storyText:
                          'This morning Anna biked to the station, dropped off two parcels, and caught the express bus back to the office.',
                        keyPoints: [
                          'Anna đạp xe đến nhà ga buổi sáng',
                          'Cô ấy giao hai bưu kiện',
                          'Cô ấy bắt xe buýt nhanh về văn phòng',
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

      // Evaluator request
      evalCallCount += 1;
      const contentsText = JSON.stringify(body?.contents ?? []);
      const isRetellEval = contentsText.includes('Key Points');
      const isPronEval = contentsText.includes('Target Sentences');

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
                      overallBand: 'B1',
                      cefrEquivalent: 'B1',
                      dimensions: [
                        { key: 'fluency', labelVi: 'Trôi chảy', score: 8, maxScore: 10 },
                        { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
                        { key: 'grammar', labelVi: 'Ngữ pháp', score: 7, maxScore: 10 },
                        { key: 'pronunciation', labelVi: 'Phát âm', score: 8, maxScore: 10 },
                      ],
                      audioPronunciationNotesVi: 'Phát âm rõ ràng và phản hồi tự nhiên.',
                      contextualFillerCount: 1,
                      upgradeLadder: isPronEval
                        ? []
                        : [
                            {
                              userSaid: 'I go to cafe yesterday.',
                              naturalTargetBand: 'I went to the cafe yesterday.',
                              plusOneBand: 'I stopped by the neighborhood cafe yesterday morning.',
                              whyBetterVi: 'Dùng thì quá khứ và động từ cụm tự nhiên hơn.',
                            },
                          ],
                      extractedMistakes: isPronEval
                        ? []
                        : [
                            {
                              category: 'grammar_tense',
                              patternSummary: 'Quên chia quá khứ went',
                              userUtterance: 'I go to cafe yesterday.',
                              correctedUtterance: 'I went to the cafe yesterday.',
                              explanationVi: 'Sử dụng went cho hành động quá khứ.',
                            },
                          ],
                      resolvedMistakeIds: [],
                      ...(isPronEval
                        ? {
                            pronunciationSentenceResults: [
                              {
                                promptText: 'I went to the cafe yesterday.',
                                attempts: 1,
                                passed: true,
                                feedbackVi: 'Âm cuối rõ và đúng nhịp.',
                              },
                            ],
                          }
                        : {}),
                      ...(isRetellEval
                        ? {
                            retellKeyPointsCovered: {
                              covered: 2,
                              total: 3,
                              missedPointsVi: ['Cô ấy bắt xe buýt nhanh về văn phòng'],
                            },
                          }
                        : {}),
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

    await route.abort();
  });

  return {
    getEvalCalls: () => evalCallCount,
  };
}

test.describe('M4-B Speaking Partner Controls, Reflex, Pronunciation Retry Drill, Retell & Progress Chart E2E', () => {
  test('walks through SpeakingPartnerBar, Reflex mode, Debrief Retry Drill -> Pronunciation, Retell 3-phase flow, and SpeakingProgressChart', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page, { chunkIntervalMs: 15, rmsEnergy: 0.001, amplitude: 5000 });
    const rest = await setupM4BMockRest(page);
    const wsMock = await setupMockLiveWs(page);
    const pcmChunk = makePcm24kBase64(0.12, 3000);

    await page.goto('/');
    await seedActiveKeyViaUi(page, 'M4B Key', MOCK_KEY_M4B);

    // 1. Configure SpeakingPartnerBar + select Reflex mode
    // The partner bar now lives inside the setup sheet (WP-2.8), next to the mode picker.
    await page.getByTestId('home-config-chip').click();
    const setupSheet = page.getByTestId('setup-sheet');
    await expect(setupSheet).toBeVisible();
    await setupSheet.getByTestId('toggle-speaking-partner-btn').click();
    const partnerBar = page.getByTestId('speaking-partner-bar');
    await expect(partnerBar).toBeVisible();
    await partnerBar.getByTestId('partner-correction-strict').click();
    await partnerBar.getByTestId('partner-pace-fast_challenging').click();
    await partnerBar.getByTestId('partner-mood-skeptical').click();
    await partnerBar.getByTestId('partner-voice-select').selectOption('Fenrir');
    await page.getByTestId('partner-sheet').getByRole('button', { name: 'Xong' }).click();
    await expect(partnerBar).toBeHidden();

    await setupSheet.getByLabel('Chế độ', { exact: true }).selectOption('reflex');
    await setupSheet.getByTestId('setup-apply-btn').click();
    await expect(setupSheet).toBeHidden();
    await page.getByTestId('start-session-btn').click();

    const wsReflex = await wsMock.waitForSession(0);
    const reflexSetup = await wsReflex.waitForSent((m) => 'setup' in m);
    const setupStr = JSON.stringify(reflexSetup);
    expect(setupStr).toContain('Correction Intensity (strict)');
    expect(setupStr).toContain('fast_challenging');
    expect(setupStr).toContain('Fenrir');
    wsReflex.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('reflex-stage-bar')).toBeVisible();
    await expect(page.getByTestId('objective-checklist-panel')).toBeVisible();
    const firstObjective = page
      .getByTestId('objective-checklist-panel')
      .locator('input[type="checkbox"]')
      .first();
    await firstObjective.check();
    await expect(firstObjective).toBeChecked();

    await page.getByTestId('reflex-limit-8').click();
    await expect(page.getByTestId('reflex-countdown')).toHaveText('8s');

    // AI speaks and drains -> countdown starts -> user speaks via interim transcript
    wsReflex.sendJson({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcmChunk } }],
        },
        outputTranscription: { text: 'Quick question: what did you do yesterday?' },
        turnComplete: true,
      },
    });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    wsReflex.sendJson({
      serverContent: {
        interimInputTranscription: { text: 'I go to cafe' },
      },
    });
    wsReflex.sendJson({
      serverContent: {
        inputTranscription: { text: 'I go to cafe yesterday.' },
      },
    });
    await expect(page.getByTestId('reflex-ontime-ratio')).toHaveText('Đúng nhịp: 1 / 1');

    await endStageSession(page);
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByTestId('debrief-reflex-summary')).toContainText('1/1');
    await expect(page.getByTestId('debrief-mistake-progress-0')).toHaveText('Đã sửa 0/3 lần');

    // 2. Launch Retry Drill from Debrief Extracted Mistake -> Pronunciation Drill
    await page.getByTestId('retry-mistake-0').click();
    await expect(page.getByRole('heading', { name: 'Hội thoại trực tiếp' })).toBeVisible();

    const wsPron = await wsMock.waitForSession(1);
    const pronSetup = await wsPron.waitForSent((m) => 'setup' in m);
    expect(JSON.stringify(pronSetup)).toContain('I went to the cafe yesterday.');
    wsPron.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('pronunciation-drill-panel')).toBeVisible();
    await expect(page.getByTestId('pronunciation-target-sentence')).toContainText(
      'I went to the cafe yesterday.',
    );
    // Locked while reading model audio
    await expect(page.getByTestId('mic-ptt-button')).toBeDisabled();

    // Wait for <read_aloud> request and simulate model audio turn
    await wsPron.waitForSent((m) => 'clientContent' in m);
    wsPron.sendJson({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcmChunk } }],
        },
        outputTranscription: { text: 'I went to the cafe yesterday.' },
        turnComplete: true,
      },
    });

    // After model drains, mic unlocks in user_speak even under default hands_free
    await expect(page.getByTestId('mic-ptt-button')).toBeEnabled();
    await page.keyboard.down('Space');
    await page.waitForTimeout(120);
    await page.keyboard.up('Space');
    wsPron.sendJson({
      serverContent: {
        inputTranscription: { text: 'I went to the cafe yesterday.' },
      },
    });
    await expect(page.getByTestId('pronunciation-attempts')).toContainText('1 lượt thử');

    await page.getByTestId('pronunciation-self-pass-btn').click();
    await expect(page.getByTestId('pronunciation-passed-badge')).toBeVisible();

    await endStageSession(page);
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByTestId('debrief-pronunciation-summary')).toContainText('1/1 câu đạt');

    // 3. Back Home -> Retell 3-phase flow
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await setHomeAxes(page, { mode: 'retell' });
    await page.getByTestId('start-session-btn').click();

    const wsRetell = await wsMock.waitForSession(2);
    await wsRetell.waitForSent((m) => 'setup' in m);
    wsRetell.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('retell-phase-bar')).toBeVisible();
    await expect(page.getByTestId('retell-keypoint-count')).toHaveText('3 ý chính');
    await expect(page.getByTestId('mic-ptt-button')).toBeDisabled();

    await wsRetell.waitForSent((m) => 'clientContent' in m);
    wsRetell.sendJson({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcmChunk } }],
        },
        outputTranscription: { text: 'This morning Anna biked to the station.' },
        turnComplete: true,
      },
    });

    // Phase 1 -> Phase 2 (user_retell)
    await page.getByTestId('retell-start-speaking-btn').click();
    await wsRetell.waitForSent(
      (m) => 'realtimeInput' in m && JSON.stringify(m).includes('activityStart'),
    );
    await expect(page.getByTestId('retell-finish-speaking-btn')).toBeVisible();
    await expect(page.getByTestId('mic-ptt-button')).toBeEnabled();

    await page.waitForTimeout(120);
    wsRetell.sendJson({
      serverContent: {
        inputTranscription: { text: 'Anna biked to the station and dropped off two parcels.' },
      },
    });

    // Phase 2 -> Phase 3 (qa)
    await page.getByTestId('retell-finish-speaking-btn').click();
    await wsRetell.waitForSent(
      (m) => 'realtimeInput' in m && JSON.stringify(m).includes('activityEnd'),
    );
    await expect(page.getByTestId('retell-qa-count')).toContainText('0 lượt');

    wsRetell.sendJson({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcmChunk } }],
        },
        outputTranscription: { text: 'How many parcels did Anna drop off?' },
        turnComplete: true,
      },
    });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    await page.keyboard.down('Space');
    await page.waitForTimeout(100);
    await page.keyboard.up('Space');
    await expect(page.getByTestId('retell-qa-count')).toContainText('1 lượt');

    await endStageSession(page);
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();
    await expect(page.getByTestId('debrief-retell-keypoints')).toContainText('2 / 3 ý chính');
    expect(rest.getEvalCalls()).toBeGreaterThanOrEqual(3);

    // 4. Open Library -> Tiến độ (Lộ trình & Radar) tab -> verify SpeakingProgressChart
    await page.getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await page.getByRole('tab', { name: 'Lộ trình & Radar' }).click();
    await expect(page.getByTestId('speaking-progress-chart')).toBeVisible();
    await expect(page.getByTestId('speaking-minutes-14d-svg')).toBeVisible();
    await expect(page.getByTestId('speaking-fluency-table')).toBeVisible();
    await expect(page.getByTestId('speaking-fluency-table')).toContainText('B1');
  });
});
