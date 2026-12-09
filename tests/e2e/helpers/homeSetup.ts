import { expect, type Page } from '@playwright/test';

export interface HomeAxes {
  language?: string;
  track?: string;
  band?: string;
  mode?: string;
  examId?: string;
  examPart?: string;
}

/**
 * Home v2 (WP-2.8) moved the four setup axes from the page into the "Tùy chỉnh buổi nói" sheet.
 * Specs that used `page.getByLabel('Chế độ').selectOption(...)` on Home call this instead: it opens
 * the sheet from the config chip, edits the draft in the order that keeps it valid
 * (language, track, exam, band, mode) and applies it.
 */
export async function setHomeAxes(page: Page, axes: HomeAxes): Promise<void> {
  await page.getByTestId('home-config-chip').click();
  const sheet = page.getByTestId('setup-sheet');
  await expect(sheet).toBeVisible();
  if (axes.language) {
    await sheet.getByLabel('Ngôn ngữ', { exact: true }).selectOption(axes.language);
  }
  if (axes.track) {
    await sheet.getByLabel('Chủ đề', { exact: true }).selectOption(axes.track);
  }
  if (axes.examId) {
    await sheet.getByLabel('Đề thi chuẩn', { exact: true }).selectOption(axes.examId);
  }
  if (axes.examPart) {
    await sheet.getByLabel(/^Phần thi/).selectOption(axes.examPart);
  }
  if (axes.band) {
    await sheet.getByLabel('Trình độ mục tiêu', { exact: true }).selectOption(axes.band);
  }
  if (axes.mode) {
    await sheet.getByLabel('Chế độ', { exact: true }).selectOption(axes.mode);
  }
  await sheet.getByTestId('setup-apply-btn').click();
  await expect(sheet).toBeHidden();
}

/** The single primary CTA of Home v2 ("Nói ngay"). */
export function homeStartButton(page: Page) {
  return page.getByTestId('start-session-btn');
}
