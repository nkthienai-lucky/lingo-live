import type { Page } from '@playwright/test';

/** Mocks model discovery and the evaluator `generateContent` call (graded B2 session with one mistake). */
export interface EvalController {
  setEvalDelayMs(ms: number): void;
}

export async function setupEvaluatorRest(page: Page): Promise<EvalController> {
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
