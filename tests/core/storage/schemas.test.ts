import { describe, it, expect } from 'vitest';
import {
  AppSettingsSchema,
  CatalogSituationSchema,
  ScenarioPackSchema,
  SessionRecordSchema,
  StudyPathLessonSchema,
  ExamPackSchema,
  EvaluationResultSchema,
  LanguageProfileSchema,
  PackManifestSchema,
  EncryptedVaultEnvelopeSchema,
  BackupExportPayloadSchema,
  SyncDeltaRequestSchema,
  WordLookupResultSchema,
  isSafePackAssetPath,
  isValidSyncEndpointUrl,
  parseWithSchema,
} from '../../../src/core/storage/schemas';
import { LingoAppError } from '../../../src/core/errors/AppError';
import type {
  AppSettings,
  BackupExportPayload,
  EncryptedVaultEnvelope,
  ExamPack,
  LanguageProfile,
  PackManifest,
  ScenarioPack,
  SyncDeltaRequest,
  WordLookupResult,
} from '../../../src/core/storage/types';

function makeValidSettings(): AppSettings {
  return {
    id: 'default',
    liveModelId: 'gemini-3.8-live',
    evaluatorModelId: 'gemini-3.8-flash',
    translateModelId: 'gemini-3.5-live-translate-preview',
    preferredLanguage: 'en',
    preferredTrack: 'everyday',
    preferredBand: 'B1',
    micMode: 'hands_free',
    a11yTapToTogglePtt: false,
    vadSilenceMs: 1200,
    slowModeRate: 1.0,
    transcriptLevel: 3,
    voiceByLanguage: { en: 'Aoede', zh: 'Puck' },
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: false,
    syncIncludeApiKeys: false,
    syncCursor: null,
    lastSyncedAt: null,
    updatedAt: 1_700_000_000_000,
  };
}

