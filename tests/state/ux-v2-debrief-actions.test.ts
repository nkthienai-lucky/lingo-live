import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAdapters } from '../../src/core/storage/ports';
import type { ApiKeyProfile, CatalogSituation, SessionRecord } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import {
  canStartDebriefSession,
  launchBatchRetryDrill,
  launchPlanItem,
  launchRetryDrill,
  replayWithNewTwist,
} from '../../src/state/debriefActions';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

const KEY: ApiKeyProfile = {
  id: 'k1',
  label: 'Primary',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: [],
  discoveredEvalModels: [],
  discoveredTranslateModels: [],
  updatedAt: 1,
};

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 's1',
    createdAt: 1,
    updatedAt: 1,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'm',
    scenarioId: 'unknown-scenario',
    topicTitle: 'Order food',
    activeSpeakingSec: 60,
    totalWordCount: 50,
    speedMetric: 100,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
    ...overrides,
  };
}

function setup(options: { key?: boolean; secure?: boolean; state?: string } = {}) {
  const initOnUserGesture = vi.fn(async () => undefined);
  const startSession = vi.fn(async () => undefined);
  const setActiveScreen = vi.fn();
  useAppStore.setState({
    adapters: { audio: { initOnUserGesture } } as unknown as PlatformAdapters,
    apiKeys: options.key === false ? [] : [KEY],
    activeKeyId: options.key === false ? null : KEY.id,
    isSecureContext: options.secure ?? true,
    setActiveScreen,
  });
  useSessionStore.setState({
    startSession,
    sessionState: (options.state ?? 'Debrief') as 'Debrief',
  });
  return { initOnUserGesture, startSession, setActiveScreen };
}

function firstCallArg(fn: { mock: { calls: unknown[][] } }): { targetSentences: string[] } {
  return fn.mock.calls[0]![0] as { targetSentences: string[] };
}

