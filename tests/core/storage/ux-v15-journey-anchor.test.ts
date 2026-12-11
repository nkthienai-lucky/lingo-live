import { describe, expect, it } from 'vitest';
import { buildBackupPayload, parseAndValidateBackup } from '../../../src/core/storage/BackupCrypto';
import { AppSettingsSchema, SessionRecordSchema } from '../../../src/core/storage/schemas';
import {
  cloneDefaultSettings,
  mergeJourneyAnchors,
  mergeLocalSyncFields,
  mergeMonotonicSettingsFields,
  parseSyncPayload,
  stripLocalSyncFieldsFromSettings,
} from '../../../src/core/storage/settingsSync';
import type { AppSettings, JourneyAnchor, SessionRecord } from '../../../src/core/storage/types';

type AnchorMap = AppSettings['speakingJourneyByLanguage'];

const self = { cefr: 'B2', anchoredAt: 300, source: 'self' } as const;
const placed = { cefr: 'B1', anchoredAt: 100, source: 'placement' } as const;

function settingsWith(anchors?: AnchorMap, updatedAt = 1_700_000_000_000): AppSettings {
  return {
    ...cloneDefaultSettings(),
    updatedAt,
    ...(anchors !== undefined ? { speakingJourneyByLanguage: anchors } : {}),
  };
}

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 's1',
    createdAt: 100,
    updatedAt: 200,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'm',
    scenarioId: 'en-b1-001',
    topicTitle: 'Topic',
    activeSpeakingSec: 65,
    totalWordCount: 90,
    speedMetric: 100,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
    ...overrides,
  };
}

