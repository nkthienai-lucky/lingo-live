import 'fake-indexeddb/auto';
import { describe, it, expect, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  CORE_STORE_NAMES,
  DB_NAME,
  DB_VERSION,
  IndexedDbAdapter,
} from '../../../src/adapters/web/IndexedDbAdapter';
import { LingoAppError } from '../../../src/core/errors/AppError';
import type {
  AppSettings,
  CustomScenarioRecord,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
  SyncEntityEnvelope,
  TurnAudioBlob,
} from '../../../src/core/storage/types';

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    id: 'default',
    liveModelId: '',
    evaluatorModelId: '',
    translateModelId: '',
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
    syncCursor: null,
    lastSyncedAt: null,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeSession(
  id: string,
  createdAt: number,
  overrides: Partial<SessionRecord> = {},
): SessionRecord {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'mock-live-model',
    scenarioId: 'sc-1',
    topicTitle: `Session ${id}`,
    activeSpeakingSec: 12,
    totalWordCount: 30,
    speedMetric: 125,
    speedUnit: 'wpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [
      {
        id: `${id}_t1`,
        speaker: 'user',
        text: 'Hello there',
        durationSec: 2,
        hasAudioClip: true,
        timestampMs: createdAt + 100,
      },
    ],
    ...overrides,
  };
}

function makeAudioBlob(
  id: string,
  sessionId: string,
  createdAt: number,
  sizeBytes = 1024,
): TurnAudioBlob {
  return {
    id,
    sessionId,
    turnId: `${id}_turn`,
    mimeType: 'audio/wav',
    sampleRate: 16000,
    sizeBytes,
    durationSec: 1,
    blob: new Blob([new Uint8Array(Math.min(sizeBytes, 64))], { type: 'audio/wav' }),
    createdAt,
  };
}

function makeMistake(
  id: string,
  updatedAt: number,
  overrides: Partial<MistakeEntry> = {},
): MistakeEntry {
  return {
    id,
    language: 'en',
    category: 'grammar_tense',
    patternSummary: 'Past tense',
    userUtterance: 'I go yesterday',
    correctedUtterance: 'I went yesterday',
    explanationVi: 'Dùng thì quá khứ',
    occurrences: 1,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: updatedAt,
    updatedAt,
    ...overrides,
  };
}

function makePhrase(
  id: string,
  updatedAt: number,
  overrides: Partial<PhrasebookEntry> = {},
): PhrasebookEntry {
  return {
    id,
    language: 'en',
    phrase: 'take a rain check',
    meaningVi: 'hẹn dịp khác',
    targetBand: 'B2',
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  };
}

function makeCustomScenario(
  id: string,
  updatedAt: number,
  overrides: Partial<CustomScenarioRecord> = {},
): CustomScenarioRecord {
  return {
    id,
    createdAt: updatedAt,
    updatedAt,
    pack: {
      id,
      language: 'en',
      track: 'byo',
      minBand: 'B1',
      maxBand: 'B2',
      titleVi: 'Custom Scenario',
      aiPersona: 'Coach',
      openingPrompt: 'Hi!',
      objectiveChecklist: ['Speak clearly'],
      warmupPhrases: [],
      templates: [],
      staticHints: [],
    },
    ...overrides,
  };
}

