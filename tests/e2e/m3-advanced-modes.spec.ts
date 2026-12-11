import { expect, test, type Download, type Page } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  makePcm24kBase64,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';
import { endStageSession } from './helpers/endStageSession';
import { homeStartButton, setHomeAxes } from './helpers/homeSetup';
import { openAllSettingsGroups } from './helpers/settingsGroups';

const MOCK_KEY_M3 = 'AIzaSyTEST_MOCK_KEY_M3_PRIMARY_1111';

async function readDownloadText(download: Download): Promise<string> {
  const stream = await download.createReadStream();
  if (!stream) {
    return '';
  }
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
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(merged);
}

async function setupM3MockRest(page: Page) {
  let evalCount = 0;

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
              name: 'models/gemini-4-live',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-hydrogen',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.8-live',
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
      const body = request.postDataJSON() as Record<string, unknown> | null;
      const genConfig = (body?.generationConfig ?? {}) as Record<string, unknown>;
      const schema = (genConfig.responseSchema ?? {}) as Record<string, unknown>;
      const props = (schema.properties ?? {}) as Record<string, unknown>;

      if ('tips' in props) {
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
                        tips: ['Nói liền mạch cụm 4-5 từ', 'Hạn chế từ đệm ờ/à giữa câu'],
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

      evalCount += 1;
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
                      overallBand: 'B2',
                      cefrEquivalent: 'B2',
                      dimensions: [
                        { key: 'fluency', labelVi: 'Trôi chảy', score: 8, maxScore: 10 },
                        { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
                        { key: 'grammar', labelVi: 'Ngữ pháp', score: 8, maxScore: 10 },
                        { key: 'pronunciation', labelVi: 'Phát âm', score: 8, maxScore: 10 },
                      ],
                      audioPronunciationNotesVi: 'Nhịp nói tự nhiên và rõ phụ âm cuối.',
                      contextualFillerCount: 1,
                      upgradeLadder: [],
                      extractedMistakes: [],
                      resolvedMistakeIds: [],
                      diaryNaturalRewrite:
                        'Today I wrapped up two design reviews ahead of schedule.',
                      diaryPlusOneRewrite:
                        'I streamlined both design reviews today, keeping our sprint milestone comfortably on track.',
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

    await route.abort('failed');
  });

  return {
    getEvalCount: () => evalCount,
  };
}

