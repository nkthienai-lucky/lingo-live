import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import type { LanguageCode, ScenarioPack } from '../../core/storage/types';
import { useAppStore } from '../appStore';
import { expandBracketTemplate, isDrillableTemplatePattern } from '../sessionHelpers';
import { clearTimer, syncMicGate, transitionReadySubState } from '../sessionStateOps';
import type {
  PronunciationRuntimeState,
  PronunciationSentenceEntry,
  SessionRuntime,
  SessionRuntimeDeps,
} from '../sessionTypes';

const MIN_PRONUNCIATION_SENTENCES = 3;
const MAX_PRONUNCIATION_SENTENCES = 8;

const DEFAULT_PRONUNCIATION_FALLBACKS: Record<string, string[]> = {
  en: [
    'Could you tell me a bit more about that?',
    'I really appreciate your help with this today.',
    'Let me double-check the schedule and get back to you.',
  ],
  zh: ['请问今天有什么可以帮您的吗？', '我觉得这个安排非常合适。', '麻烦您再说一遍，好吗？'],
  ja: [
    'すみませんが、もう一度ゆっくりお願いします。',
    '本日の予定を確認してもよろしいですか。',
    'ご協力ありがとうございます。',
  ],
  ko: [
    '죄송하지만 다시 한 번 말씀해 주시겠어요?',
    '오늘 일정을 다시 확인해 보겠습니다.',
    '도와주셔서 정말 감사합니다.',
  ],
};

function appendUniqueSentence(target: string[], seen: Set<string>, raw: string | undefined): void {
  const clean = raw?.trim();
  if (!clean || seen.has(clean)) {
    return;
  }
  seen.add(clean);
  target.push(clean);
}

function formatDecisionPronunciationFeedback(
  score: number,
  passed: boolean,
  aiText?: string,
): string {
  const prefix = `Mức ${score}/4 (${passed ? 'Đạt' : 'Cần đọc rõ hơn'})`;
  const cleanAi = aiText?.trim();
  if (!cleanAi) {
    return prefix;
  }
  if (cleanAi.startsWith('Mức ')) {
    return cleanAi;
  }
  return `${prefix} — ${cleanAi}`;
}

/** Builds 3–8 target sentences for `pronunciation` mode (or exact 1–8 `targetSentences` for Retry Drill). */
export function buildPronunciationSentences(
  scenario: ScenarioPack | null,
  language: LanguageCode,
  targetSentences?: string[],
): string[] {
  if (targetSentences && targetSentences.length > 0) {
    const custom: string[] = [];
    const seen = new Set<string>();
    for (const sentence of targetSentences) {
      appendUniqueSentence(custom, seen, sentence);
      if (custom.length >= MAX_PRONUNCIATION_SENTENCES) {
        break;
      }
    }
    if (custom.length > 0) {
      return custom;
    }
  }

  const collected: string[] = [];
  const seen = new Set<string>();

  if (scenario) {
    for (const wp of scenario.warmupPhrases) {
      appendUniqueSentence(collected, seen, wp.example?.trim() || wp.phrase);
    }
    if (scenario.catalogMeta?.starterSentences) {
      for (const s of scenario.catalogMeta.starterSentences) {
        appendUniqueSentence(collected, seen, s);
      }
    }
    for (const tpl of scenario.templates) {
      if (isDrillableTemplatePattern(tpl.pattern)) {
        appendUniqueSentence(collected, seen, expandBracketTemplate(tpl.pattern));
      }
    }
  }

  const fallbacks = DEFAULT_PRONUNCIATION_FALLBACKS[language] ?? DEFAULT_PRONUNCIATION_FALLBACKS.en;
  for (const fb of fallbacks) {
    if (collected.length >= MIN_PRONUNCIATION_SENTENCES) {
      break;
    }
    appendUniqueSentence(collected, seen, fb);
  }

  return collected.slice(0, MAX_PRONUNCIATION_SENTENCES);
}

/** Creates initial `PronunciationRuntimeState` from target sentences or active scenario. */
export function createInitialPronunciationState(
  scenario: ScenarioPack | null,
  language: LanguageCode,
  targetSentences?: string[],
): PronunciationRuntimeState {
  const rawSentences = buildPronunciationSentences(scenario, language, targetSentences);
  const sentences: PronunciationSentenceEntry[] = rawSentences.map((promptText, index) => ({
    index,
    promptText,
    attempts: 0,
    passed: false,
    lastUserTurnId: null,
  }));

  return {
    sentences,
    currentIndex: 0,
    attemptsByIndex: {},
    completedByIndex: {},
    phase: 'model_audio',
  };
}

