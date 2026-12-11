import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeminiRestClient } from '../../src/core/gemini/RestClient';
import type { PlacementOutcome } from '../../src/core/scoring/PlacementEvaluator';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type {
  ApiKeyProfile,
  AppSettings,
  JourneyAnchor,
  SessionRecord,
  TurnAudioBlob,
} from '../../src/core/storage/types';
import {
  resetAppStoreForTesting,
  useAppStore,
  type SetupAxisPatch,
} from '../../src/state/appStore';
import { computeSessionXpAward } from '../../src/core/scoring/xpProgress';
import { runEvaluatorAndPersist } from '../../src/state/evaluationRunner';
import {
  executePlacementEvaluation,
  placementJourneyAnchor,
} from '../../src/state/placementRunner';
import { createInitialPlacementState } from '../../src/state/sessionHelpers';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import type { PlacementRuntimeState } from '../../src/state/sessionTypes';

vi.mock('../../src/core/scoring/xpProgress', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/core/scoring/xpProgress')>();
  return { ...actual, computeSessionXpAward: vi.fn(actual.computeSessionXpAward) };
});

vi.mock('../../src/state/placementRunner', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/placementRunner')>()),
  executePlacementEvaluation: vi.fn(),
}));

const NOW = 5_000_000;

const KEY: ApiKeyProfile = {
  id: 'k1',
  label: 'Primary',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: [],
  discoveredEvalModels: ['gemini-eval-a'],
  discoveredTranslateModels: [],
  updatedAt: 1,
};

function makeAdapters() {
  const saveSettings = vi.fn<(settings: AppSettings) => Promise<void>>(async () => undefined);
  const saveSessionWithAudio = vi.fn<
    (session: SessionRecord, blobs: TurnAudioBlob[]) => Promise<unknown>
  >(async () => ({ evictedCount: 0, freedBytes: 0 }));
  const adapters = {
    target: 'web',
    localDb: {
      saveSettings,
      saveSessionWithAudio,
      upsertMistakes: vi.fn(async () => undefined),
    },
    keyStorage: {
      getActiveKey: vi.fn(async () => ({ profile: KEY, rawApiKey: 'unit-test-key-0000' })),
    },
  } as unknown as PlatformAdapters;
  return { adapters, saveSettings, saveSessionWithAudio };
}

/** App store with in-memory adapters and an empty manifest (no pack loads on axis changes). */
function setupApp(settings: Partial<AppSettings> = {}, sessions: SessionRecord[] = []) {
  const harness = makeAdapters();
  const current = useAppStore.getState();
  useAppStore.setState({
    adapters: harness.adapters,
    manifest: { version: 1, scenarios: [], exams: [] },
    settings: {
      ...current.settings,
      preferredLanguage: 'en',
      preferredTrack: 'everyday',
      preferredBand: 'B1',
      ...settings,
    },
    sessions,
  });
  return harness;
}

function journey(): AppSettings['speakingJourneyByLanguage'] {
  return useAppStore.getState().settings.speakingJourneyByLanguage;
}

// ---------------------------------------------------------------- placement anchor

const CLIP = { turnId: 't1', pcm16k: new Int16Array(1600) };

function placementState(clips: number, language = 'en'): PlacementRuntimeState {
  return {
    ...createInitialPlacementState(language),
    clips: Array.from({ length: clips }, (_, i) => ({ ...CLIP, turnId: `t${i}` })),
    activeSpeakingSec: clips > 0 ? 30 : 0,
  };
}

function mockPlacement(outcome: Partial<PlacementOutcome>) {
  vi.mocked(executePlacementEvaluation).mockImplementation(async ({ state }) => {
    const full: PlacementOutcome = {
      recommendedLevel: 'B1+',
      recommendedTrack: 'everyday',
      recommendedBand: 'B1',
      rationaleVi: 'ok',
      usedRestCall: true,
      ...outcome,
    };
    return { outcome: full, nextState: { ...state, status: 'completed', outcome: full } };
  });
}

async function runPlacement(opts: { skipped?: boolean; clips?: number; language?: string }) {
  useSessionStore.setState({ placementState: placementState(opts.clips ?? 3, opts.language) });
  return opts.skipped
    ? useSessionStore.getState().skipPlacement()
    : useSessionStore.getState().finishPlacement();
}

