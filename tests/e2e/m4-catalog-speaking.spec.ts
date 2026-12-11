import { expect, test, type Page } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';
import { endStageSession } from './helpers/endStageSession';
import { setHomeAxes } from './helpers/homeSetup';
import { openAllSettingsGroups } from './helpers/settingsGroups';

const MOCK_KEY_M4 = 'AIzaSyTEST_MOCK_KEY_M4_PRIMARY_1111';

/**
 * UX v2 IA (OD-05): Home ("Nói") and the catalog ("Khám phá") are separate tabs. Tab names follow
 * `uxShell.title.*`; the regexes accept the legacy "Trang chủ" label too.
 */
async function openTab(page: Page, tab: 'home' | 'explore') {
  const name = tab === 'home' ? /^(Trang chủ|Nói)$/ : /^Khám phá$/;
  await page.getByRole('button', { name }).first().click();
}

async function setupM4MockRest(page: Page) {
  let expandCalls = 0;
  let examGenCalls = 0;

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

      if ('situations' in props) {
        expandCalls += 1;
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
                        situations: Array.from({ length: 10 }, (_, idx) => ({
                          domain: 'tech_projects',
                          titleVi: `Tình huống AI B2B số ${idx + 1}`,
                          setting: `B2B SaaS onboarding call ${idx + 1}`,
                          userRole: 'Chuyên viên giải pháp',
                          aiRole: 'Enterprise Buyer',
                          goalVi: 'Giải thích gói triển khai và chốt lịch demo.',
                          twists: [
                            'Khách hàng yêu cầu giảm giá 20%',
                            'Yêu cầu tích hợp SSO gấp',
                            'Đổi người phụ trách kỹ thuật',
                          ],
                          starterSentences: [
                            'Thanks for joining our onboarding call.',
                            'Let me walk you through our deployment plan.',
                            'Would Tuesday work for a technical demo?',
                          ],
                        })),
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

      if ('questions' in props) {
        examGenCalls += 1;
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
                        titleVi: 'AI TOEIC Speaking: Remote Tech Focus',
                        questions: [
                          {
                            qNum: 1,
                            promptSource: 'ai_live',
                            promptText:
                              'Welcome to our quarterly technology briefing for remote engineering teams.',
                          },
                          {
                            qNum: 2,
                            promptSource: 'ai_live',
                            promptText:
                              'Please review the updated cloud security checklist before Friday.',
                          },
                          {
                            qNum: 3,
                            promptSource: 'ai_live',
                            promptText: 'Describe the office collaboration scene in detail.',
                          },
                          {
                            qNum: 4,
                            promptSource: 'ai_live',
                            promptText: 'Describe the second team meeting scene in detail.',
                          },
                          {
                            qNum: 5,
                            promptSource: 'ai_live',
                            promptText: 'How often do you join online video calls?',
                          },
                          {
                            qNum: 6,
                            promptSource: 'ai_live',
                            promptText: 'What tools help you stay organized when working remotely?',
                          },
                          {
                            qNum: 7,
                            promptSource: 'ai_live',
                            promptText:
                              'Do you prefer working from home or from an office? Explain why.',
                          },
                          {
                            qNum: 8,
                            promptSource: 'ai_live',
                            promptText: 'What time does the Keynote session start?',
                            infoCard: {
                              title: 'Remote Tech Summit Schedule',
                              subtitle: 'Main Hall',
                              rows: [
                                { time: '09:00 AM', label: 'Opening Keynote', note: 'Room A' },
                                { time: '10:30 AM', label: 'Cloud Security Lab', note: 'Room B' },
                                { time: '01:30 PM', label: 'AI Panel', note: 'Room C' },
                              ],
                            },
                          },
                          {
                            qNum: 9,
                            promptSource: 'ai_live',
                            promptText:
                              'I heard the Cloud Security Lab is in Room C. Is that right?',
                            infoCard: {
                              title: 'Remote Tech Summit Schedule',
                              subtitle: 'Main Hall',
                              rows: [
                                { time: '09:00 AM', label: 'Opening Keynote', note: 'Room A' },
                                { time: '10:30 AM', label: 'Cloud Security Lab', note: 'Room B' },
                                { time: '01:30 PM', label: 'AI Panel', note: 'Room C' },
                              ],
                            },
                          },
                          {
                            qNum: 10,
                            promptSource: 'ai_live',
                            promptText: 'Please summarize all morning sessions from the schedule.',
                            infoCard: {
                              title: 'Remote Tech Summit Schedule',
                              subtitle: 'Main Hall',
                              rows: [
                                { time: '09:00 AM', label: 'Opening Keynote', note: 'Room A' },
                                { time: '10:30 AM', label: 'Cloud Security Lab', note: 'Room B' },
                                { time: '01:30 PM', label: 'AI Panel', note: 'Room C' },
                              ],
                            },
                          },
                          {
                            qNum: 11,
                            promptSource: 'ai_live',
                            promptText:
                              'Some companies require employees to return to the office full-time. What is your opinion?',
                          },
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

      if ('warmupPhrases' in props) {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 429, message: 'Rate limited' } }),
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
                      overallBand: 'B1',
                      cefrEquivalent: 'B1',
                      dimensions: [
                        { key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 10 },
                        { key: 'lexical', labelVi: 'Từ vựng', score: 7, maxScore: 10 },
                        { key: 'grammar', labelVi: 'Ngữ pháp', score: 7, maxScore: 10 },
                        { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 10 },
                      ],
                      audioPronunciationNotesVi: 'Phát âm ổn định và rõ ràng.',
                      contextualFillerCount: 0,
                      upgradeLadder: [],
                      extractedMistakes: [],
                      resolvedMistakeIds: [],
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
    getExpandCalls: () => expandCalls,
    getExamGenCalls: () => examGenCalls,
  };
}

