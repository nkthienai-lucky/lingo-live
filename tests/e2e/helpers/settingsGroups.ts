import type { Page } from '@playwright/test';

export type SettingsGroupId =
  'connect' | 'speaking' | 'a11y' | 'appearance' | 'data' | 'content' | 'advanced' | 'danger';

/** Settings groups are collapsed except "Kết nối AI": open one before using the controls inside it. */
export async function openSettingsGroup(page: Page, id: SettingsGroupId): Promise<void> {
  const toggle = page.getByTestId(`settings-group-toggle-${id}`);
  await toggle.waitFor();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click();
  }
}

const ALL_GROUPS: readonly SettingsGroupId[] = [
  'connect',
  'speaking',
  'a11y',
  'appearance',
  'data',
  'content',
  'advanced',
  'danger',
];

/** For flows that touch several groups: open every one (a no-op for groups that are already open). */
export async function openAllSettingsGroups(page: Page): Promise<void> {
  for (const id of ALL_GROUPS) {
    await openSettingsGroup(page, id);
  }
}