function resetPronunciationTransport(rt: SessionRuntime): void {
  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.replayingAi = false;
  rt.aiTurnActive = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.awaitingPronunciationModel = false;
  rt.adapters.audio.setMicGate(false);
  rt.adapters.audio.flushPlayback();
  rt.aiCache.discardCurrentTurn();
}

/** Plays the model audio for `sentenceIndex` (`0.85x` or `1.0x`) using `<read_aloud>`. */
export function playPronunciationModelOps(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  sentenceIndex?: number,
  rate?: 0.85 | 1.0,
): void {
  const state = deps.get();
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'pronunciation' ||
    !state.pronunciationState
  ) {
    return;
  }
  const targetIdx = sentenceIndex ?? state.pronunciationState.currentIndex;
  const entry = state.pronunciationState.sentences[targetIdx];
  if (!entry) {
    return;
  }

  resetPronunciationTransport(rt);
  if (rate !== undefined) {
    rt.adapters.audio.setPlaybackRate(rate);
  } else {
    rt.adapters.audio.setPlaybackRate(state.slowModeRate);
  }
  rt.awaitingPronunciationModel = true;

  deps.set((prev) => ({
    selectedSentenceIndex: targetIdx,
    isPttPressed: false,
    pronunciationState: prev.pronunciationState
      ? {
          ...prev.pronunciationState,
          currentIndex: targetIdx,
          phase: 'model_audio',
        }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ReadingPrompt');

  const spokenText = stripJaRubyAnnotations(entry.promptText);
  const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
  const sent = rt.wsClient.sendClientContent(
    [
      {
        role: 'user',
        parts: [{ text: `<read_aloud>${spokenText}</read_aloud>` }],
      },
    ],
    true,
    isIdle,
  );
  if (!sent) {
    rt.awaitingPronunciationModel = false;
    deps.set((prev) => ({
      pronunciationState: prev.pronunciationState
        ? { ...prev.pronunciationState, phase: 'user_speak' }
        : null,
    }));
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
    syncMicGate(deps.get, rt);
  }
}

/** Starts sentence 0 model playback as soon as `pronunciation` enters `Ready`. */
export function startPronunciationSession(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (!state.pronunciationState) {
    const initial = createInitialPronunciationState(
      state.activeScenario,
      state.activeLanguage,
      rt.targetSentences,
    );
    deps.set(() => ({ pronunciationState: initial }));
  }
  playPronunciationModelOps(deps, rt, 0);
}

/** Advances phase after AI finishes reading a model sentence or giving 1-point feedback. */
export function onPronunciationAiDrainComplete(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'pronunciation' ||
    !state.pronunciationState
  ) {
    return;
  }

  if (rt.awaitingPronunciationModel) {
    rt.awaitingPronunciationModel = false;
    rt.adapters.audio.setPlaybackRate(state.slowModeRate);
    deps.set((prev) => ({
      pronunciationState: prev.pronunciationState
        ? { ...prev.pronunciationState, phase: 'user_speak' }
        : null,
    }));
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
    syncMicGate(deps.get, rt);
    return;
  }

  if (state.pronunciationState.phase === 'ai_feedback') {
    rt.adapters.audio.setPlaybackRate(state.slowModeRate);
    let lastUserIdx = -1;
    let lastAiTurn: (typeof state.turns)[number] | undefined;
    for (let i = state.turns.length - 1; i >= 0; i -= 1) {
      if (state.turns[i]!.speaker === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    for (let i = state.turns.length - 1; i > lastUserIdx; i -= 1) {
      if (state.turns[i]!.speaker === 'ai') {
        lastAiTurn = state.turns[i];
        break;
      }
    }
    const idx = state.pronunciationState.currentIndex;
    const aiFeedback = lastAiTurn?.text.trim();
    deps.set((prev) => {
      if (!prev.pronunciationState) {
        return {};
      }
      return {
        pronunciationState: {
          ...prev.pronunciationState,
          phase: 'user_speak',
          ...(aiFeedback
            ? {
                sentences: prev.pronunciationState.sentences.map((item) =>
                  item.index === idx
                    ? {
                        ...item,
                        feedbackVi:
                          item.decisionScore !== undefined
                            ? formatDecisionPronunciationFeedback(
                                item.decisionScore,
                                Boolean(item.decisionPassed),
                                aiFeedback,
                              )
                            : aiFeedback,
                      }
                    : item,
                ),
              }
            : {}),
        },
      };
    });
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
    syncMicGate(deps.get, rt);
    return;
  }

  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}

/** Records a completed user PTT imitation attempt and switches to `ai_feedback`. */
export function onPronunciationUserTurnFinished(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
): void {
  const state = deps.get();
  const pState = state.pronunciationState;
  if (!pState) {
    return;
  }
  const idx = pState.currentIndex;
  const lastUserTurn = [...state.turns].reverse().find((turn) => turn.speaker === 'user');
  const nextAttempts = (pState.attemptsByIndex[idx] ?? 0) + 1;

  deps.set((prev) => {
    if (!prev.pronunciationState) {
      return {};
    }
    return {
      pronunciationState: {
        ...prev.pronunciationState,
        phase: 'ai_feedback',
        attemptsByIndex: {
          ...prev.pronunciationState.attemptsByIndex,
          [idx]: nextAttempts,
        },
        sentences: prev.pronunciationState.sentences.map((item) =>
          item.index === idx
            ? {
                ...item,
                attempts: nextAttempts,
                ...(lastUserTurn ? { lastUserTurnId: lastUserTurn.id } : {}),
              }
            : item,
        ),
      },
    };
  });
  syncMicGate(deps.get, rt);
  if (lastUserTurn) {
    void runPronunciationTurnDecision(deps, rt, idx, lastUserTurn.id);
  }
}

async function runPronunciationTurnDecision(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  sentenceIndex: number,
  turnId: string,
): Promise<void> {
  const seqAtStart = deps.getActiveSeq();
  const appState = useAppStore.getState();
  if (appState.settings.decisionEnabled === false) {
    return;
  }
  const activeKeyProfile =
    appState.apiKeys.find((k) => k.id === appState.activeKeyId || k.isActive) ?? null;
  const configuredOrDiscovered =
    appState.settings.decisionModelId?.trim() ||
    activeKeyProfile?.discoveredDecisionModels?.[0]?.trim();
  if (!configuredOrDiscovered) {
    return;
  }

  const keyResult = await rt.adapters.keyStorage.getActiveKey().catch(() => null);
  if (seqAtStart !== deps.getActiveSeq() || rt.isEnding || !keyResult?.rawApiKey.trim()) {
    return;
  }

  const cur = deps.get();
  const entry = cur.pronunciationState?.sentences[sentenceIndex];
  if (!entry) {
    return;
  }
  const turnText = cur.turns.find((t) => t.id === turnId)?.text ?? '';
  const clip = cur.pendingTurnClips.find((c) => c.turnId === turnId);
  if (!turnText.trim() && !clip) {
    return;
  }

  deps.set((prev) => ({
    pronunciationState: prev.pronunciationState
      ? {
          ...prev.pronunciationState,
          sentences: prev.pronunciationState.sentences.map((item) =>
            item.index === sentenceIndex ? { ...item, decisionPending: true } : item,
          ),
        }
      : null,
  }));

  try {
    const { evaluateTurnPronunciationDecision, resolveActiveDecisionModel } =
      await import('../../core/gemini/DecisionClient');
    const modelId = resolveActiveDecisionModel(appState.settings, keyResult.profile);
    if (!modelId || seqAtStart !== deps.getActiveSeq() || rt.isEnding) {
      return;
    }

    const result = await evaluateTurnPronunciationDecision({
      apiKey: keyResult.rawApiKey,
      modelId,
      language: cur.activeLanguage,
      targetBand: cur.activeTargetBand,
      targetSentence: stripJaRubyAnnotations(entry.promptText),
      userTranscript: turnText,
      ...(clip ? { pcm16k: clip.pcm16k } : {}),
      targetMistakes: rt.injectedMistakes.slice(0, 3),
    });

    if (seqAtStart !== deps.getActiveSeq() || rt.isEnding) {
      return;
    }

    deps.set((prev) => {
      if (!prev.pronunciationState) {
        return {};
      }
      return {
        pronunciationState: {
          ...prev.pronunciationState,
          ...(result.passed
            ? {
                completedByIndex: {
                  ...prev.pronunciationState.completedByIndex,
                  [sentenceIndex]: true,
                },
              }
            : {}),
          sentences: prev.pronunciationState.sentences.map((item) =>
            item.index === sentenceIndex
              ? {
                  ...item,
                  decisionPending: false,
                  decisionPassed: result.passed,
                  decisionConfidence: result.confidence,
                  decisionScore: result.scoreOutOf4,
                  avoidedMistakeIds: result.avoidedMistakeIds,
                  feedbackVi: formatDecisionPronunciationFeedback(
                    result.scoreOutOf4,
                    result.passed,
                    item.feedbackVi?.startsWith('Mức ') ? undefined : item.feedbackVi,
                  ),
                  ...(result.passed ? { passed: true } : {}),
                }
              : item,
          ),
        },
      };
    });
  } catch {
    if (seqAtStart !== deps.getActiveSeq() || rt.isEnding) {
      return;
    }
    deps.set((prev) => ({
      pronunciationState: prev.pronunciationState
        ? {
            ...prev.pronunciationState,
            sentences: prev.pronunciationState.sentences.map((item) =>
              item.index === sentenceIndex ? { ...item, decisionPending: false } : item,
            ),
          }
        : null,
    }));
  }
}

/** Re-arms PTT speaking for the current pronunciation sentence. */
export function retryCurrentPronunciationSentenceOps(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
): void {
  const state = deps.get();
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'pronunciation' ||
    !state.pronunciationState
  ) {
    return;
  }
  resetPronunciationTransport(rt);
  deps.set((prev) => ({
    isPttPressed: false,
    pronunciationState: prev.pronunciationState
      ? { ...prev.pronunciationState, phase: 'user_speak' }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}

/** Advances to the next sentence (`model_audio`), or marks the drill `'done'` after the final sentence. */
export function nextPronunciationSentenceOps(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'pronunciation' ||
    !state.pronunciationState
  ) {
    return;
  }
  const curIdx = state.pronunciationState.currentIndex;
  const nextIdx = curIdx + 1;
  if (nextIdx < state.pronunciationState.sentences.length) {
    playPronunciationModelOps(deps, rt, nextIdx);
    return;
  }
  resetPronunciationTransport(rt);
  deps.set((prev) => ({
    isPttPressed: false,
    pronunciationState: prev.pronunciationState
      ? { ...prev.pronunciationState, phase: 'done' }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}

/** Switches focus to a specific sentence index in `pronunciationState`. */
export function selectPronunciationSentenceOps(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  sentenceIndex: number,
): void {
  const state = deps.get();
  if (
    state.sessionState !== 'Ready' ||
    state.activeMode !== 'pronunciation' ||
    !state.pronunciationState ||
    !state.pronunciationState.sentences[sentenceIndex]
  ) {
    return;
  }
  resetPronunciationTransport(rt);
  deps.set((prev) => ({
    selectedSentenceIndex: sentenceIndex,
    isPttPressed: false,
    pronunciationState: prev.pronunciationState
      ? {
          ...prev.pronunciationState,
          currentIndex: sentenceIndex,
          phase: 'user_speak',
        }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}

/** Toggles self-marked pass status on a sentence (used both live and as offline fallback). */
export function togglePronunciationSelfPassedOps(
  deps: SessionRuntimeDeps,
  sentenceIndex: number,
): void {
  deps.set((prev) => {
    if (!prev.pronunciationState || !prev.pronunciationState.sentences[sentenceIndex]) {
      return {};
    }
    const nextPassed = !prev.pronunciationState.completedByIndex[sentenceIndex];
    return {
      pronunciationState: {
        ...prev.pronunciationState,
        completedByIndex: {
          ...prev.pronunciationState.completedByIndex,
          [sentenceIndex]: nextPassed,
        },
        sentences: prev.pronunciationState.sentences.map((item) =>
          item.index === sentenceIndex ? { ...item, passed: nextPassed } : item,
        ),
      },
    };
  });
}

/** Restores `pronunciation` state cleanly after a WebSocket reconnect. */
export function resumePronunciationAfterReconnect(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
): void {
  const state = deps.get();
  if (!state.pronunciationState) {
    return;
  }
  rt.awaitingPronunciationModel = false;
  const restoredPhase =
    state.pronunciationState.phase === 'model_audio'
      ? 'user_speak'
      : state.pronunciationState.phase;
  deps.set((prev) => ({
    isPttPressed: false,
    pronunciationState: prev.pronunciationState
      ? { ...prev.pronunciationState, phase: restoredPhase }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}
