import { expect, test } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  makePcm24kBase64,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';

const MOCK_KEY = 'AIzaSyTEST_MOCK_KEY_VOICE_PREVIEW_3333';

// WP-3.8 / D-3: "Nghe thử" plays a short sample generated on the user's device with their own key.
test.describe('Voice preview (UX-STG-34, D-3)', () => {
  test('opens a short Live session, shows the loading state, plays the mock audio and returns', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName);
    await installMockAudioAdapter(page, { chunkIntervalMs: 15, rmsEnergy: 0.001, amplitude: 5000 });
    await page.route('https://generativelanguage.googleapis.com/v1beta/models**', async (route) => {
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
    });
    const wsMock = await setupMockLiveWs(page);

    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Preview Key', MOCK_KEY);

    await page.getByTestId('home-config-chip').click();
    const setupSheet = page.getByTestId('setup-sheet');
    await expect(setupSheet).toBeVisible();
    await setupSheet.getByTestId('toggle-speaking-partner-btn').click();
    const partnerSheet = page.getByTestId('partner-sheet');
    await partnerSheet.getByTestId('partner-voice-select').selectOption('Puck');

    await page.evaluate(() => {
      const w = globalThis as unknown as {
        __LINGO_TEST_ADAPTERS__: { audio: { playPcm24kChunks: (c: string[]) => Promise<void> } };
        __previewPlays: number;
      };
      const audio = w.__LINGO_TEST_ADAPTERS__.audio;
      const original = audio.playPcm24kChunks.bind(audio);
      w.__previewPlays = 0;
      audio.playPcm24kChunks = (chunks) => {
        w.__previewPlays += 1;
        return original(chunks);
      };
    });

    const button = partnerSheet.getByTestId('partner-voice-preview-btn');
    await expect(button).toHaveText(/Nghe thử giọng Puck/);
    await button.click();
    await expect(button).toHaveText(/Đang tạo giọng/);

    const session = await wsMock.waitForSession(0);
    const setup = await session.waitForSent((m) => 'setup' in m);
    expect(JSON.stringify(setup)).toContain('"voiceName":"Puck"');
    expect(JSON.stringify(setup)).toContain('models/gemini-4-live');
    // Nothing but `setup` may leave before `setupComplete`.
    expect(session.sent.length).toBe(1);
    session.sendJson({ setupComplete: {} });
    await session.waitForSent((m) => 'clientContent' in m);

    session.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.2, 3000) } },
          ],
        },
      },
    });
    session.sendJson({ serverContent: { turnComplete: true } });

    await expect(button).toHaveText(/Nghe thử giọng Puck/);
    await expect(partnerSheet.getByTestId('partner-voice-preview-error')).toHaveCount(0);
    expect(
      await page.evaluate(() => (globalThis as never as { __previewPlays: number }).__previewPlays),
    ).toBe(1);

    // Second press replays from memory: no new socket.
    await button.click();
    await expect(button).toHaveText(/Nghe thử giọng Puck/);
    await expect
      .poll(() =>
        page.evaluate(() => (globalThis as never as { __previewPlays: number }).__previewPlays),
      )
      .toBe(2);
    expect(wsMock.sessions.length).toBe(1);
  });
});