describe('placement journey anchor (WP-1.5c)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(executePlacementEvaluation).mockReset();
  });

  it('anchors a verified placement in the same settings write as the setup axis', async () => {
    const { saveSettings } = setupApp({ preferredBand: 'A2' });
    mockPlacement({ recommendedLevel: 'B1+', recommendedBand: 'B1' });

    await runPlacement({ clips: 3 });

    expect(journey()?.en).toEqual({ cefr: 'B1', anchoredAt: NOW, source: 'placement' });
    expect(useAppStore.getState().settings.preferredBand).toBe('B1');
    expect(saveSettings).toHaveBeenCalledTimes(1);
    const written = saveSettings.mock.calls[0]![0];
    expect(written.preferredBand).toBe('B1');
    expect(written.speakingJourneyByLanguage?.en).toEqual({
      cefr: 'B1',
      anchoredAt: NOW,
      source: 'placement',
    });
  });

  it('writes the anchor even when the recommended axis equals the current one', async () => {
    const { saveSettings } = setupApp({ preferredBand: 'B1' });
    mockPlacement({ recommendedLevel: 'B1+', recommendedBand: 'B1' });

    await runPlacement({ clips: 2 });

    expect(saveSettings).toHaveBeenCalledTimes(1);
    expect(journey()?.en?.source).toBe('placement');
  });

  it.each<[string, { skipped?: boolean; clips?: number; outcome: Partial<PlacementOutcome> }]>([
    ['skipped', { skipped: true, outcome: { usedRestCall: false, recommendedLevel: 'A0' } }],
    ['fallback', { outcome: { fallbackUsed: true } }],
    ['short audio', { outcome: { warningCode: 'LL-AUD-307' } }],
    ['no clips', { clips: 0, outcome: {} }],
    ['no REST call', { outcome: { usedRestCall: false } }],
  ])('does not write a placement anchor when %s', async (_label, { skipped, clips, outcome }) => {
    setupApp({ preferredBand: 'A2' });
    mockPlacement(outcome);

    await runPlacement({ skipped, clips });

    expect(journey()?.en).toBeUndefined();
  });

  it('keeps a verified placement anchor when a newer axis selection supersedes the request', async () => {
    const { saveSettings } = setupApp({ preferredBand: 'A2' });
    const store = useAppStore.getState();

    const anchored = store.selectSetupAxis({
      band: 'B1',
      journeyAnchor: { language: 'en', cefr: 'B1', source: 'placement' },
    });
    const newer = store.selectSetupAxis({ band: 'B2' });
    await Promise.all([anchored, newer]);

    await vi.waitFor(() =>
      expect(journey()?.en).toEqual({ cefr: 'B1', anchoredAt: NOW, source: 'placement' }),
    );
    expect(useAppStore.getState().settings.preferredBand).toBe('B2');
    const lastWrite = saveSettings.mock.calls.at(-1)![0];
    expect(lastWrite.preferredBand).toBe('B2');
    expect(lastWrite.speakingJourneyByLanguage?.en?.source).toBe('placement');
  });

  it('keeps the evaluated level for a custom language (no band floor) and maps B1+ to B1', () => {
    const outcome: PlacementOutcome = {
      recommendedLevel: 'B2',
      recommendedTrack: 'everyday',
      recommendedBand: 'B2',
      rationaleVi: 'ok',
      usedRestCall: true,
    };
    expect(placementJourneyAnchor(placementState(2, 'vi-custom'), false, outcome)).toEqual({
      language: 'vi-custom',
      cefr: 'B2',
      source: 'placement',
    });
    expect(
      placementJourneyAnchor(placementState(2, 'zh'), false, {
        ...outcome,
        recommendedLevel: 'B1+',
      })?.cefr,
    ).toBe('B1');
  });

  it('a skipped or failed placement leaves the self anchor alone', async () => {
    const self: JourneyAnchor = { cefr: 'B2', anchoredAt: 100, source: 'self' };
    setupApp({ preferredBand: 'B2', speakingJourneyByLanguage: { en: self } });
    mockPlacement({
      usedRestCall: false,
      recommendedLevel: 'A0',
      recommendedTrack: 'beginner',
      recommendedBand: 'A0',
    });
    await runPlacement({ skipped: true });
    expect(useAppStore.getState().settings.preferredBand).toBe('A0');
    expect(journey()?.en).toEqual(self);

    mockPlacement({ fallbackUsed: true, recommendedLevel: 'A2', recommendedBand: 'A2' });
    await runPlacement({ clips: 3 });
    expect(useAppStore.getState().settings.preferredBand).toBe('A2');
    expect(journey()?.en).toEqual(self);
  });

  it('never lowers a verified anchor via placement', async () => {
    const existing: JourneyAnchor = { cefr: 'C1', anchoredAt: 100, source: 'checkpoint' };
    setupApp({ speakingJourneyByLanguage: { en: existing } });
    mockPlacement({ recommendedLevel: 'A2', recommendedBand: 'A2', recommendedTrack: 'everyday' });

    await runPlacement({ clips: 3 });

    expect(journey()?.en).toEqual(existing);
    expect(useAppStore.getState().settings.preferredBand).toBe('A2'); // the target band still follows
  });

  it('keeps anchoredAt when the placement confirms the current level', async () => {
    setupApp({
      speakingJourneyByLanguage: { en: { cefr: 'B1', anchoredAt: 100, source: 'self' } },
    });
    mockPlacement({ recommendedLevel: 'B1+', recommendedBand: 'B1' });

    await runPlacement({ clips: 3 });

    expect(journey()?.en).toEqual({ cefr: 'B1', anchoredAt: 100, source: 'placement' });
  });

  it('replaces a self anchor at another level and starts a new stage', async () => {
    setupApp({
      speakingJourneyByLanguage: {
        en: { cefr: 'C1', anchoredAt: 100, source: 'self' },
        zh: { cefr: 'A1', anchoredAt: 50, source: 'self' },
      },
    });
    mockPlacement({ recommendedLevel: 'A2', recommendedBand: 'A2' });

    await runPlacement({ clips: 3 });

    expect(journey()).toEqual({
      en: { cefr: 'A2', anchoredAt: NOW, source: 'placement' },
      zh: { cefr: 'A1', anchoredAt: 50, source: 'self' },
    });
  });
});

