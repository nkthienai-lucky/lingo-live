import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { homeStartButton, setHomeAxes } from './helpers/homeSetup';
import {
  installMockAudioAdapter,
  seedActiveKeyViaUi,
  setupMockLiveWs,
  type MockWsSession,
} from './helpers/mockGemini';
import { setupEvaluatorRest } from './helpers/mockEvaluator';
import { stubMicrophoneOnWebkit } from './helpers/stubMicrophone';

/**
 * TC-UX-EXAM-05 (WP-3.7, A-38): on a 360x740 phone the clock (or the "reading" indicator) and the
 * question are inside the first screen in every Exam phase; a reconnect during `speak` holds the
 * clock and resumes with "Tiếp tục câu N · còn M:SS"; strict mode hides Hint and transcript; the
 * Part card shows between Parts; the speak cue plays with the mic gate closed (BR-07).
 * Mobile-only (`UX-XC-51`).
 */
const VIEWPORT = { width: 360, height: 740 } as const;
const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_E2E_EXAM_MOBILE_5555';

test.use({ viewport: VIEWPORT });

function skipOutsideMobileProjects(testInfo: TestInfo): void {
  test.skip(
    !testInfo.project.name.startsWith('mobile-'),
    'Exam mobile layout is measured on the mobile viewport projects only.',
  );
}

async function boot(page: Page) {
  await stubMicrophoneOnWebkit(page);
  await installMockAudioAdapter(page, { rmsEnergy: 0.12 });
  // Records, for every static-audio cue, whether the mic gate was open when it started and whether
  // it was ever open while the cue played: the beep must never reach the Turn WAV recorder.
  await page.addInitScript(() => {
    const audio = (
      globalThis as unknown as {
        __LINGO_TEST_ADAPTERS__: {
          audio: {
            playStaticAudioUrl: (url: string, opts: unknown) => Promise<void>;
            isMicGateOpen: () => boolean;
          };
        };
      }
    ).__LINGO_TEST_ADAPTERS__.audio;
    const log: Array<{ url: string; gateOpenAtStart: boolean; gateOpenDuring: boolean }> = [];
    (globalThis as unknown as { __beepLog: typeof log }).__beepLog = log;
    const original = audio.playStaticAudioUrl.bind(audio);
    audio.playStaticAudioUrl = async (url: string, opts: unknown) => {
      const entry = { url, gateOpenAtStart: audio.isMicGateOpen(), gateOpenDuring: false };
      log.push(entry);
      const watcher = setInterval(() => {
        if (audio.isMicGateOpen()) entry.gateOpenDuring = true;
      }, 5);
      try {
        return await original(url, opts);
      } finally {
        clearInterval(watcher);
      }
    };
  });
  await setupEvaluatorRest(page);
  const ws = await setupMockLiveWs(page);
  await page.goto('/');
  await seedActiveKeyViaUi(page, 'Exam Mobile', MOCK_KEY);
  return ws;
}

async function startToeic(
  page: Page,
  ws: Awaited<ReturnType<typeof setupMockLiveWs>>,
  examPart: string,
  strict = false,
) {
  await setHomeAxes(page, { track: 'exam', examPart });
  if (strict) {
    await page.getByTestId('home-config-chip').click();
    await page.getByRole('radio', { name: 'Thi nghiêm ngặt' }).click();
    await page.getByTestId('setup-apply-btn').click();
  }
  await homeStartButton(page).click();
  const session = await ws.waitForSession(0);
  session.sendJson({ setupComplete: {} });
  return session;
}

async function expectFirstScreen(page: Page, ids: string[]): Promise<void> {
  for (const id of ids) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box, `${id} must be rendered`).not.toBeNull();
    expect(box!.y, `${id} top`).toBeGreaterThanOrEqual(0);
    // At least the first line of a block, and all of a compact one, sits above the fold.
    expect(box!.y + Math.min(box!.height, 40), `${id} first line`).toBeLessThanOrEqual(
      VIEWPORT.height,
    );
  }
}

async function expectClockAndPromptInFirstScreen(
  page: Page,
  phase: string,
  /** What the learner must read in this phase when it is not the prompt text (the info table). */
  stimulus = 'exam-prompt',
): Promise<void> {
  await expect(page.getByTestId('exam-phase-bar')).toHaveAttribute('data-phase', phase);
  const clock = phase === 'reading' ? 'exam-reading-indicator' : 'exam-countdown-timer';
  await expectFirstScreen(page, [clock, stimulus]);
  const box = await page.getByTestId(clock).boundingBox();
  expect(box!.y + box!.height, `${clock} fully visible`).toBeLessThanOrEqual(VIEWPORT.height);
}