describe('debriefActions (UX-DBF-23, UX-DBF-47)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('canStartDebriefSession reports busy, missing key and insecure context', () => {
    setup({ state: 'Evaluating' });
    expect(canStartDebriefSession()).toEqual({ ok: false, reason: 'busy' });
    setup({ key: false });
    expect(canStartDebriefSession()).toEqual({ ok: false, reason: 'no_key' });
    setup({ secure: false });
    expect(canStartDebriefSession()).toEqual({ ok: false, reason: 'insecure' });
    setup();
    expect(canStartDebriefSession()).toEqual({ ok: true });
  });

  it('launchRetryDrill unlocks audio synchronously and starts a pronunciation drill on stage', () => {
    const { initOnUserGesture, startSession, setActiveScreen } = setup();
    const started = launchRetryDrill(
      session({ situationId: 'sit-1' }),
      ['  A  ', 'A', 'B'],
      ['m1'],
    );
    expect(initOnUserGesture).toHaveBeenCalledTimes(1); // synchronous, before any await
    expect(started).toBe(true);
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'en',
        track: 'everyday',
        targetBand: 'B1',
        mode: 'pronunciation',
        targetSentences: ['A', 'B'],
        targetMistakeIds: ['m1'],
        situationId: 'sit-1',
      }),
    );
    expect(setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('retries a non-sound mistake in Coach when the finished session was Coach (UX-DBF-25)', () => {
    const { startSession } = setup();
    expect(
      launchRetryDrill(session({ mode: 'coach' }), ['I went there'], ['m1'], {
        phonological: false,
      }),
    ).toBe(true);
    expect((startSession.mock.calls as unknown[][])[0]![0]).toMatchObject({
      mode: 'coach',
      targetMistakeIds: ['m1'],
    });
    // Sound mistakes, upgrade sentences and other session modes stay a Pronunciation drill.
    launchRetryDrill(session({ mode: 'coach' }), ['I went there'], [], { phonological: true });
    launchRetryDrill(session({ mode: 'roleplay' }), ['I went there'], [], { phonological: false });
    expect((startSession.mock.calls as unknown[][])[1]![0]).toMatchObject({
      mode: 'pronunciation',
    });
    expect((startSession.mock.calls as unknown[][])[2]![0]).toMatchObject({
      mode: 'pronunciation',
    });
  });

  it('never starts a session while a background evaluation runs', () => {
    const { startSession } = setup({ state: 'Evaluating' });
    expect(launchRetryDrill(session(), ['A'], [])).toBe(false);
    expect(startSession).not.toHaveBeenCalled();
  });

  it('launchBatchRetryDrill caps the drill at 5 sentences and is guarded by key and secure context', () => {
    const sentences = Array.from({ length: 9 }, (_, i) => `Sentence ${i}.`);
    const { startSession } = setup();
    expect(launchBatchRetryDrill(session(), sentences, ['m1'])).toBe('started');
    expect(firstCallArg(startSession).targetSentences).toHaveLength(5);

    const noKey = setup({ key: false });
    expect(launchBatchRetryDrill(session(), sentences, [])).toBe('no_key');
    expect(noKey.startSession).not.toHaveBeenCalled();
    expect(noKey.initOnUserGesture).not.toHaveBeenCalled();
  });

  it('replayWithNewTwist({ keepTwist }) replays the twist that was played (UX-DBF-45)', async () => {
    const { startSession } = setup();
    const situation: CatalogSituation = {
      id: 'sit-1',
      num: 1,
      language: 'en',
      level: 'A2',
      domain: 'daily_life',
      titleVi: 'Mua cà phê',
      setting: 'cafe',
      userRole: 'khách',
      aiRole: 'barista',
      goalVi: 'g',
      twists: ['Twist A', 'Twist B', 'Twist C'],
      starterSentences: ['One', 'Two', 'Three'],
    };
    useAppStore.setState({
      catalogsByLanguage: { en: [situation] } as unknown as ReturnType<
        typeof useAppStore.getState
      >['catalogsByLanguage'],
    });
    const played = session({ situationId: 'sit-1', twistApplied: 'Twist B' });
    await replayWithNewTwist(played, { keepTwist: true });
    expect(
      (startSession.mock.calls as unknown[][])[0]![0] as { twistApplied?: string },
    ).toMatchObject({ twistApplied: 'Twist B' });
    await replayWithNewTwist(played);
    expect(
      (startSession.mock.calls as unknown[][])[1]![0] as { twistApplied?: string },
    ).not.toMatchObject({ twistApplied: 'Twist B' });
  });

  it('replayWithNewTwist restarts an empty Interpret session in the same mode instead of reporting busy', async () => {
    const { startSession, setActiveScreen } = setup();
    await expect(
      replayWithNewTwist(session({ mode: 'interpret', track: 'workplace', targetBand: 'A2' })),
    ).resolves.toBe('started');
    expect(startSession).toHaveBeenCalledWith({
      language: 'en',
      track: 'workplace',
      targetBand: 'A2',
      mode: 'interpret',
    });
    expect(setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('replayWithNewTwist for Interpret still honours the key / grading guard', async () => {
    const noKey = setup({ key: false });
    await expect(replayWithNewTwist(session({ mode: 'interpret' }))).resolves.toBe('no_key');
    expect(noKey.startSession).not.toHaveBeenCalled();
  });

  it('replayWithNewTwist calls initOnUserGesture synchronously before any async work', async () => {
    const { initOnUserGesture, startSession, setActiveScreen } = setup();
    const pending = replayWithNewTwist(session());
    expect(initOnUserGesture).toHaveBeenCalledTimes(1);
    await expect(pending).resolves.toBe('started');
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'en', mode: 'roleplay', targetBand: 'B1' }),
    );
    expect(setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('replayWithNewTwist refuses without a key and during evaluation', async () => {
    const noKey = setup({ key: false });
    await expect(replayWithNewTwist(session())).resolves.toBe('no_key');
    expect(noKey.startSession).not.toHaveBeenCalled();
    const busy = setup({ state: 'Evaluating' });
    await expect(replayWithNewTwist(session())).resolves.toBe('busy');
    expect(busy.startSession).not.toHaveBeenCalled();
  });

  describe('launchPlanItem applies the plan item exam / scenario before starting (P2-b)', () => {
    const baseItem = {
      id: 'plan-1',
      kind: 'study_lesson' as const,
      titleVi: 'Luyện đề',
      subtitleVi: '',
      language: 'en' as const,
      targetBand: 'B2',
    };

    it('selects the exam through selectSetupAxis, then starts exam_sim', async () => {
      const { initOnUserGesture, startSession, setActiveScreen } = setup();
      const order: string[] = [];
      const selectSetupAxis = vi.fn(async () => {
        order.push('select');
      });
      useAppStore.setState({ selectSetupAxis });
      startSession.mockImplementation(async () => {
        order.push('start');
      });

      const pending = launchPlanItem({
        ...baseItem,
        mode: 'exam_sim',
        track: 'exam',
        examId: 'exam-b',
      });
      expect(initOnUserGesture).toHaveBeenCalledTimes(1); // still synchronous in the click
      await expect(pending).resolves.toBe('started');

      expect(selectSetupAxis).toHaveBeenCalledWith(
        expect.objectContaining({
          language: 'en',
          track: 'exam',
          band: 'B2',
          mode: 'exam_sim',
          examId: 'exam-b',
        }),
      );
      expect(order).toEqual(['select', 'start']);
      expect(setActiveScreen).toHaveBeenCalledWith('stage');
    });

    it('selects the scenario for scenario-bound items', async () => {
      const { startSession } = setup();
      const selectSetupAxis = vi.fn(async () => undefined);
      useAppStore.setState({ selectSetupAxis });
      await launchPlanItem({ ...baseItem, mode: 'roleplay', scenarioId: 'sc-9' });
      expect(selectSetupAxis).toHaveBeenCalledWith(expect.objectContaining({ scenarioId: 'sc-9' }));
      expect(startSession).toHaveBeenCalledTimes(1);
    });

    it('still starts when syncing the Home selection fails, and refuses if grading began meanwhile', async () => {
      const { startSession } = setup();
      useAppStore.setState({
        selectSetupAxis: vi.fn(async () => {
          throw new Error('boom');
        }),
      });
      await expect(
        launchPlanItem({ ...baseItem, mode: 'exam_sim', examId: 'exam-b' }),
      ).resolves.toBe('started');
      expect(startSession).toHaveBeenCalledTimes(1);

      const busy = setup();
      useAppStore.setState({
        selectSetupAxis: vi.fn(async () => {
          useSessionStore.setState({ sessionState: 'Evaluating' });
        }),
      });
      await expect(
        launchPlanItem({ ...baseItem, mode: 'exam_sim', examId: 'exam-b' }),
      ).resolves.toBe('busy');
      expect(busy.startSession).not.toHaveBeenCalled();
    });
  });
});