function openRawDb(
  factory: IDBFactory,
  name: string,
  version: number,
  onUpgrade: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, version);
    req.onupgradeneeded = () => onUpgrade(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

describe('IndexedDbAdapter', () => {
  it('exports expected DB constants and creates all 8 object stores and required indexes', async () => {
    expect(DB_NAME).toBe('lingo_live_db');
    expect(DB_VERSION).toBe(1);
    expect(CORE_STORE_NAMES).toEqual([
      'apiKeys',
      'settings',
      'sessions',
      'audioBlobs',
      'mistakes',
      'phrasebook',
      'customScenarios',
      'vaultMeta',
    ]);

    const idbFactory = new IDBFactory();
    const adapter = new IndexedDbAdapter({ idbFactory });
    const result = await adapter.open();
    expect(result).toEqual({ mode: 'normal' });
    adapter.close();

    const rawDb = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = idbFactory.open(DB_NAME);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    try {
      expect(Array.from(rawDb.objectStoreNames).sort()).toEqual([...CORE_STORE_NAMES].sort());
      const tx = rawDb.transaction([...CORE_STORE_NAMES], 'readonly');

      expect(Array.from(tx.objectStore('apiKeys').indexNames).sort()).toEqual([
        'isActive',
        'updatedAt',
      ]);
      expect(Array.from(tx.objectStore('settings').indexNames)).toEqual([]);
      expect(Array.from(tx.objectStore('sessions').indexNames).sort()).toEqual([
        'createdAt',
        'language_createdAt',
        'updatedAt',
      ]);
      expect(tx.objectStore('sessions').index('language_createdAt').keyPath).toEqual([
        'language',
        'createdAt',
      ]);
      expect(Array.from(tx.objectStore('audioBlobs').indexNames).sort()).toEqual([
        'createdAt',
        'sessionId',
      ]);
      expect(Array.from(tx.objectStore('mistakes').indexNames).sort()).toEqual([
        'language_status',
        'lastSeenAt',
        'updatedAt',
      ]);
      expect(tx.objectStore('mistakes').index('language_status').keyPath).toEqual([
        'language',
        'status',
      ]);
      expect(Array.from(tx.objectStore('phrasebook').indexNames).sort()).toEqual([
        'createdAt',
        'language',
        'updatedAt',
      ]);
      expect(Array.from(tx.objectStore('customScenarios').indexNames).sort()).toEqual([
        'createdAt',
        'updatedAt',
      ]);
      expect(Array.from(tx.objectStore('vaultMeta').indexNames)).toEqual([]);
    } finally {
      rawDb.close();
    }
  });

  it('returns default AppSettings when empty and persists updates via saveSettings', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    const initial = await adapter.getSettings();
    expect(initial.id).toBe('default');
    expect(initial.audioQuotaMb).toBe(50);
    expect(initial.maxAudioSessions).toBe(15);

    const updated = makeSettings({
      preferredLanguage: 'ja',
      preferredBand: 'N3',
      liveModelId: 'discovered-live-model',
      updatedAt: 1_700_000_010_000,
    });
    await adapter.saveSettings(updated);

    const readBack = await adapter.getSettings();
    expect(readBack).toEqual(updated);
    adapter.close();
  });

  it('evicts oldest session audioBlobs across 16 sessions while keeping all 16 sessions and mistakes intact (TC-33)', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();
    await adapter.saveSettings(makeSettings({ audioQuotaMb: 50, maxAudioSessions: 15 }));
    await adapter.upsertMistakes([makeMistake('m-keep', 1000)]);

    let lastEviction = { evictedCount: 0, freedBytes: 0 };
    for (let i = 1; i <= 16; i += 1) {
      const ts = i * 1000;
      lastEviction = await adapter.saveSessionWithAudio(makeSession(`s${i}`, ts), [
        makeAudioBlob(`s${i}_b1`, `s${i}`, ts, 2048),
      ]);
    }

    expect(lastEviction).toEqual({ evictedCount: 1, freedBytes: 2048 });
    expect(await adapter.getAudioBlob('s1_b1')).toBeNull();
    expect(await adapter.getAudioBlob('s2_b1')).not.toBeNull();
    expect(await adapter.getAudioBlob('s16_b1')).not.toBeNull();

    const sessions = await adapter.listSessions();
    expect(sessions).toHaveLength(16);
    expect(sessions[0].id).toBe('s16');
    expect(sessions[15].id).toBe('s1');
    expect(await adapter.listMistakes()).toHaveLength(1);
    adapter.close();
  });

  it('evicts oldest audioBlobs when total size exceeds 50MB quota while keeping newest session intact (TC-33)', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();
    const MB = 1024 * 1024;

    for (let i = 1; i <= 3; i += 1) {
      const ts = i * 1000;
      const res = await adapter.saveSessionWithAudio(makeSession(`s${i}`, ts), [
        makeAudioBlob(`s${i}_b1`, `s${i}`, ts, 13 * MB),
      ]);
      expect(res.evictedCount).toBe(0);
    }

    const fourth = await adapter.saveSessionWithAudio(makeSession('s4', 4000), [
      makeAudioBlob('s4_b1', 's4', 4000, 13 * MB),
    ]);
    expect(fourth).toEqual({ evictedCount: 1, freedBytes: 13 * MB });
    expect(await adapter.getAudioBlob('s1_b1')).toBeNull();
    expect(await adapter.getAudioBlob('s4_b1')).not.toBeNull();
    expect(await adapter.listSessions()).toHaveLength(4);
    expect(await adapter.listSessions(2)).toHaveLength(2);
    adapter.close();
  });

  it('opens in versionless_fallback mode on VersionError when all 8 core stores exist (TC-40, LL-DB-601)', async () => {
    const idbFactory = new IDBFactory();
    const higherDb = await openRawDb(idbFactory, DB_NAME, 99, (db) => {
      for (const storeName of CORE_STORE_NAMES) {
        db.createObjectStore(storeName, { keyPath: 'id' });
      }
    });
    const tx = higherDb.transaction('sessions', 'readwrite');
    tx.objectStore('sessions').put(makeSession('future-session', 5000));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    higherDb.close();

    const adapter = new IndexedDbAdapter({ idbFactory });
    const openResult = await adapter.open();
    expect(openResult).toEqual({ mode: 'versionless_fallback' });

    const sessions = await adapter.listSessions();
    expect(sessions.map((s) => s.id)).toEqual(['future-session']);
    adapter.close();
  });

  it('rejects with LL-DB-607 when higher-version DB is missing a core store', async () => {
    const idbFactory = new IDBFactory();
    const brokenDb = await openRawDb(idbFactory, DB_NAME, 99, (db) => {
      for (const storeName of CORE_STORE_NAMES) {
        if (storeName !== 'vaultMeta') {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    });
    brokenDb.close();

    const adapter = new IndexedDbAdapter({ idbFactory });
    await expect(adapter.open()).rejects.toMatchObject({
      code: 'LL-DB-607',
    });
  });

  it('triggers onUpgradeSnapshot with existing records before upgrading to a newer DB version', async () => {
    const idbFactory = new IDBFactory();
    const v1Adapter = new IndexedDbAdapter({ idbFactory, targetVersion: 1 });
    await v1Adapter.open();
    await v1Adapter.saveSettings(makeSettings({ preferredLanguage: 'ko', updatedAt: 1000 }));
    await v1Adapter.saveSessionWithAudio(makeSession('s-v1', 2000), []);
    v1Adapter.close();

    const onUpgradeSnapshot = vi.fn();
    const v2Adapter = new IndexedDbAdapter({
      idbFactory,
      targetVersion: 2,
      onUpgradeSnapshot,
    });
    const res = await v2Adapter.open();
    expect(res).toEqual({ mode: 'normal' });
    expect(onUpgradeSnapshot).toHaveBeenCalledTimes(1);
    const snapshot = onUpgradeSnapshot.mock.calls[0][0];
    expect(snapshot.fromVersion).toBe(1);
    expect(snapshot.toVersion).toBe(2);
    expect(snapshot.settings?.preferredLanguage).toBe('ko');
    expect(snapshot.sessions).toHaveLength(1);
    expect(snapshot.sessions[0].id).toBe('s-v1');
    v2Adapter.close();
  });

  it('maps IndexedDB blocked event to LL-DB-602 and closes gracefully on versionchange', async () => {
    const fakeRequest = {
      result: null,
      error: null,
      transaction: null,
      listeners: new Map<string, Array<(event: unknown) => void>>(),
      addEventListener(type: string, cb: (event: unknown) => void) {
        const list = this.listeners.get(type) ?? [];
        list.push(cb);
        this.listeners.set(type, list);
      },
      removeEventListener() {},
    };
    const fakeFactory = {
      open: vi.fn().mockImplementation(() => {
        queueMicrotask(() => {
          for (const cb of fakeRequest.listeners.get('blocked') ?? []) {
            cb({ oldVersion: 1, newVersion: 2 });
          }
        });
        return fakeRequest;
      }),
    } as unknown as IDBFactory;

    const onBlocked = vi.fn();
    const blockedAdapter = new IndexedDbAdapter({ idbFactory: fakeFactory, onBlocked });
    await expect(blockedAdapter.open()).rejects.toMatchObject({ code: 'LL-DB-602' });
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(onBlocked.mock.calls[0][0]).toBeInstanceOf(LingoAppError);
    expect(onBlocked.mock.calls[0][0].code).toBe('LL-DB-602');

    // Verify onversionchange closes DB and triggers callback
    const idbFactory = new IDBFactory();
    const onVersionChange = vi.fn();
    const adapter = new IndexedDbAdapter({ idbFactory, onVersionChange });
    await adapter.open();

    // Opening a higher version from another handle fires versionchange on the open connection
    const upgradeReq = idbFactory.open(DB_NAME, 2);
    await new Promise<void>((resolve, reject) => {
      upgradeReq.onsuccess = () => {
        upgradeReq.result.close();
        resolve();
      };
      upgradeReq.onerror = () => reject(upgradeReq.error);
    });
    expect(onVersionChange).toHaveBeenCalledTimes(1);
  });

  it('filters soft-deleted rows in list* queries while preserving tombstones in getChangesSince and excluding local-only stores', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    await adapter.saveSettings(makeSettings({ updatedAt: 2000 }));
    await adapter.saveSessionWithAudio(makeSession('s-live', 2100), [
      makeAudioBlob('b1', 's-live', 2100, 512),
    ]);
    await adapter.saveSessionWithAudio(
      makeSession('s-del', 1500, { updatedAt: 2200, deletedAt: 2200 }),
      [],
    );
    await adapter.upsertMistakes([
      makeMistake('m-live', 2300, { language: 'en' }),
      makeMistake('m-ja', 2350, { language: 'ja' }),
      makeMistake('m-del', 2400, { deletedAt: 2400 }),
    ]);
    await adapter.savePhrase(makePhrase('p-live', 2500, { language: 'en' }));
    await adapter.savePhrase(makePhrase('p-del', 2600, { deletedAt: 2600 }));
    await adapter.saveCustomScenario(makeCustomScenario('cs-live', 2700));
    await adapter.saveCustomScenario(makeCustomScenario('cs-del', 2800, { deletedAt: 2800 }));

    // Put local-only secrets/keys to ensure they never leak into getChangesSince
    await adapter.putApiKeyRecord({
      id: 'k1',
      label: 'Key 1',
      apiKey: 'wrapped-cipher',
      isActive: true,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 2900,
    });
    await adapter.putVaultMeta({
      id: 'syncToken',
      envelopeJson: 'wrapped-token',
      updatedAt: 2950,
    });

    expect((await adapter.listSessions()).map((s) => s.id)).toEqual(['s-live']);
    expect((await adapter.listMistakes()).map((m) => m.id).sort()).toEqual(['m-ja', 'm-live']);
    expect((await adapter.listMistakes('en')).map((m) => m.id)).toEqual(['m-live']);
    expect((await adapter.listPhrasebook('en')).map((p) => p.id)).toEqual(['p-live']);
    expect((await adapter.listCustomScenarios()).map((c) => c.id)).toEqual(['cs-live']);

    const changes = await adapter.getChangesSince(1999);
    const entityKeys = changes.map((c) => `${c.entityType}:${c.entityId}`).sort();
    expect(entityKeys).toEqual([
      'customScenarios:cs-del',
      'customScenarios:cs-live',
      'mistakes:m-del',
      'mistakes:m-ja',
      'mistakes:m-live',
      'phrasebook:p-del',
      'phrasebook:p-live',
      'sessions:s-del',
      'sessions:s-live',
      'settings:default',
    ]);
    expect(changes.find((c) => c.entityId === 's-del')?.deletedAt).toBe(2200);
    expect(changes.some((c) => (c.entityType as string) === 'audioBlobs')).toBe(false);
    expect(changes.some((c) => (c.entityType as string) === 'apiKeys')).toBe(false);
    expect(changes.some((c) => (c.entityType as string) === 'vaultMeta')).toBe(false);
    expect(await adapter.getChangesSince(2800)).toEqual([]);
    adapter.close();
  });

  it('performs LWW merge in applySyncBatch (preferring deletions on tie and ignoring non-DB envelopes)', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    await adapter.saveSettings(makeSettings({ preferredBand: 'B1', updatedAt: 5000 }));
    await adapter.saveSessionWithAudio(
      makeSession('s-tie', 1000, { updatedAt: 5000, topicTitle: 'Local Active' }),
      [],
    );
    await adapter.saveSessionWithAudio(
      makeSession('s-local-newer', 1000, { updatedAt: 8000, topicTitle: 'Local Newer' }),
      [],
    );
    await adapter.upsertMistakes([makeMistake('m-old', 3000)]);

    const remoteDeletedTie = makeSession('s-tie', 1000, {
      updatedAt: 5000,
      deletedAt: 5000,
      topicTitle: 'Remote Deleted',
    });
    const remoteStaleSession = makeSession('s-local-newer', 1000, {
      updatedAt: 7000,
      topicTitle: 'Remote Stale',
    });
    const remoteNewerMistake = makeMistake('m-old', 6000, { status: 'resolved', resolvedCount: 1 });
    const remoteNewPhrase = makePhrase('p-new', 4000);
    const remoteNewScenario = makeCustomScenario('cs-new', 4500);
    const remoteNewerSettings = makeSettings({ preferredBand: 'C1', updatedAt: 6000 });

    const envelopes: SyncEntityEnvelope[] = [
      {
        entityType: 'settings',
        entityId: 'default',
        payloadJson: JSON.stringify(remoteNewerSettings),
        updatedAt: 6000,
      },
      {
        entityType: 'sessions',
        entityId: 's-tie',
        payloadJson: JSON.stringify(remoteDeletedTie),
        updatedAt: 5000,
        deletedAt: 5000,
      },
      {
        entityType: 'sessions',
        entityId: 's-local-newer',
        payloadJson: JSON.stringify(remoteStaleSession),
        updatedAt: 7000,
      },
      {
        entityType: 'mistakes',
        entityId: 'm-old',
        payloadJson: JSON.stringify(remoteNewerMistake),
        updatedAt: 6000,
      },
      {
        entityType: 'phrasebook',
        entityId: 'p-new',
        payloadJson: JSON.stringify(remoteNewPhrase),
        updatedAt: 4000,
      },
      {
        entityType: 'customScenarios',
        entityId: 'cs-new',
        payloadJson: JSON.stringify(remoteNewScenario),
        updatedAt: 4500,
      },
      {
        entityType: 'encryptedKeyVault',
        entityId: 'vault',
        payloadJson: JSON.stringify({ ignored: true }),
        updatedAt: 9000,
      },
    ];

    const result = await adapter.applySyncBatch(envelopes);
    expect(result.appliedCount).toBe(5);
    expect(result.lwwConflicts).toBe(2);

    expect((await adapter.getSettings()).preferredBand).toBe('C1');
    const activeSessions = await adapter.listSessions();
    expect(activeSessions.map((s) => s.id)).toEqual(['s-local-newer']);
    expect(activeSessions[0].topicTitle).toBe('Local Newer');
    expect((await adapter.listMistakes())[0].status).toBe('resolved');
    expect((await adapter.listPhrasebook()).map((p) => p.id)).toEqual(['p-new']);
    expect((await adapter.listCustomScenarios()).map((c) => c.id)).toEqual(['cs-new']);

    await expect(
      adapter.applySyncBatch([
        {
          entityType: 'sessions',
          entityId: 'bad',
          payloadJson: '{not-json',
          updatedAt: 9999,
        },
      ]),
    ).rejects.toMatchObject({ code: 'LL-SYNC-805' });

    expect(await adapter.applySyncBatch([])).toEqual({ appliedCount: 0, lwwConflicts: 0 });
    await adapter.upsertMistakes([]);
    expect((await adapter.listPhrasebook()).map((p) => p.id)).toEqual(['p-new']);

    adapter.close();
  });

  it('supports standalone enforceAudioFifo and maps QuotaExceededError to LL-DB-603', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();
    const MB = 1024 * 1024;

    await adapter.saveSessionWithAudio(makeSession('s1', 1000), [
      makeAudioBlob('b1', 's1', 1000, 10 * MB),
    ]);
    await adapter.saveSessionWithAudio(makeSession('s2', 2000), [
      makeAudioBlob('b2', 's2', 2000, 10 * MB),
    ]);

    await adapter.saveSettings(makeSettings({ audioQuotaMb: 12, maxAudioSessions: 15 }));
    const evicted = await adapter.enforceAudioFifo();
    expect(evicted).toEqual({ evictedCount: 1, freedBytes: 10 * MB });
    expect(await adapter.getAudioBlob('b1')).toBeNull();
    expect(await adapter.getAudioBlob('b2')).not.toBeNull();

    // Verify QuotaExceededError maps to LL-DB-603
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError');
    const internalDb = (adapter as unknown as { db: { put: () => Promise<unknown> } }).db;
    vi.spyOn(internalDb, 'put').mockRejectedValueOnce(quotaError);
    await expect(adapter.saveSettings(makeSettings())).rejects.toMatchObject({
      code: 'LL-DB-603',
    });

    adapter.close();
  });

  it('updates updatedAt on modified records in setActiveApiKeyRecord and returns false for unknown id', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    const initialTs = 1_700_000_000_000;
    await adapter.putApiKeyRecord({
      id: 'k1',
      label: 'Key 1',
      apiKey: 'cipher-1',
      isActive: true,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: initialTs,
    });
    await adapter.putApiKeyRecord({
      id: 'k2',
      label: 'Key 2',
      apiKey: 'cipher-2',
      isActive: false,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: initialTs,
    });

    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_123_456);
    try {
      expect(await adapter.setActiveApiKeyRecord('non-existent')).toBe(false);

      const switched = await adapter.setActiveApiKeyRecord('k2');
      expect(switched).toBe(true);

      const records = await adapter.listRawApiKeyRecords();
      const rec1 = records.find((r) => r.id === 'k1');
      const rec2 = records.find((r) => r.id === 'k2');

      expect(rec1?.isActive).toBe(false);
      expect(rec1?.updatedAt).toBe(1_700_000_123_456);
      expect(rec2?.isActive).toBe(true);
      expect(rec2?.updatedAt).toBe(1_700_000_123_456);

      // Re-activating an already active key keeps records untouched or does not regress updatedAt
      vi.spyOn(Date, 'now').mockReturnValue(1_700_000_200_000);
      await adapter.setActiveApiKeyRecord('k2');
      const recordsAfterNoop = await adapter.listRawApiKeyRecords();
      expect(recordsAfterNoop.find((r) => r.id === 'k2')?.updatedAt).toBeGreaterThanOrEqual(
        1_700_000_123_456,
      );
    } finally {
      vi.restoreAllMocks();
      adapter.close();
    }
  });

  it('imports backup snapshot atomically across all 5 stores and rolls back entire transaction on failure', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    // Seed initial state
    await adapter.saveSettings(makeSettings({ preferredBand: 'A2', updatedAt: 100 }));
    await adapter.saveSessionWithAudio(makeSession('s-initial', 100), []);
    await adapter.upsertMistakes([makeMistake('m-initial', 100)]);

    // Valid atomic import
    await adapter.importBackupSnapshot({
      settings: makeSettings({ preferredBand: 'C1', updatedAt: 200 }),
      sessions: [makeSession('s-imported', 200)],
      mistakes: [makeMistake('m-imported', 200)],
      phrasebook: [makePhrase('p-imported', 200)],
      customScenarios: [makeCustomScenario('cs-imported', 200)],
    });

    expect((await adapter.getSettings()).preferredBand).toBe('C1');
    expect((await adapter.listSessions()).map((s) => s.id)).toEqual(['s-imported', 's-initial']);
    expect((await adapter.listMistakes()).map((m) => m.id)).toEqual(['m-imported', 'm-initial']);
    expect((await adapter.listPhrasebook()).map((p) => p.id)).toEqual(['p-imported']);
    expect((await adapter.listCustomScenarios()).map((c) => c.id)).toEqual(['cs-imported']);

    // Invalid schema inside snapshot -> rejects LL-DB-605 without modifying DB
    await expect(
      adapter.importBackupSnapshot({
        settings: makeSettings({ preferredBand: 'B2', updatedAt: 300 }),
        sessions: [makeSession('s-bad', 300)],
        mistakes: [],
        phrasebook: [{ id: '' } as PhrasebookEntry],
        customScenarios: [],
      }),
    ).rejects.toMatchObject({ code: 'LL-DB-605' });
    expect((await adapter.getSettings()).preferredBand).toBe('C1');
    expect((await adapter.listSessions()).map((s) => s.id)).toEqual(['s-imported', 's-initial']);

    // Simulate QuotaExceededError mid-transaction on customScenarios after settings/sessions/mistakes/phrasebook puts
    const internalDb = (
      adapter as unknown as {
        db: { transaction: (...args: unknown[]) => unknown };
      }
    ).db;
    const origTx = internalDb.transaction.bind(internalDb);
    vi.spyOn(internalDb, 'transaction').mockImplementationOnce((...args: unknown[]) => {
      const tx = origTx(...args) as IDBTransaction & {
        done: Promise<void>;
        objectStore: (name: string) => { put: (...pArgs: unknown[]) => Promise<unknown> };
      };
      const origObjectStore = tx.objectStore.bind(tx);
      return {
        get done() {
          return tx.done;
        },
        abort: () => tx.abort(),
        objectStore: (name: string) => {
          const store = origObjectStore(name);
          if (name === 'customScenarios') {
            return {
              ...store,
              put: vi.fn(() =>
                Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError')),
              ),
            };
          }
          return store;
        },
      };
    });

    await expect(
      adapter.importBackupSnapshot({
        settings: makeSettings({ preferredBand: 'B2', updatedAt: 400 }),
        sessions: [makeSession('s-rolled-back', 400)],
        mistakes: [makeMistake('m-rolled-back', 400)],
        phrasebook: [makePhrase('p-rolled-back', 400)],
        customScenarios: [makeCustomScenario('cs-rolled-back', 400)],
      }),
    ).rejects.toMatchObject({ code: 'LL-DB-603' });

    // Entire multi-store transaction must be rolled back
    expect((await adapter.getSettings()).preferredBand).toBe('C1');
    expect((await adapter.listSessions()).map((s) => s.id)).toEqual(['s-imported', 's-initial']);
    expect((await adapter.listMistakes()).map((m) => m.id)).toEqual(['m-imported', 'm-initial']);
    expect((await adapter.listPhrasebook()).map((p) => p.id)).toEqual(['p-imported']);
    expect((await adapter.listCustomScenarios()).map((c) => c.id)).toEqual(['cs-imported']);

    adapter.close();
  });

  it('strips device-local sync fields from settings sync envelope, preserves them in applySyncBatch/importBackupSnapshot, and avoids false deletedAt:null conflicts', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    await adapter.saveSettings(
      makeSettings({
        preferredBand: 'B1',
        syncEnabled: true,
        syncEndpointUrl: 'https://local-device.example/api/sync',
        syncCursor: '999:settings:default',
        lastSyncedAt: 9999,
        updatedAt: 2000,
      }),
    );

    const changes = await adapter.getChangesSince(1000);
    const settingsEnv = changes.find((c) => c.entityType === 'settings');
    expect(settingsEnv).toBeDefined();
    const parsedEnvSettings = JSON.parse(settingsEnv!.payloadJson) as Record<string, unknown>;
    expect(Object.hasOwn(parsedEnvSettings, 'syncEndpointUrl')).toBe(false);
    expect(Object.hasOwn(parsedEnvSettings, 'syncCursor')).toBe(false);
    expect(Object.hasOwn(parsedEnvSettings, 'lastSyncedAt')).toBe(false);
    expect(Object.hasOwn(parsedEnvSettings, 'syncEnabled')).toBe(false);

    // Remote settings trying to overwrite syncEndpointUrl/syncCursor/lastSyncedAt/syncEnabled must keep local values
    await adapter.applySyncBatch([
      {
        entityType: 'settings',
        entityId: 'default',
        payloadJson: JSON.stringify(
          makeSettings({
            preferredBand: 'C2',
            syncEnabled: false,
            syncEndpointUrl: 'https://remote-hijack.example/api/sync',
            syncCursor: 'hijack-cursor',
            lastSyncedAt: 1,
            updatedAt: 3000,
          }),
        ),
        updatedAt: 3000,
      },
    ]);
    const afterSyncSettings = await adapter.getSettings();
    expect(afterSyncSettings.preferredBand).toBe('C2');
    expect(afterSyncSettings.syncEnabled).toBe(true);
    expect(afterSyncSettings.syncEndpointUrl).toBe('https://local-device.example/api/sync');
    expect(afterSyncSettings.syncCursor).toBe('999:settings:default');
    expect(afterSyncSettings.lastSyncedAt).toBe(9999);

    // Equal updatedAt with deletedAt: null vs omitted must NOT count as lwwConflict
    await adapter.savePhrase(makePhrase('p-norm', 4000));
    const normConflictRes = await adapter.applySyncBatch([
      {
        entityType: 'phrasebook',
        entityId: 'p-norm',
        payloadJson: JSON.stringify({ ...makePhrase('p-norm', 4000), deletedAt: null }),
        updatedAt: 4000,
        deletedAt: null,
      },
    ]);
    expect(normConflictRes).toEqual({ appliedCount: 0, lwwConflicts: 0 });

    // Backup import preserves local syncEnabled & syncEndpointUrl and resets syncCursor/lastSyncedAt to null
    await adapter.importBackupSnapshot({
      settings: makeSettings({
        preferredBand: 'A1',
        syncEnabled: false,
        syncEndpointUrl: 'https://old-backup.example/api/sync',
        syncCursor: 'stale-backup-cursor',
        lastSyncedAt: 12345,
        updatedAt: 5000,
      }),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    });
    const afterRestore = await adapter.getSettings();
    expect(afterRestore.preferredBand).toBe('A1');
    expect(afterRestore.syncEnabled).toBe(true);
    expect(afterRestore.syncEndpointUrl).toBe('https://local-device.example/api/sync');
    expect(afterRestore.syncCursor).toBeNull();
    expect(afterRestore.lastSyncedAt).toBeNull();

    adapter.close();
  });

  it('wraps runPreUpgradeProbe and openRawDatabase failures into LL-DB-601', async () => {
    const failingFactory = {
      open: vi.fn().mockImplementation(() => {
        const req = {
          result: null,
          error: new DOMException('Disk IO error', 'UnknownError'),
          transaction: null,
          listeners: new Map<string, Array<(event: unknown) => void>>(),
          addEventListener(type: string, cb: (event: unknown) => void) {
            const list = this.listeners.get(type) ?? [];
            list.push(cb);
            this.listeners.set(type, list);
          },
          removeEventListener() {},
        };
        queueMicrotask(() => {
          for (const cb of req.listeners.get('error') ?? []) {
            cb({});
          }
        });
        return req;
      }),
    } as unknown as IDBFactory;

    const adapter = new IndexedDbAdapter({ idbFactory: failingFactory });
    await expect(adapter.open()).rejects.toMatchObject({ code: 'LL-DB-601' });
  });

  it('auto-promotes the most recently updated remaining API key when deleting the active key', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    await adapter.putApiKeyRecord({
      id: 'k-older',
      label: 'Older Inactive',
      apiKey: 'cipher-older',
      isActive: false,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 1_700_000_001_000,
    });
    await adapter.putApiKeyRecord({
      id: 'k-newer',
      label: 'Newer Inactive',
      apiKey: 'cipher-newer',
      isActive: false,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 1_700_000_005_000,
    });
    await adapter.putApiKeyRecord({
      id: 'k-active',
      label: 'Active Key',
      apiKey: 'cipher-active',
      isActive: true,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 1_700_000_010_000,
    });

    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_099_000);
    try {
      await adapter.deleteApiKeyRecord('k-active');

      const remaining = await adapter.listRawApiKeyRecords();
      expect(remaining).toHaveLength(2);
      const older = remaining.find((r) => r.id === 'k-older');
      const newer = remaining.find((r) => r.id === 'k-newer');
      expect(older?.isActive).toBe(false);
      expect(newer?.isActive).toBe(true);
      expect(newer?.updatedAt).toBe(1_700_000_099_000);

      // Deleting an inactive key leaves the active key untouched
      await adapter.deleteApiKeyRecord('k-older');
      const afterSecondDelete = await adapter.listRawApiKeyRecords();
      expect(afterSecondDelete).toHaveLength(1);
      expect(afterSecondDelete[0]?.id).toBe('k-newer');
      expect(afterSecondDelete[0]?.isActive).toBe(true);

      // Deleting the last key leaves an empty list
      await adapter.deleteApiKeyRecord('k-newer');
      expect(await adapter.listRawApiKeyRecords()).toEqual([]);
    } finally {
      vi.restoreAllMocks();
      adapter.close();
    }
  });

  it('merges studyPathProgress via per-language set-union across devices regardless of LWW timestamp order', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    // Case 1: local has en-sp-01, incoming newer snapshot (updatedAt=2000 > 1000) has en-sp-02 & zh-sp-01
    await adapter.saveSettings(
      makeSettings({
        updatedAt: 1000,
        studyPathProgress: {
          en: { completedLessonIds: ['en-sp-01'], updatedAt: 1000 },
        },
      }),
    );

    const resNewer = await adapter.applySyncBatch([
      {
        entityType: 'settings',
        entityId: 'default',
        updatedAt: 2000,
        payloadJson: JSON.stringify(
          makeSettings({
            updatedAt: 2000,
            studyPathProgress: {
              en: { completedLessonIds: ['en-sp-02'], updatedAt: 1800 },
              zh: { completedLessonIds: ['zh-sp-01'], updatedAt: 1900 },
            },
          }),
        ),
      },
    ]);
    expect(resNewer.appliedCount).toBe(1);
    let current = await adapter.getSettings();
    expect(current.studyPathProgress?.en?.completedLessonIds).toEqual(['en-sp-01', 'en-sp-02']);
    expect(current.studyPathProgress?.zh?.completedLessonIds).toEqual(['zh-sp-01']);

    // Case 2: incoming older snapshot (updatedAt=1500 < 2000) carries offline completion en-sp-03
    const resOlder = await adapter.applySyncBatch([
      {
        entityType: 'settings',
        entityId: 'default',
        updatedAt: 1500,
        payloadJson: JSON.stringify(
          makeSettings({
            updatedAt: 1500,
            studyPathProgress: {
              en: { completedLessonIds: ['en-sp-03'], updatedAt: 2500 },
            },
          }),
        ),
      },
    ]);
    expect(resOlder.appliedCount).toBe(1);
    expect(resOlder.lwwConflicts).toBe(1);
    current = await adapter.getSettings();
    expect(current.studyPathProgress?.en?.completedLessonIds).toEqual([
      'en-sp-01',
      'en-sp-02',
      'en-sp-03',
    ]);
    expect(current.studyPathProgress?.en?.updatedAt).toBe(2500);

    // Case 3: monotonic set-union for M4 completedSituationIds across tie & stale LWW
    await adapter.saveSettings(
      makeSettings({
        updatedAt: 3000,
        completedSituationIds: ['en-a1-001', 'en-a1-002'],
      }),
    );

    const resOlderCompleted = await adapter.applySyncBatch([
      {
        entityType: 'settings',
        entityId: 'default',
        updatedAt: 2500,
        payloadJson: JSON.stringify(
          makeSettings({
            updatedAt: 2500,
            completedSituationIds: ['en-a1-002', 'ja-a1-003'],
          }),
        ),
      },
    ]);
    expect(resOlderCompleted.appliedCount).toBe(1);
    current = await adapter.getSettings();
    expect(current.completedSituationIds).toEqual(['en-a1-001', 'en-a1-002', 'ja-a1-003']);

    adapter.close();
  });

  it('persists audioBlobs as ArrayBuffer (no raw Blob in IDB for WebKit) and preserves legacy Blob reads', async () => {
    const adapter = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await adapter.open();

    const payloadBytes = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 65, 86, 69]);
    const original: TurnAudioBlob = {
      id: 'b-webkit-1',
      sessionId: 's-webkit-1',
      turnId: 'turn-1',
      mimeType: 'audio/wav',
      sampleRate: 16000,
      sizeBytes: payloadBytes.byteLength,
      durationSec: 1.5,
      blob: new Blob([payloadBytes], { type: 'audio/wav' }),
      createdAt: 5000,
    };

    await adapter.saveSessionWithAudio(makeSession('s-webkit-1', 5000), [original]);

    const rawDb = (
      adapter as unknown as {
        db: { get: (store: string, key: string) => Promise<Record<string, unknown> | undefined> };
      }
    ).db;
    const storedRaw = await rawDb.get('audioBlobs', 'b-webkit-1');
    expect(storedRaw).toBeDefined();
    expect(storedRaw?.blob).toBeUndefined();
    expect(Object.prototype.toString.call(storedRaw?.blobBytes)).toBe('[object ArrayBuffer]');
    expect((storedRaw?.blobBytes as ArrayBuffer).byteLength).toBe(payloadBytes.byteLength);

    const readBlobBytes = (blob: Blob) =>
      new Promise<Uint8Array>((resolve, reject) => {
        if (typeof blob.arrayBuffer === 'function') {
          void blob
            .arrayBuffer()
            .then((ab) => resolve(new Uint8Array(ab)))
            .catch(reject);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(blob);
      });

    const readBack = await adapter.getAudioBlob('b-webkit-1');
    expect(readBack).not.toBeNull();
    expect(readBack?.blob).toBeInstanceOf(Blob);
    expect(readBack?.blob.type).toBe('audio/wav');
    const restoredBytes = await readBlobBytes(readBack!.blob);
    expect(Array.from(restoredBytes)).toEqual(Array.from(payloadBytes));

    // Legacy record returned from IDB with raw Blob property continues to load transparently.
    vi.spyOn(rawDb, 'get').mockResolvedValueOnce({
      ...original,
      id: 'b-legacy-1',
    });
    const legacyBack = await adapter.getAudioBlob('b-legacy-1');
    expect(legacyBack?.blob).toBeInstanceOf(Blob);
    expect(Array.from(await readBlobBytes(legacyBack!.blob))).toEqual(Array.from(payloadBytes));

    adapter.close();
  });
});
