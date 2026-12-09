import '../../../locales/lazy/drill';
import { CheckCircle2, Gauge, Play, Repeat, RotateCcw, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { romanizeKoreanWithRules } from '../../../core/languages/KoRomanizer';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import {
  getLanguagePhoneticsMode,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
} from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { useTimerAnnouncer } from '../../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from '../mode/PhaseAnnouncer';
import { PhaseBar, type PhaseStep } from '../mode/PhaseBar';

type DrillPhase = 'model_audio' | 'user_speak' | 'ai_feedback' | 'done';

/** Phase hint; the Mic wording follows the Tap-to-Toggle setting (`UX-MODE-25`). */
function phaseLabel(phase: DrillPhase, tapToToggle: boolean): string {
  switch (phase) {
    case 'model_audio':
      return t('uxDrill.pronunciation.phaseModel');
    case 'user_speak':
      return tapToToggle
        ? t('uxDrill.pronunciation.phaseSpeakToggle')
        : t('uxDrill.pronunciation.phaseSpeakHold');
    case 'ai_feedback':
      return t('uxDrill.pronunciation.phaseFeedback');
    case 'done':
      return t('uxDrill.pronunciation.phaseDone');
  }
}

const PHASE_ORDER: ReadonlyArray<DrillPhase> = ['model_audio', 'user_speak', 'ai_feedback', 'done'];

/**
 * Lazy-loaded Stage panel for `pronunciation` drill & `Retry Drill` (`SPEC-P4-M4` §4.1–§4.2):
 * shows sentence progress, attempts, pass badge, 1.0x/0.85x model playback,
 * Retry / Next controls, quick sentence pills, and self-pass toggle.
 */
export function PronunciationDrillPanel() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const pronunciationState = useSessionStore((s) => s.pronunciationState);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const activeSessionRecord = useSessionStore((s) => s.activeSessionRecord);
  const a11yTapToTogglePtt = useSessionStore((s) => s.a11yTapToTogglePtt);
  const endSession = useSessionStore((s) => s.endSession);
  const playPronunciationModel = useSessionStore((s) => s.playPronunciationModel);
  const retryCurrentPronunciationSentence = useSessionStore(
    (s) => s.retryCurrentPronunciationSentence,
  );
  const nextPronunciationSentence = useSessionStore((s) => s.nextPronunciationSentence);
  const selectPronunciationSentence = useSessionStore((s) => s.selectPronunciationSentence);
  const togglePronunciationSelfPassed = useSessionStore((s) => s.togglePronunciationSelfPassed);

  const adapters = useAppStore((s) => s.adapters);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const [lazyUserBlob, setLazyUserBlob] = useState<Blob | null>(null);
  const [userAudioUrl, setUserAudioUrl] = useState<string | null>(null);
  const [isPlayingSelf, setIsPlayingSelf] = useState(false);
  const [isAbComparing, setIsAbComparing] = useState(false);
  const [useSlowRate, setUseSlowRate] = useState(false);
  const [resolvedPhoneticsByKey, setResolvedPhoneticsByKey] = useState<Record<string, string>>({});
  const userAudioRef = useRef<HTMLAudioElement | null>(null);
  const abTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abCompareTriggeredRef = useRef(false);
  const prevPhaseRef = useRef<string | null>(null);

  const currentSentence =
    pronunciationState && pronunciationState.sentences.length > 0
      ? (pronunciationState.sentences[pronunciationState.currentIndex] ??
        pronunciationState.sentences[0] ??
        null)
      : null;
  const lastUserTurnId = currentSentence?.lastUserTurnId ?? null;
  const storeUserBlob = lastUserTurnId ? (turnAudioBlobsById[lastUserTurnId]?.blob ?? null) : null;
  const sessionId = activeSessionRecord?.id ?? '';

  useEffect(() => {
    let cancelled = false;
    setLazyUserBlob(null);
    if (storeUserBlob || !lastUserTurnId || !adapters?.localDb) {
      return;
    }
    const loadBlob = async () => {
      try {
        const primary = sessionId
          ? await adapters.localDb.getAudioBlob(`${sessionId}:${lastUserTurnId}`)
          : null;
        if (cancelled) {
          return;
        }
        const record = primary ?? (await adapters.localDb.getAudioBlob(lastUserTurnId));
        if (!cancelled) {
          setLazyUserBlob(record?.blob ?? null);
        }
      } catch {
        if (!cancelled) {
          setLazyUserBlob(null);
        }
      }
    };
    void loadBlob();
    return () => {
      cancelled = true;
    };
  }, [adapters, sessionId, storeUserBlob, lastUserTurnId]);

  const effectiveUserBlob = storeUserBlob ?? lazyUserBlob;
  const hasUserAudio = Boolean(effectiveUserBlob);

  useEffect(() => {
    if (!effectiveUserBlob || typeof URL.createObjectURL !== 'function') {
      setUserAudioUrl(null);
      setIsPlayingSelf(false);
      return;
    }
    const objectUrl = URL.createObjectURL(effectiveUserBlob);
    setUserAudioUrl(objectUrl);
    return () => {
      if (userAudioRef.current) {
        userAudioRef.current.pause();
        userAudioRef.current = null;
      }
      setIsPlayingSelf(false);
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [effectiveUserBlob]);

  const phoneticsMode = getLanguagePhoneticsMode(languageRegistry, activeLanguage);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, activeLanguage);
  const needsLazyPhonetics = phoneticsMode === 'hangul_rr' || phoneticsMode === 'pinyin_lazy';
  const currentSentenceKey = currentSentence
    ? `${activeLanguage}:${currentSentence.index}:${currentSentence.promptText}`
    : null;

  useEffect(() => {
    setResolvedPhoneticsByKey({});
  }, [activeLanguage, pronunciationState?.sentences]);

  useEffect(() => {
    if (!currentSentence || !currentSentenceKey || !needsLazyPhonetics) {
      return;
    }
    if (resolvedPhoneticsByKey[currentSentenceKey]) {
      return;
    }
    let cancelled = false;
    void languageRegistry
      .getPhonetics(activeLanguage, currentSentence.promptText)
      .then((phonetics) => {
        if (!cancelled && phonetics) {
          setResolvedPhoneticsByKey((prev) =>
            prev[currentSentenceKey] === phonetics
              ? prev
              : { ...prev, [currentSentenceKey]: phonetics },
          );
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    activeLanguage,
    currentSentence,
    currentSentenceKey,
    languageRegistry,
    needsLazyPhonetics,
    resolvedPhoneticsByKey,
  ]);

  const playUserRecordingSequentially = useCallback(async () => {
    if (abTimerRef.current) {
      clearTimeout(abTimerRef.current);
      abTimerRef.current = null;
    }
    if (userAudioUrl && typeof Audio === 'function') {
      try {
        const audio = new Audio(userAudioUrl);
        userAudioRef.current = audio;
        setIsPlayingSelf(true);
        audio.onended = () => {
          setIsPlayingSelf(false);
          setIsAbComparing(false);
        };
        audio.onerror = () => {
          setIsPlayingSelf(false);
          setIsAbComparing(false);
        };
        await audio.play();
        return;
      } catch {
        setIsPlayingSelf(false);
      }
    }
    if (effectiveUserBlob && adapters?.audio?.playWavBytes) {
      try {
        const bytes = new Uint8Array(await effectiveUserBlob.arrayBuffer());
        await adapters.audio.playWavBytes(bytes, { rate: 1.0 });
      } catch {
        // Ignore playback failures cleanly
      }
    }
    setIsAbComparing(false);
  }, [adapters, effectiveUserBlob, userAudioUrl]);

  useEffect(() => {
    if (!isAbComparing) {
      abCompareTriggeredRef.current = false;
      if (abTimerRef.current) {
        clearTimeout(abTimerRef.current);
        abTimerRef.current = null;
      }
      return;
    }

    const triggerUserPart = () => {
      if (abCompareTriggeredRef.current) {
        return;
      }
      abCompareTriggeredRef.current = true;
      void playUserRecordingSequentially();
    };

    const unsub = adapters?.audio?.onPlaybackDrained?.(() => {
      triggerUserPart();
    });

    const currentPhase = pronunciationState?.phase ?? null;
    if (prevPhaseRef.current === 'model_audio' && currentPhase === 'user_speak') {
      triggerUserPart();
    }
    prevPhaseRef.current = currentPhase;

    if (!abTimerRef.current) {
      abTimerRef.current = setTimeout(() => {
        if (!adapters?.audio?.isPlaying?.() && pronunciationState?.phase !== 'model_audio') {
          triggerUserPart();
        }
      }, 350);
    }

    return () => {
      unsub?.();
    };
  }, [adapters, isAbComparing, playUserRecordingSequentially, pronunciationState?.phase]);

  useEffect(() => {
    prevPhaseRef.current = pronunciationState?.phase ?? null;
  }, [pronunciationState?.phase]);

  useEffect(() => {
    setIsAbComparing(false);
    abCompareTriggeredRef.current = false;
    if (abTimerRef.current) {
      clearTimeout(abTimerRef.current);
      abTimerRef.current = null;
    }
  }, [pronunciationState?.currentIndex]);

  useEffect(() => {
    return () => {
      if (abTimerRef.current) {
        clearTimeout(abTimerRef.current);
        abTimerRef.current = null;
      }
    };
  }, []);

  const announcement = useTimerAnnouncer({
    phaseKey: pronunciationState?.phase ?? '',
    phaseLabel: pronunciationState
      ? phaseLabel(pronunciationState.phase, a11yTapToTogglePtt)
      : undefined,
    remainingSec: 0,
  });

  if (!pronunciationState || pronunciationState.sentences.length === 0 || !currentSentence) {
    return null;
  }

  const total = pronunciationState.sentences.length;
  const current = currentSentence;
  const attempts = pronunciationState.attemptsByIndex[current.index] ?? current.attempts;
  const isPassed = Boolean(pronunciationState.completedByIndex[current.index] ?? current.passed);
  const isReady = sessionState === 'Ready';
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const koPhonology = activeLanguage === 'ko' ? romanizeKoreanWithRules(current.promptText) : null;
  const resolvedPhonetics =
    (currentSentenceKey ? resolvedPhoneticsByKey[currentSentenceKey] : undefined) ??
    (koPhonology && koPhonology.romanized !== current.promptText
      ? koPhonology.romanized
      : undefined);
  const koRules = koPhonology?.rules ?? [];
  const phaseIdx = PHASE_ORDER.indexOf(pronunciationState.phase);
  const steps: PhaseStep[] = (
    [
      ['model_audio', 'uxDrill.pronunciation.stepModel'],
      ['user_speak', 'uxDrill.pronunciation.stepSpeak'],
      ['ai_feedback', 'uxDrill.pronunciation.stepFeedback'],
      ['done', 'uxDrill.pronunciation.stepDone'],
    ] as const
  ).map(([id, key], idx) => ({
    id,
    label: t(key),
    state: idx < phaseIdx ? 'done' : idx === phaseIdx ? 'active' : 'todo',
  }));

  const stopSelfPlayback = () => {
    if (userAudioRef.current) {
      userAudioRef.current.pause();
      userAudioRef.current.currentTime = 0;
    }
    setIsPlayingSelf(false);
  };

  const handleAbCompare = () => {
    if (!isReady || !hasUserAudio || isAbComparing) {
      return;
    }
    stopSelfPlayback();
    abCompareTriggeredRef.current = false;
    prevPhaseRef.current = pronunciationState.phase;
    setIsAbComparing(true);
    playPronunciationModel(current.index, 1.0);
  };

  const handlePlaySelfRecording = () => {
    if (!userAudioUrl || typeof Audio !== 'function') {
      return;
    }
    if (userAudioRef.current && isPlayingSelf) {
      userAudioRef.current.pause();
      userAudioRef.current.currentTime = 0;
      setIsPlayingSelf(false);
      return;
    }
    try {
      const audio = new Audio(userAudioUrl);
      userAudioRef.current = audio;
      setIsPlayingSelf(true);
      audio.onended = () => setIsPlayingSelf(false);
      audio.onerror = () => setIsPlayingSelf(false);
      void audio.play().catch(() => setIsPlayingSelf(false));
    } catch {
      setIsPlayingSelf(false);
    }
  };

  return (
    <section
      aria-label={t('uxDrill.pronunciation.title')}
      data-testid="pronunciation-drill-panel"
      className="flex flex-col gap-3"
    >
      <PhaseAnnouncer message={announcement} />
      <PhaseBar
        title={t('uxDrill.pronunciation.title')}
        steps={steps}
        status={isReady ? 'running' : 'reconnecting'}
        primaryAction={
          pronunciationState.phase === 'done'
            ? {
                label: t('uxDrill.common.finishToDebrief'),
                onClick: () => {
                  void endSession();
                },
                testId: 'pronunciation-finish-btn',
              }
            : {
                label: t('uxDrill.pronunciation.next'),
                onClick: () => nextPronunciationSentence(),
                disabled: !isReady,
                testId: 'pronunciation-next-btn',
              }
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="pronunciation-progress"
            className="rounded-lg bg-[var(--tint-brand-bg)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--accent-text)]"
          >
            {t('uxDrill.pronunciation.progress', {
              current: pronunciationState.currentIndex + 1,
              total,
            })}
          </span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {phaseLabel(pronunciationState.phase, a11yTapToTogglePtt)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="pronunciation-attempts"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
          >
            {t('uxDrill.pronunciation.attempts', { count: attempts })}
          </span>

          {current.decisionPending && (
            <span
              data-testid="pronunciation-decision-pending"
              className="rounded-lg border border-[var(--state-ai-speaking)] bg-[var(--tint-ai-bg)] px-2.5 py-1 text-xs font-medium text-[var(--state-ai-speaking)]"
            >
              {t('uxDrill.pronunciation.grading')}
            </span>
          )}

          {!current.decisionPending && current.decisionPassed !== undefined && (
            <span
              data-testid="pronunciation-decision-badge"
              className={`rounded-lg border px-2.5 py-1 tabular-nums text-xs font-semibold ${
                current.decisionPassed
                  ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : 'border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
              }`}
            >
              {current.decisionPassed
                ? `${t('uxDrill.pronunciation.scorePass', { score: current.decisionScore ?? 0 })} · ${t('uxDrill.pronunciation.confidence', { percent: Math.round((current.decisionConfidence ?? 0) * 100) })}`
                : t('uxDrill.pronunciation.scoreRetry', { score: current.decisionScore ?? 0 })}
            </span>
          )}

          {isPassed && (
            <span
              data-testid="pronunciation-passed-badge"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--state-success)] bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-success)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('uxDrill.pronunciation.passed')}</span>
            </span>
          )}

          {current.avoidedMistakeIds && current.avoidedMistakeIds.length > 0 && (
            <span
              data-testid="pronunciation-avoided-mistake-badge"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--state-success)] bg-[var(--tint-success-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--state-success)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('uxDrill.pronunciation.avoidedMistake')}</span>
            </span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <p
          lang={activeLanguage}
          data-testid="pronunciation-target-sentence"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          {isRubyAst ? (
            <RubyText text={current.promptText} lang={activeLanguage} />
          ) : (
            current.promptText
          )}
        </p>

        {resolvedPhonetics && (
          <p
            lang={phoneticsLangAttr}
            data-testid="pronunciation-phonetics"
            className="mt-1 text-xs text-[var(--text-secondary)]"
          >
            {resolvedPhonetics}
          </p>
        )}

        {koRules.length > 0 && (
          <div data-testid="pronunciation-ko-rules" className="mt-1.5 flex flex-wrap gap-1">
            {koRules.map((note) => (
              <span
                key={note.rule}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-text)]"
              >
                {note.labelVi}
              </span>
            ))}
          </div>
        )}

        {current.feedbackVi && (
          <p
            data-testid="pronunciation-feedback"
            data-result={isPassed || current.decisionPassed ? 'pass' : 'retry'}
            className={`mt-2 text-xs font-medium ${
              isPassed || current.decisionPassed
                ? 'text-[var(--state-success)]'
                : 'text-[var(--state-waiting)]'
            }`}
          >
            {current.feedbackVi}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="pronunciation-play-btn"
            disabled={!isReady}
            onClick={() => {
              stopSelfPlayback();
              playPronunciationModel(current.index, useSlowRate ? 0.85 : 1.0);
            }}
            className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-text)] bg-[var(--tint-brand-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-text)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {t('uxDrill.pronunciation.playModel')} (
              {useSlowRate
                ? t('uxDrill.pronunciation.speedSlow')
                : t('uxDrill.pronunciation.speedNormal')}
              )
            </span>
          </button>

          <button
            type="button"
            data-testid="pronunciation-speed-toggle"
            aria-pressed={useSlowRate}
            aria-label={t('uxDrill.pronunciation.speedLabel')}
            onClick={() => setUseSlowRate((prev) => !prev)}
            className={`min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] ${
              useSlowRate
                ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {useSlowRate
                ? t('uxDrill.pronunciation.speedSlow')
                : t('uxDrill.pronunciation.speedNormal')}
            </span>
          </button>

          {lastUserTurnId && (
            <button
              type="button"
              data-testid="pronunciation-play-self-btn"
              disabled={!userAudioUrl}
              aria-pressed={isPlayingSelf}
              onClick={handlePlaySelfRecording}
              className={`min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                hasUserAudio ? '' : 'col-span-2'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isPlayingSelf
                  ? t('uxDrill.pronunciation.stopSelf')
                  : t('uxDrill.pronunciation.playSelf')}
              </span>
            </button>
          )}

          {hasUserAudio && (
            <button
              type="button"
              data-testid="pronunciation-ab-compare-btn"
              disabled={!isReady || isAbComparing}
              onClick={handleAbCompare}
              className={`min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                lastUserTurnId ? '' : 'col-span-2'
              }`}
            >
              <Repeat className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>
                {isAbComparing
                  ? t('uxDrill.pronunciation.abPlaying')
                  : t('uxDrill.pronunciation.abCompare')}
              </span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="pronunciation-retry-btn"
            disabled={!isReady}
            onClick={() => retryCurrentPronunciationSentence()}
            className="min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('uxDrill.pronunciation.retry')}</span>
          </button>

          <button
            type="button"
            data-testid="pronunciation-self-pass-btn"
            disabled={attempts < 1 && !isPassed}
            title={
              attempts < 1 && !isPassed ? t('uxDrill.pronunciation.selfPassNeedAttempt') : undefined
            }
            aria-pressed={isPassed}
            onClick={() => togglePronunciationSelfPassed(current.index)}
            className={`min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50 ${
              isPassed
                ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isPassed
                ? t('uxDrill.pronunciation.selfPassed')
                : attempts < 1
                  ? t('uxDrill.pronunciation.selfPassNeedAttempt')
                  : t('uxDrill.pronunciation.selfPass')}
            </span>
          </button>
        </div>
      </div>

      {total > 1 && (
        <div
          role="group"
          aria-label={t('uxDrill.pronunciation.sentenceNav')}
          className="flex flex-wrap items-center gap-1.5"
        >
          {pronunciationState.sentences.map((item, idx) => {
            const active = idx === pronunciationState.currentIndex;
            const itemPassed = Boolean(
              pronunciationState.completedByIndex[item.index] ?? item.passed,
            );
            return (
              <button
                key={`${item.index}-${item.promptText.slice(0, 16)}`}
                type="button"
                disabled={!isReady}
                aria-current={active ? 'step' : undefined}
                data-testid={`pronunciation-pill-${idx}`}
                onClick={() => selectPronunciationSentence(idx)}
                className={`min-h-10 min-w-10 rounded-lg border px-2.5 py-1 tabular-nums text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                  active
                    ? 'border-[var(--accent-solid-bg)] bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)]'
                    : itemPassed
                      ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                      : 'border-[var(--border-control)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default PronunciationDrillPanel;