// ---------------------------------------------------------------- self anchor + band edits

describe('self journey anchor (WP-1.5c)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ensureJourneyAnchor derives and persists a self anchor once per language', async () => {
    const first = makeSession({ id: 's1', createdAt: 1_000, targetBand: 'B2' });
    const { saveSettings } = setupApp({ preferredBand: 'A2' }, [first]);

    await useAppStore.getState().ensureJourneyAnchor('en');
    expect(journey()?.en).toEqual({ cefr: 'B2', anchoredAt: 1_000, source: 'self' });
    expect(saveSettings).toHaveBeenCalledTimes(1);

    useAppStore.setState({
      sessions: [makeSession({ id: 's2', createdAt: 2_000, targetBand: 'C1' }), first],
    });
    await useAppStore.getState().ensureJourneyAnchor('en');
    expect(journey()?.en).toEqual({ cefr: 'B2', anchoredAt: 1_000, source: 'self' });
    expect(saveSettings).toHaveBeenCalledTimes(1);
  });

  it('ensureJourneyAnchor fails silently (no error banner) when the anchor cannot be saved', async () => {
    const { saveSettings } = setupApp({}, [makeSession()]);
    saveSettings.mockRejectedValueOnce(new Error('quota'));

    await expect(useAppStore.getState().ensureJourneyAnchor('en')).rejects.toBeTruthy();

    expect(useAppStore.getState().lastAppError).toBeNull();
    expect(journey()).toBeUndefined();
  });

  it('persists a self anchor after the first saved session of a language', async () => {
    const { adapters } = setupApp({ preferredLanguage: 'zh', preferredBand: 'HSK 2' });
    const rest = { evaluateJson: vi.fn(async () => VALID_EVAL) } as unknown as GeminiRestClient;

    await runEvaluatorAndPersist(
      evalParams(adapters, rest, makeSession({ language: 'zh', targetBand: 'HSK 4' })),
    );

    await vi.waitFor(() => {
      expect(journey()?.zh).toEqual({ cefr: 'B1', anchoredAt: 1_000, source: 'self' });
    });
    expect(journey()?.en).toBeUndefined();
  });

  it('self anchor follows explicit user band edits until a verified anchor exists', async () => {
    setupApp({
      preferredBand: 'A2',
      speakingJourneyByLanguage: { en: { cefr: 'A2', anchoredAt: 100, source: 'self' } },
    });

    await useAppStore.getState().selectSetupAxis({ band: 'B2', bandEditedByUser: true });
    expect(journey()?.en).toEqual({ cefr: 'B2', anchoredAt: NOW, source: 'self' });

    // Same CEFR floor → keep the stage start.
    vi.setSystemTime(NOW + 10);
    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        speakingJourneyByLanguage: { en: { cefr: 'B1', anchoredAt: 100, source: 'self' } },
      },
    });
    await useAppStore.getState().selectSetupAxis({ band: 'B1', bandEditedByUser: true });
    expect(useAppStore.getState().settings.preferredBand).toBe('B1');
    expect(journey()?.en).toEqual({ cefr: 'B1', anchoredAt: 100, source: 'self' });

    // Verified anchor → band edits leave it alone.
    const verified: JourneyAnchor = { cefr: 'B1', anchoredAt: 100, source: 'placement' };
    useAppStore.setState({
      settings: { ...useAppStore.getState().settings, speakingJourneyByLanguage: { en: verified } },
    });
    await useAppStore.getState().selectSetupAxis({ band: 'C1', bandEditedByUser: true });
    expect(useAppStore.getState().settings.preferredBand).toBe('C1');
    expect(journey()?.en).toEqual(verified);
  });

  it.each<[string, SetupAxisPatch]>([
    ['a catalog situation', { language: 'en', track: 'everyday', band: 'C1', scenarioId: 'sc-1' }],
    ['a study-path lesson', { language: 'en', track: 'everyday', band: 'C1', mode: 'roleplay' }],
    ['a session replay', { language: 'en', track: 'everyday', band: 'C1', mode: 'roleplay' }],
  ])('leaves the self anchor alone for a band coming from %s (no user edit)', async (_l, patch) => {
    const self: JourneyAnchor = { cefr: 'A2', anchoredAt: 100, source: 'self' };
    setupApp({ preferredBand: 'A2', speakingJourneyByLanguage: { en: self } });

    await useAppStore.getState().selectSetupAxis(patch);

    expect(useAppStore.getState().settings.preferredBand).toBe('C1');
    expect(journey()?.en).toEqual(self);
  });

  it('does not create an anchor from a band edit, nor move one on a track/language-only change', async () => {
    setupApp({ preferredBand: 'A2' });
    await useAppStore.getState().selectSetupAxis({ band: 'B2', bandEditedByUser: true });
    expect(journey()).toBeUndefined();

    useAppStore.setState({
      settings: {
        ...useAppStore.getState().settings,
        speakingJourneyByLanguage: { zh: { cefr: 'B2', anchoredAt: 100, source: 'self' } },
      },
    });
    await useAppStore.getState().selectSetupAxis({ language: 'zh' });
    expect(journey()?.zh).toEqual({ cefr: 'B2', anchoredAt: 100, source: 'self' });
  });
});

