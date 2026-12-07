import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { IndexedDbAdapter } from '../../../src/adapters/web/IndexedDbAdapter';
import { WebCryptoKeyVault } from '../../../src/adapters/web/WebCryptoKeyVault';
import {
  PBKDF2_ITERATIONS,
  encryptVaultPayload,
  decryptVaultPayload,
  buildBackupPayload,
} from '../../../src/core/storage/BackupCrypto';
import { ApiKeyProfileSchema, BackupExportPayloadSchema } from '../../../src/core/storage/schemas';
import { LingoAppError } from '../../../src/core/errors/AppError';
import type { ApiKeyProfile, AppSettings, SessionRecord } from '../../../src/core/storage/types';

function makeMockKeys(): ApiKeyProfile[] {
  return [
    {
      id: 'key-1',
      label: 'Test Key 1',
      apiKey: 'AIzaSyTEST_MOCK_KEY_ALPHA_1234567890',
      isActive: true,
      discoveredLiveModels: ['gemini-3.8-live'],
      discoveredEvalModels: ['gemini-3.8-flash'],
      updatedAt: 1_700_000_000_000,
    },
    {
      id: 'key-2',
      label: 'Test Key 2',
      apiKey: 'AIzaSyTEST_MOCK_KEY_BETA_0987654321',
      isActive: false,
      discoveredLiveModels: [],
      discoveredEvalModels: [],
      updatedAt: 1_700_000_001_000,
    },
  ];
}

function makeBaseSettings(): AppSettings {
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
    transcriptLevel: 2,
    voiceByLanguage: { en: 'Aoede' },
    audioQuotaMb: 50,
    maxAudioSessions: 15,
    syncEnabled: true,
    syncIncludeApiKeys: false,
    syncEndpointUrl: 'https://lingo.example.pages.dev/api/sync',
    syncCursor: null,
    lastSyncedAt: null,
    updatedAt: 1_700_000_000_000,
  };
}