test.describe('Phase 3 Track M3-A Advanced Modes & Library E2E (TC-47..49)', () => {
  test('TC-47: Daily Voice Diary 120s rewrites, 4-3-2 Fluency Drill 3 rounds, and Debate setup/motion', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
    await setupM3MockRest(page);
    const wsMock = await setupMockLiveWs(page);

    await page.goto('/');
    await seedActiveKeyViaUi(page, MOCK_KEY_M3);

    // 1. Daily Voice Diary 120s
    await setHomeAxes(page, { mode: 'diary' });
    await homeStartButton(page).click();

    const wsDiary = await wsMock.waitForSession(0);
    wsDiary.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('diary-timer-bar')).toBeVisible();
    // UX-MODE-20: the clock waits in `ready` until the learner taps "Bắt đầu nói".
    await expect(page.getByTestId('diary-timer-bar').getByRole('timer')).toContainText('02:00');
    await page.getByTestId('diary-start-btn').click();
    await expect(page.getByTestId('diary-finish-early-btn')).toBeVisible();
    await expect(page.getByRole('button', { name: /H: Mở gợi ý/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /R: Nói lại chậm hơn/i })).toHaveCount(0);

    wsDiary.sendJson({
      serverContent: {
        inputTranscription: { text: 'Today I finish two design review cleanly.' },
      },
    });

    await page.getByTestId('diary-finish-early-btn').click();
    await expect(page.getByTestId('debrief-diary-rewrites')).toBeVisible();
    // The learner's own words live in the collapsed "Nghe lại" playback accordion (UX-DBF-07).
    await page.getByTestId('debrief-playback-accordion').locator(':scope > summary').click();
    await expect(page.getByText('Today I finish two design review cleanly.')).toBeVisible();
    await expect(
      page.getByText('Today I wrapped up two design reviews ahead of schedule.'),
    ).toBeVisible();
    await expect(
      page.getByText(
        'I streamlined both design reviews today, keeping our sprint milestone comfortably on track.',
      ),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // 2. 4-3-2 Fluency Drill (180s -> 120s -> 90s)
    await setHomeAxes(page, { mode: 'drill_432' });
    await homeStartButton(page).click();

    const wsDrill = await wsMock.waitForSession(1);
    wsDrill.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('drill432-panel')).toBeVisible();
    await expect(page.getByTestId('drill432-panel').getByRole('timer')).toHaveText('03:00');
    await page.getByTestId('drill432-start-btn').click();

    wsDrill.sendJson({
      serverContent: { inputTranscription: { text: 'Round one explanation of daily routine' } },
    });
    await page.getByTestId('drill432-complete-round-btn').click();
    await expect(page.getByTestId('drill432-tips')).toContainText('Nói liền mạch cụm 4-5 từ');

    await page.getByTestId('drill432-next-round-btn').click();
    await expect(page.getByTestId('drill432-panel').getByRole('timer')).toHaveText('02:00');
    wsDrill.sendJson({
      serverContent: { inputTranscription: { text: 'Round two faster explanation' } },
    });
    await page.getByTestId('drill432-complete-round-btn').click();

    await page.getByTestId('drill432-next-round-btn').click();
    await expect(page.getByTestId('drill432-panel').getByRole('timer')).toHaveText('01:30');
    wsDrill.sendJson({
      serverContent: { inputTranscription: { text: 'Round three crisp summary' } },
    });
    await page.getByTestId('drill432-complete-round-btn').click();

    await expect(page.getByTestId('debrief-drill432-summary')).toBeVisible();
    await expect(page.getByTestId('debrief-drill432-summary')).toContainText('180s');
    await expect(page.getByTestId('debrief-drill432-summary')).toContainText('120s');
    await expect(page.getByTestId('debrief-drill432-summary')).toContainText('90s');

    await page.getByRole('button', { name: 'Về trang chủ' }).click();

    // 3. Debate setup & opposing stance propagation (the Debate bar now lives in the setup sheet)
    await page.getByTestId('home-config-chip').click();
    const setupSheet = page.getByTestId('setup-sheet');
    await setupSheet.getByLabel('Chế độ', { exact: true }).selectOption('debate');
    const debateSetup = setupSheet.getByTestId('debate-setup-bar');
    await expect(debateSetup).toBeVisible();
    await debateSetup
      .getByLabel('Luận đề tranh biện (Motion)')
      .fill('Remote engineering beats open offices');
    await debateSetup.getByLabel('Lập trường của bạn').selectOption('con');
    await setupSheet.getByTestId('setup-apply-btn').click();
    await expect(setupSheet).toBeHidden();

    await homeStartButton(page).click();
    const wsDebate = await wsMock.waitForSession(2);
    const setupMsg = await wsDebate.waitForSent((m) => 'setup' in m);
    expect(JSON.stringify(setupMsg.setup)).toContain('Remote engineering beats open offices');
    expect(JSON.stringify(setupMsg.setup)).toContain('AI stance (MANDATORY OPPOSING): PRO');
    wsDebate.sendJson({ setupComplete: {} });
    await endStageSession(page);
  });

  test('TC-48: Live Interpret direction swap, hidden Hint/Replay, and summary-only bilingual Debrief', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
    const rest = await setupM3MockRest(page);
    const wsMock = await setupMockLiveWs(page);

    await page.goto('/');
    await seedActiveKeyViaUi(page, MOCK_KEY_M3);

    await setHomeAxes(page, { mode: 'interpret' });
    await homeStartButton(page).click();

    const ws0 = await wsMock.waitForSession(0);
    const setup0 = await ws0.waitForSent((m) => 'setup' in m);
    expect((setup0.setup as Record<string, unknown>).inputAudioTranscription).toEqual({});
    ws0.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('interpret-controls')).toBeVisible();
    await expect(page.getByTestId('interpret-direction-label')).toHaveText('VI ➜ EN');
    await expect(page.getByRole('button', { name: /H: Mở gợi ý/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /R: Nói lại chậm hơn/i })).toHaveCount(0);

    // Simulate one bilingual utterance + translation output
    ws0.sendJson({
      serverContent: {
        inputTranscription: { text: 'Xin chào đối tác hôm nay' },
      },
    });
    ws0.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.1) } },
          ],
        },
        outputTranscription: { text: 'Hello partner today' },
        turnComplete: true,
      },
    });
    await expect(page.getByText('Hello partner today')).toBeVisible();

    // Swap direction cleanly without resumptionHandle reuse
    await page.getByTestId('interpret-swap-direction-btn').click();
    const ws1 = await wsMock.waitForSession(1);
    const setup1 = await ws1.waitForSent((m) => 'setup' in m);
    expect((setup1.setup as Record<string, unknown>).sessionResumption).toEqual({});
    expect(JSON.stringify(setup1.setup)).toContain('vi-VN');
    ws1.sendJson({ setupComplete: {} });
    await expect(page.getByTestId('interpret-direction-label')).toHaveText('EN ➜ VI');

    // End Interpret session -> Summary-only Debrief with 0 REST evaluator calls
    await endStageSession(page);
    const summaryPanel = page.getByTestId('debrief-interpret-summary');
    await expect(summaryPanel).toBeVisible();
    await expect(summaryPanel.getByText('Xin chào đối tác hôm nay')).toBeVisible();
    await expect(summaryPanel.getByText('Hello partner today')).toBeVisible();
    expect(rest.getEvalCount()).toBe(0);
  });

  test('TC-49: Study Path 15 lessons, Weakness Radar SVG/table, and OWASP-safe Anki CSV export', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page);
    await setupM3MockRest(page);
    await setupMockLiveWs(page);

    const makeEvalSession = (id: string, ts: number) => ({
      id,
      createdAt: ts,
      updatedAt: ts,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B2',
      modelUsed: 'gemini-4-hydrogen',
      scenarioId: 'en-everyday-coffee-order',
      topicTitle: `Topic ${id}`,
      activeSpeakingSec: 40,
      totalWordCount: 80,
      speedMetric: 120,
      speedUnit: 'wpm',
      fillerCount: 1,
      injectedMistakeIds: [],
      turns: [
        {
          id: `${id}-t1`,
          speaker: 'user',
          text: 'I would like an iced latte please.',
          durationSec: 5,
          hasAudioClip: false,
          timestampMs: ts + 1000,
        },
      ],
      evaluationMode: 'multimodal_audio',
      evaluation: {
        overallBand: 'B2',
        cefrEquivalent: 'B2',
        dimensions: [
          { key: 'fluency', labelVi: 'Trôi chảy', score: 8, maxScore: 10 },
          { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
          { key: 'grammar', labelVi: 'Ngữ pháp', score: 7, maxScore: 10 },
          { key: 'pronunciation', labelVi: 'Phát âm', score: 9, maxScore: 10 },
        ],
        audioPronunciationNotesVi: 'Rõ ràng.',
        upgradeLadder: [],
        extractedMistakes: [],
        resolvedMistakeIds: [],
      },
    });

    const syncedSessions = [
      makeEvalSession('radar-s1', 1_700_000_010_000),
      makeEvalSession('radar-s2', 1_700_000_020_000),
      makeEvalSession('radar-s3', 1_700_000_030_000),
    ];
    const syncedMistake = {
      id: 'm-owasp',
      language: 'en',
      category: 'word_choice',
      patternSummary: 'Dangerous formula sample',
      userUtterance: '=CMD("evil")',
      correctedUtterance: '+SUM(1,2) safe',
      explanationVi: 'Escape spreadsheet triggers',
      occurrences: 2,
      resolvedCount: 0,
      status: 'open',
      lastSeenAt: 1_700_000_030_000,
      updatedAt: 1_700_000_030_000,
    };
    const syncedPhrase = {
      id: 'p-ja-anki',
      language: 'ja',
      phrase: '{変更|へんこう}',
      meaningVi: 'Thay đổi',
      targetBand: 'N3',
      createdAt: 1_700_000_030_000,
      updatedAt: 1_700_000_030_000,
    };

    let syncDelivered = false;
    await page.route('**/api/auth/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          configured: true,
          dbReady: true,
          authenticated: true,
          user: { id: 'google:m3-e2e', email: 'm3@example.com', name: 'M3 Learner' },
        }),
      });
    });
    await page.route('**/api/sync', async (route) => {
      const body = route.request().postDataJSON() as { limit?: number; upserts?: unknown[] } | null;
      const shouldDeliver = !syncDelivered && body?.limit !== 1;
      const changes = shouldDeliver
        ? [
            ...syncedSessions.map((s) => ({
              entityType: 'sessions',
              entityId: s.id,
              payloadJson: JSON.stringify(s),
              updatedAt: s.updatedAt,
              serverUpdatedAt: s.updatedAt + 10,
              deletedAt: null,
            })),
            {
              entityType: 'mistakes',
              entityId: syncedMistake.id,
              payloadJson: JSON.stringify(syncedMistake),
              updatedAt: syncedMistake.updatedAt,
              serverUpdatedAt: syncedMistake.updatedAt + 10,
              deletedAt: null,
            },
            {
              entityType: 'phrasebook',
              entityId: syncedPhrase.id,
              payloadJson: JSON.stringify(syncedPhrase),
              updatedAt: syncedPhrase.updatedAt,
              serverUpdatedAt: syncedPhrase.updatedAt + 10,
              deletedAt: null,
            },
          ]
        : [];
      if (shouldDeliver) {
        syncDelivered = true;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          serverTime: Date.now(),
          changes,
          conflicts: [],
          appliedCount: Array.isArray(body?.upserts) ? body.upserts.length : 0,
          nextCursor: 'cursor-m3-1',
          hasMore: false,
        }),
      });
    });

    await page.goto('/');
    await seedActiveKeyViaUi(page, MOCK_KEY_M3);

    await page.getByRole('button', { name: 'Cài đặt' }).click();

    await openAllSettingsGroups(page);
    await expect(page.getByText(/Đẩy lên: \d+ · Kéo về: 5/)).toBeVisible();
    await page.getByTestId('google-sync-now-btn').click();
    await expect(page.getByTestId('google-sync-now-btn')).toBeEnabled();

    // Open Thư viện -> Lộ trình & Radar tab
    await page.getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await page.getByRole('tab', { name: 'Lộ trình & Radar' }).click();
    await expect(page.getByTestId('weakness-radar-panel')).toBeVisible();
    await expect(page.getByRole('img', { name: /Biểu đồ Radar 4 kỹ năng cho EN/i })).toBeVisible();
    await expect(page.getByRole('table', { name: /Bảng điểm Radar kỹ năng/i })).toBeVisible();
    // The 15-lesson path lives in Khám phá; Tiến độ links to it (UX-NAV-40).
    await page.getByTestId('review-open-study-path-btn').click();
    await expect(page.getByRole('tab', { name: /Lộ trình/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('study-path-panel')).toBeVisible();
    await expect(page.getByTestId('study-lesson-en-sp-15')).toBeVisible();

    // Export Anki CSV for Mistakes & verify OWASP neutralization (back to Ôn tập from Khám phá)
    await page.getByRole('button', { name: 'Ôn tập', exact: true }).click();
    await page.getByRole('tab', { name: 'Sổ lỗi sai' }).click();
    const [mistakesDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-anki-mistakes-btn').click(),
    ]);
    const mistakesCsv = await readDownloadText(mistakesDownload);
    expect(mistakesCsv.startsWith('\uFEFF#separator:comma\n#html:false\n')).toBe(true);
    expect(mistakesCsv).toContain('"\'=CMD(""evil"")');

    // Export Anki CSV for Phrasebook & verify JA furigana syntax
    await page.getByRole('tab', { name: 'Sổ tay cụm câu' }).click();
    const [phraseDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-anki-phrasebook-btn').click(),
    ]);
    const phraseCsv = await readDownloadText(phraseDownload);
    expect(phraseCsv.startsWith('\uFEFF#separator:comma\n#html:false\n')).toBe(true);
    expect(phraseCsv).toContain('変更[へんこう]');
  });
});