// ---------------------------------------------------------------- xpAwarded

const VALID_EVAL = {
  overallBand: 'B1',
  cefrEquivalent: 'B1',
  dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 6, maxScore: 9 }],
  audioPronunciationNotesVi: 'Tốt.',
  contextualFillerCount: 0,
  upgradeLadder: [],
  extractedMistakes: [],
  resolvedMistakeIds: [] as string[],
};

function makeSession(o: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'sess-now',
    createdAt: 1_000,
    updatedAt: 1_000,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'gemini-live',
    scenarioId: 'sc-1',
    topicTitle: 'Coffee',
    activeSpeakingSec: 600,
    totalWordCount: 40,
    speedMetric: 100,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'u1',
        speaker: 'user',
        text: 'I would like a coffee please.',
        durationSec: 5,
        hasAudioClip: true,
        timestampMs: 1001,
      },
    ],
    ...o,
  };
}

function evalParams(
  adapters: PlatformAdapters,
  rest: GeminiRestClient,
  baseSession: SessionRecord,
) {
  return {
    set: useSessionStore.setState,
    get: useSessionStore.getState,
    seqAtStart: 0,
    getActiveSeq: () => 0,
    adapters,
    restClient: rest,
    baseSession,
    pendingClips: [{ turnId: 'u1', pcm16k: new Int16Array(1600) }],
    wavBlobsToPersist: [],
    injectedMistakes: [],
    nowFn: () => 2_000,
    isPartialExam: false,
  };
}

/** Prior session (same local day as `makeSession`) confirming `m1` as fixed, with no speaking time. */
function priorFix(id: string, createdAt: number): SessionRecord {
  return makeSession({
    id,
    createdAt,
    activeSpeakingSec: 0,
    injectedMistakeIds: ['m1'],
    evaluation: { ...VALID_EVAL, resolvedMistakeIds: ['m1'] },
  });
}