test('TC-UX-EXAM-05: clock and prompt stay in the first screen in every phase (info, reading, prep, speak)', async ({
  page,
}, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  test.setTimeout(60_000);
  const ws = await boot(page);
  const session = await startToeic(page, ws, 'info');

  // During `info` the table is the question; the spoken prompt text sits below it.
  await expectClockAndPromptInFirstScreen(page, 'info', 'exam-visual-schedule-card');
  await expect(page.getByTestId('exam-countdown-timer')).toHaveText('00:45');

  await page.screenshot({ path: '.ux-snapshots/flat/exam-info.png' });
  console.log('DBG before skip', await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight]));
  await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
  console.log('DBG after click', await page.evaluate(() => [window.scrollY, document.activeElement?.outerHTML.slice(0, 200)]));
  await session.waitForSent((m) => 'clientContent' in m);
  await page.waitForTimeout(800);
  console.log('DBG reading', await page.evaluate(() => [window.scrollY, document.activeElement?.outerHTML.slice(0, 200)]));
  await page.screenshot({ path: '.ux-snapshots/flat/exam-reading.png' });
  await expectClockAndPromptInFirstScreen(page, 'reading');

  session.sendJson({ serverContent: { turnComplete: true } });
  await expectClockAndPromptInFirstScreen(page, 'prep');
  await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
  await expectClockAndPromptInFirstScreen(page, 'speak');

  // The speak cue played with the mic gate closed from start to end (BR-07): it is not in the WAV.
  const beeps = await page.evaluate(
    () =>
      (
        globalThis as unknown as {
          __beepLog: Array<{ url: string; gateOpenAtStart: boolean; gateOpenDuring: boolean }>;
        }
      ).__beepLog,
  );
  const speakBeep = beeps.filter((b) => b.url.includes('exam-beep'));
  expect(speakBeep.length).toBeGreaterThanOrEqual(1);
  for (const entry of speakBeep) {
    expect(entry.gateOpenAtStart).toBe(false);
    expect(entry.gateOpenDuring).toBe(false);
  }
});

test('TC-UX-EXAM-05: reconnect during speak holds the clock, then "Tiếp tục câu N · còn M:SS"', async ({
  page,
}, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  test.setTimeout(60_000);
  const ws = await boot(page);
  const session = await startToeic(page, ws, 'info');

  await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
  await session.waitForSent((m) => 'clientContent' in m);
  session.sendJson({ serverContent: { turnComplete: true } });
  await page.getByRole('button', { name: 'Bỏ qua chuẩn bị' }).click();
  await expectClockAndPromptInFirstScreen(page, 'speak');

  session.ws.close({ code: 1006 });
  const timer = page.getByTestId('exam-countdown-timer');
  const banner = page.getByTestId('exam-reconnecting-banner');
  await expect(banner).toBeVisible();
  await expect(timer).toHaveAttribute('data-held', 'true');
  // The banner and the clock both fit the first screen while the connection is down.
  await expectFirstScreen(page, ['exam-reconnecting-banner', 'exam-countdown-timer']);

  // Wait for the clock to settle (an in-flight tick), then it must not move for 2.5 s.
  await page.waitForTimeout(1_200);
  const held = await timer.textContent();
  await page.waitForTimeout(2_500);
  await expect(timer).toHaveText(held!);

  const ws2: MockWsSession = await ws.waitForSession(1, 15_000);
  ws2.sendJson({ setupComplete: {} });
  await expect(page.getByTestId('exam-phase-announcer')).toHaveText(
    /^Tiếp tục câu 1 · còn \d{1,2}:\d{2}$/,
  );
  await expect(banner).toBeHidden();
  await expect(timer).not.toHaveAttribute('data-held', 'true');
});

test('TC-UX-EXAM-05: strict mode hides Hint, transcript and the prep skip', async ({
  page,
}, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  test.setTimeout(60_000);
  const ws = await boot(page);
  const session = await startToeic(page, ws, 'opinion', true);

  const stage = page.locator('[data-exam-strictness]');
  await expect(stage).toHaveAttribute('data-exam-strictness', 'strict');
  await expect(page.getByTestId('exam-phase-bar')).toBeVisible();
  await expect(page.getByTestId('stage-dock-hint-btn')).toHaveCount(0);
  await expect(page.getByTestId('stage-transcript-region')).toHaveCount(0);
  await expect(page.getByText('Chế độ luyện', { exact: true })).toHaveCount(0);
  await expectClockAndPromptInFirstScreen(page, 'reading');

  await session.waitForSent((m) => 'clientContent' in m);
  session.sendJson({ serverContent: { turnComplete: true } });
  await expectClockAndPromptInFirstScreen(page, 'prep');
  await expect(page.getByRole('button', { name: 'Bỏ qua chuẩn bị' })).toHaveCount(0);
});

test('TC-UX-EXAM-05: the Part card shows between Parts without leaving the first screen', async ({
  page,
}, testInfo) => {
  skipOutsideMobileProjects(testInfo);
  test.setTimeout(60_000);
  const ws = await boot(page);
  await setHomeAxes(page, { language: 'en', track: 'exam', examId: 'ielts-speaking-01' });
  await homeStartButton(page).click();
  const session = await ws.waitForSession(0);
  session.sendJson({ setupComplete: {} });

  for (let q = 1; q <= 4; q += 1) {
    await session.waitForSent(
      (m) =>
        'clientContent' in m && JSON.stringify(m.clientContent).includes(`Exam Question ${q}.`),
    );
    session.sendJson({ serverContent: { turnComplete: true } });
    const finish = page.getByRole('button', { name: 'Xong câu trả lời' });
    await expect(finish).toBeVisible();
    await expect(page.getByTestId('exam-part-interstitial')).toHaveCount(0);
    await expectClockAndPromptInFirstScreen(page, 'speak');
    await finish.click();
  }

  const card = page.getByTestId('exam-part-interstitial');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Chuyển sang Part 2');
  // "First screen" means the unscrolled page. Playwright scrolls a few pixels to click the previous
  // button, and the amount depends on the runner's fonts (-9px on CI), so measure from the top.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelectorAll<HTMLElement>('[data-testid="stage-scroll-region"]').forEach((el) => {
      el.scrollTop = 0;
    });
  });
  await expectFirstScreen(page, ['exam-part-interstitial', 'exam-phase-bar']);
  await expect(card).toBeHidden({ timeout: 5_000 });
});
