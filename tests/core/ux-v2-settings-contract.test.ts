import { describe, expect, it } from 'vitest';
import { buildBackupPayload, parseAndValidateBackup } from '../../src/core/storage/BackupCrypto';
import { AppSettingsSchema } from '../../src/core/storage/schemas';
import {
  UX_V2_SETTINGS_DEFAULTS,
  cloneDefaultSettings,
  mergeLocalSyncFields,
  parseSyncPayload,
  resolveUxSettings,
  stripLocalSyncFieldsFromSettings,
} from '../../src/core/storage/settingsSync';
import type { AppSettings } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';

/** Settings exactly as a pre-UX-v2 build persisted them (none of the new optional fields). */
function legacySettings(): AppSettings {
  return {
    id: 'default',
    liveModelId: 'live-x',
    evaluatorModelId: 'eval-x',
    translateModelId: 'tr-x',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
    micMode: 'hands_free',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 2,
    voiceByLanguage: { en: 'Aoede' },
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: false,
    syncIncludeApiKeys: false,
    updatedAt: 1_700_000_000_000,
  };
}

/** Every UX v2 field set to a non-default value so a dropped field cannot hide behind a default. */
const NON_DEFAULT_UX_FIELDS = {
  singleKeyShortcuts: false,
  transcriptFontScale: 'lg',
  hapticsEnabled: false,
  motionPreference: 'reduce',
  drillTimeExtension: 1.5,
  srAnnouncements: 'full',
  confirmEndSession: false,
  examStrictnessDefault: 'strict',
  correctionLevel: 'thorough',
  celebrationsEnabled: false,
  weeklyGoalMinutes: 150,
  onboarding: {
    completedAt: 1_700_000_100_000,
    skippedAt: 1_700_000_050_000,
    trialDoneAt: 1_700_000_200_000,
  },
} as const satisfies Partial<AppSettings>;

function modernSettings(): AppSettings {
  return { ...legacySettings(), ...NON_DEFAULT_UX_FIELDS };
}

describe('UX v2 settings contract (WP-1.0)', () => {
  it('declares the documented defaults', () => {
    expect(UX_V2_SETTINGS_DEFAULTS).toEqual({
      singleKeyShortcuts: true,
      transcriptFontScale: 'md',
      hapticsEnabled: true,
      motionPreference: 'system',
      drillTimeExtension: 1,
      srAnnouncements: 'short',
      confirmEndSession: true,
      examStrictnessDefault: 'practice',
      correctionLevel: 'light',
      celebrationsEnabled: true,
    });
  });

  it('seeds new installs with the defaults in both the core and the app store', () => {
    expect(cloneDefaultSettings()).toMatchObject(UX_V2_SETTINGS_DEFAULTS);
    resetAppStoreForTesting();
    expect(useAppStore.getState().settings).toMatchObject(UX_V2_SETTINGS_DEFAULTS);
  });

  it('resolveUxSettings fills defaults for legacy records and keeps explicit values', () => {
    expect(resolveUxSettings(legacySettings())).toMatchObject(UX_V2_SETTINGS_DEFAULTS);
    expect(resolveUxSettings(modernSettings())).toMatchObject({
      singleKeyShortcuts: false,
      transcriptFontScale: 'lg',
      drillTimeExtension: 1.5,
      examStrictnessDefault: 'strict',
    });
  });

  it('imports an old backup (no new fields) without error and without inventing values', async () => {
    const payload = await buildBackupPayload({
      settings: legacySettings(),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      exportedAt: 1_700_000_300_000,
    });
    const restored = parseAndValidateBackup(JSON.stringify(payload));
    for (const key of Object.keys(NON_DEFAULT_UX_FIELDS)) {
      expect(restored.settings).not.toHaveProperty(key);
    }
  });

  it('round-trips every new field through backup export -> import', async () => {
    const payload = await buildBackupPayload({
      settings: modernSettings(),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      exportedAt: 1_700_000_300_000,
    });
    const restored = parseAndValidateBackup(JSON.stringify(payload));
    expect(restored.settings).toMatchObject(NON_DEFAULT_UX_FIELDS);
  });

  it('keeps the new fields through the sync envelope parse, push strip and local merge', () => {
    const modern = modernSettings();
    const pushed = stripLocalSyncFieldsFromSettings(modern);
    expect(pushed).toMatchObject(NON_DEFAULT_UX_FIELDS);

    const parsed = parseSyncPayload({
      entityType: 'settings',
      entityId: 'default',
      payloadJson: JSON.stringify(pushed),
      updatedAt: 1_700_000_400_000,
    }) as AppSettings;
    expect(parsed).toMatchObject(NON_DEFAULT_UX_FIELDS);

    const merged = mergeLocalSyncFields(parsed, legacySettings());
    expect(merged).toMatchObject(NON_DEFAULT_UX_FIELDS);
  });

  it('rejects out-of-range values but treats null (D1 JSON) as absent', () => {
    expect(
      AppSettingsSchema.safeParse({ ...legacySettings(), drillTimeExtension: 3 }).success,
    ).toBe(false);
    expect(
      AppSettingsSchema.safeParse({ ...legacySettings(), transcriptFontScale: 'xl' }).success,
    ).toBe(false);
    const parsed = AppSettingsSchema.parse({
      ...legacySettings(),
      singleKeyShortcuts: null,
      onboarding: null,
      weeklyGoalMinutes: null,
    });
    expect(parsed.singleKeyShortcuts).toBeUndefined();
    expect(parsed.onboarding).toBeUndefined();
    expect(parsed.weeklyGoalMinutes).toBeUndefined();
  });
});