describe('xpAwarded on save (WP-1.5c)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });

  it('stores xpAwarded on the saved session, including newly resolved (3/3) mistakes, excluding pronunciation', async () => {
    const priors = [priorFix('p2', 200), priorFix('p1', 100)];
    const { adapters, saveSessionWithAudio } = setupApp({}, priors);
    const rest = {
      evaluateJson: vi.fn(async () => ({ ...VALID_EVAL, resolvedMistakeIds: ['m1'] })),
    } as unknown as GeminiRestClient;

    await runEvaluatorAndPersist(
      evalParams(adapters, rest, makeSession({ injectedMistakeIds: ['m1'] })),
    );

    const saved = saveSessionWithAudio.mock.calls[0]![0];
    expect(saved.xpAwarded).toEqual({
      speaking: 60,
      completion: 20,
      mistakes: 25,
      rulesVersion: 1,
    });
    expect(useSessionStore.getState().activeSessionRecord?.xpAwarded).toEqual(saved.xpAwarded);
    expect(useAppStore.getState().sessions.find((x) => x.id === 'sess-now')?.xpAwarded).toEqual(
      saved.xpAwarded,
    );

    // Pronunciation: avoided ids are merged into resolvedMistakeIds for the bank, but never pay +25.
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    const pron = setupApp({}, priors);
    await runEvaluatorAndPersist(
      evalParams(
        pron.adapters,
        rest,
        makeSession({
          id: 'sess-pron',
          mode: 'pronunciation',
          injectedMistakeIds: ['m1'],
          pronunciationMetrics: {
            sentences: [{ promptText: 'x', attempts: 1, passed: true, avoidedMistakeIds: ['m1'] }],
            passedCount: 1,
            totalSentences: 1,
          },
        }),
      ),
    );
    const savedPron = pron.saveSessionWithAudio.mock.calls[0]![0];
    expect(savedPron.xpAwarded).toEqual({
      speaking: 30,
      completion: 20,
      mistakes: 0,
      rulesVersion: 1,
    });
  });

  it('keeps an existing xpAwarded on a re-save (re-grade) and ignores the session itself as a prior', async () => {
    const kept = { speaking: 7, completion: 3, mistakes: 0, rulesVersion: 1 };
    const stored = makeSession({ xpAwarded: kept });
    const { adapters, saveSessionWithAudio } = setupApp({}, [stored]);
    const rest = { evaluateJson: vi.fn(async () => VALID_EVAL) } as unknown as GeminiRestClient;

    await runEvaluatorAndPersist(evalParams(adapters, rest, stored));
    expect(saveSessionWithAudio.mock.calls[0]![0].xpAwarded).toEqual(kept);

    // A first save whose id is already in the store (e.g. optimistic insert) is not its own prior.
    resetAppStoreForTesting();
    const fresh = makeSession({ activeSpeakingSec: 1_000 });
    const second = setupApp({}, [{ ...fresh, xpAwarded: undefined }]);
    await runEvaluatorAndPersist(evalParams(second.adapters, rest, fresh));
    expect(second.saveSessionWithAudio.mock.calls[0]![0].xpAwarded?.speaking).toBe(100);
  });

  it('still saves the session and reaches Debrief when the XP computation throws', async () => {
    vi.mocked(computeSessionXpAward).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const { adapters, saveSessionWithAudio } = setupApp();
    const rest = { evaluateJson: vi.fn(async () => VALID_EVAL) } as unknown as GeminiRestClient;

    await runEvaluatorAndPersist(evalParams(adapters, rest, makeSession()));

    expect(saveSessionWithAudio).toHaveBeenCalledTimes(1);
    expect(saveSessionWithAudio.mock.calls[0]![0].xpAwarded).toBeUndefined();
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
    expect(useSessionStore.getState().error).toBeNull();
  });

  it('still saves an interpret session when the XP computation throws', async () => {
    vi.mocked(computeSessionXpAward).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const { adapters, saveSessionWithAudio } = setupApp();
    const rest = { evaluateJson: vi.fn(async () => VALID_EVAL) } as unknown as GeminiRestClient;

    await runEvaluatorAndPersist(evalParams(adapters, rest, makeSession({ mode: 'interpret' })));

    expect(saveSessionWithAudio).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().sessionState).toBe('Debrief');
  });
});
