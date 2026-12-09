import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';
import { endStageSession } from './helpers/endStageSession';
import { homeStartButton, setHomeAxes } from './helpers/homeSetup';

/**
 * UX v2 Debrief (`WP-2.3`): the waiting screen shows real steps, the finished Debrief reads
 * score -> main mistakes -> one next action, and detail stays behind accordions on a phone.
 * Mobile projects only: the layout assertions are about the single-column phone viewport.
 */
/** First screen of the smallest supported phone (`UX-XC-51`); the Debrief hierarchy must fit in it. */
const PHONE_VIEWPORT = { width: 360, height: 640 } as const;

function onlyMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'Debrief hierarchy is asserted on the mobile viewport projects only.',
  );
}

interface EvalController {
  setEvalDelayMs(ms: number): void;
}

async function setupEvaluatorRest(page: Page): Promise<EvalController> {
  let evalDelayMs = 0;

  await page.route('https://generativelanguage.googleapis.com/v1beta/**', async (route) => {
    const url = route.request().url();

    if (url.includes('/v1beta/models?') || url.endsWith('/v1beta/models')) {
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
      return;
    }

    if (url.includes(':generateContent')) {
      if (evalDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, evalDelayMs));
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
                      overallBand: '6.5',
                      cefrEquivalent: 'B2',
                      dimensions: [
                        { key: 'fluency', labelVi: 'Độ trôi chảy', score: 7, maxScore: 9 },
                        { key: 'lexical', labelVi: 'Từ vựng', score: 6, maxScore: 9 },
                        { key: 'grammar', labelVi: 'Ngữ pháp', score: 5, maxScore: 9 },
                        { key: 'pronunciation', labelVi: 'Phát âm', score: 7, maxScore: 9 },
                      ],
                      audioPronunciationNotesVi: 'Nói khá trôi chảy. Âm cuối cần rõ hơn.',
                      contextualFillerCount: 1,
                      upgradeLadder: [
                        {
                          userSaid: 'I go to work by bus yesterday.',
                          naturalTargetBand: 'I went to work by bus yesterday.',
                          plusOneBand: 'I took the bus to work yesterday.',
                          whyBetterVi: 'Dùng thì quá khứ đơn.',
                        },
                      ],
                      extractedMistakes: [
                        {
                          category: 'grammar_tense',
                          patternSummary: 'Quên chia quá khứ',
                          userUtterance: 'I go to work by bus yesterday.',
                          correctedUtterance: 'I went to work by bus yesterday.',
                          explanationVi: 'Mốc thời gian yesterday cần động từ quá khứ.',
                        },
                      ],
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
    setEvalDelayMs(ms) {
      evalDelayMs = ms;
    },
  };
}

async function speakOneTurnAndEnd(page: Page, wsMock: Awaited<ReturnType<typeof setupMockLiveWs>>) {
  // The hero starts today's suggestion (a Voice Diary for a new learner); pin the stored default
  // axes (Roleplay) so the Turn Pill starts in "Lượt của bạn".
  await setHomeAxes(page, {});
  await homeStartButton(page).click();
  const ws = await wsMock.waitForSession(0);
  ws.sendJson({ setupComplete: {} });
  // On a phone the Turn Pill replaces the waveform orb (`UX-STG-15`), so the listening state is its label.
  await expect(page.getByTestId('turn-pill')).toContainText('Lượt của bạn');
  ws.sendJson({
    serverContent: { inputTranscription: { text: 'I go to work by bus yesterday.' } },
  });
  await expect(page.getByText('I go to work by bus yesterday.')).toBeVisible();
  // The open mic gate streams chunks to the AI and into the Turn WAV recorder in the same handler,
  // so a few outbound audio frames prove a clip exists to grade (no fixed sleep).
  await expect
    .poll(() => ws.sent.filter((m) => m.json.realtimeInput !== undefined).length, {
      message: 'mic audio frames reached the AI',
    })
    .toBeGreaterThanOrEqual(3);
  await endStageSession(page);
}

test.describe('UX v2 Debrief (mobile)', () => {
  test.use({ viewport: PHONE_VIEWPORT });

  test('shows real grading progress while waiting and lets the learner leave', async ({
    page,
    browserName,
  }, testInfo) => {
    onlyMobileProjects(testInfo);
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupEvaluatorRest(page);
    rest.setEvalDelayMs(2500);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    await speakOneTurnAndEnd(page, wsMock);

    const checklist = page.getByTestId('debrief-evaluating-checklist');
    await expect(checklist).toBeVisible();
    await expect(checklist.getByRole('listitem')).toHaveCount(4);
    await expect(checklist).toContainText('Đang chấm');
    await expect(page.getByTestId('debrief-evaluating-home-btn')).toBeVisible();
  });

  test('lets the learner go Home while grading and finishes in the background', async ({
    page,
    browserName,
  }, testInfo) => {
    onlyMobileProjects(testInfo);
    await installWebKitAudioMockIfNeeded(page, browserName);
    const rest = await setupEvaluatorRest(page);
    rest.setEvalDelayMs(4000);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    await speakOneTurnAndEnd(page, wsMock);
    await expect(page.getByTestId('debrief-evaluating-checklist')).toBeVisible();

    await page.getByTestId('debrief-evaluating-home-btn').click();

    // Home is reachable, but a new session is refused while the previous one is still being graded.
    const start = page.getByTestId('start-session-btn');
    await expect(start).toBeVisible();
    await expect(start).toHaveAttribute('aria-disabled', 'true');
    await expect(start).toContainText('Đang chấm bài trước…');
    await expect(page.getByTestId('debrief-evaluating-checklist')).toBeHidden();

    // The background grading still lands: the learner is told instead of being yanked back.
    const toast = page.getByTestId('toast-region').getByText('Đã chấm xong buổi nói');
    await expect(toast).toBeVisible({ timeout: 15_000 });
    await expect(start).not.toHaveAttribute('aria-disabled', 'true');
    await expect(start).not.toContainText('Đang chấm bài trước…');
    await expect(page.getByTestId('debrief-hero')).toBeHidden();
  });

  test('reads score, main mistakes and one next action before any detail', async ({
    page,
    browserName,
  }, testInfo) => {
    onlyMobileProjects(testInfo);
    await installWebKitAudioMockIfNeeded(page, browserName);
    // Turn WAV clips only exist when the mic gate opened, so the score is trusted as audio-graded.
    await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
    await setupEvaluatorRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    await speakOneTurnAndEnd(page, wsMock);

    const hero = page.getByTestId('debrief-hero-score');
    await expect(hero).toBeVisible({ timeout: 15_000 });
    await expect(hero).toHaveAttribute('data-trust', 'audio');

    const topMistakes = page.getByTestId('debrief-top-mistakes');
    const nba = page.getByTestId('debrief-nba');
    await expect(topMistakes).toBeVisible();
    await expect(nba).toBeVisible();

    const [heroBox, mistakesBox, nbaBox] = await Promise.all([
      hero.boundingBox(),
      topMistakes.boundingBox(),
      nba.boundingBox(),
    ]);
    // The score itself is already inside the first 360x640 screen (mistakes and CTA: see the first-screen test below).
    expect(heroBox!.y).toBeGreaterThanOrEqual(0);
    expect(heroBox!.y + heroBox!.height).toBeLessThanOrEqual(PHONE_VIEWPORT.height);
    expect(heroBox!.y).toBeLessThan(mistakesBox!.y);
    expect(mistakesBox!.y).toBeLessThan(nbaBox!.y);

    // One primary button on the Debrief card, detail sections collapsed.
    await expect(page.locator('main button.ll-btn--primary')).toHaveCount(1);
    for (const id of ['debrief-criteria-accordion', 'debrief-playback-accordion']) {
      await expect(page.getByTestId(id)).not.toHaveAttribute('open', '');
    }

    // No horizontal scroll on a phone.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('fits score, one main mistake and the next-action CTA in the first 360x640 screen', async ({
    page,
    browserName,
  }, testInfo) => {
    onlyMobileProjects(testInfo);
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
    await setupEvaluatorRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    await speakOneTurnAndEnd(page, wsMock);
    const hero = page.getByTestId('debrief-hero-score');
    await expect(hero).toBeVisible({ timeout: 15_000 });

    const nba = page.getByTestId('debrief-nba');
    const nbaCta = nba.locator('button.ll-btn--primary');
    await expect(nbaCta).toHaveCount(1);
    for (const [name, locator] of [
      ['hero score', hero],
      ['top mistakes', page.getByTestId('debrief-top-mistakes')],
      ['next action', nba],
      ['next action CTA', nbaCta],
    ] as const) {
      const box = (await locator.boundingBox())!;
      expect(box.y, `${name} top`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${name} bottom`).toBeLessThanOrEqual(PHONE_VIEWPORT.height);
    }

    // The CTA must also sit above the fixed bottom tab bar, not behind it.
    const tabBar = (await page.locator('nav').last().boundingBox())!;
    const ctaBox = (await nbaCta.boundingBox())!;
    expect(
      ctaBox.y + ctaBox.height,
      'next action CTA clears the bottom tab bar',
    ).toBeLessThanOrEqual(tabBar.y);
  });

  test('explains the score in "Cách tính" and keeps the header to a single home button', async ({
    page,
    browserName,
  }, testInfo) => {
    onlyMobileProjects(testInfo);
    await installWebKitAudioMockIfNeeded(page, browserName);
    await setupEvaluatorRest(page);
    const wsMock = await setupMockLiveWs(page);
    await page.goto('/');
    await seedActiveKeyViaUi(page);

    await speakOneTurnAndEnd(page, wsMock);
    await expect(page.getByTestId('debrief-hero-score')).toBeVisible({ timeout: 15_000 });

    const explanation = page.getByTestId('debrief-score-explanation');
    await explanation.getByText('Cách tính').click();
    await expect(explanation).toContainText(/ước lượng/i);

    const header = page.locator('main > header');
    await expect(header.getByRole('button')).toHaveCount(1);
    await expect(header.getByRole('button', { name: 'Về trang chủ' })).toBeVisible();
  });
});
