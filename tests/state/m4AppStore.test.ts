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
  CatalogSituation,
  ExamPack,
  PackManifest,
  ScenarioPack,
  SessionRecord,
} from '../../src/core/storage/types';
import {
  resetAppStoreForTesting,
  selectAiCatalogSituations,
  selectAllExamsForLanguage,
  selectByoScenarios,
  useAppStore,
} from '../../src/state/appStore';
import {
  resolveExamFromApp,
  resolveScenarioFromApp,
  resolveScenarioFromAppAsync,
} from '../../src/state/sessionHelpers';

function makeCatalogSituations(): CatalogSituation[] {
  return [
    {
      id: 'en-a1-001',
      num: 1,
      language: 'en',
      level: 'A1',
      domain: 'food_shopping',
      titleVi: 'Đặt cà phê sáng',
      setting: 'Busy neighborhood coffee shop',
      userRole: 'Khách mua cà phê',
      aiRole: 'Friendly barista',
      goalVi: 'Gọi 1 ly cà phê ít đường và thanh toán.',
      twists: ['Hết sữa tươi', 'Máy thẻ bị lỗi', 'Quán tặng kèm bánh'],
      starterSentences: [
        'Hi, can I get an iced latte please?',
        'Less sugar, please.',
        'Can I pay by cash?',
      ],
    },
    {
      id: 'en-b2-001',
      num: 1,
      language: 'en',
      level: 'B2',
      domain: 'workplace_meetings',
      titleVi: 'Điều phối họp sprint tuần',
      setting: 'Product engineering weekly standup',
      userRole: 'Tech Lead',
      aiRole: 'Product Manager',
      goalVi: 'Thống nhất thứ tự ưu tiên 3 hạng mục.',
      twists: ['QA phát hiện lỗi nặng', 'Deadline dời sớm 2 ngày', 'Khách hàng thêm yêu cầu'],
      starterSentences: [
        'Let us review our top three priorities for this sprint.',
        'We need to adjust scope because of a blocker.',
        'Does everyone agree on this release date?',
      ],
    },
  ];
}