describe('storage schemas', () => {
  it('validates valid ScenarioPack and rejects invalid ScenarioPack with LL-CNT-702', () => {
    const validScenario: ScenarioPack = {
      id: 'en-everyday-coffee',
      language: 'en',
      track: 'everyday',
      minBand: 'A2',
      maxBand: 'B2',
      titleVi: 'Đặt cà phê buổi sáng',
      aiPersona: 'Friendly barista in a busy cafe',
      openingPrompt: 'Good morning! What can I get started for you today?',
      objectiveChecklist: ['Order a drink with size', 'Ask about milk alternatives'],
      warmupPhrases: [
        {
          phrase: 'oat milk latte',
          phonetics: '/oʊt mɪlk ˈlɑːteɪ/',
          meaningVi: 'cà phê sữa yến mạch',
          example: 'Could I have an iced oat milk latte, please?',
        },
      ],
      templates: [
        {
          pattern: 'Could I get a [size] [drink] with [option]?',
          hintVi: 'Cách gọi đồ uống lịch sự',
        },
      ],
      staticHints: ['Say the cup size first (small, medium, or large).'],
    };

    const parsed = parseWithSchema(ScenarioPackSchema, validScenario, 'LL-CNT-702');
    expect(parsed.id).toBe('en-everyday-coffee');

    const invalidScenario = { ...validScenario, objectiveChecklist: [] };
    expect(() => parseWithSchema(ScenarioPackSchema, invalidScenario, 'LL-CNT-702')).toThrowError(
      LingoAppError,
    );
    try {
      parseWithSchema(ScenarioPackSchema, invalidScenario, 'LL-CNT-702');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-CNT-702');
    }
  });

  it('validates ExamPack including TOEIC infoCard and rejects malformed ExamPack with LL-CNT-702', () => {
    const validExam: ExamPack = {
      id: 'toeic-speaking-01',
      examType: 'toeic_speaking',
      language: 'en',
      titleVi: 'TOEIC Speaking Test 01',
      questions: [
        {
          qNum: 3,
          partId: 'picture',
          turnControlMode: 'locked_timer',
          promptSource: 'ai_live',
          prepSeconds: 45,
          speakSeconds: 30,
          hasScratchpad: true,
          promptText: 'Describe the picture in as much detail as you can.',
          imageAssetPath: '/packs/images/toeic-q3.webp',
        },
        {
          qNum: 8,
          partId: 'info',
          turnControlMode: 'locked_timer',
          promptSource: 'ai_live',
          infoReadingSeconds: 45,
          sharedPrepGroupId: 'q8-q10',
          sharedPrepSeconds: 45,
          prepSeconds: 3,
          speakSeconds: 15,
          hasScratchpad: false,
          promptText: 'When does the morning workshop start?',
          infoCard: {
            title: 'Annual Design Workshop',
            subtitle: 'Room 204',
            rows: [{ time: '09:00 AM', label: 'Opening Keynote', note: 'Main Hall' }],
          },
        },
      ],
    };

    const parsed = parseWithSchema(ExamPackSchema, validExam, 'LL-CNT-702');
    expect(parsed.questions).toHaveLength(2);

    const invalidExam = { ...validExam, questions: [{ qNum: 0, partId: '' }] };
    try {
      parseWithSchema(ExamPackSchema, invalidExam, 'LL-CNT-702');
      expect.unreachable('Expected ExamPack validation to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-CNT-702');
    }
  });

  it('validates LanguageProfile, PackManifest, and WordLookupResult', () => {
    const profile: LanguageProfile = {
      code: 'zh',
      nameVi: 'Tiếng Trung',
      bcp47: 'cmn-CN',
      speedUnit: 'spm',
      phoneticsMode: 'pinyin_lazy',
      defaultVoiceName: 'Puck',
      bandOptions: ['HSK 2', 'HSK 3', 'HSK 4'],
      availableTracks: ['everyday', 'workplace'],
    };
    expect(parseWithSchema(LanguageProfileSchema, profile, 'LL-CNT-702').code).toBe('zh');

    const manifest: PackManifest = {
      version: 1,
      scenarios: [
        {
          id: 'en-everyday',
          language: 'en',
          track: 'everyday',
          path: '/packs/scenarios/en-everyday.json',
          count: 2,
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
    expect(parseWithSchema(PackManifestSchema, manifest, 'LL-CNT-702').exams).toHaveLength(1);

    const lookup: WordLookupResult = {
      phrase: 'negotiate',
      phonetics: '/nɪˈɡoʊʃieɪt/',
      meaningVi: 'đàm phán, thương lượng',
      example: 'We need to negotiate the delivery timeline.',
    };
    expect(parseWithSchema(WordLookupResultSchema, lookup, 'LL-CNT-702').meaningVi).toBe(
      'đàm phán, thương lượng',
    );
  });

  it('validates EncryptedVaultEnvelope with strict PBKDF2 600_000 iterations', () => {
    const envelope: EncryptedVaultEnvelope = {
      version: 1,
      algorithm: 'PBKDF2-AES-GCM',
      kdf: 'SHA-256',
      iterations: 600_000,
      saltBase64: 'c2FsdF8xNl9ieXRlcw==',
      ivBase64: 'aXZfMTJfYnl0ZXM=',
      ciphertextBase64: 'Y2lwaGVydGV4dA==',
    };
    expect(parseWithSchema(EncryptedVaultEnvelopeSchema, envelope, 'LL-DB-605').iterations).toBe(
      600_000,
    );

    const weakIterations = { ...envelope, iterations: 100_000 };
    try {
      parseWithSchema(EncryptedVaultEnvelopeSchema, weakIterations, 'LL-DB-605');
      expect.unreachable('Expected weak iterations to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-DB-605');
    }
  });

  it('validates BackupExportPayload and rejects invalid schema or unencrypted/mismatched key flags with LL-DB-605', () => {
    const validBackup: BackupExportPayload = {
      schemaVersion: 1,
      exportedAt: 1_700_000_000_000,
      includeApiKeys: false,
      settings: makeValidSettings(),
      sessions: [
        {
          id: 'sess-1',
          createdAt: 1_700_000_000_000,
          updatedAt: 1_700_000_010_000,
          language: 'en',
          track: 'everyday',
          mode: 'roleplay',
          targetBand: 'B1',
          modelUsed: 'gemini-3.8-live',
          scenarioId: 'en-everyday-coffee',
          topicTitle: 'Coffee Order',
          activeSpeakingSec: 12,
          totalWordCount: 30,
          speedMetric: 150,
          speedUnit: 'wpm',
          fillerCount: 1,
          injectedMistakeIds: [],
          turns: [
            {
              id: 't1',
              speaker: 'user',
              text: 'I would like a latte.',
              durationSec: 4,
              hasAudioClip: true,
              timestampMs: 1_700_000_001_000,
            },
          ],
          evaluation: {
            overallBand: 'B1',
            cefrEquivalent: 'B1',
            dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 6, maxScore: 9 }],
            audioPronunciationNotesVi: 'Phát âm rõ ràng.',
            contextualFillerCount: 1,
            upgradeLadder: [],
            extractedMistakes: [],
            resolvedMistakeIds: [],
          },
        },
      ],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    };

    expect(
      parseWithSchema(BackupExportPayloadSchema, validBackup, 'LL-DB-605').includeApiKeys,
    ).toBe(false);

    // includeApiKeys: true without encryptedApiKeys must fail
    const missingEncryptedKeys = { ...validBackup, includeApiKeys: true };
    try {
      parseWithSchema(BackupExportPayloadSchema, missingEncryptedKeys, 'LL-DB-605');
      expect.unreachable('Expected includeApiKeys=true without encryptedApiKeys to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-DB-605');
    }

    // includeApiKeys: false with encryptedApiKeys present must also fail
    const unexpectedKeys = {
      ...validBackup,
      includeApiKeys: false,
      encryptedApiKeys: {
        version: 1,
        algorithm: 'PBKDF2-AES-GCM',
        kdf: 'SHA-256',
        iterations: 600_000,
        saltBase64: 'c2FsdA==',
        ivBase64: 'aXY=',
        ciphertextBase64: 'Y3Q=',
      },
    };
    try {
      parseWithSchema(BackupExportPayloadSchema, unexpectedKeys, 'LL-DB-605');
      expect.unreachable('Expected includeApiKeys=false with encryptedApiKeys to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-DB-605');
    }

    // Wrong schemaVersion must fail with LL-DB-605
    const wrongVersion = { ...validBackup, schemaVersion: 99 };
    try {
      parseWithSchema(BackupExportPayloadSchema, wrongVersion, 'LL-DB-605');
      expect.unreachable('Expected wrong schemaVersion to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-DB-605');
    }
  });

  it('validates SyncDeltaRequest limits (max 100 upserts, limit <= 200)', () => {
    const req: SyncDeltaRequest = {
      cursor: '1700000000000:settings:default',
      limit: 200,
      upserts: [
        {
          entityType: 'settings',
          entityId: 'default',
          payloadJson: '{"id":"default"}',
          updatedAt: 1_700_000_000_000,
        },
      ],
    };

    expect(parseWithSchema(SyncDeltaRequestSchema, req, 'LL-SYNC-805').limit).toBe(200);

    const tooMany = {
      cursor: null,
      limit: 201,
      upserts: [],
    };
    try {
      parseWithSchema(SyncDeltaRequestSchema, tooMany, 'LL-SYNC-805');
      expect.unreachable('Expected limit > 200 to fail');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-SYNC-805');
    }
  });

  it('rejects prototype-polluting record keys in AppSettingsSchema and validates syncEndpointUrl', () => {
    const base = makeValidSettings();
    const protoVoiceJson = '{"__proto__":{"polluted":true}}';
    const withProtoVoice = { ...base, voiceByLanguage: JSON.parse(protoVoiceJson) };
    expect(() => parseWithSchema(AppSettingsSchema, withProtoVoice, 'LL-DB-605')).toThrowError(
      LingoAppError,
    );

    const withConstructorProgress = {
      ...base,
      studyPathProgress: {
        constructor: { completedLessonIds: ['l1'], updatedAt: 1000 },
      },
    };
    expect(() =>
      parseWithSchema(AppSettingsSchema, withConstructorProgress, 'LL-DB-605'),
    ).toThrowError(LingoAppError);

    expect(isValidSyncEndpointUrl('/api/sync', false)).toBe(true);
    expect(isValidSyncEndpointUrl('https://sync.example.com/api/sync', false)).toBe(true);
    expect(isValidSyncEndpointUrl('http://localhost:8788/api/sync', true)).toBe(true);
    expect(isValidSyncEndpointUrl('http://127.0.0.1:8788/api/sync', true)).toBe(true);
    expect(isValidSyncEndpointUrl('http://localhost:8788/api/sync', false)).toBe(false);
    expect(isValidSyncEndpointUrl('http://remote.example.com/api/sync', true)).toBe(false);
    expect(isValidSyncEndpointUrl('//evil.example/api/sync', true)).toBe(false);
    expect(isValidSyncEndpointUrl('/api/../secret', true)).toBe(false);
    expect(isValidSyncEndpointUrl('javascript:alert(1)', true)).toBe(false);

    expect(() =>
      parseWithSchema(
        AppSettingsSchema,
        { ...base, syncEndpointUrl: 'http://insecure.example.com/api/sync' },
        'LL-DB-605',
      ),
    ).toThrowError(LingoAppError);
  });

  it('normalizes null optional LLM fields to undefined, supports partialSampleWarning, and enforces /packs/ prefix', () => {
    const evalParsed = parseWithSchema(
      EvaluationResultSchema,
      {
        overallBand: '140',
        cefrEquivalent: 'B2',
        scaledNumericScore: null,
        dimensions: [{ key: 'part1', labelVi: 'Q1-Q2', score: 3, maxScore: 3 }],
        audioPronunciationNotesVi: 'Tốt',
        contextualFillerCount: null,
        partialSampleWarning: true,
        upgradeLadder: [],
        extractedMistakes: [],
        resolvedMistakeIds: [],
      },
      'LL-EVAL-502',
    );
    expect(evalParsed.scaledNumericScore).toBeUndefined();
    expect(evalParsed.contextualFillerCount).toBeUndefined();
    expect(evalParsed.partialSampleWarning).toBe(true);

    const lookupParsed = parseWithSchema(
      WordLookupResultSchema,
      {
        phrase: 'resilient',
        phonetics: null,
        meaningVi: 'kiên cường',
        example: null,
      },
      'LL-EVAL-502',
    );
    expect(lookupParsed.phonetics).toBeUndefined();
    expect(lookupParsed.example).toBeUndefined();

    expect(() =>
      parseWithSchema(
        PackManifestSchema,
        {
          version: 1,
          scenarios: [
            {
              id: 'bad',
              language: 'en',
              track: 'everyday',
              path: 'scenarios/en-everyday.json',
            },
          ],
          exams: [],
        },
        'LL-CNT-702',
      ),
    ).toThrowError(LingoAppError);

    expect(() =>
      parseWithSchema(
        ExamPackSchema,
        {
          id: 'toeic',
          examType: 'toeic_speaking',
          language: 'en',
          titleVi: 'TOEIC',
          questions: [
            {
              qNum: 3,
              partId: 'picture',
              prepSeconds: 45,
              speakSeconds: 30,
              hasScratchpad: true,
              promptText: 'Describe',
              imageAssetPath: 'https://evil.example/a.webp',
            },
          ],
        },
        'LL-CNT-702',
      ),
    ).toThrowError(LingoAppError);

    expect(isSafePackAssetPath('/packs/images/toeic-q3.webp')).toBe(true);
    expect(isSafePackAssetPath(' /packs/images/toeic-q3.webp')).toBe(false);
    expect(isSafePackAssetPath('/packs/images/toeic-q3.webp ')).toBe(false);
    expect(() =>
      parseWithSchema(
        PackManifestSchema,
        {
          version: 1,
          scenarios: [
            {
              id: 'untrimmed',
              language: 'en',
              track: 'everyday',
              path: ' /packs/scenarios/en-everyday.json',
            },
          ],
          exams: [],
        },
        'LL-CNT-702',
      ),
    ).toThrowError(LingoAppError);
  });

  it('validates M4 catalog, studyPath situationId, bounded customExams, and nullable session/eval fields', () => {
    const validSituation = {
      id: 'en-a1-001',
      num: 1,
      language: 'en',
      level: 'A1',
      domain: 'daily_life',
      titleVi: 'Giới thiệu bản thân',
      setting: 'Coffee shop',
      userRole: 'Học viên',
      aiRole: 'Barista',
      goalVi: 'Nói tên và gọi đồ uống',
      twists: ['Hết sữa tươi', 'Quán đông', 'Quên ví'],
      starterSentences: ['Hi there.', 'I would like coffee.', 'Thank you!'],
      recommendedModes: ['reflex', 'pronunciation', 'retell'],
    };
    expect(CatalogSituationSchema.parse(validSituation).id).toBe('en-a1-001');

    expect(
      StudyPathLessonSchema.parse({
        id: 'en-sp-01',
        order: 1,
        titleVi: 'Lesson 1',
        goalVi: 'Goal',
        track: 'beginner',
        mode: 'reflex',
        targetBand: 'A1',
        situationId: 'en-a1-001',
        estimatedMinutes: 5,
      }).situationId,
    ).toBe('en-a1-001');

    expect(
      PackManifestSchema.parse({
        version: 1,
        scenarios: [],
        exams: [],
        catalogs: [
          { id: 'en-catalog', language: 'en', path: '/packs/catalog/en-catalog.json', count: 600 },
        ],
      }).catalogs,
    ).toHaveLength(1);

    const parsedEval = EvaluationResultSchema.parse({
      overallBand: 'B1',
      cefrEquivalent: 'B1',
      dimensions: [],
      audioPronunciationNotesVi: 'Tốt',
      upgradeLadder: [],
      extractedMistakes: [],
      resolvedMistakeIds: [],
      pronunciationSentenceResults: null,
      retellKeyPointsCovered: null,
    });
    expect(parsedEval.pronunciationSentenceResults).toBeUndefined();
    expect(parsedEval.retellKeyPointsCovered).toBeUndefined();

    const parsedSession = SessionRecordSchema.parse({
      id: 's1',
      createdAt: 100,
      updatedAt: 200,
      language: 'en',
      track: 'everyday',
      mode: 'retell',
      targetBand: 'B1',
      modelUsed: 'gemini-3.8-live',
      scenarioId: 'en-b1-001',
      topicTitle: 'Retell',
      activeSpeakingSec: 65,
      totalWordCount: 90,
      speedMetric: 100,
      speedUnit: 'wpm',
      fillerCount: 1,
      injectedMistakeIds: [],
      turns: [],
      situationId: null,
      twistApplied: null,
      reflexMetrics: null,
      pronunciationMetrics: null,
    });
    expect(parsedSession.situationId).toBeUndefined();
    expect(parsedSession.reflexMetrics).toBeUndefined();

    // Enforce max 8 customExams bound in AppSettingsSchema
    const exam = {
      id: 'ex-1',
      examType: 'ielts_speaking',
      language: 'en',
      titleVi: 'Mock',
      questions: [
        {
          qNum: 1,
          partId: 'p1',
          prepSeconds: 0,
          speakSeconds: 30,
          hasScratchpad: false,
          promptText: 'Tell me about your hobby.',
        },
      ],
    };
    const settingsOk = AppSettingsSchema.parse({
      ...makeValidSettings(),
      dailySpeakingGoalMinutes: 15,
      customExams: Array.from({ length: 8 }, (_, idx) => ({ ...exam, id: `ex-${idx}` })),
    });
    expect(settingsOk.customExams).toHaveLength(8);
    expect(() =>
      AppSettingsSchema.parse({
        ...makeValidSettings(),
        customExams: Array.from({ length: 9 }, (_, idx) => ({ ...exam, id: `ex-${idx}` })),
      }),
    ).toThrow();
  });
});