describe('BackupCrypto (TC-34)', () => {
  it('uses 600_000 PBKDF2 iterations', () => {
    expect(PBKDF2_ITERATIONS).toBe(600_000);
  });

  it('omits encryptedApiKeys and strips accidental syncToken/wrappingKey/apiKey secrets when includeApiKeys is false', async () => {
    const dirtySettings = {
      ...makeBaseSettings(),
      syncToken: 'SUPER_SECRET_SYNC_TOKEN',
      SYNC_TOKEN: 'SUPER_SECRET_SYNC_TOKEN_UPPER',
      wrappingKey: { secret: 'non-extractable-key' },
      passphrase: 'leaky-passphrase',
      apiKey: 'AIzaSyTEST_MOCK_KEY_ACCIDENTAL_LEAK',
    } as unknown as AppSettings;

    const payload = await buildBackupPayload({
      settings: dirtySettings,
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      includeApiKeys: false,
      apiKeys: makeMockKeys(),
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.includeApiKeys).toBe(false);
    expect(payload.encryptedApiKeys).toBeUndefined();
    expect(Object.hasOwn(payload, 'encryptedApiKeys')).toBe(false);

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('encryptedApiKeys');
    expect(serialized).not.toContain('AIzaSyTEST_MOCK_KEY');
    expect(serialized).not.toContain('SUPER_SECRET_SYNC_TOKEN');
    expect(serialized).not.toContain('wrappingKey');
    expect(serialized).not.toContain('syncToken');
    expect(serialized).not.toContain('leaky-passphrase');
    expect(BackupExportPayloadSchema.parse(payload).includeApiKeys).toBe(false);
  });

  it('omits encryptedApiKeys when no passphrase is supplied even if includeApiKeys was omitted or true', async () => {
    const payload = await buildBackupPayload({
      settings: makeBaseSettings(),
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
      includeApiKeys: true,
      apiKeys: makeMockKeys(),
    });

    expect(payload.includeApiKeys).toBe(false);
    expect(payload.encryptedApiKeys).toBeUndefined();
    expect(JSON.stringify(payload)).not.toContain('AIzaSyTEST_MOCK_KEY');
  });

  it('encrypts with PBKDF2-AES-GCM (600_000 iterations), roundtrips keys, and uses fresh salt/iv per call', async () => {
    const keys = makeMockKeys();
    const passphrase = 'correct-horse-battery-staple';

    const payload = await buildBackupPayload(
      {
        settings: makeBaseSettings(),
        sessions: [],
        mistakes: [],
        phrasebook: [],
        customScenarios: [],
        includeApiKeys: true,
        apiKeys: keys,
      },
      passphrase,
    );

    expect(payload.includeApiKeys).toBe(true);
    expect(payload.encryptedApiKeys).toBeDefined();
    expect(payload.encryptedApiKeys?.version).toBe(1);
    expect(payload.encryptedApiKeys?.algorithm).toBe('PBKDF2-AES-GCM');
    expect(payload.encryptedApiKeys?.kdf).toBe('SHA-256');
    expect(payload.encryptedApiKeys?.iterations).toBe(600_000);

    // Ciphertext must not contain plaintext API key
    expect(JSON.stringify(payload)).not.toContain('AIzaSyTEST_MOCK_KEY');
    expect(BackupExportPayloadSchema.parse(payload).includeApiKeys).toBe(true);

    const decrypted = await decryptVaultPayload(payload.encryptedApiKeys!, passphrase);
    expect(decrypted).toEqual(keys);

    // Fresh salt & IV on each encryption
    const secondEnvelope = await encryptVaultPayload(keys, passphrase);
    expect(secondEnvelope.saltBase64).not.toBe(payload.encryptedApiKeys?.saltBase64);
    expect(secondEnvelope.ivBase64).not.toBe(payload.encryptedApiKeys?.ivBase64);
  }, 15_000);

  it('rejects wrong passphrase with LL-AUTH-105 by default or LL-SYNC-804 when specified', async () => {
    const envelope = await encryptVaultPayload(makeMockKeys(), 'right-passphrase');

    try {
      await decryptVaultPayload(envelope, 'wrong-passphrase');
      expect.unreachable('Expected wrong passphrase to throw LL-AUTH-105');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-AUTH-105');
    }

    try {
      await decryptVaultPayload(envelope, 'wrong-passphrase', 'LL-SYNC-804');
      expect.unreachable('Expected wrong passphrase to throw LL-SYNC-804');
    } catch (err) {
      expect(err).toBeInstanceOf(LingoAppError);
      expect((err as LingoAppError).code).toBe('LL-SYNC-804');
    }

    await expect(encryptVaultPayload(makeMockKeys(), '')).rejects.toMatchObject({
      code: 'LL-AUTH-105',
    });
    await expect(decryptVaultPayload(envelope, '')).rejects.toMatchObject({
      code: 'LL-AUTH-105',
    });
  }, 15_000);

  it('deep-clones settings studyPathProgress, sessions, mistakes, phrasebook, and customScenarios cleanly', async () => {
    const settings: AppSettings = {
      ...makeBaseSettings(),
      studyPathProgress: {
        beginner: { completedLessonIds: ['l1'], updatedAt: 1_700_000_000_100 },
      },
    };

    const payload = await buildBackupPayload({
      settings,
      sessions: [
        {
          id: 's1',
          createdAt: 1000,
          updatedAt: 2000,
          language: 'en',
          track: 'everyday',
          mode: 'roleplay',
          targetBand: 'B1',
          modelUsed: 'gemini-3.8-live',
          scenarioId: 'sc1',
          topicTitle: 'Topic',
          activeSpeakingSec: 10,
          totalWordCount: 20,
          speedMetric: 120,
          speedUnit: 'wpm',
          fillerCount: 0,
          injectedMistakeIds: ['m1'],
          turns: [
            {
              id: 't1',
              speaker: 'user',
              text: 'Hello',
              durationSec: 2,
              hasAudioClip: false,
              timestampMs: 1100,
            },
          ],
        },
      ],
      mistakes: [
        {
          id: 'm1',
          language: 'en',
          category: 'grammar_tense',
          patternSummary: 'Past tense',
          userUtterance: 'I go yesterday',
          correctedUtterance: 'I went yesterday',
          explanationVi: 'Dùng thì quá khứ',
          occurrences: 1,
          resolvedCount: 0,
          status: 'open',
          lastSeenAt: 1500,
          updatedAt: 1500,
        },
      ],
      phrasebook: [
        {
          id: 'p1',
          language: 'en',
          phrase: 'take a rain check',
          meaningVi: 'hẹn dịp khác',
          targetBand: 'B2',
          createdAt: 1600,
          updatedAt: 1600,
        },
      ],
      customScenarios: [
        {
          id: 'cs1',
          createdAt: 1700,
          updatedAt: 1700,
          pack: {
            id: 'cs1',
            language: 'en',
            track: 'byo',
            minBand: 'B1',
            maxBand: 'B2',
            titleVi: 'Custom',
            aiPersona: 'Interviewer',
            openingPrompt: 'Hi!',
            objectiveChecklist: ['Introduce yourself'],
            warmupPhrases: [
              { phrase: 'background', meaningVi: 'nền tảng', example: 'My background is...' },
            ],
            templates: [{ pattern: 'I have worked on...', hintVi: 'Kinh nghiệm' }],
            staticHints: ['Speak clearly'],
          },
        },
      ],
    });

    // Mutating original structures must not mutate payload
    settings.studyPathProgress!.beginner.completedLessonIds.push('l2');
    expect(payload.settings.studyPathProgress?.beginner.completedLessonIds).toEqual(['l1']);
    expect(payload.sessions).toHaveLength(1);
    expect(payload.mistakes).toHaveLength(1);
    expect(payload.phrasebook).toHaveLength(1);
    expect(payload.customScenarios).toHaveLength(1);
    expect(BackupExportPayloadSchema.parse(payload).customScenarios).toHaveLength(1);
  });

  it('deep-clones session.evaluation (dimensions, upgradeLadder, extractedMistakes, resolvedMistakeIds)', async () => {
    const session: SessionRecord = {
      id: 's-eval',
      createdAt: 1000,
      updatedAt: 2000,
      language: 'en',
      track: 'everyday',
      mode: 'roleplay',
      targetBand: '6.5',
      modelUsed: 'gemini-3.8-live',
      scenarioId: 'sc1',
      topicTitle: 'Topic',
      activeSpeakingSec: 15,
      totalWordCount: 30,
      speedMetric: 120,
      speedUnit: 'wpm',
      fillerCount: 1,
      injectedMistakeIds: ['m1'],
      turns: [],
      evaluation: {
        overallBand: '6.5',
        cefrEquivalent: 'B2',
        dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 7, maxScore: 10 }],
        audioPronunciationNotesVi: 'Tốt',
        contextualFillerCount: 1,
        upgradeLadder: [
          {
            userSaid: 'I go home',
            naturalTargetBand: 'I went home',
            plusOneBand: 'I headed home',
            whyBetterVi: 'Quá khứ',
          },
        ],
        extractedMistakes: [
          {
            category: 'grammar_tense',
            patternSummary: 'Past tense',
            userUtterance: 'I go home',
            correctedUtterance: 'I went home',
            explanationVi: 'Dùng quá khứ',
          },
        ],
        resolvedMistakeIds: ['m1'],
      },
    };

    const payload = await buildBackupPayload({
      settings: makeBaseSettings(),
      sessions: [session],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    });

    session.evaluation!.dimensions[0].score = 1;
    session.evaluation!.dimensions.push({
      key: 'lexical',
      labelVi: 'Từ vựng',
      score: 2,
      maxScore: 10,
    });
    session.evaluation!.upgradeLadder[0].userSaid = 'MUTATED';
    session.evaluation!.extractedMistakes[0].patternSummary = 'MUTATED';
    session.evaluation!.resolvedMistakeIds.push('m-mutated');

    const clonedEval = payload.sessions[0].evaluation!;
    expect(clonedEval.dimensions).toHaveLength(1);
    expect(clonedEval.dimensions[0].score).toBe(7);
    expect(clonedEval.upgradeLadder[0].userSaid).toBe('I go home');
    expect(clonedEval.extractedMistakes[0].patternSummary).toBe('Past tense');
    expect(clonedEval.resolvedMistakeIds).toEqual(['m1']);
  });

  it('roundtrips WebCryptoKeyVault.exportRawKeys() -> buildBackupPayload() -> decryptVaultPayload() -> importRawKeys()', async () => {
    const db1 = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db1.open();
    const vault1 = new WebCryptoKeyVault(db1);
    const rawKey = 'AIzaSyTEST_MOCK_KEY_ROUNDTRIP_123456';

    await vault1.saveKey({
      id: 'k-rt',
      label: 'Roundtrip Key',
      apiKey: rawKey,
      isActive: true,
      discoveredLiveModels: ['gemini-3.8-live'],
      discoveredEvalModels: ['gemini-3.8-flash'],
      updatedAt: 1_700_000_005_000,
    });

    const exported = await vault1.exportRawKeys();
    const payload = await buildBackupPayload(
      {
        settings: makeBaseSettings(),
        sessions: [],
        mistakes: [],
        phrasebook: [],
        customScenarios: [],
        includeApiKeys: true,
        apiKeys: exported,
      },
      'roundtrip-passphrase',
    );

    const decrypted = await decryptVaultPayload(payload.encryptedApiKeys!, 'roundtrip-passphrase');
    expect(decrypted).toHaveLength(1);
    expect(decrypted[0].apiKey).toBe(rawKey);
    expect(Object.hasOwn(decrypted[0], 'rawApiKey')).toBe(false);
    expect(ApiKeyProfileSchema.parse(decrypted[0]).id).toBe('k-rt');

    const db2 = new IndexedDbAdapter({ idbFactory: new IDBFactory() });
    await db2.open();
    const vault2 = new WebCryptoKeyVault(db2);
    await vault2.importRawKeys(decrypted.map((p) => ({ ...p, rawApiKey: p.apiKey })));

    const active2 = await vault2.getActiveKey();
    expect(active2?.profile.id).toBe('k-rt');
    expect(active2?.rawApiKey).toBe(rawKey);

    db1.close();
    db2.close();
  }, 15_000);

  it('rejects decrypted vault payloads whose elements fail ApiKeyProfileSchema', async () => {
    const malformedProfiles = [
      { id: '', label: 'Bad', apiKey: '', isActive: 'yes' },
    ] as unknown as ApiKeyProfile[];

    const envelope = await encryptVaultPayload(malformedProfiles, 'schema-guard-passphrase');
    await expect(
      decryptVaultPayload(envelope, 'schema-guard-passphrase', 'LL-SYNC-804'),
    ).rejects.toMatchObject({
      code: 'LL-SYNC-804',
    });
  }, 15_000);

  it('strips prototype-polluting keys from voiceByLanguage and studyPathProgress during sanitizeSettingsForBackup', async () => {
    const dirtySettings = {
      ...makeBaseSettings(),
      voiceByLanguage: JSON.parse('{"en":"Aoede","__proto__":"evil","constructor":"evil2"}'),
      studyPathProgress: JSON.parse(
        '{"beginner":{"completedLessonIds":["l1"],"updatedAt":100},"prototype":{"completedLessonIds":["bad"],"updatedAt":200}}',
      ),
    } as AppSettings;

    const payload = await buildBackupPayload({
      settings: dirtySettings,
      sessions: [],
      mistakes: [],
      phrasebook: [],
      customScenarios: [],
    });

    expect(Object.keys(payload.settings.voiceByLanguage)).toEqual(['en']);
    expect(Object.keys(payload.settings.studyPathProgress ?? {})).toEqual(['beginner']);
    expect(BackupExportPayloadSchema.parse(payload).settings.voiceByLanguage).toEqual({
      en: 'Aoede',
    });
  });

  it('preserves and deep-clones M4 settings, session metrics, evaluation fields, and catalogMeta', async () => {
    const settings: AppSettings = {
      ...makeBaseSettings(),
      dailySpeakingGoalMinutes: 15,
      completedSituationIds: ['en-a1-001'],
      favoriteSituationIds: ['en-b1-007'],
      correctionIntensity: 'strict',
      aiPaceStyle: 'fast_challenging',
      personaMood: 'skeptical',
      customExams: [
        {
          id: 'custom-ielts-1',
          examType: 'ielts_speaking',
          language: 'en',
          titleVi: 'AI IELTS Mock 1',
          questions: [
            {
              qNum: 1,
              partId: 'part1',
              prepSeconds: 0,
              speakSeconds: 30,
              hasScratchpad: false,
              cueCardBullets: ['Point A'],
              promptText: 'Describe your hometown.',
              infoCard: {
                title: 'Schedule',
                rows: [{ time: '09:00', label: 'Briefing' }],
              },
            },
          ],
        },
      ],
    };

    const session: SessionRecord = {
      id: 's-m4',
      createdAt: 1000,
      updatedAt: 2000,
      language: 'en',
      track: 'workplace',
      mode: 'pronunciation',
      targetBand: 'B1',
      modelUsed: 'gemini-3.8-live',
      scenarioId: 'en-b1-001',
      situationId: 'en-b1-001',
      twistApplied: 'Unexpected twist',
      topicTitle: 'M4 Topic',
      activeSpeakingSec: 75,
      totalWordCount: 120,
      speedMetric: 110,
      speedUnit: 'wpm',
      fillerCount: 0,
      injectedMistakeIds: [],
      turns: [],
      reflexMetrics: {
        turnTimeLimitSec: 12,
        totalTurns: 5,
        onTimeTurns: 4,
        avgResponseLatencyMs: 2100,
      },
      pronunciationMetrics: {
        sentences: [{ promptText: 'Hello world', attempts: 2, passed: true }],
        passedCount: 1,
        totalSentences: 1,
      },
      evaluation: {
        overallBand: 'B1',
        cefrEquivalent: 'B1',
        dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 8, maxScore: 10 }],
        audioPronunciationNotesVi: 'Rõ âm cuối',
        upgradeLadder: [],
        extractedMistakes: [],
        resolvedMistakeIds: [],
        pronunciationSentenceResults: [
          { promptText: 'Hello world', passed: true, feedbackVi: 'Tốt' },
        ],
        retellKeyPointsCovered: {
          covered: 2,
          total: 3,
          missedPointsVi: ['Thiếu kết luận'],
        },
      },
    };

    const customScenario = {
      id: 'en-b1-101',
      createdAt: 1500,
      updatedAt: 1500,
      pack: {
        id: 'en-b1-101',
        language: 'en',
        track: 'everyday' as const,
        minBand: 'B1',
        maxBand: 'B1',
        titleVi: 'AI Situation 101',
        aiPersona: 'Partner',
        openingPrompt: 'Hi',
        objectiveChecklist: ['Goal'],
        warmupPhrases: [],
        templates: [],
        staticHints: ['Hint'],
        catalogMeta: {
          id: 'en-b1-101',
          num: 101,
          language: 'en',
          level: 'B1' as const,
          domain: 'daily_life' as const,
          titleVi: 'AI Situation 101',
          setting: 'Cafe',
          userRole: 'Khách',
          aiRole: 'Barista',
          goalVi: 'Đặt đồ uống',
          twists: ['T1', 'T2', 'T3'] as [string, string, string],
          starterSentences: ['S1', 'S2', 'S3'] as [string, string, string],
          recommendedModes: ['roleplay' as const],
          isCustomAi: true,
        },
      },
    };

    const payload = await buildBackupPayload({
      settings,
      sessions: [session],
      mistakes: [],
      phrasebook: [],
      customScenarios: [customScenario],
    });

    // Mutate inputs after export; payload must stay isolated
    settings.completedSituationIds!.push('en-a1-999');
    settings.favoriteSituationIds!.push('en-a1-998');
    settings.customExams![0].questions[0].promptText = 'MUTATED';
    session.reflexMetrics!.onTimeTurns = 0;
    session.pronunciationMetrics!.sentences[0].passed = false;
    session.evaluation!.retellKeyPointsCovered!.missedPointsVi.push('MUTATED');
    customScenario.pack.catalogMeta.twists[0] = 'MUTATED';

    expect(BackupExportPayloadSchema.parse(payload).settings.dailySpeakingGoalMinutes).toBe(15);
    expect(payload.settings.completedSituationIds).toEqual(['en-a1-001']);
    expect(payload.settings.favoriteSituationIds).toEqual(['en-b1-007']);
    expect(payload.settings.correctionIntensity).toBe('strict');
    expect(payload.settings.aiPaceStyle).toBe('fast_challenging');
    expect(payload.settings.personaMood).toBe('skeptical');
    expect(payload.settings.customExams?.[0].questions[0].promptText).toBe(
      'Describe your hometown.',
    );
    expect(payload.sessions[0].situationId).toBe('en-b1-001');
    expect(payload.sessions[0].twistApplied).toBe('Unexpected twist');
    expect(payload.sessions[0].reflexMetrics?.onTimeTurns).toBe(4);
    expect(payload.sessions[0].pronunciationMetrics?.sentences[0].passed).toBe(true);
    expect(payload.sessions[0].evaluation?.retellKeyPointsCovered?.missedPointsVi).toEqual([
      'Thiếu kết luận',
    ]);
    expect(payload.customScenarios[0].pack.catalogMeta?.twists[0]).toBe('T1');
  });
});
