import { expect, test, type Page } from '@playwright/test';
import {
  installMockAudioAdapter,
  installWebKitAudioMockIfNeeded,
  makePcm24kBase64,
  seedActiveKeyViaUi,
  setupMockLiveWs,
} from './helpers/mockGemini';

const MOCK_KEY_DEC = 'AIzaSyTEST_MOCK_KEY_DECISION_E2E_1111';

async function setupDecisionMockRest(page: Page) {
  let decisionCalls = 0;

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
              name: 'models/gemini-3.8-live-extended-thinking',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            {
              name: 'models/gemini-4-live-translate',
              supportedGenerationMethods: ['bidiGenerateContent'],
            },
            { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-decision-1', supportedGenerationMethods: ['createDecision'] },
          ],
        }),
      });
      return;
    }

    if (url.endsWith('/v1beta/decisions')) {
      decisionCalls += 1;
      const body = request.postDataJSON() as { questions?: Record<string, unknown> };
      const qKeys = Object.keys(body.questions ?? {});
      const answers: Record<string, unknown> = {};

      for (const k of qKeys) {
        if (k === 'pronunciation_pass') {
          answers[k] = { type: 'noul', noul: 0.91, confidence: 0.91 };
        } else if (k === 'clarity_score') {
          answers[k] = {
            type: 'score',
            score: 3.6,
            probabilities: { '3': 0.4, '4': 0.6 },
            confidence: 0.6,
          };
        } else if (k.startsWith('obj_')) {
          answers[k] = { type: 'noul', noul: 0.89, confidence: 0.89 };
        } else if (k === 'cefr_level') {
          answers[k] = {
            type: 'choice',
            choice: 'B2',
            probabilities: { A0: 0.01, A1: 0.03, A2: 0.08, B1: 0.22, B2: 0.61, C1: 0.05 },
            confidence: 0.61,
          };
        } else if (k.startsWith('rubric_')) {
          answers[k] = {
            type: 'score',
            score: 3.5,
            probabilities: { '3': 0.5, '4': 0.5 },
            confidence: 0.5,
          };
        } else if (k.startsWith('pron_sent_')) {
          answers[k] = { type: 'noul', noul: 0.9, confidence: 0.9 };
        } else {
          answers[k] = { type: 'noul', noul: 0.85, confidence: 0.85 };
        }
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answers,
          usage: { total_input_tokens: 180, total_output_tokens: 0 },
        }),
      });
      return;
    }

    if (url.includes(':generateContent')) {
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
                        { key: 'fluency', labelVi: 'Độ lưu loát', score: 8.2, maxScore: 10 },
                        { key: 'grammar', labelVi: 'Ngữ pháp', score: 8.0, maxScore: 10 },
                      ],
                      audioPronunciationNotesVi: 'Nhịp đọc tự nhiên, âm cuối rõ.',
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

    await route.fulfill({ status: 404, body: '{}' });
  });

  return {
    getDecisionCallCount: () => decisionCalls,
  };
}

test.describe('Phase 4 Gemini Decision 1 E2E Integration', () => {
  test('discovers gemini-decision-1 in KeyVault, auto-judges Stage Pronunciation + ObjectiveChecklist, and renders Debrief Calibration', async ({
    page,
    browserName,
  }) => {
    await installWebKitAudioMockIfNeeded(page, browserName, {
      chunkIntervalMs: 100,
      rmsEnergy: 0.14,
    });
    await installMockAudioAdapter(page, { chunkIntervalMs: 100, rmsEnergy: 0.14 });

    const restMock = await setupDecisionMockRest(page);
    const wsMock = await setupMockLiveWs(page);

    await page.goto('/');
    await seedActiveKeyViaUi(page, 'Decision Key', MOCK_KEY_DEC);

    // Verify KeyVault exposes Decision toggle + model selector
    await page.getByRole('button', { name: /Quản lý API Key/i }).click();
    const vaultDialog = page.getByRole('dialog');
    await expect(vaultDialog.getByTestId('toggle-decision-enabled')).toBeChecked();
    await expect(vaultDialog.getByTestId('select-decision-model')).toHaveValue('gemini-decision-1');
    await vaultDialog.getByRole('button', { name: 'Đóng' }).click();

    // 1) Pronunciation mode instant Decision judge + ObjectiveChecklist on Stage
    await page.getByLabel('Chế độ').selectOption('pronunciation');
    await page.getByTestId('start-session-btn').click();

    const ws1 = await wsMock.waitForSession(0);
    await ws1.waitForSent((m) => 'setup' in m);
    ws1.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('pronunciation-drill-panel')).toBeVisible();
    await ws1.waitForSent((m) => 'clientContent' in m);
    ws1.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.1) } },
          ],
        },
        outputTranscription: { text: 'Please say this clearly.' },
        turnComplete: true,
      },
    });
    await expect(page.getByText('Nhấn giữ nút Mic để đọc theo')).toBeVisible();
    await expect(page.getByTestId('mic-ptt-button')).toBeEnabled();

    await page.keyboard.down('Space');
    await page.waitForTimeout(180);
    ws1.sendJson({
      serverContent: { inputTranscription: { text: 'I would like an iced coffee please.' } },
    });
    await page.keyboard.up('Space');

    await expect(page.getByTestId('pronunciation-decision-badge')).toContainText(
      /AI Decision: Đạt/i,
    );
    await expect(page.getByTestId('pronunciation-passed-badge')).toBeVisible();

    await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
    await expect(page.getByRole('heading', { name: 'Tổng kết & Chấm điểm' })).toBeVisible();

    const debriefCalib = page.getByTestId('debrief-decision-calibration');
    await expect(debriefCalib).toBeVisible();
    await expect(debriefCalib).toContainText('Hiệu chuẩn bởi Gemini Decision 1');
    await expect(debriefCalib).toContainText('CEFR B2');
    await expect(debriefCalib).toContainText('0 output tokens');

    // 2) Roleplay mode automatic Stage ObjectiveChecklist verification via Gemini Decision 1
    await page.getByRole('button', { name: 'Về trang chủ' }).click();
    await page.getByLabel('Chế độ').selectOption('roleplay');
    await page.getByTestId('start-session-btn').click();

    const ws2 = await wsMock.waitForSession(1);
    await ws2.waitForSent((m) => 'setup' in m);
    ws2.sendJson({ setupComplete: {} });

    await expect(page.getByTestId('objective-checklist-panel')).toBeVisible();
    ws2.sendJson({
      serverContent: { inputTranscription: { text: 'I would like a large iced latte, please.' } },
    });
    ws2.sendJson({
      serverContent: {
        modelTurn: {
          parts: [
            { inlineData: { mimeType: 'audio/pcm;rate=24000', data: makePcm24kBase64(0.08) } },
          ],
        },
        outputTranscription: { text: 'Coming right up!' },
        turnComplete: true,
      },
    });
    await expect(page.getByTestId('objective-auto-badge-0')).toContainText('AI xác nhận');

    expect(restMock.getDecisionCallCount()).toBeGreaterThanOrEqual(3);
  });
});
