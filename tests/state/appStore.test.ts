import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbAdapter } from '../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../src/adapters/web/WebCryptoKeyVault';
import type { AudioEngineAdapter } from '../../src/core/audio/AudioEngineAdapter';
import { createAppError, LingoAppError } from '../../src/core/errors/AppError';
import type { DiscoveredModels, GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PackLoader } from '../../src/core/packs/PackLoader';
import type { CloudSyncAdapter, PlatformAdapters } from '../../src/core/storage/ports';
import type {
  ExamPack,
  MistakeEntry,
  PackManifest,
  ScenarioPack,
  SessionRecord,
  TrackId,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';

function makeManifest(): PackManifest {
  return {
    version: 1,
    scenarios: [
      {
        id: 'en-everyday',
        language: 'en',
        track: 'everyday',
        path: '/packs/scenarios/en-everyday.json',
        count: 2,
      },
      {
        id: 'zh-workplace',
        language: 'zh',
        track: 'workplace',
        path: '/packs/scenarios/zh-workplace.json',
        count: 1,
      },
    ],
    exams: [
      {
        id: 'toeic-speaking-01',
        examType: 'toeic_speaking',
        language: 'en',
        titleVi: 'TOEIC Speaking 01',
        path: '/packs/exams/toeic-speaking-01.json',
      },
    ],
  };
}

function makeScenario(id: string, language: string, track: ScenarioPack['track']): ScenarioPack {
  return {
    id,
    language,
    track,
    minBand: language === 'zh' ? 'HSK 3' : 'A2',
    maxBand: language === 'zh' ? 'HSK 5' : 'B2',
    titleVi: `Scenario ${id}`,
    aiPersona: 'Friendly tutor',
    openingPrompt: 'Hello!',
    objectiveChecklist: ['Objective 1', 'Objective 2'],
    warmupPhrases: [
      {
        phrase: 'warm phrase',
        phonetics: '/wɔːrm/',
        meaningVi: 'cụm mở đầu',
        example: 'This is a warm phrase.',
      },
    ],
    templates: [{ pattern: 'I think...', hintVi: 'Nêu ý kiến' }],
    staticHints: ['Speak slowly'],
  };
}

function makeExam(): ExamPack {
  return {
    id: 'toeic-speaking-01',
    examType: 'toeic_speaking',
    language: 'en',
    titleVi: 'TOEIC Speaking 01',
    questions: [
      {
        qNum: 1,
        partId: 'read_aloud',
        prepSeconds: 45,
        speakSeconds: 45,
        hasScratchpad: true,
        promptText: 'Welcome aboard.',
      },
    ],
  };
}

function makeMockAudio(sampleRate = 48000): AudioEngineAdapter {
  return {
    requestPermission: vi.fn(async () => true),
    initOnUserGesture: vi.fn(async () => undefined),
    startCapture: vi.fn(async () => undefined),
    stopCapture: vi.fn(async () => undefined),
    setMicGate: vi.fn(),
    isMicGateOpen: vi.fn(() => false),
    getSampleRate: vi.fn(() => sampleRate),
    setPlaybackRate: vi.fn(),
    enqueuePlaybackPcm24k: vi.fn(),
    playStaticAudioUrl: vi.fn(async () => undefined),
    playWavBytes: vi.fn(async () => undefined),
    playPcm24kChunks: vi.fn(async () => undefined),
    flushPlayback: vi.fn(),
    isPlaying: vi.fn(() => false),
    onPlaybackDrained: vi.fn(() => () => undefined),
    onInterruption: vi.fn(() => () => undefined),
    onRouteChange: vi.fn(() => () => undefined),
    onError: vi.fn(() => () => undefined),
    dispose: vi.fn(async () => undefined),
  };
}

function makeMockPackLoader(overrides?: Partial<PackLoader>): PackLoader {
  const manifest = makeManifest();
  const enScenarios = [
    makeScenario('en-ev-1', 'en', 'everyday'),
    makeScenario('en-ev-2', 'en', 'everyday'),
  ];
  const zhScenarios = [makeScenario('zh-wp-1', 'zh', 'workplace')];
  const exam = makeExam();

  return {
    loadManifest: vi.fn(async () => manifest),
    loadScenarioPackFile: vi.fn(async (path: string) => {
      if (path.includes('zh-workplace')) {
        return zhScenarios;
      }
      return enScenarios;
    }),
    loadExamPack: vi.fn(async () => exam),
    loadImageAsBase64: vi.fn(async () => ({ mimeType: 'image/webp', dataBase64: 'UklGRg==' })),
    clearCache: vi.fn(),
    ...overrides,
  };
}

function makeDiscoveredModels(overrides?: Partial<DiscoveredModels>): DiscoveredModels {
  return {
    liveModels: ['gemini-3.8-live', 'gemini-3.5-live'],
    evalModels: ['gemini-3.6-flash', 'gemini-2.5-flash'],
    translateModels: ['gemini-3.5-live-translate-preview'],
    recommendedLiveModel: 'gemini-3.8-live',
    recommendedEvalModel: 'gemini-3.6-flash',
    recommendedTranslateModel: 'gemini-3.5-live-translate-preview',
    ...overrides,
  };
}

function makeMockRestClient(discoverFn?: GeminiRestClient['discoverModels']): GeminiRestClient {
  return {
    discoverModels: vi.fn(discoverFn ?? (async () => makeDiscoveredModels())),
    evaluateJson: vi.fn(),
  } as unknown as GeminiRestClient;
}

async function createTestHarness(opts?: {
  cloudSync?: Partial<CloudSyncAdapter>;
  packLoader?: PackLoader;
  restClient?: GeminiRestClient;
  isSecureContext?: boolean;
}) {
  const db = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
  const keyStorage = new WebCryptoKeyVault(db);
  const cloudSync: CloudSyncAdapter = {
    syncDelta: vi.fn(async () => ({ pushed: 1, pulled: 0, lwwConflicts: 0 })),
    testConnection: vi.fn(async () => ({ ok: true, serverTime: 1_700_000_000_000 })),
    getLastStatus: vi.fn(() => ({ lastSyncedAt: null })),
    ...opts?.cloudSync,
  };
  const adapters: PlatformAdapters = {
    target: 'web',
    audio: makeMockAudio(),
    localDb: db,
    keyStorage,
    cloudSync,
  };
  const packLoader = opts?.packLoader ?? makeMockPackLoader();
  const restClient = opts?.restClient ?? makeMockRestClient();

  return { db, keyStorage, cloudSync, adapters, packLoader, restClient };
}

describe('appStore', () => {
  const openDbs: IndexedDbAdapter[] = [];

  afterEach(() => {
    for (const db of openDbs.splice(0)) {
      db.close();
    }
    resetAppStoreForTesting();
    vi.restoreAllMocks();
  });

  it('bootstraps adapters, opens DB, loads state & manifest, and preloads active track scenarios', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness({
      isSecureContext: false,
    });
    openDbs.push(db);

    await db.open();
    await db.savePhrase({
      id: 'p-init',
      language: 'en',
      phrase: 'break the ice',
      meaningVi: 'phá băng không khí',
      targetBand: 'B1',
      createdAt: 1000,
      updatedAt: 1000,
    });

    await useAppStore.getState().bootstrap(adapters, {
      packLoader,
      restClient,
      isSecureContext: false,
      appVersion: '0.1.0-test',
    });

    const state = useAppStore.getState();
    expect(state.bootstrapped).toBe(true);
    expect(state.dbMode).toBe('normal');
    expect(state.isSecureContext).toBe(false);
    expect(state.syncTokenConfigured).toBe(false);
    expect(state.phrasebook).toHaveLength(1);
    expect(state.manifest?.version).toBe(1);
    expect(state.scenariosByKey['en:everyday']).toHaveLength(2);
    expect(state.selectedScenarioId).toBe('en-ev-1');
    expect(state.selectedMode).toBe('roleplay');
  });

  it('clamps invalid track/band combinations in selectSetupAxis and switches mode + lazy-loads packs', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    // Switch to ZH + beginner track + invalid band ('IELTS 7.5') -> keeps beginner and clamps band to 'A0'
    await useAppStore.getState().selectSetupAxis({
      language: 'zh',
      track: 'beginner',
      band: 'IELTS 7.5',
    });

    let state = useAppStore.getState();
    expect(state.settings.preferredLanguage).toBe('zh');
    expect(state.settings.preferredTrack).toBe('beginner');
    expect(state.settings.preferredBand).toBe('A0');

    // Switch to ZH + actually invalid track + invalid band ('IELTS 7.5') -> clamps track to 'everyday' and band to 'HSK 3'
    await useAppStore.getState().selectSetupAxis({
      language: 'zh',
      track: 'invalid_track' as TrackId,
      band: 'IELTS 7.5',
    });

    state = useAppStore.getState();
    expect(state.settings.preferredLanguage).toBe('zh');
    expect(state.settings.preferredTrack).toBe('everyday');
    expect(state.settings.preferredBand).toBe('HSK 3');

    // Switch to workplace -> lazy loads zh-workplace and picks first scenario
    await useAppStore.getState().selectSetupAxis({
      track: 'workplace',
      mode: 'coach',
    });
    state = useAppStore.getState();
    expect(state.selectedMode).toBe('coach');
    expect(state.scenariosByKey['zh:workplace']).toHaveLength(1);
    expect(state.selectedScenarioId).toBe('zh-wp-1');

    // Switch to EN + exam track -> forces mode = 'exam_sim' and lazy-loads exam pack
    await useAppStore.getState().selectSetupAxis({
      language: 'en',
      track: 'exam',
    });
    state = useAppStore.getState();
    expect(state.selectedMode).toBe('exam_sim');
    expect(state.examPacksById['toeic-speaking-01']).toBeDefined();
    expect(packLoader.loadExamPack).toHaveBeenCalledWith('/packs/exams/toeic-speaking-01.json');

    // Switch off exam track back to everyday -> switches mode off 'exam_sim' back to 'roleplay'
    await useAppStore.getState().selectSetupAxis({
      track: 'everyday',
    });
    state = useAppStore.getState();
    expect(state.selectedMode).toBe('roleplay');
    expect(state.selectedScenarioId).toBe('en-ev-1');
  });

  it('validates & saves API keys via discoverModels, preserves active key on 401, supports customLiveModelId and switching (TC-01..04)', async () => {
    const discoverMock = vi
      .fn<GeminiRestClient['discoverModels']>()
      .mockResolvedValueOnce(makeDiscoveredModels())
      .mockRejectedValueOnce(createAppError('LL-AUTH-102', { httpStatus: 401 }))
      .mockResolvedValueOnce(
        makeDiscoveredModels({
          liveModels: ['gemini-3.8-live', 'gemini-custom-live'],
          recommendedLiveModel: 'gemini-custom-live',
        }),
      );

    const restClient = makeMockRestClient(discoverMock);
    const { db, adapters, packLoader } = await createTestHarness({ restClient });
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    // Empty key -> LL-AUTH-101
    await expect(useAppStore.getState().addAndTestApiKey('Empty', '   ')).rejects.toMatchObject({
      code: 'LL-AUTH-101',
    });

    // Valid first key
    const res1 = await useAppStore
      .getState()
      .addAndTestApiKey('Primary', 'AIzaSyTEST_MOCK_KEY_PRIMARY_123456');
    expect(res1.profile.isActive).toBe(true);
    expect(res1.profile.apiKey).not.toBe('AIzaSyTEST_MOCK_KEY_PRIMARY_123456');
    expect(useAppStore.getState().activeKeyId).toBe(res1.profile.id);
    expect(useAppStore.getState().settings.liveModelId).toBe('gemini-3.8-live');
    expect(useAppStore.getState().settings.evaluatorModelId).toBe('gemini-3.6-flash');

    // Invalid second key (401) -> throws LL-AUTH-102 and NEVER overwrites active key
    await expect(
      useAppStore.getState().addAndTestApiKey('Bad', 'AIzaSyTEST_MOCK_KEY_BAD_000000'),
    ).rejects.toMatchObject({ code: 'LL-AUTH-102' });
    expect(useAppStore.getState().apiKeys).toHaveLength(1);
    expect(useAppStore.getState().activeKeyId).toBe(res1.profile.id);
    // UX-NAV-13: the key form shows this error inline; it must not reach the global banner.
    expect(useAppStore.getState().lastAppError).toBeNull();

    // Valid second key with customLiveModelId override
    const res2 = await useAppStore
      .getState()
      .addAndTestApiKey('Backup', 'AIzaSyTEST_MOCK_KEY_BACKUP_654321', 'gemini-custom-live');
    expect(useAppStore.getState().apiKeys).toHaveLength(2);
    expect(useAppStore.getState().activeKeyId).toBe(res2.profile.id);
    expect(useAppStore.getState().settings.liveModelId).toBe('gemini-custom-live');

    // Switch back to first key (TC-04)
    await useAppStore.getState().switchActiveKey(res1.profile.id);
    expect(useAppStore.getState().activeKeyId).toBe(res1.profile.id);

    // Delete second key
    await useAppStore.getState().deleteApiKey(res2.profile.id);
    expect(useAppStore.getState().apiKeys).toHaveLength(1);
    expect(useAppStore.getState().activeKeyId).toBe(res1.profile.id);
  });

  it('auto-promotes remaining key and defaults appVersion to 0.3.0', async () => {
    const restClient = makeMockRestClient();
    const { db, adapters, packLoader } = await createTestHarness({ restClient });
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    expect(useAppStore.getState().appVersion).toMatch(/^0\.3\.0 \(/);

    const first = await useAppStore
      .getState()
      .addAndTestApiKey('First', 'AIzaSyTEST_MOCK_KEY_FIRST_123456');
    const second = await useAppStore
      .getState()
      .addAndTestApiKey('Second', 'AIzaSyTEST_MOCK_KEY_SECOND_654321');
    expect(useAppStore.getState().activeKeyId).toBe(second.profile.id);

    // Delete currently active key -> promotes remaining key automatically
    await useAppStore.getState().deleteApiKey(second.profile.id);
    expect(useAppStore.getState().apiKeys).toHaveLength(1);
    expect(useAppStore.getState().activeKeyId).toBe(first.profile.id);
    expect(useAppStore.getState().apiKeys[0]?.isActive).toBe(true);
    const active = await adapters.keyStorage.getActiveKey();
    expect(active?.profile.id).toBe(first.profile.id);
  });

  it('pins phrases without duplicating normalized entries and tombstones deleted phrases & mistakes (TC-31)', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    const first = await useAppStore.getState().pinPhrase({
      language: 'en',
      phrase: '  Follow Up  ',
      phonetics: '/ˈfɑːloʊ ʌp/',
      meaningVi: 'theo dõi lại',
      contextNote: 'workplace email',
    });
    const duplicate = await useAppStore.getState().pinPhrase({
      language: 'en',
      phrase: 'follow up',
      meaningVi: 'theo dõi lại',
    });

    expect(duplicate.id).toBe(first.id);
    expect(useAppStore.getState().phrasebook).toHaveLength(1);

    await useAppStore.getState().deletePhrase(first.id);
    expect(useAppStore.getState().phrasebook).toHaveLength(0);
    // Stored as tombstone in DB (still returned via getChangesSince)
    const changes = await db.getChangesSince(0);
    const phraseTombstone = changes.find(
      (c) => c.entityType === 'phrasebook' && c.entityId === first.id,
    );
    expect(phraseTombstone?.deletedAt).toBeTypeOf('number');

    const mistake: MistakeEntry = {
      id: 'm-1',
      language: 'en',
      category: 'grammar_tense',
      patternSummary: 'Past tense',
      userUtterance: 'I go yesterday',
      correctedUtterance: 'I went yesterday',
      explanationVi: 'Dùng quá khứ',
      occurrences: 2,
      resolvedCount: 0,
      status: 'open',
      lastSeenAt: 1000,
      updatedAt: 1000,
    };
    const session: SessionRecord = {
      id: 's-1',
      createdAt: 2000,
      updatedAt: 2000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-3.8-live',
      scenarioId: 'en-ev-1',
      topicTitle: 'Coffee',
      activeSpeakingSec: 12,
      totalWordCount: 24,
      speedMetric: 120,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [],
    };
    await db.saveSessionWithAudio(session, []);
    await db.upsertMistakes([mistake]);
    useAppStore.getState().recordCompletedSession(session, [mistake]);

    expect(useAppStore.getState().sessions).toHaveLength(1);
    expect(useAppStore.getState().mistakes).toHaveLength(1);

    await useAppStore.getState().deleteMistake('m-1');
    expect(useAppStore.getState().mistakes).toHaveLength(0);
    const mistakeChanges = await db.getChangesSince(0);
    const mistakeTombstone = mistakeChanges.find(
      (c) => c.entityType === 'mistakes' && c.entityId === 'm-1',
    );
    expect(mistakeTombstone?.deletedAt).toBeTypeOf('number');
  });

  it('exports & imports backups cleanly, omitting raw keys by default and encrypting when requested (TC-34)', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    await useAppStore.getState().addAndTestApiKey('Main', 'AIzaSyTEST_MOCK_KEY_BACKUP_FLOW_12345');
    await useAppStore.getState().pinPhrase({
      language: 'en',
      phrase: 'touch base',
      meaningVi: 'liên hệ nhanh',
    });

    // Default export omits keys
    const noKeyExport = await useAppStore.getState().exportBackup({ includeApiKeys: false });
    expect(noKeyExport.filename).toMatch(/^lingo-live-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(noKeyExport.json).not.toContain('AIzaSyTEST_MOCK_KEY');
    expect(noKeyExport.payload.includeApiKeys).toBe(false);
    expect(noKeyExport.payload.encryptedApiKeys).toBeUndefined();

    // Encrypted export requires passphrase
    await expect(
      useAppStore.getState().exportBackup({ includeApiKeys: true }),
    ).rejects.toMatchObject({ code: 'LL-AUTH-105' });

    const encryptedExport = await useAppStore
      .getState()
      .exportBackup({ includeApiKeys: true, passphrase: 'strong-backup-passphrase' });
    expect(encryptedExport.payload.includeApiKeys).toBe(true);
    expect(encryptedExport.json).not.toContain('AIzaSyTEST_MOCK_KEY');

    // Import into a fresh DB / store
    const fresh = await createTestHarness();
    openDbs.push(fresh.db);
    await fresh.adapters.localDb.open();
    await useAppStore
      .getState()
      .bootstrap(fresh.adapters, { packLoader: fresh.packLoader, restClient: fresh.restClient });

    // Wrong passphrase -> LL-AUTH-105
    await expect(
      useAppStore.getState().importBackup(encryptedExport.json, 'wrong-passphrase'),
    ).rejects.toMatchObject({ code: 'LL-AUTH-105' });

    // Invalid JSON -> LL-DB-605
    await expect(useAppStore.getState().importBackup('{bad')).rejects.toMatchObject({
      code: 'LL-DB-605',
    });

    // Valid passphrase restores keys + phrasebook
    await useAppStore.getState().importBackup(encryptedExport.json, 'strong-backup-passphrase');
    expect(useAppStore.getState().phrasebook).toHaveLength(1);
    expect(useAppStore.getState().apiKeys).toHaveLength(1);
    const active = await fresh.adapters.keyStorage.getActiveKey();
    expect(active?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_BACKUP_FLOW_12345');
  }, 15_000);

  it('exports redacted diagnostics JSON containing metadata and zero leaked secrets (TC-40)', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness({
      isSecureContext: true,
    });
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, {
      packLoader,
      restClient,
      isSecureContext: true,
      appVersion: '0.1.0-rc1',
    });

    const { json, filename } = useAppStore.getState().exportDiagnostics([
      {
        timestamp: 1_700_000_000_000,
        fromState: 'Connecting',
        toState: 'ErrorFallback',
        errorCode: 'LL-AUTH-102',
        detail:
          'Failed wss://generativelanguage.googleapis.com/ws?key=AIzaSyTEST_MOCK_KEY_SECRET_999 Bearer jwt.token.value',
      },
    ]);

    expect(filename).toMatch(/^lingo-live-diag-\d{4}-\d{2}-\d{2}\.json$/);
    expect(json).not.toContain('AIzaSyTEST_MOCK_KEY');
    expect(json).not.toContain('jwt.token.value');

    const parsed = JSON.parse(json) as {
      meta: { appVersion: string; sampleRate: number | null; isSecureContext: boolean };
      events: Array<{ timestamp: number; detail?: string }>;
    };
    expect(parsed.meta.appVersion).toBe('0.1.0-rc1');
    expect(parsed.meta.sampleRate).toBe(48000);
    expect(parsed.meta.isSecureContext).toBe(true);
    expect(parsed.events[0].timestamp).toBe(1_700_000_000_000);
  });

  it('manages Cloud Sync token, tests connection, runs syncDelta and reloads pulled records (TC-41..42)', async () => {
    const syncDelta = vi.fn(async () => {
      // Simulate cloudSync pulling a new phrase into localDb
      await db.savePhrase({
        id: 'pulled-phrase',
        language: 'en',
        phrase: 'circle back',
        meaningVi: 'quay lại trao đổi sau',
        targetBand: 'B2',
        createdAt: 5000,
        updatedAt: 5000,
      });
      return { pushed: 0, pulled: 1, lwwConflicts: 0 };
    });

    const { db, adapters, packLoader, restClient } = await createTestHarness({
      cloudSync: { syncDelta },
    });
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    await expect(useAppStore.getState().saveSyncToken('   ')).rejects.toMatchObject({
      code: 'LL-SYNC-801',
    });

    await useAppStore.getState().saveSyncToken('sync-secret-token-123');
    expect(useAppStore.getState().syncTokenConfigured).toBe(true);

    const conn = await useAppStore.getState().testCloudSync();
    expect(conn.ok).toBe(true);

    const result = await useAppStore.getState().runCloudSync('optional-passphrase');
    expect(result).toEqual({ pushed: 0, pulled: 1, lwwConflicts: 0 });
    expect(useAppStore.getState().syncBusy).toBe(false);
    expect(useAppStore.getState().syncLastResult).toEqual(result);
    expect(useAppStore.getState().phrasebook.some((p) => p.id === 'pulled-phrase')).toBe(true);

    await useAppStore.getState().clearSyncToken();
    expect(useAppStore.getState().syncTokenConfigured).toBe(false);
  });

  it('tracks PWA update readiness (BR-31), UI shell setters, and updateSettings write-through', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    const applySpy = vi.fn(async () => undefined);
    useAppStore.getState().setPwaUpdateReady(applySpy);
    expect(useAppStore.getState().pwaUpdateAvailable).toBe(true);

    await useAppStore.getState().triggerPwaUpdate();
    expect(applySpy).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().pwaUpdateAvailable).toBe(false);

    useAppStore.getState().setActiveScreen('library');
    useAppStore.getState().setTheme('light');
    expect(useAppStore.getState().activeScreen).toBe('library');
    expect(useAppStore.getState().theme).toBe('light');

    await useAppStore.getState().updateSettings({ micMode: 'push_to_talk', slowModeRate: 0.85 });
    const persisted = await db.getSettings();
    expect(persisted.micMode).toBe('push_to_talk');
    expect(persisted.slowModeRate).toBe(0.85);

    useAppStore.setState({ lastAppError: new LingoAppError('LL-NET-201') });
    useAppStore.getState().clearLastError();
    expect(useAppStore.getState().lastAppError).toBeNull();
  });

  it('handles offline manifest bootstrap gracefully, BYO custom scenarios, and sync/PWA error paths', async () => {
    const failingManifestLoader = makeMockPackLoader({
      loadManifest: vi.fn(async () => {
        throw createAppError('LL-CNT-701');
      }),
    });
    const failingCloudSync: Partial<CloudSyncAdapter> = {
      testConnection: vi.fn(async () => {
        throw createAppError('LL-SYNC-801');
      }),
      syncDelta: vi.fn(async () => {
        throw createAppError('LL-SYNC-802');
      }),
    };

    const { db, adapters, restClient } = await createTestHarness({
      packLoader: failingManifestLoader,
      cloudSync: failingCloudSync,
    });
    openDbs.push(db);

    await db.open();
    await db.saveSettings({
      ...useAppStore.getState().settings,
      preferredLanguage: 'en',
      preferredTrack: 'exam',
      preferredBand: 'TOEIC 140+',
      updatedAt: 1000,
    });
    await db.saveCustomScenario({
      id: 'byo-1',
      createdAt: 1000,
      updatedAt: 1000,
      pack: makeScenario('byo-1', 'en', 'byo'),
    });

    await useAppStore.getState().bootstrap(adapters, {
      packLoader: failingManifestLoader,
      restClient,
    });
    expect(useAppStore.getState().bootstrapped).toBe(true);
    expect(useAppStore.getState().selectedMode).toBe('exam_sim');
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-CNT-701');

    // Switch to BYO track once manifest succeeds
    const workingLoader = makeMockPackLoader();
    useAppStore.setState({ packLoader: workingLoader });
    await useAppStore.getState().selectSetupAxis({ track: 'byo' });
    expect(useAppStore.getState().selectedMode).toBe('roleplay');
    expect(useAppStore.getState().selectedScenarioId).toBe('byo-1');

    // Explicit null scenarioId clears selection
    await useAppStore.getState().selectSetupAxis({ scenarioId: null });
    expect(useAppStore.getState().selectedScenarioId).toBeNull();

    // Non-existent deletePhrase / deleteMistake are no-ops
    await useAppStore.getState().deletePhrase('missing');
    await useAppStore.getState().deleteMistake('missing');

    // Sync failures surface canonical LL-SYNC-* errors and clear syncBusy
    await expect(useAppStore.getState().testCloudSync()).rejects.toMatchObject({
      code: 'LL-SYNC-801',
    });
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-SYNC-801');

    await expect(useAppStore.getState().runCloudSync()).rejects.toMatchObject({
      code: 'LL-SYNC-802',
    });
    expect(useAppStore.getState().syncBusy).toBe(false);
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-SYNC-802');

    // triggerPwaUpdate no-op when null, maps failure to LL-CNT-706
    await useAppStore.getState().triggerPwaUpdate();
    useAppStore.getState().setPwaUpdateReady(async () => {
      throw new Error('sw fail');
    });
    await expect(useAppStore.getState().triggerPwaUpdate()).rejects.toMatchObject({
      code: 'LL-CNT-706',
    });
  });

  it('preserves mistakes from other languages when merging updatedMistakes by id in recordCompletedSession', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    const zhMistake: MistakeEntry = {
      id: 'm-zh-1',
      language: 'zh',
      category: 'tone',
      patternSummary: 'Third tone sandhi',
      userUtterance: 'ni3 hao3',
      correctedUtterance: 'ni2 hao3',
      explanationVi: 'Biến điệu thanh 3',
      occurrences: 2,
      resolvedCount: 0,
      status: 'open',
      lastSeenAt: 3000,
      updatedAt: 3000,
    };
    const enOldMistake: MistakeEntry = {
      id: 'm-en-1',
      language: 'en',
      category: 'grammar_tense',
      patternSummary: 'Past tense',
      userUtterance: 'I go',
      correctedUtterance: 'I went',
      explanationVi: 'Quá khứ đơn',
      occurrences: 1,
      resolvedCount: 0,
      status: 'open',
      lastSeenAt: 1000,
      updatedAt: 1000,
    };

    await db.open();
    await db.upsertMistakes([zhMistake, enOldMistake]);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    const enUpdatedMistake: MistakeEntry = {
      ...enOldMistake,
      occurrences: 2,
      lastSeenAt: 4000,
      updatedAt: 4000,
    };
    const enNewMistake: MistakeEntry = {
      id: 'm-en-2',
      language: 'en',
      category: 'ending_sound',
      patternSummary: 'Final /s/',
      userUtterance: 'She like',
      correctedUtterance: 'She likes',
      explanationVi: 'Thêm s ngôi 3 số ít',
      occurrences: 1,
      resolvedCount: 0,
      status: 'open',
      lastSeenAt: 2000,
      updatedAt: 2000,
    };
    const enSession: SessionRecord = {
      id: 's-en-merge',
      createdAt: 4000,
      updatedAt: 4000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: 'B1',
      modelUsed: 'gemini-3.8-live',
      scenarioId: 'en-ev-1',
      topicTitle: 'Merge Test',
      activeSpeakingSec: 10,
      totalWordCount: 20,
      speedMetric: 120,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [],
    };

    useAppStore.getState().recordCompletedSession(enSession, [enUpdatedMistake, enNewMistake]);

    const mistakes = useAppStore.getState().mistakes;
    expect(mistakes.map((m) => m.id)).toEqual(['m-en-1', 'm-zh-1', 'm-en-2']);
    expect(mistakes.find((m) => m.id === 'm-en-1')?.occurrences).toBe(2);
    expect(mistakes.find((m) => m.id === 'm-zh-1')?.language).toBe('zh');
  });

  it('reconciles store with persisted DB snapshot when importRawKeys fails during importBackup', async () => {
    const source = await createTestHarness();
    openDbs.push(source.db);
    await useAppStore.getState().bootstrap(source.adapters, {
      packLoader: source.packLoader,
      restClient: source.restClient,
    });
    await useAppStore.getState().addAndTestApiKey('Main', 'AIzaSyTEST_MOCK_KEY_RECONCILE_12345');
    await useAppStore.getState().pinPhrase({
      language: 'en',
      phrase: 'silver lining',
      meaningVi: 'trong cái rủi có cái may',
    });
    const exported = await useAppStore.getState().exportBackup({
      includeApiKeys: true,
      passphrase: 'reconcile-passphrase',
    });

    resetAppStoreForTesting();
    const target = await createTestHarness();
    openDbs.push(target.db);
    await useAppStore.getState().bootstrap(target.adapters, {
      packLoader: target.packLoader,
      restClient: target.restClient,
    });

    vi.spyOn(target.adapters.keyStorage, 'importRawKeys').mockRejectedValueOnce(
      createAppError('LL-AUTH-103'),
    );

    await expect(
      useAppStore.getState().importBackup(exported.json, 'reconcile-passphrase'),
    ).rejects.toMatchObject({ code: 'LL-AUTH-103' });

    const state = useAppStore.getState();
    expect(state.lastAppError?.code).toBe('LL-AUTH-103');
    // Phrasebook written atomically by importBackupSnapshot must be reconciled into store
    expect(state.phrasebook.some((p) => p.phrase === 'silver lining')).toBe(true);
    // Keys did not import
    expect(state.apiKeys).toHaveLength(0);
  }, 15_000);

  it('rejects empty pinPhrase with LL-EVAL-502, normalizes exportBackup errors, and scopes exam loading to language', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    // Empty / whitespace pinPhrase -> LL-EVAL-502
    await expect(
      useAppStore.getState().pinPhrase({
        language: 'en',
        phrase: '   \t  ',
        meaningVi: 'rỗng',
      }),
    ).rejects.toMatchObject({
      code: 'LL-EVAL-502',
      safeContext: { reason: 'empty_pin_phrase' },
    });
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-EVAL-502');

    // exportBackup wraps failures via toAppError and sets lastAppError
    vi.spyOn(adapters.keyStorage, 'exportRawKeys').mockRejectedValueOnce(new Error('vault broken'));
    await expect(
      useAppStore.getState().exportBackup({ includeApiKeys: true, passphrase: 'secret' }),
    ).rejects.toMatchObject({ code: 'LL-AUTH-103' });
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-AUTH-103');

    // loadPacksForAxis must NOT fall back to an English exam when switching to zh + exam
    vi.mocked(packLoader.loadExamPack).mockClear();
    await useAppStore.getState().selectSetupAxis({ language: 'zh', track: 'exam' });
    expect(packLoader.loadExamPack).not.toHaveBeenCalled();
    expect(useAppStore.getState().examPacksById['toeic-speaking-01']).toBeUndefined();
  });

  it('preserves lastErrorCode when cloudSync.testConnection returns { ok: false } and drops stale out-of-order selectSetupAxis results', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    vi.spyOn(adapters.cloudSync, 'testConnection').mockResolvedValueOnce({ ok: false });
    vi.spyOn(adapters.cloudSync, 'getLastStatus').mockReturnValueOnce({
      lastSyncedAt: null,
      lastErrorCode: 'LL-SYNC-801',
    });

    const connRes = await useAppStore.getState().testCloudSync();
    expect(connRes.ok).toBe(false);
    expect(connRes.errorCode).toBe('LL-SYNC-801');
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-SYNC-801');

    // Out-of-order selectSetupAxis: slow first request (zh:workplace) must not overwrite fast second request (en:everyday)
    let resolveSlowZh!: (packs: ScenarioPack[]) => void;
    const origLoadScenarioPackFile = packLoader.loadScenarioPackFile;
    vi.mocked(packLoader.loadScenarioPackFile).mockImplementation(async (path) => {
      if (path.includes('zh-workplace')) {
        return new Promise<ScenarioPack[]>((resolve) => {
          resolveSlowZh = resolve;
        });
      }
      return origLoadScenarioPackFile(path);
    });

    const slowReq = useAppStore
      .getState()
      .selectSetupAxis({ language: 'zh', track: 'workplace', band: 'HSK 3' });
    const fastReq = useAppStore
      .getState()
      .selectSetupAxis({ language: 'en', track: 'everyday', band: 'B2' });

    await fastReq;
    expect(useAppStore.getState().settings.preferredLanguage).toBe('en');
    expect(useAppStore.getState().settings.preferredTrack).toBe('everyday');

    resolveSlowZh([makeScenario('zh-wp-slow', 'zh', 'workplace')]);
    await slowReq;
    expect(useAppStore.getState().settings.preferredLanguage).toBe('en');
    expect(useAppStore.getState().settings.preferredTrack).toBe('everyday');
  });

  it('emits LL-DB-601 non-blocking warning on versionless_fallback bootstrap, resets cursor on syncEndpointUrl change, and surfaces vaultPendingPassphrase', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness({
      cloudSync: {
        syncDelta: vi.fn(async () => ({
          pushed: 0,
          pulled: 2,
          lwwConflicts: 0,
          vaultPendingPassphrase: true,
        })),
      },
    });
    openDbs.push(db);
    await db.open();
    await db.saveSettings({
      ...useAppStore.getState().settings,
      syncEndpointUrl: 'https://sync-a.example/api/sync',
      syncCursor: 'cursor-123',
      lastSyncedAt: 1_700_000_000_000,
      updatedAt: 1000,
    });
    vi.spyOn(db, 'open').mockResolvedValueOnce({ mode: 'versionless_fallback' });

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    expect(useAppStore.getState().bootstrapped).toBe(true);
    expect(useAppStore.getState().dbMode).toBe('versionless_fallback');
    expect(useAppStore.getState().lastAppError?.code).toBe('LL-DB-601');

    // Invalid syncEndpointUrl throws LL-SYNC-802
    await expect(
      useAppStore.getState().updateSettings({ syncEndpointUrl: 'http://remote.example/api/sync' }),
    ).rejects.toMatchObject({ code: 'LL-SYNC-802' });

    // Changing syncEndpointUrl resets syncCursor and lastSyncedAt to null
    await useAppStore
      .getState()
      .updateSettings({ syncEndpointUrl: 'https://sync-b.example/api/sync' });
    expect(useAppStore.getState().settings.syncCursor).toBeNull();
    expect(useAppStore.getState().settings.lastSyncedAt).toBeNull();

    // runCloudSync exposes vaultPendingPassphrase on syncLastResult
    const syncRes = await useAppStore.getState().runCloudSync();
    expect(syncRes.vaultPendingPassphrase).toBe(true);
    expect(useAppStore.getState().syncLastResult?.vaultPendingPassphrase).toBe(true);
  });

  it('clamps exam track away when switching EN(exam) -> ZH, clamps invalid Band+Track combos, and persists theme in AppSettings', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    // EN -> exam selects TOEIC 140+ (never A0)
    await useAppStore.getState().selectSetupAxis({ language: 'en', track: 'exam', band: 'A0' });
    let state = useAppStore.getState();
    expect(state.settings.preferredTrack).toBe('exam');
    expect(state.settings.preferredBand).toBe('TOEIC 140+');

    // Switching EN(exam) -> ZH clamps track to 'everyday' (since manifest has no ZH exam) & band to 'HSK 3'
    await useAppStore.getState().selectSetupAxis({ language: 'zh' });
    state = useAppStore.getState();
    expect(state.settings.preferredLanguage).toBe('zh');
    expect(state.settings.preferredTrack).toBe('everyday');
    expect(state.settings.preferredBand).toBe('HSK 3');
    expect(state.selectedMode).toBe('roleplay');

    // Switching back to EN everyday clamps TOEIC 140+ away to B1
    await useAppStore
      .getState()
      .selectSetupAxis({ language: 'en', track: 'everyday', band: 'TOEIC 140+' });
    state = useAppStore.getState();
    expect(state.settings.preferredBand).toBe('B1');

    // Theme persistence across bootstrap
    useAppStore.getState().setTheme('light');
    await vi.waitFor(async () => {
      const saved = await db.getSettings();
      expect(saved.theme).toBe('light');
    });

    resetAppStoreForTesting();
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    expect(useAppStore.getState().theme).toBe('light');
    expect(useAppStore.getState().settings.theme).toBe('light');
  });

  it('registers, persists, reloads across bootstrap, and removes custom LanguageProfile JSON (FR-08)', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    const frProfileJson = JSON.stringify({
      code: 'fr',
      nameVi: 'Tiếng Pháp',
      bcp47: 'fr-FR',
      speedUnit: 'wpm',
      phoneticsMode: 'none',
      defaultVoiceName: 'Aoede',
      bandOptions: ['A0', 'A2', 'B1', 'B2'],
      availableTracks: ['beginner', 'everyday'],
    });

    const registered = await useAppStore.getState().registerCustomLanguageProfile(frProfileJson);
    expect(registered.code).toBe('fr');
    expect(useAppStore.getState().customLanguageProfiles).toHaveLength(1);
    expect(useAppStore.getState().languageRegistry.has('fr')).toBe(true);

    // Select custom language in setup axis -> works cleanly without packs in manifest
    await useAppStore.getState().selectSetupAxis({ language: 'fr', track: 'everyday', band: 'B1' });
    expect(useAppStore.getState().settings.preferredLanguage).toBe('fr');
    expect(useAppStore.getState().settings.preferredTrack).toBe('everyday');
    expect(useAppStore.getState().settings.preferredBand).toBe('B1');

    // Reload store from same DB -> custom profile restored into LanguageRegistry & preferredLanguage stays 'fr'
    resetAppStoreForTesting();
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    expect(useAppStore.getState().customLanguageProfiles).toHaveLength(1);
    expect(useAppStore.getState().languageRegistry.has('fr')).toBe(true);
    expect(useAppStore.getState().settings.preferredLanguage).toBe('fr');

    // Reject reserved built-in code 'en' with LL-CNT-702
    await expect(
      useAppStore.getState().registerCustomLanguageProfile(
        JSON.stringify({
          code: 'en',
          nameVi: 'Override',
          bcp47: 'en-US',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'Aoede',
          bandOptions: ['B1'],
          availableTracks: ['everyday'],
        }),
      ),
    ).rejects.toMatchObject({ code: 'LL-CNT-702' });

    // Remove active custom language -> unregisters & clamps active axis back to 'en'
    await useAppStore.getState().removeCustomLanguageProfile('fr');
    expect(useAppStore.getState().customLanguageProfiles).toHaveLength(0);
    expect(useAppStore.getState().languageRegistry.has('fr')).toBe(false);
    expect(useAppStore.getState().settings.preferredLanguage).toBe('en');
  });

  it('creates BYO scenarios via REST, falls back locally on 429, blocks >4000 chars, and supports custom languages (TC-32, TC-39)', async () => {
    const evaluateJsonMock = vi.fn().mockResolvedValueOnce({
      titleVi: 'BYO: Phỏng vấn Backend',
      aiPersona: 'A technical interviewer asking about Node.js services',
      openingPrompt: 'Tell me about a challenging backend issue you resolved.',
      objectiveChecklist: ['Explain root cause', 'Describe monitoring'],
      warmupPhrases: [
        {
          phrase: 'latency spike',
          meaningVi: 'độ trễ tăng đột biến',
          example: 'We noticed a latency spike in production.',
        },
      ],
      templates: [{ pattern: 'The root cause was [X].', hintVi: 'Nêu nguyên nhân gốc' }],
      staticHints: [
        'Nêu bối cảnh hệ thống trước.',
        'Giải thích cách kiểm chứng.',
        'Tóm tắt kết quả.',
      ],
    });
    const restClient = {
      discoverModels: vi.fn(async () => makeDiscoveredModels()),
      evaluateJson: evaluateJsonMock,
    } as unknown as GeminiRestClient;

    const { db, adapters, packLoader } = await createTestHarness({ restClient });
    openDbs.push(db);

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    await useAppStore.getState().addAndTestApiKey('Primary', 'AIzaSyTestKey1234567890');

    // TC-32: > 4,000 UTF-16 chars rejected with LL-CNT-704 before REST or DB write
    await expect(useAppStore.getState().createByoScenario('a'.repeat(4001))).rejects.toMatchObject({
      code: 'LL-CNT-704',
    });
    expect(evaluateJsonMock).not.toHaveBeenCalled();

    // Happy-path REST BYO creation
    const happy = await useAppStore
      .getState()
      .createByoScenario('Backend Node.js microservice incident review', {
        language: 'en',
        targetBand: 'B2',
        attitude: 'strict',
      });
    expect(happy.usedLocalFallback).toBe(false);
    expect(happy.scenario.track).toBe('byo');
    expect(useAppStore.getState().customScenarios.some((c) => c.id === happy.record.id)).toBe(true);
    expect(useAppStore.getState().settings.preferredTrack).toBe('byo');
    expect(useAppStore.getState().selectedScenarioId).toBe(happy.scenario.id);
    expect(useAppStore.getState().byoFallbackNotice).toBeNull();

    // TC-39: 429 rate limit -> local synthesis fallback + selects active BYO scenario + exposes warning
    evaluateJsonMock.mockRejectedValueOnce(createAppError('LL-NET-205', { httpStatus: 429 }));
    const fallback = await useAppStore
      .getState()
      .createByoScenario('Discuss quarterly sales targets with our Tokyo team');
    expect(fallback.usedLocalFallback).toBe(true);
    expect(fallback.fallbackReasonCode).toBe('LL-NET-205');
    expect(useAppStore.getState().byoFallbackNotice?.code).toBe('LL-NET-205');
    expect(useAppStore.getState().selectedScenarioId).toBe(fallback.scenario.id);
    expect(useAppStore.getState().customScenarios).toHaveLength(2);

    // Custom language + BYO + shadowing mode selection
    await useAppStore.getState().registerCustomLanguageProfile(
      JSON.stringify({
        code: 'es',
        nameVi: 'Tiếng Tây Ban Nha',
        bcp47: 'es-ES',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Aoede',
        bandOptions: ['A0', 'B1'],
        availableTracks: ['beginner', 'byo'],
      }),
    );
    evaluateJsonMock.mockRejectedValueOnce(createAppError('LL-NET-205', { httpStatus: 429 }));
    const customLangByo = await useAppStore
      .getState()
      .createByoScenario('Pedir comida en un restaurante en Madrid', {
        language: 'es',
        targetBand: 'B1',
      });
    expect(customLangByo.scenario.language).toBe('es');
    expect(useAppStore.getState().settings.preferredLanguage).toBe('es');
    await useAppStore.getState().selectSetupAxis({ mode: 'shadowing' });
    expect(useAppStore.getState().selectedMode).toBe('shadowing');

    // Soft-delete custom scenario
    await useAppStore.getState().deleteCustomScenario(happy.record.id);
    expect(useAppStore.getState().customScenarios.some((c) => c.id === happy.record.id)).toBe(
      false,
    );
  });

  it('prevents built-in overwrite and prototype keys in custom profiles and reconciles axis/packs on importBackup & runCloudSync', async () => {
    const { db, adapters, packLoader, restClient } = await createTestHarness();
    openDbs.push(db);

    await db.open();
    // Seed corrupted/crafted customLanguageProfiles attempting to overwrite 'en' (case-insensitive) and prototype keys
    await db.saveSettings({
      ...useAppStore.getState().settings,
      customLanguageProfiles: [
        {
          code: 'EN',
          nameVi: 'Hijack',
          bcp47: 'xx-XX',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'BadVoice',
          bandOptions: ['Z9'],
          availableTracks: ['everyday'],
        },
        {
          code: 'constructor',
          nameVi: 'Proto',
          bcp47: 'xx-XX',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'BadVoice',
          bandOptions: ['B1'],
          availableTracks: ['everyday'],
        },
      ],
      updatedAt: 500,
    });

    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    expect(useAppStore.getState().customLanguageProfiles).toHaveLength(0);
    expect(useAppStore.getState().languageRegistry.requireProfile('en').defaultVoiceName).toBe(
      'Aoede',
    );

    // Reject uppercase 'EN' and prototype key via registerCustomLanguageProfile
    await expect(
      useAppStore.getState().registerCustomLanguageProfile(
        JSON.stringify({
          code: 'EN',
          nameVi: 'Bad',
          bcp47: 'en-US',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'Aoede',
          bandOptions: ['B1'],
          availableTracks: ['everyday'],
        }),
      ),
    ).rejects.toMatchObject({ code: 'LL-CNT-702' });
    await expect(
      useAppStore.getState().registerCustomLanguageProfile(
        JSON.stringify({
          code: 'prototype',
          nameVi: 'Bad',
          bcp47: 'fr-FR',
          speedUnit: 'wpm',
          phoneticsMode: 'none',
          defaultVoiceName: 'Aoede',
          bandOptions: ['B1'],
          availableTracks: ['everyday'],
        }),
      ),
    ).rejects.toMatchObject({ code: 'LL-CNT-702' });

    // importBackup clamps invalid settings & reloads packs for restored axis
    const backup = await useAppStore.getState().exportBackup({ includeApiKeys: false });
    backup.payload.settings.preferredLanguage = 'zh';
    backup.payload.settings.preferredTrack = 'workplace';
    backup.payload.settings.preferredBand = 'INVALID_BAND';
    await useAppStore.getState().importBackup(JSON.stringify(backup.payload));
    expect(useAppStore.getState().settings.preferredLanguage).toBe('zh');
    expect(useAppStore.getState().settings.preferredTrack).toBe('workplace');
    expect(useAppStore.getState().settings.preferredBand).toBe('HSK 3');
    expect(useAppStore.getState().selectedScenarioId).toBe('zh-wp-1');
  });

  it('reconciles Gemini 4 / older model settings on switchActiveKey and falls back across eval models in generateByoScenario', async () => {
    const discoverMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeDiscoveredModels({
          liveModels: ['gemini-3.8-live'],
          evalModels: ['gemini-3.6-flash'],
          translateModels: ['gemini-3.5-live-translate-preview'],
          recommendedLiveModel: 'gemini-3.8-live',
          recommendedEvalModel: 'gemini-3.6-flash',
          recommendedTranslateModel: 'gemini-3.5-live-translate-preview',
        }),
      )
      .mockResolvedValueOnce(
        makeDiscoveredModels({
          liveModels: ['gemini-4-live'],
          evalModels: ['gemini-4-hydrogen', 'gemini-3.6-flash'],
          translateModels: ['gemini-4-live-translate'],
          recommendedLiveModel: 'gemini-4-live',
          recommendedEvalModel: 'gemini-4-hydrogen',
          recommendedTranslateModel: 'gemini-4-live-translate',
        }),
      );
    const evaluateJsonMock = vi
      .fn()
      .mockRejectedValueOnce(new LingoAppError('LL-EVAL-503', { httpStatus: 429 }))
      .mockResolvedValueOnce({
        titleVi: 'AI Tech Sync',
        aiPersona: 'Engineering Lead reviewing release blockers in English.',
        openingPrompt: 'How did the staging deployment go today?',
        objectiveChecklist: ['Explain blockers', 'Share mitigation plan'],
        warmupPhrases: [
          {
            phrase: 'rollout blocker',
            meaningVi: 'rào cản phát hành',
            example: 'We identified a rollout blocker in staging.',
          },
        ],
        templates: [{ pattern: 'Our main blocker is [X].', hintVi: 'Nêu rào cản chính' }],
        staticHints: ['Nêu trạng thái staging.', 'Nêu bước khắc phục.', 'Chốt thời gian deploy.'],
      });
    const restClient = {
      discoverModels: discoverMock,
      evaluateJson: evaluateJsonMock,
    } as unknown as GeminiRestClient;

    const { db, adapters, packLoader } = await createTestHarness({ restClient });
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    const key1 = await useAppStore
      .getState()
      .addAndTestApiKey('OlderKey', 'AIzaSyTEST_MOCK_KEY_OLDER_111111');
    const key2 = await useAppStore
      .getState()
      .addAndTestApiKey('Gemini4Key', 'AIzaSyTEST_MOCK_KEY_GEM4_222222');

    expect(useAppStore.getState().settings.liveModelId).toBe('gemini-4-live');
    expect(useAppStore.getState().settings.evaluatorModelId).toBe('gemini-4-hydrogen');
    expect(useAppStore.getState().settings.translateModelId).toBe('gemini-4-live-translate');

    // Switch back to OlderKey -> models not supported by OlderKey automatically reconcile
    await useAppStore.getState().switchActiveKey(key1.profile.id);
    expect(useAppStore.getState().settings.liveModelId).toBe('gemini-3.8-live');
    expect(useAppStore.getState().settings.evaluatorModelId).toBe('gemini-3.6-flash');
    expect(useAppStore.getState().settings.translateModelId).toBe(
      'gemini-3.5-live-translate-preview',
    );

    // Switch back to Gemini4Key -> automatically reconciles back to Gemini 4 primary models
    await useAppStore.getState().switchActiveKey(key2.profile.id);
    expect(useAppStore.getState().settings.liveModelId).toBe('gemini-4-live');
    expect(useAppStore.getState().settings.evaluatorModelId).toBe('gemini-4-hydrogen');

    // createByoScenario falls back from gemini-4-hydrogen (LL-EVAL-503) to gemini-3.6-flash
    const created = await useAppStore
      .getState()
      .createByoScenario('Discuss staging rollout blockers with team.', {
        language: 'en',
        targetBand: 'B2',
      });
    expect(created.usedLocalFallback).toBe(false);
    expect(created.scenario.titleVi).toBe('AI Tech Sync');
    expect(evaluateJsonMock).toHaveBeenCalledTimes(2);
    expect(evaluateJsonMock.mock.calls[0]?.[0]?.modelId).toBe('gemini-4-hydrogen');
    expect(evaluateJsonMock.mock.calls[1]?.[0]?.modelId).toBe('gemini-3.6-flash');
  });

  it('auto-fetches /api/auth/vault-key on Google auth hydration, auto-syncs on key mutations, and clears secret on signOut', async () => {
    const syncDeltaMock = vi.fn(async () => ({
      pushed: 1,
      pulled: 0,
      lwwConflicts: 0,
    }));
    const originalFetch = globalThis.fetch;
    let vaultKeyCallCount = 0;

    const restClient = {
      discoverModels: vi.fn(async () => ({
        liveModels: ['gemini-4-live'],
        evalModels: ['gemini-4-hydrogen'],
        translateModels: ['gemini-4-live-translate'],
        recommendedLiveModel: 'gemini-4-live',
        recommendedEvalModel: 'gemini-4-hydrogen',
        recommendedTranslateModel: 'gemini-4-live-translate',
      })),
      evaluateJson: vi.fn(async () => ({})),
    } as unknown as GeminiRestClient;

    try {
      const { db, adapters, packLoader } = await createTestHarness({ restClient });
      adapters.cloudSync.syncDelta = syncDeltaMock;
      openDbs.push(db);

      await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/me')) {
          return new Response(
            JSON.stringify({
              configured: true,
              dbReady: true,
              authenticated: true,
              user: { id: 'google:123', email: 'u@example.com', name: 'Learner' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.includes('/api/auth/vault-key')) {
          vaultKeyCallCount += 1;
          return new Response(
            JSON.stringify({ vaultKey: `account-vault-secret-${vaultKeyCallCount}-abcdefgh` }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;

      await useAppStore.getState().refreshGoogleAuth();
      expect(syncDeltaMock).toHaveBeenCalledWith({
        passphrase: 'account-vault-secret-1-abcdefgh',
        includeApiKeys: true,
        useSessionCookie: true,
      });

      // Adding, switching, and deleting keys should schedule debounced auto-sync
      const k1 = await useAppStore
        .getState()
        .addAndTestApiKey('K1', 'AIzaSyTEST_MOCK_KEY_ONE_12345');
      const k2 = await useAppStore
        .getState()
        .addAndTestApiKey('K2', 'AIzaSyTEST_MOCK_KEY_TWO_67890');
      await useAppStore.getState().switchActiveKey(k1.profile.id);
      await useAppStore.getState().deleteApiKey(k2.profile.id);

      expect(syncDeltaMock).toHaveBeenCalledTimes(1);
      await vi.waitFor(
        () => {
          expect(syncDeltaMock).toHaveBeenCalledTimes(2);
        },
        { timeout: 5000, interval: 100 },
      );
      expect(syncDeltaMock).toHaveBeenLastCalledWith({
        passphrase: 'account-vault-secret-1-abcdefgh',
        includeApiKeys: true,
        useSessionCookie: true,
      });

      // signOutGoogle clears module-cached vault secret, so next refresh re-fetches /api/auth/vault-key
      await vi.waitFor(() => expect(useAppStore.getState().syncBusy).toBe(false));
      await useAppStore.getState().signOutGoogle();
      await useAppStore.getState().refreshGoogleAuth();
      await vi.waitFor(() => expect(useAppStore.getState().syncBusy).toBe(false));
      expect(vaultKeyCallCount).toBe(2);
      expect(syncDeltaMock).toHaveBeenLastCalledWith({
        passphrase: 'account-vault-secret-2-abcdefgh',
        includeApiKeys: true,
        useSessionCookie: true,
      });

      // Graceful fallback when /api/auth/vault-key returns 503
      await useAppStore.getState().signOutGoogle();
      let vaultKey503Count = 0;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/auth/me')) {
          return new Response(
            JSON.stringify({
              configured: true,
              dbReady: true,
              authenticated: true,
              user: { id: 'google:123', email: 'u@example.com', name: 'Learner' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (url.includes('/api/auth/vault-key')) {
          vaultKey503Count += 1;
          return new Response(JSON.stringify({ code: 'VAULT_UNAVAILABLE' }), { status: 503 });
        }
        return new Response(JSON.stringify({ code: 'NOT_FOUND' }), { status: 404 });
      }) as typeof fetch;

      await useAppStore.getState().refreshGoogleAuth();
      await vi.waitFor(() => expect(syncDeltaMock).toHaveBeenCalledTimes(4));
      await vi.waitFor(() => expect(useAppStore.getState().syncBusy).toBe(false));
      expect(vaultKey503Count).toBe(1);
      expect(syncDeltaMock).toHaveBeenLastCalledWith({ useSessionCookie: true });
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 15_000);
});

describe('refreshGoogleAuth deep links (?screen=...)', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.history.replaceState({}, '', '/');
    resetAppStoreForTesting();
  });

  it.each(['settings', 'library'] as const)(
    'opens the %s screen from ?screen= and strips the param',
    async (screen) => {
      resetAppStoreForTesting();
      globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch;
      window.history.replaceState({}, '', `/?screen=${screen}&keep=1`);
      expect(useAppStore.getState().activeScreen).toBe('home');
      await useAppStore.getState().refreshGoogleAuth();
      expect(useAppStore.getState().activeScreen).toBe(screen);
      expect(window.location.search).toBe('?keep=1');
    },
  );

  it('ignores unknown ?screen= values', async () => {
    resetAppStoreForTesting();
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch;
    window.history.replaceState({}, '', '/?screen=nope');
    await useAppStore.getState().refreshGoogleAuth();
    expect(useAppStore.getState().activeScreen).toBe('home');
  });
});