describe('mergeJourneyAnchors (WP-1.5c)', () => {
  it('implements the brief precedence rules', () => {
    expect(mergeJourneyAnchors({ en: placed }, { en: self })).toEqual({ en: placed });
    expect(mergeJourneyAnchors({ en: placed }, undefined)).toEqual({ en: placed });
    expect(mergeJourneyAnchors({ en: placed }, { zh: self })).toEqual({ en: placed, zh: self });
    expect(
      mergeJourneyAnchors(
        { en: { ...placed, anchoredAt: 100 } },
        { en: { ...placed, cefr: 'B2', anchoredAt: 200 } },
      )?.en?.cefr,
    ).toBe('B2');
    expect(
      mergeJourneyAnchors(
        { en: { cefr: 'B2', anchoredAt: 100, source: 'checkpoint' } },
        { en: { cefr: 'B1', anchoredAt: 900, source: 'checkpoint' } },
      )?.en?.cefr,
    ).toBe('B2');
  });

  it('returns undefined only when neither side has anchors', () => {
    expect(mergeJourneyAnchors(undefined, undefined)).toBeUndefined();
    expect(mergeJourneyAnchors(undefined, { en: placed })).toEqual({ en: placed });
  });

  it('never lets a verified anchor lose to self, whatever the level or time', () => {
    const lowPlacement: JourneyAnchor = { cefr: 'A1', anchoredAt: 1, source: 'placement' };
    const highSelf: JourneyAnchor = { cefr: 'C2', anchoredAt: 999, source: 'self' };
    expect(mergeJourneyAnchors({ en: highSelf }, { en: lowPlacement })).toEqual({
      en: lowPlacement,
    });
    expect(mergeJourneyAnchors({ en: lowPlacement }, { en: highSelf })).toEqual({
      en: lowPlacement,
    });
  });

  it('never demotes a verified level across verified sources', () => {
    const checkpointB1: JourneyAnchor = { cefr: 'B1', anchoredAt: 900, source: 'checkpoint' };
    const placementB2: JourneyAnchor = { cefr: 'B2', anchoredAt: 100, source: 'placement' };
    expect(mergeJourneyAnchors({ en: placementB2 }, { en: checkpointB1 })).toEqual({
      en: placementB2,
    });
    expect(mergeJourneyAnchors({ en: checkpointB1 }, { en: placementB2 })).toEqual({
      en: placementB2,
    });
  });

  it('prefers checkpoint over placement at the same level', () => {
    const checkpointB1: JourneyAnchor = { cefr: 'B1', anchoredAt: 500, source: 'checkpoint' };
    expect(mergeJourneyAnchors({ en: placed }, { en: checkpointB1 })).toEqual({ en: checkpointB1 });
    expect(mergeJourneyAnchors({ en: checkpointB1 }, { en: placed })).toEqual({ en: checkpointB1 });
  });

  it('keeps the earlier anchoredAt for an equal verified anchor so in-stage XP is not lost', () => {
    const later: JourneyAnchor = { ...placed, anchoredAt: 700 };
    expect(mergeJourneyAnchors({ en: placed }, { en: later })).toEqual({ en: placed });
    expect(mergeJourneyAnchors({ en: later }, { en: placed })).toEqual({ en: placed });
  });

  it('lets the newer self anchor win (self follows the band the user edits)', () => {
    const olderSelf: JourneyAnchor = { cefr: 'C1', anchoredAt: 100, source: 'self' };
    const newerSelf: JourneyAnchor = { cefr: 'A2', anchoredAt: 200, source: 'self' };
    expect(mergeJourneyAnchors({ en: olderSelf }, { en: newerSelf })).toEqual({ en: newerSelf });
    expect(mergeJourneyAnchors({ en: newerSelf }, { en: olderSelf })).toEqual({ en: newerSelf });
  });

  it('drops prototype keys and malformed entries from either side', () => {
    const hostile = JSON.parse(
      '{"__proto__":{"cefr":"C2","anchoredAt":1,"source":"checkpoint"},' +
        '"ja":{"cefr":"Z9","anchoredAt":1,"source":"checkpoint"},' +
        '"ko":{"cefr":"B1","anchoredAt":"x","source":"placement"},' +
        '"zh":{"cefr":"A2","anchoredAt":5,"source":"self"}}',
    ) as AnchorMap;
    const merged = mergeJourneyAnchors({ en: placed }, hostile)!;
    expect(Object.keys(merged).sort()).toEqual(['en', 'zh']);
    expect(Object.prototype.hasOwnProperty.call(merged, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).cefr).toBeUndefined();
  });

  it('treats inherited Object.prototype names as ordinary language codes', () => {
    const merged = mergeJourneyAnchors(
      { toString: self },
      { hasOwnProperty: self, toString: placed },
    )!;
    expect(merged.toString).toEqual(placed);
    expect(merged.hasOwnProperty).toEqual(self);
  });

  it('keeps the earlier anchoredAt for two same-level self anchors (both argument orders)', () => {
    const deviceA: JourneyAnchor = { cefr: 'B1', anchoredAt: 100, source: 'self' };
    const deviceB: JourneyAnchor = { cefr: 'B1', anchoredAt: 300, source: 'self' };
    expect(mergeJourneyAnchors({ en: deviceA }, { en: deviceB })).toEqual({ en: deviceA });
    expect(mergeJourneyAnchors({ en: deviceB }, { en: deviceA })).toEqual({ en: deviceA });
  });

  it('rejects anchors with a negative anchoredAt like the schema does', () => {
    const negative = { cefr: 'C2', anchoredAt: -1, source: 'checkpoint' } as JourneyAnchor;
    expect(mergeJourneyAnchors({ en: placed }, { en: negative, zh: negative })).toEqual({
      en: placed,
    });
  });

  it('is commutative and idempotent; associative unless two self anchors share a level', () => {
    // Narrowed property: same-level self anchors keep the EARLIER anchoredAt while different-level
    // self anchors let the NEWER one win, so a chain like self B1@100 / B2@200 / B1@300 is not
    // associative. Every triple without two same-level self anchors is.
    const pool: JourneyAnchor[] = [
      { cefr: 'A1', anchoredAt: 10, source: 'self' },
      { cefr: 'B2', anchoredAt: 20, source: 'self' },
      { cefr: 'B2', anchoredAt: 3, source: 'self' },
      { cefr: 'B2', anchoredAt: 20, source: 'placement' },
      { cefr: 'B2', anchoredAt: 5, source: 'placement' },
      { cefr: 'B2', anchoredAt: 30, source: 'checkpoint' },
      { cefr: 'B1', anchoredAt: 40, source: 'checkpoint' },
      { cefr: 'C1', anchoredAt: 1, source: 'placement' },
    ];
    const m = (a?: JourneyAnchor, b?: JourneyAnchor) =>
      mergeJourneyAnchors(a ? { en: a } : undefined, b ? { en: b } : undefined)?.en;
    const hasSameLevelSelfPair = (...xs: JourneyAnchor[]) => {
      const selves = xs.filter((x) => x.source === 'self');
      return selves.some((x, i) => selves.some((y, j) => i !== j && x !== y && x.cefr === y.cefr));
    };
    for (const a of pool) {
      expect(m(a, a)).toEqual(a);
      for (const b of pool) {
        expect(m(a, b)).toEqual(m(b, a));
        for (const c of pool) {
          if (!hasSameLevelSelfPair(a, b, c)) {
            expect(m(m(a, b), c)).toEqual(m(a, m(b, c)));
          }
        }
      }
    }
  });

  it('does not mutate its inputs', () => {
    const local = { en: { ...placed } };
    const incoming = { en: { ...self }, zh: { ...self } };
    mergeJourneyAnchors(local, incoming);
    expect(local).toEqual({ en: placed });
    expect(incoming).toEqual({ en: self, zh: self });
  });
});

