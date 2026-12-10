import { expect, test, type Page } from '@playwright/test';
import { openAllSettingsGroups } from './helpers/settingsGroups';

const PASSPHRASE = 'a long private passphrase';

async function mockGoogleAndSync(page: Page) {
  const upserts: Array<{ entityType: string; payloadJson: string; deletedAt?: number | null }> = [];
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        configured: true,
        dbReady: true,
        authenticated: true,
        user: { id: 'google:e2e-key-sync', email: 'e2e@example.com', name: 'Key Sync' },
      }),
    }),
  );
  await page.route('**/api/auth/vault-key', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/api/sync', async (route) => {
    const body = route.request().postDataJSON() as { upserts?: typeof upserts } | null;
    upserts.push(...(body?.upserts ?? []));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        serverTime: Date.now(),
        changes: [],
        conflicts: [],
        appliedCount: body?.upserts?.length ?? 0,
        nextCursor: 'cursor-key-sync',
        hasMore: false,
      }),
    });
  });
  return upserts;
}

// After a reload the installed service worker can answer `/api/*` itself, bypassing `page.route` (WebKit).
test.use({ serviceWorkers: 'block' });

test.describe('Opt-in E2EE API-key sync (BR-35, ADR-005 §4.2)', () => {
  test("is off by default, turns on with the learner's own passphrase, and never sends the key or the passphrase in clear", async ({
    page,
  }) => {
    const upserts = await mockGoogleAndSync(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);

    // Signing in alone does not sync the key.
    await expect(page.getByTestId('google-key-sync-badge')).toContainText(
      'Đồng bộ API key đang tắt',
    );
    expect(upserts.some((u) => u.entityType === 'encryptedKeyVault')).toBe(false);

    await page.getByTestId('key-sync-enable-btn').click();
    const dialog = page.getByTestId('key-sync-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('không đọc được');

    await page.getByTestId('key-sync-passphrase').fill(PASSPHRASE);
    await page.getByTestId('key-sync-passphrase-confirm').fill(PASSPHRASE);
    await page.getByTestId('key-sync-submit').click();

    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('google-key-sync-badge')).toContainText(
      'bản đã mã hóa trên máy chủ LingoLive',
    );
    await expect(page.getByTestId('key-sync-disable-btn')).toBeVisible();

    // The passphrase never leaves the page and is not persisted.
    expect(JSON.stringify(upserts)).not.toContain(PASSPHRASE);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(stored).not.toContain(PASSPHRASE);

    // A reload forgets the passphrase: sync stays on but is locked until it is typed again.
    await page.reload();
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);
    await expect(page.getByText('Đã kết nối Google')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('google-key-sync-badge')).toContainText('cần cụm mật khẩu');
    await expect(page.getByTestId('key-sync-unlock-btn')).toBeVisible();
  });

  test('turning it off keeps the key on this device and overwrites the server copy', async ({
    page,
  }) => {
    const upserts = await mockGoogleAndSync(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await openAllSettingsGroups(page);

    await page.getByTestId('key-sync-enable-btn').click();
    await page.getByTestId('key-sync-passphrase').fill(PASSPHRASE);
    await page.getByTestId('key-sync-passphrase-confirm').fill(PASSPHRASE);
    await page.getByTestId('key-sync-submit').click();
    await expect(page.getByTestId('key-sync-disable-btn')).toBeVisible();

    await page.getByTestId('key-sync-disable-btn').click();
    await expect(page.getByTestId('key-sync-disable-remove')).toBeChecked();
    await page.getByTestId('key-sync-disable-confirm').click();

    await expect(page.getByTestId('key-sync-enable-btn')).toBeVisible();
    await expect(page.getByTestId('google-key-sync-badge')).toContainText(
      'Đồng bộ API key đang tắt',
    );
    expect(
      upserts.some((u) => u.entityType === 'encryptedKeyVault' && typeof u.deletedAt === 'number'),
    ).toBe(true);
  });
});
