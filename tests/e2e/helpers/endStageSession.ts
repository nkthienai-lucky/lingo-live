import type { Page } from '@playwright/test';

/**
 * Presses the Stage "Kết thúc phiên" button and, when the two-step confirmation of a live session
 * (`UX-STG-10`, `confirmEndSession`) opens, confirms it. Flows that end without a dialog (error
 * fallback, exam dialogs with their own buttons, `confirmEndSession=false`) are left untouched.
 */
export async function endStageSession(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Kết thúc phiên' }).click();
  const confirm = page.getByTestId('end-session-confirm-btn');
  if (await confirm.isVisible()) {
    await confirm.click();
  }
}