describe('journey anchors in schema, backup and sync (WP-1.5c)', () => {
  it('AppSettingsSchema keeps speakingJourneyByLanguage and rejects __proto__ keys', () => {
    const parsed = AppSettingsSchema.parse(settingsWith({ en: placed, zh: self }));
    expect(parsed.speakingJourneyByLanguage).toEqual({ en: placed, zh: self });

    const hostile = JSON.parse(
      JSON.stringify(settingsWith()).replace(
        /}$/,
        ',"speakingJourneyByLanguage":{"__proto__":{"cefr":"B1","anchoredAt":1,"source":"self"}}}',
      ),
    ) as unknown;
    expect(AppSettingsSchema.safeParse(hostile).success).toBe(false);
  });

  it('AppSettingsSchema rejects malformed anchors and treats null as absent', () => {
    const badSource = {
      ...settingsWith(),
      speakingJourneyByLanguage: { en: { ...placed, source: 'guess' } },
    };
    const badCefr = {
      ...settingsWith(),
      speakingJourneyByLanguage: { en: { ...placed, cefr: 'B1+' } },
    };
    expect(AppSettingsSchema.safeParse(badSource).success).toBe(false);
    expect(AppSettingsSchema.safeParse(badCefr).success).toBe(false);

    const withNull = AppSettingsSchema.parse({
      ...settingsWith(),
      speakingJourneyByLanguage: null,
    });
    expect(withNull.speakingJourneyByLanguage).toBeUndefined();
  });

  it('SessionRecordSchema keeps xpAwarded', () => {
    const xpAwarded = { speaking: 12, completion: 4, mistakes: 25, rulesVersion: 1 };
    expect(SessionRecordSchema.parse(session({ xpAwarded })).xpAwarded).toEqual(xpAwarded);
    expect(SessionRecordSchema.parse(session()).xpAwarded).toBeUndefined();
    expect(
      SessionRecordSchema.safeParse(session({ xpAwarded: { ...xpAwarded, speaking: -1 } })).success,
    ).toBe(false);
  });

  it('sanitizeSettingsForBackup round-trips anchors through export/import', async () => {
    const xpAwarded = { speaking: 12, completion: 4, mistakes: 0, rulesVersion: 1 };
    const payload = await buildBackupPayload({
      settings: settingsWith({ en: placed, zh: self }),
      sessions: [session({ xpAwarded })],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      exportedAt: 1_700_000_300_000,
    });
    const restored = parseAndValidateBackup(JSON.stringify(payload));
    expect(restored.settings.speakingJourneyByLanguage).toEqual({ en: placed, zh: self });
    expect(restored.sessions[0]!.xpAwarded).toEqual(xpAwarded);
  });

  it('backup export copies anchors without sharing references and skips prototype keys', async () => {
    const anchors = { en: { ...placed } };
    Object.defineProperty(anchors, '__proto__', {
      value: { cefr: 'C2', anchoredAt: 1, source: 'checkpoint' },
      enumerable: true,
    });
    const payload = await buildBackupPayload({
      settings: settingsWith(anchors as AnchorMap),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    });
    const exported = payload.settings.speakingJourneyByLanguage!;
    expect(Object.keys(exported)).toEqual(['en']);
    expect(exported.en).not.toBe(anchors.en);
    expect(() => parseAndValidateBackup(JSON.stringify(payload))).not.toThrow();
  });

  it('old backups/settings without the field import without inventing anchors', async () => {
    const payload = await buildBackupPayload({
      settings: settingsWith(),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    });
    const restored = parseAndValidateBackup(JSON.stringify(payload));
    expect(restored.settings).not.toHaveProperty('speakingJourneyByLanguage');
  });

  it('keeps anchors through the sync envelope parse and push strip', () => {
    const pushed = stripLocalSyncFieldsFromSettings(settingsWith({ en: placed }));
    const parsed = parseSyncPayload({
      entityType: 'settings',
      entityId: 'default',
      payloadJson: JSON.stringify(pushed),
      updatedAt: 1_700_000_400_000,
    }) as AppSettings;
    expect(parsed.speakingJourneyByLanguage).toEqual({ en: placed });
  });

  it('mergeMonotonicSettingsFields unions anchors and returns non-null when only anchors changed', () => {
    const existing = settingsWith({ en: placed });
    const incoming = settingsWith({ en: self, zh: self });
    const merged = mergeMonotonicSettingsFields(existing, incoming);
    expect(merged).not.toBeNull();
    expect(merged!.speakingJourneyByLanguage).toEqual({ en: placed, zh: self });

    expect(mergeMonotonicSettingsFields(existing, settingsWith({ en: self }))).toBeNull();
    expect(mergeMonotonicSettingsFields(existing, settingsWith())).toBeNull();
  });

  it('mergeMonotonicSettingsFields adopts incoming anchors when local has none', () => {
    const merged = mergeMonotonicSettingsFields(settingsWith(), settingsWith({ ko: placed }));
    expect(merged?.speakingJourneyByLanguage).toEqual({ ko: placed });
  });

  it('mergeLocalSyncFields (newer remote / backup restore) never erases or demotes local anchors', () => {
    const local = settingsWith({ en: placed, ja: self });

    // Old client (Zod strips unknown fields): incoming has no anchors at all.
    const fromOldClient = mergeLocalSyncFields(settingsWith(undefined, 2e12), local);
    expect(fromOldClient.speakingJourneyByLanguage).toEqual({ en: placed, ja: self });

    // Newer client with a self anchor must not override the local placement.
    const fromNewClient = mergeLocalSyncFields(settingsWith({ en: self }, 2e12), local, true);
    expect(fromNewClient.speakingJourneyByLanguage).toEqual({ en: placed, ja: self });
  });
});