function makeManifest(): PackManifest {
  return {
    version: 1,
    scenarios: [
      {
        id: 'en-beginner',
        language: 'en',
        track: 'beginner',
        path: '/packs/scenarios/en-beginner.json',
        count: 1,
      },
      {
        id: 'en-everyday',
        language: 'en',
        track: 'everyday',
        path: '/packs/scenarios/en-everyday.json',
        count: 1,
      },
      {
        id: 'en-workplace',
        language: 'en',
        track: 'workplace',
        path: '/packs/scenarios/en-workplace.json',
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
    catalogs: [
      {
        id: 'en-catalog',
        language: 'en',
        path: '/packs/catalog/en-catalog.json',
        count: 2,
      },
    ],
  };
}

function makeStaticScenario(id: string, track: ScenarioPack['track']): ScenarioPack {
  return {
    id,
    language: 'en',
    track,
    minBand: track === 'beginner' ? 'A1' : 'B1',
    maxBand: track === 'beginner' ? 'A2' : 'B2',
    titleVi: `Static ${id}`,
    aiPersona: 'Friendly tutor',
    openingPrompt: 'Hello!',
    objectiveChecklist: ['Obj 1', 'Obj 2'],
    warmupPhrases: [],
    templates: [],
    staticHints: ['Speak clearly'],
  };
}

function makeExam(id: string, examType: ExamPack['examType'] = 'toeic_speaking'): ExamPack {
  return {
    id,
    examType,
    language: examType === 'bjt' ? 'ja' : 'en',
    titleVi: `Custom Exam ${id}`,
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

function makeMockAudio(): AudioEngineAdapter {
  return {
    requestPermission: vi.fn(async () => true),
    initOnUserGesture: vi.fn(async () => undefined),
    startCapture: vi.fn(async () => undefined),
    stopCapture: vi.fn(async () => undefined),
    setMicGate: vi.fn(),
    isMicGateOpen: vi.fn(() => false),
    getSampleRate: vi.fn(() => 48000),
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

function makeDiscoveredModels(): DiscoveredModels {
  return {
    liveModels: ['gemini-4-live'],
    evalModels: ['gemini-4-flash', 'gemini-4-hydrogen'],
    translateModels: ['gemini-4-live-translate'],
    recommendedLiveModel: 'gemini-4-live',
    recommendedEvalModel: 'gemini-4-flash',
    recommendedTranslateModel: 'gemini-4-live-translate',
  };
}

async function createHarness(restClient?: GeminiRestClient) {
  const dbName = `lingo-m4-store-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const db = new IndexedDbAdapter({ idbFactory: new IDBFactory(), dbName });
  const keyStorage = new WebCryptoKeyVault(db);
  const cloudSync: CloudSyncAdapter = {
    testConnection: vi.fn(async () => ({ ok: true, serverTime: Date.now() })),
    syncDelta: vi.fn(async () => ({ pushed: 0, pulled: 0, lwwConflicts: 0 })),
    getLastStatus: vi.fn(() => ({
      lastSyncedAt: null,
    })),
  };
  const adapters: PlatformAdapters = {
    target: 'web',
    localDb: db,
    keyStorage,
    audio: makeMockAudio(),
    cloudSync,
  };
  const packLoader: PackLoader = {
    loadManifest: vi.fn(async () => makeManifest()),
    loadScenarioPackFile: vi.fn(async (path) => {
      if (path.includes('beginner')) return [makeStaticScenario('en-beg-1', 'beginner')];
      if (path.includes('workplace')) return [makeStaticScenario('en-wp-1', 'workplace')];
      return [makeStaticScenario('en-ev-1', 'everyday')];
    }),
    loadExamPack: vi.fn(async () => makeExam('toeic-speaking-01')),
    loadCatalogPack: vi.fn(async () => makeCatalogSituations()),
    loadImageAsBase64: vi.fn(async () => ({ mimeType: 'image/webp', dataBase64: 'AAAA' })),
    clearCache: vi.fn(),
  };
  const client =
    restClient ??
    ({
      discoverModels: vi.fn(async () => makeDiscoveredModels()),
      evaluateJson: vi.fn(),
    } as unknown as GeminiRestClient);

  return { db, adapters, packLoader, restClient: client };
}

describe('M4 appStore & sessionHelpers integration (SPEC-P4-M4)', () => {
  const openDbs: IndexedDbAdapter[] = [];

  afterEach(async () => {
    resetAppStoreForTesting();
    globalThis.localStorage?.clear?.();
    for (const db of openDbs.splice(0, openDbs.length)) {
      db.close();
    }
  });

  it('loads catalog lazily, preserves A1 band + twist in resolveScenarioFromApp', async () => {
    const { db, adapters, packLoader, restClient } = await createHarness();
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    const situations = await useAppStore.getState().loadCatalogForLanguage('en');
    expect(situations).toHaveLength(2);
    expect(useAppStore.getState().catalogsByLanguage.en).toHaveLength(2);

    // Selecting an A1 food_shopping situation derives beginner track + A1 band (not snapped back to A0)
    await useAppStore.getState().selectCatalogSituation('en-a1-001', 1);
    const state = useAppStore.getState();
    expect(state.settings.preferredTrack).toBe('beginner');
    expect(state.settings.preferredBand).toBe('A1');
    expect(state.selectedScenarioId).toBe('en-a1-001');
    expect(state.selectedSituationTwistIndex).toBe(1);

    const resolved = await resolveScenarioFromAppAsync(state, 'en', 'beginner');
    expect(resolved?.id).toBe('en-a1-001');
    expect(resolved?.catalogMeta?.id).toBe('en-a1-001');
    expect(resolved?.aiPersona).toContain('Máy thẻ bị lỗi');
  });

  it('caches hydrated warmup strictly locally outside AppSettings and falls back on 429', async () => {
    const evaluateJson = vi
      .fn()
      .mockResolvedValueOnce({
        warmupPhrases: [
          { phrase: 'iced latte', meaningVi: 'cà phê sữa đá', example: 'One iced latte please.' },
          { phrase: 'less sugar', meaningVi: 'ít đường', example: 'Make it less sugar.' },
          { phrase: 'receipt', meaningVi: 'hóa đơn', example: 'Can I have a receipt?' },
        ],
        templates: [
          { pattern: 'Can I get [drink]?', hintVi: 'Gọi đồ uống' },
          { pattern: 'Less [ingredient], please.', hintVi: 'Điều chỉnh vị' },
        ],
      })
      .mockRejectedValue(createAppError('LL-EVAL-503', { httpStatus: 429 }));

    const restClient = {
      discoverModels: vi.fn(async () => makeDiscoveredModels()),
      evaluateJson,
    } as unknown as GeminiRestClient;

    const { db, adapters, packLoader } = await createHarness(restClient);
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    await useAppStore.getState().addAndTestApiKey('Main', 'AIzaTestKey123456789');

    const [sit1, sit2] = makeCatalogSituations();
    const first = await useAppStore.getState().hydrateCatalogWarmup(sit1!);
    expect(first.fromCache).toBe(false);
    expect(first.fallbackUsed).toBe(false);
    expect(evaluateJson).toHaveBeenCalledTimes(1);

    // Second call uses local cache without REST
    const second = await useAppStore.getState().hydrateCatalogWarmup(sit1!);
    expect(second.fromCache).toBe(true);
    expect(second.fallbackUsed).toBe(false);
    expect(evaluateJson).toHaveBeenCalledTimes(1);

    // Strictly outside AppSettings (both in memory and persisted DB)
    const persistedSettings = await db.getSettings();
    expect('catalogWarmupById' in useAppStore.getState().settings).toBe(false);
    expect('catalogWarmupById' in persistedSettings).toBe(false);
    expect(useAppStore.getState().catalogWarmupById[sit1!.id]).toBeDefined();

    // 429 fallback does NOT poison cache
    const fallback = await useAppStore.getState().hydrateCatalogWarmup(sit2!);
    expect(fallback.fallbackUsed).toBe(true);
    expect(useAppStore.getState().catalogWarmupById[sit2!.id]).toBeUndefined();
  });

  it('separates BYO scenarios from #101+ AI catalog situations cleanly and enforces LL-CNT-707', async () => {
    const evaluateJson = vi
      .fn()
      // 1st call: valid BYO
      .mockResolvedValueOnce({
        titleVi: 'BYO: Phỏng vấn hệ thống',
        aiPersona: 'Staff engineer interviewer',
        openingPrompt: 'Describe your distributed cache.',
        objectiveChecklist: ['Explain architecture', 'Discuss failure modes'],
        warmupPhrases: [
          { phrase: 'cache miss', meaningVi: 'trượt cache', example: 'Handle cache miss.' },
        ],
        templates: [
          { pattern: 'We mitigated [issue] by [action].', hintVi: 'Giải thích cách xử lý' },
        ],
        staticHints: ['Nêu bối cảnh.', 'Nêu số liệu.', 'Nêu bài học.'],
      })
      // 2nd call: valid #101+ AI catalog batch
      .mockResolvedValueOnce({
        situations: [
          {
            domain: 'workplace_meetings',
            titleVi: 'Điều phối họp sprint tuần', // duplicates static catalog sit2!
            setting: 'Office',
            userRole: 'Lead',
            aiRole: 'PM',
            goalVi: 'Họp',
            twists: ['A', 'B', 'C'],
            starterSentences: ['S1', 'S2', 'S3'],
          },
          {
            domain: 'tech_projects',
            titleVi: 'Giải thích kiến trúc Microservices',
            setting: 'Architecture review meeting',
            userRole: 'Kiến trúc sư phần mềm',
            aiRole: 'Principal Engineer',
            goalVi: 'Bảo vệ phương án tách service.',
            twists: ['Chi phí tăng', 'Độ trễ mạng', 'Thiếu người vận hành'],
            starterSentences: [
              'Let us walk through the service boundaries.',
              'Why split here?',
              'Latency stays under 20ms.',
            ],
          },
        ],
      })
      // 3rd call: invalid AI catalog JSON -> LL-CNT-707
      .mockResolvedValueOnce({ situations: [{ titleVi: 'Broken' }] });

    const restClient = {
      discoverModels: vi.fn(async () => makeDiscoveredModels()),
      evaluateJson,
    } as unknown as GeminiRestClient;

    const { db, adapters, packLoader } = await createHarness(restClient);
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    await useAppStore.getState().addAndTestApiKey('Main', 'AIzaTestKey123456789');
    await useAppStore.getState().loadCatalogForLanguage('en');

    const byo = await useAppStore.getState().createByoScenario('Distributed cache design notes', {
      language: 'en',
      targetBand: 'B2',
    });
    const aiBatch = await useAppStore.getState().generateAiCatalogBatch({
      language: 'en',
      level: 'B2',
      domain: 'tech_projects',
    });

    expect(aiBatch).toHaveLength(1);
    expect(aiBatch[0]?.num).toBe(101);
    expect(aiBatch[0]?.titleVi).toBe('Giải thích kiến trúc Microservices');

    const state = useAppStore.getState();
    const byoOnly = selectByoScenarios(state.customScenarios, 'en');
    const aiOnly = selectAiCatalogSituations(state.customScenarios, 'en');
    expect(byoOnly).toHaveLength(1);
    expect(byoOnly[0]?.id).toBe(byo.scenario.id);
    expect(aiOnly).toHaveLength(1);
    expect(aiOnly[0]?.id).toBe(aiBatch[0]?.id);

    // Resolving BYO track never returns #101+ AI Catalog items
    await useAppStore.getState().selectSetupAxis({ language: 'en', track: 'byo' });
    const resolvedByo = resolveScenarioFromApp(useAppStore.getState(), 'en', 'byo');
    expect(resolvedByo?.id).toBe(byo.scenario.id);
    expect(resolvedByo?.catalogMeta).toBeUndefined();

    // Selecting #101+ AI Catalog situation routes to workplace track and resolves catalogMeta
    await useAppStore.getState().selectCatalogSituation(aiBatch[0]!.id, 2);
    const afterSelect = useAppStore.getState();
    expect(afterSelect.settings.preferredTrack).toBe('workplace');
    const resolvedAi = await resolveScenarioFromAppAsync(afterSelect, 'en', 'workplace');
    expect(resolvedAi?.id).toBe(aiBatch[0]!.id);
    expect(resolvedAi?.aiPersona).toContain('Thiếu người vận hành');

    // Invalid AI batch throws LL-CNT-707 cleanly
    await expect(
      useAppStore.getState().generateAiCatalogBatch({ language: 'en', level: 'B2' }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof LingoAppError && err.code === 'LL-CNT-707',
    );
  });

  it('enforces customExams FIFO cap 8, merges with manifest, and resolves via resolveExamFromApp', async () => {
    const { db, adapters, packLoader, restClient } = await createHarness();
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    for (let i = 1; i <= 9; i += 1) {
      await useAppStore
        .getState()
        .saveCustomExamPack(makeExam(`custom-exam-${i}`, 'ielts_speaking'));
    }

    const customExams = useAppStore.getState().settings.customExams ?? [];
    expect(customExams).toHaveLength(8);
    expect(customExams.some((e) => e.id === 'custom-exam-1')).toBe(false);
    expect(customExams[0]?.id).toBe('custom-exam-2');
    expect(customExams[7]?.id).toBe('custom-exam-9');

    const merged = selectAllExamsForLanguage(
      useAppStore.getState().manifest,
      useAppStore.getState().settings,
      'en',
    );
    expect(merged.some((e) => e.id === 'toeic-speaking-01' && e.source === 'manifest')).toBe(true);
    expect(merged.some((e) => e.id === 'custom-exam-9' && e.source === 'custom')).toBe(true);

    await useAppStore.getState().selectSetupAxis({
      language: 'en',
      track: 'exam',
      examId: 'custom-exam-9',
      band: 'IELTS 6.5',
    });
    const resolvedExam = resolveExamFromApp(useAppStore.getState(), 'exam_sim');
    expect(resolvedExam?.id).toBe('custom-exam-9');

    // Deleting active IELTS custom exam falls back to manifest TOEIC exam and re-clamps band
    await useAppStore.getState().deleteCustomExamPack('custom-exam-9');
    expect(useAppStore.getState().settings.customExams).toHaveLength(7);
    expect(useAppStore.getState().selectedExamId).toBe('toeic-speaking-01');
    expect(useAppStore.getState().settings.preferredBand).toBe('TOEIC 140+');

    // Evicting the currently selected custom exam via FIFO cap triggers fallback selection + band re-clamp
    await useAppStore.getState().selectSetupAxis({
      language: 'en',
      track: 'exam',
      examId: 'custom-exam-2',
      band: 'IELTS 6.5',
    });
    expect(useAppStore.getState().selectedExamId).toBe('custom-exam-2');
    await useAppStore.getState().saveCustomExamPack(makeExam('custom-exam-10', 'ielts_speaking'));
    await useAppStore.getState().saveCustomExamPack(makeExam('custom-exam-11', 'ielts_speaking'));
    expect(useAppStore.getState().settings.customExams?.some((e) => e.id === 'custom-exam-2')).toBe(
      false,
    );
    expect(useAppStore.getState().selectedExamId).toBe('toeic-speaking-01');
    expect(useAppStore.getState().settings.preferredBand).toBe('TOEIC 140+');
  });

  it('updates dailySpeakingGoalMinutes, favorites, and auto-marks completedSituationIds >= 30s', async () => {
    const { db, adapters, packLoader, restClient } = await createHarness();
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });

    await useAppStore.getState().setDailySpeakingGoal(20);
    await useAppStore.getState().toggleFavoriteSituation('en-a1-001');
    await useAppStore.getState().markSituationCompleted('en-a1-001');

    expect(useAppStore.getState().settings.dailySpeakingGoalMinutes).toBe(20);
    expect(useAppStore.getState().settings.favoriteSituationIds).toEqual(['en-a1-001']);
    expect(useAppStore.getState().settings.completedSituationIds).toEqual(['en-a1-001']);

    await useAppStore.getState().toggleFavoriteSituation('en-a1-001');
    expect(useAppStore.getState().settings.favoriteSituationIds).toEqual([]);

    const shortSession: SessionRecord = {
      id: 'sess-short',
      createdAt: 1000,
      updatedAt: 1000,
      deletedAt: null,
      language: 'en',
      track: 'beginner',
      mode: 'roleplay',
      targetBand: 'A1',
      modelUsed: 'gemini-4-live',
      scenarioId: 'en-a1-002',
      situationId: 'en-a1-002',
      topicTitle: 'Short',
      activeSpeakingSec: 25,
      totalWordCount: 10,
      speedMetric: 60,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [
        {
          id: 't1',
          speaker: 'user',
          text: 'hi',
          durationSec: 2,
          hasAudioClip: false,
          timestampMs: 1000,
        },
      ],
    };
    useAppStore.getState().recordCompletedSession(shortSession, []);
    expect(useAppStore.getState().settings.completedSituationIds).not.toContain('en-a1-002');

    const longSession: SessionRecord = {
      ...shortSession,
      id: 'sess-long',
      activeSpeakingSec: 32,
    };
    useAppStore.getState().recordCompletedSession(longSession, []);
    expect(useAppStore.getState().settings.completedSituationIds).toContain('en-a1-002');
  });

  it('generates and persists a custom AI exam via dynamic import and resolves it cleanly', async () => {
    const evaluateJson = vi.fn().mockResolvedValueOnce({
      titleVi: 'Đề BJT AI Công sở',
      questions: [
        { qNum: 1, promptText: '{受付|うけつけ}での{挨拶|あいさつ}' },
        {
          qNum: 2,
          promptText: '{予定|よてい}をご{案内|あんない}ください',
          infoCard: {
            title: '{会議|かいぎ}',
            rows: [{ time: '10:00', label: '{打合|うちあ}わせ' }],
          },
        },
        { qNum: 3, promptText: '{納品|のうひん}のお{詫|わ}び' },
        { qNum: 4, promptText: '{業務|ぎょうむ}{効率|こうりつ}について' },
      ],
    });
    const restClient = {
      discoverModels: vi.fn(async () => makeDiscoveredModels()),
      evaluateJson,
    } as unknown as GeminiRestClient;

    const { db, adapters, packLoader } = await createHarness(restClient);
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    await useAppStore.getState().addAndTestApiKey('Main', 'AIzaTestKey123456789');

    const generated = await useAppStore.getState().generateCustomExam({
      examType: 'bjt',
      language: 'ja',
      topicHint: 'IT consulting',
    });

    expect(generated.examType).toBe('bjt');
    expect(generated.language).toBe('ja');
    expect(generated.questions).toHaveLength(4);
    expect(useAppStore.getState().settings.customExams?.some((e) => e.id === generated.id)).toBe(
      true,
    );
    expect(useAppStore.getState().examPacksById[generated.id]?.id).toBe(generated.id);
  });

  it('auto-loads static catalog in generateAiCatalogBatch so #1..#100 title dedupe works even before CatalogBrowser opens', async () => {
    const evaluateJson = vi.fn().mockResolvedValueOnce({
      situations: [
        {
          domain: 'food_shopping',
          titleVi: 'Đặt cà phê sáng', // matches en-a1-001 in un-preloaded catalog
          setting: 'Cafe',
          userRole: 'Khách',
          aiRole: 'Barista',
          goalVi: 'Gọi đồ',
          twists: ['T1', 'T2', 'T3'],
          starterSentences: ['S1', 'S2', 'S3'],
        },
        {
          domain: 'food_shopping',
          titleVi: 'Mua bánh mì buổi sáng',
          setting: 'Local bakery',
          userRole: 'Khách mua bánh',
          aiRole: 'Baker',
          goalVi: 'Chọn bánh và thanh toán.',
          twists: ['T1', 'T2', 'T3'],
          starterSentences: ['S1', 'S2', 'S3'],
        },
      ],
    });
    const restClient = {
      discoverModels: vi.fn(async () => makeDiscoveredModels()),
      evaluateJson,
    } as unknown as GeminiRestClient;

    const { db, adapters, packLoader } = await createHarness(restClient);
    openDbs.push(db);
    await useAppStore.getState().bootstrap(adapters, { packLoader, restClient });
    await useAppStore.getState().addAndTestApiKey('Main', 'AIzaTestKey123456789');

    expect(useAppStore.getState().catalogsByLanguage.en).toBeUndefined();
    const added = await useAppStore.getState().generateAiCatalogBatch({
      language: 'en',
      level: 'A1',
      domain: 'food_shopping',
    });

    expect(useAppStore.getState().catalogsByLanguage.en).toHaveLength(2);
    expect(added).toHaveLength(1);
    expect(added[0]?.titleVi).toBe('Mua bánh mì buổi sáng');
  });
});