test.describe('M4-A Speaking-First Home, 2,400+ Catalog Browser & AI Exam Generator E2E', () => {
  test('browses A0..C1 (#1..#100), paginates 20/page, filters, toggles Twist & Favorite, launches 0ms Nói ngay with role+twist, updates Streak >=60s, expands +10 AI, and generates AI Exam', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(60_000);
    test.slow(browserName === 'webkit', 'this long flow runs ~3x slower on WebKit in shared CI');
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page, { chunkIntervalMs: 5, rmsEnergy: 0.15, amplitude: 6000 });
    const rest = await setupM4MockRest(page);
    const wsMock = await setupMockLiveWs(page);

    await page.goto('/');
    await seedActiveKeyViaUi(page, 'M4 Key', MOCK_KEY_M4);

    // Verify HomeSpeakingHub first-run state (UX-NAV-51): one hero CTA, welcome card, no streak yet
    await expect(page.getByTestId('home-speaking-hub')).toBeVisible();
    await expect(page.getByTestId('home-hero')).toBeVisible();
    await expect(page.getByTestId('start-session-btn')).toBeVisible();
    await expect(page.getByTestId('home-first-session')).toBeVisible();
    await expect(page.getByTestId('speaking-streak-count')).toHaveCount(0);

    // Switch to PTT in settings so Active Speaking can accumulate deterministically in Stage
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);
    await page.getByLabel('Chế độ Micro').selectOption('push_to_talk');
    await openTab(page, 'explore');

    // Verify CatalogBrowser loaded 100 items for A1 (20/page -> Trang 1/5)
    const catalog = page.getByTestId('catalog-browser');
    await expect(catalog).toBeVisible();
    // WP-2.7: Khám phá opens on the learner's band (default B1), so pick A1 explicitly.
    await catalog.getByTestId('catalog-level-tab-A1').click();
    await expect(catalog.getByTestId('catalog-level-completion')).toHaveText('0/100');
    await expect(catalog.getByTestId('catalog-pagination-info')).toHaveText(
      'Trang 1/5 · 100 tình huống',
    );
    await expect(catalog.getByTestId('catalog-card-en-a1-001')).toBeVisible();
    await expect(catalog.getByTestId('catalog-card-en-a1-021')).toBeHidden();

    // Switch to A0 and B2 level tabs, then back to A1
    await catalog.getByTestId('catalog-level-tab-A0').click();
    await expect(catalog.getByTestId('catalog-card-en-a0-001')).toBeVisible();
    await catalog.getByTestId('catalog-level-tab-B2').click();
    await expect(catalog.getByTestId('catalog-card-en-b2-001')).toBeVisible();
    await catalog.getByTestId('catalog-level-tab-A1').click();

    // Pagination Next -> Trang 2/5 shows #021
    await catalog.getByTestId('catalog-next-page').click();
    await expect(catalog.getByTestId('catalog-pagination-info')).toHaveText(
      'Trang 2/5 · 100 tình huống',
    );
    await expect(catalog.getByTestId('catalog-card-en-a1-021')).toBeVisible();

    // Search #025
    await catalog.getByTestId('catalog-search-input').pressSequentially('#025', { delay: 15 });
    await expect(catalog.getByTestId('catalog-card-en-a1-025')).toBeVisible();
    await expect(catalog.getByTestId('catalog-card-en-a1-021')).toBeHidden();

    // Favorite #025 & filter by Yêu thích
    await catalog.getByTestId('catalog-fav-btn-en-a1-025').click();
    await expect(catalog.getByTestId('catalog-fav-btn-en-a1-025')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await catalog.getByTestId('catalog-search-input').clear();
    await catalog.getByTestId('catalog-status-filter').selectOption('favorite');
    await expect(catalog.getByTestId('catalog-card-en-a1-025')).toBeVisible();

    // Toggle Random Twist on #025 and read twist text
    await catalog.getByTestId('catalog-twist-btn-en-a1-025').click();
    const twistPreview = catalog.getByTestId('catalog-twist-preview-en-a1-025');
    await expect(twistPreview).toBeVisible();
    const twistText = (await twistPreview.innerText()).replace(/^Biến cố:\s*/, '').trim();
    expect(twistText.length).toBeGreaterThan(3);

    // 0ms "Nói ngay" enters StageScreen with role + twist in setup.systemInstruction
    await catalog.getByTestId('catalog-start-btn-en-a1-025').click();
    const ws = await wsMock.waitForSession(0);
    const setupMsg = await ws.waitForSent((m) => 'setup' in m);
    const sysText = JSON.stringify((setupMsg.setup as Record<string, unknown>).systemInstruction);
    expect(sysText).toContain('Learner role:');
    expect(sysText).toContain(twistText);

    ws.sendJson({ setupComplete: {} });
    await expect(page.getByText('Đang lắng nghe bạn...')).toBeVisible();

    // Accumulate >= 60s Active Speaking to earn 1-day Streak
    await page.keyboard.down('Space');
    await expect(page.getByText(/Thời gian nói: 01:0\d/)).toBeVisible({
      timeout: 12000,
    });
    await page.keyboard.up('Space');

    ws.sendJson({
      serverContent: {
        inputTranscription: { text: 'Hello, I would like to ask about this situation.' },
        outputTranscription: { text: 'Sure, how can I help you today?' },
        turnComplete: true,
      },
    });

    await endStageSession(page);
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();

    // Back Home -> Streak appears (1 ngày); the goal picker lives in the ring popover (UX-NAV-21)
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await expect(page.getByTestId('speaking-streak-count')).toHaveText('1 ngày');
    await page.getByTestId('home-goal-toggle').click();
    await page.getByRole('button', { name: 'Mục tiêu 15 phút mỗi ngày' }).click();
    await expect(page.getByTestId('daily-goal-summary')).toContainText('1 / 15 phút');

    // Expand +10 tình huống AI in CatalogBrowser (Explore tab)
    await openTab(page, 'explore');
    await catalog.getByTestId('catalog-status-filter').selectOption('all');
    await catalog.getByTestId('catalog-domain-tech_projects').click();
    await catalog.getByTestId('catalog-ai-open-btn').click();
    await page.getByLabel('Từ khóa gợi ý kịch bản AI').fill('B2B SaaS');
    await page.getByTestId('catalog-ai-expand-btn').click();

    await expect(catalog.getByTestId('catalog-ai-status')).toContainText(
      'Đã thêm 10 tình huống AI',
    );
    expect(rest.getExpandCalls()).toBe(1);
    await expect(catalog.getByText('Tình huống AI B2B số 1', { exact: true })).toBeVisible();

    // AI Sinh Đề Mới on exam track: switch track in the setup sheet, then reopen it for the AI button
    await openTab(page, 'home');
    await setHomeAxes(page, { track: 'exam' });
    await page.getByTestId('home-config-chip').click();
    await page.getByTestId('open-ai-exam-btn').click();
    const examModal = page.getByTestId('ai-exam-modal');
    await expect(examModal).toBeVisible();
    await expect(examModal.getByTestId('ai-exam-count')).toHaveText('0/8');

    await examModal.getByTestId('ai-exam-topic-input').fill('Remote engineering');
    await examModal.getByTestId('ai-exam-submit-btn').click();

    await expect(examModal.getByTestId('ai-exam-created-banner')).toContainText(
      'AI TOEIC Speaking: Remote Tech Focus',
    );
    await expect(examModal.getByTestId('ai-exam-count')).toHaveText('1/8');
    expect(rest.getExamGenCalls()).toBe(1);

    await examModal.getByTestId('ai-exam-launch-now-btn').click();
    await expect(page.getByRole('heading', { name: 'Hội thoại trực tiếp' })).toBeVisible();
    const wsExam = await wsMock.waitForSession(1);
    const examSetup = await wsExam.waitForSent((m) => 'setup' in m);
    expect(JSON.stringify(examSetup)).toContain('Exam');
  });
});
