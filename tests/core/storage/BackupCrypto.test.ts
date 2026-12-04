import { describe, it, expect } from 'vitest';
import {
  PBKDF2_ITERATIONS,
  encryptVaultPayload,
  decryptVaultPayload,
  buildBackupPayload,
} from '../../../src/core/storage/BackupCrypto';
import { BackupExportPayloadSchema } from '../../../src/core/storage/schemas';
import { LingoAppError } from '../../../src/core/errors/AppError';
import type { ApiKeyProfile, AppSettings } from '../../../src/core/storage/types';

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
});
