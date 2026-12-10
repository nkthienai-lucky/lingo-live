import { describe, expect, it } from 'vitest';
import { buildBackupPayload, parseAndValidateBackup } from '../../src/core/storage/BackupCrypto';
import { AppSettingsSchema } from '../../src/core/storage/schemas';
import {
  cloneDefaultSettings,
  mergeLocalSyncFields,
  parseSyncPayload,
  stripLocalSyncFieldsFromSettings,
} from '../../src/core/storage/settingsSync';
import type { AppSettings } from '../../src/core/storage/types';
import { resolveUiLanguage } from '../../src/locales/uiLanguage';

/** `AppSettings.uiLanguage` (`WP-3.9`): optional, validated, backed up and synced like the other prefs. */
function settings(extra: Partial<AppSettings> = {}): AppSettings {
  return { ...cloneDefaultSettings(), updatedAt: 1_700_000_000_000, ...extra };
}

describe('AppSettings.uiLanguage (WP-3.9)', () => {
  it('is absent on new installs and resolves to vi', () => {
    expect(cloneDefaultSettings()).not.toHaveProperty('uiLanguage');
    expect(resolveUiLanguage(cloneDefaultSettings())).toBe('vi');
    expect(resolveUiLanguage({ uiLanguage: 'en' })).toBe('en');
  });

  it('accepts vi/en, treats null as absent and drops unknown locales from newer clients', () => {
    expect(AppSettingsSchema.parse(settings({ uiLanguage: 'en' })).uiLanguage).toBe('en');
    expect(AppSettingsSchema.parse(settings({ uiLanguage: 'vi' })).uiLanguage).toBe('vi');
    const raw = settings() as unknown as Record<string, unknown>;
    expect(AppSettingsSchema.parse({ ...raw, uiLanguage: null }).uiLanguage).toBeUndefined();
    // A locale a future client added must not invalidate the whole record.
    expect(AppSettingsSchema.parse({ ...raw, uiLanguage: 'ja' }).uiLanguage).toBeUndefined();
    expect(AppSettingsSchema.safeParse(raw).success).toBe(true);
  });

  it('round-trips through backup export and import, and an old backup stays untouched', async () => {
    const payload = await buildBackupPayload({
      settings: settings({ uiLanguage: 'en' }),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      exportedAt: 1_700_000_300_000,
    });
    expect(parseAndValidateBackup(JSON.stringify(payload)).settings.uiLanguage).toBe('en');

    const legacy = await buildBackupPayload({
      settings: settings(),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      exportedAt: 1_700_000_300_000,
    });
    expect(parseAndValidateBackup(JSON.stringify(legacy)).settings).not.toHaveProperty(
      'uiLanguage',
    );
  });

  it('travels with the settings sync envelope (whole-record LWW, like the theme)', () => {
    const pushed = stripLocalSyncFieldsFromSettings(settings({ uiLanguage: 'en' }));
    expect(pushed.uiLanguage).toBe('en');
    const parsed = parseSyncPayload({
      entityType: 'settings',
      entityId: 'default',
      payloadJson: JSON.stringify(pushed),
      updatedAt: 1_700_000_400_000,
    }) as AppSettings;
    expect(parsed.uiLanguage).toBe('en');
    expect(mergeLocalSyncFields(parsed, settings()).uiLanguage).toBe('en');
  });
});
