import { AlertTriangle, CheckCircle2, Loader2, MessageSquare, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { findMistakeByExtractedPattern } from '../../core/scoring/MistakeBankManager';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { getEvaluationTrustLevel } from '../../state/evaluationHelpers';
import { useSessionStore } from '../../state/sessionStore';
import { formatUiError } from '../utils/formatUiError';
import { formatSpeedUnit, getPhoneticsLangAttr, isRubyAstLanguage } from '../utils/languageHelpers';
import { DebriefCoachingSection } from './debrief/DebriefCoachingSection';
import { DebriefDiagnosticsGrid } from './debrief/DebriefDiagnosticsGrid';
import { DebriefHeroCard } from './debrief/DebriefHeroCard';
import { DebriefModeSummary } from './debrief/DebriefModeSummary';

/**
 * Post-session Multimodal Debrief & Self-Playback Orchestrator (`DOC-03` §2.3, `SPEC-UX-01` §4).
 * Handles empty-session (`TC-20`), `429` text-fallback + audio retry (`TC-19`),
 * `< 6s` null speed (`TC-18`), and WAV ObjectURL lifecycle cleanup.
 */
export function DebriefScoreCard() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const emptySession = useSessionStore((s) => s.emptySession);
  const activeSessionRecord = useSessionStore((s) => s.activeSessionRecord);
  const evaluationNotice = useSessionStore((s) => s.evaluationNotice);
  const turns = useSessionStore((s) => s.turns);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const pendingTurnClips = useSessionStore((s) => s.pendingTurnClips);
  const error = useSessionStore((s) => s.error);
  const retryAudioEvaluation = useSessionStore((s) => s.retryAudioEvaluation);
  const startSession = useSessionStore((s) => s.startSession);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const mistakes = useAppStore((s) => s.mistakes);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinnedPairIndices, setPinnedPairIndices] = useState<Set<number>>(() => new Set());

  if (sessionState === 'Evaluating' && !isRetrying) {
    const steps = [
      'Tổng hợp transcript & tốc độ nói (WPM/SPM/CPM)',
      'Phân tích phát âm, ngữ điệu & từ đệm từ Audio',
      'Chấm điểm tiêu chí & gợi ý nâng cấp câu (+1 Band)',
    ];
    return (
      <section
        role="status"
        aria-live="polite"
        data-testid="debrief-evaluating-checklist"
        className="lingo-panel-in flex flex-col items-center justify-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 [box-shadow:var(--shadow-card)]"
      >
        <div className="flex items-center gap-2.5">
          <Loader2
            className="h-6 w-6 animate-spin text-[var(--accent-text)] motion-reduce:animate-none"
            aria-hidden="true"
          />
          <p className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.analyzing')}
          </p>
        </div>
        <ol className="flex w-full max-w-md flex-col gap-2 text-xs text-[var(--text-secondary)]">
          {steps.map((label, idx) => (
            <li
              key={label}
              className="flex items-center gap-2.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 py-2.5"
            >
              {idx === 0 ? (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[var(--state-success)]"
                  aria-hidden="true"
                />
              ) : (
                <Loader2
                  className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-text)] motion-reduce:animate-none"
                  aria-hidden="true"
                />
              )}
              <span className={idx === 0 ? 'font-medium text-[var(--text-primary)]' : ''}>
                {label}
              </span>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  if (emptySession) {
    return (
      <section
        aria-label={t('components.debriefScoreCard.emptySessionTitle')}
        className="lingo-panel-in flex flex-col items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center [box-shadow:var(--shadow-card)]"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
          <MessageSquare className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          {t('components.debriefScoreCard.emptySessionTitle')}
        </h2>
        <p className="max-w-md text-sm text-[var(--text-secondary)]">
          {t('components.debriefScoreCard.emptySessionDesc')}
        </p>
      </section>
    );
  }

  if (!activeSessionRecord) {
    return (
      <section className="lingo-panel-in rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)] [box-shadow:var(--shadow-card)]">
        {t('components.debriefScoreCard.empty')}
      </section>
    );
  }

  const session = activeSessionRecord;
  const evaluation = session.evaluation;
  const userTurns = (session.turns.length > 0 ? session.turns : turns).filter(
    (turn) => turn.speaker === 'user',
  );
  const canRetryAudio = pendingTurnClips.length > 0;
  const activeRetryError = retryError ?? (error ? formatUiError(error) : null);

  const handleRetryAudio = async () => {
    if (!canRetryAudio || isRetrying) {
      return;
    }
    setRetryError(null);
    setIsRetrying(true);
    try {
      await retryAudioEvaluation();
    } catch (err) {
      setRetryError(formatUiError(err));
    } finally {
      setIsRetrying(false);
    }
  };

  const isRubyAst = isRubyAstLanguage(languageRegistry, session.language);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, session.language);
  const speedUnitDisplay = formatSpeedUnit(languageRegistry, session.language, session.speedUnit);
  const speedDisplay =
    session.speedMetric === null ? '—' : `${session.speedMetric} ${speedUnitDisplay}`;

  // HF-01 / UX-DBF-03: warn on a persisted text_fallback that is still the local placeholder or
  // that had WAVs (429/503 fallback, incl. FIFO-purged BR-25). A reopened text-only evaluator
  // success (real estimate, no WAV) stays banner-free; a fresh one keeps its own notice.
  const hadAudioClips = session.turns.some((turn) => turn.hasAudioClip);
  const showTextFallbackBanner =
    evaluationNotice === 'text_fallback' ||
    (evaluationNotice !== 'text_only_success' &&
      session.evaluationMode === 'text_fallback' &&
      (getEvaluationTrustLevel(session) === 'placeholder' || hadAudioClips));

  const launchRetryDrill = (sentences: string[], mistakeIds: string[]) => {
    const cleanSentences = Array.from(new Set(sentences.map((s) => s.trim()).filter(Boolean)));
    if (cleanSentences.length === 0) {
      return;
    }
    void startSession({
      language: session.language,
      track: session.track,
      targetBand: session.targetBand,
      mode: 'pronunciation',
      targetSentences: cleanSentences,
      ...(mistakeIds.length > 0 ? { targetMistakeIds: mistakeIds } : {}),
      ...(session.situationId ? { situationId: session.situationId } : {}),
    });
    setActiveScreen('stage');
  };

  const batchSentences = [
    ...(evaluation?.upgradeLadder.flatMap((item) => [item.naturalTargetBand, item.plusOneBand]) ??
      []),
    ...(evaluation?.extractedMistakes.map((item) => item.correctedUtterance) ?? []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  const batchMistakeIds = (evaluation?.extractedMistakes ?? [])
    .map(
      (item) =>
        findMistakeByExtractedPattern(
          mistakes,
          session.language,
          item.category,
          item.patternSummary,
        )?.id,
    )
    .filter((id): id is string => Boolean(id));
  const canBatchRetry = session.mode !== 'interpret' && batchSentences.length > 0;

  const pronunciationRows =
    session.pronunciationMetrics?.sentences ??
    evaluation?.pronunciationSentenceResults?.map((item) => ({
      promptText: item.promptText,
      attempts: item.attempts ?? 1,
      passed: item.passed,
      feedbackVi: item.feedbackVi,
    })) ??
    [];

  const handlePinInterpretPair = async (
    idx: number,
    payload: { language: string; phrase: string; meaningVi: string; contextNote: string },
  ) => {
    setPinError(null);
    try {
      await pinPhrase(payload);
      setPinnedPairIndices((prev) => new Set(prev).add(idx));
    } catch (err) {
      setPinError(formatUiError(err));
    }
  };

  return (
    <div className="lingo-panel-in flex flex-col gap-5">
      {showTextFallbackBanner && (
        <aside
          role="status"
          aria-live="polite"
          className="flex flex-col gap-3 rounded-2xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 font-semibold text-[var(--state-waiting)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('components.debriefScoreCard.textFallbackBanner')}</span>
            </div>
            {activeRetryError && (
              <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
                {activeRetryError}
              </p>
            )}
            {!canRetryAudio && (
              <p
                data-testid="debrief-no-wav-notice"
                className="text-xs text-[var(--text-secondary)]"
              >
                {hadAudioClips ? t('debriefTrust.audioPurged') : t('debriefTrust.noAudioRecorded')}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!canRetryAudio || isRetrying || sessionState === 'Evaluating'}
            onClick={() => {
              void handleRetryAudio();
            }}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--state-waiting)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--state-waiting)] hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isRetrying
                ? t('components.debriefScoreCard.retryingEval')
                : t('components.debriefScoreCard.retryEval')}
            </span>
          </button>
        </aside>
      )}

      <DebriefHeroCard
        session={session}
        isRubyAst={isRubyAst}
        speedDisplay={speedDisplay}
        canBatchRetry={canBatchRetry}
        onBatchRetry={() => launchRetryDrill(batchSentences, batchMistakeIds)}
      />

      <DebriefModeSummary
        session={session}
        isRubyAst={isRubyAst}
        pronunciationRows={pronunciationRows}
        phrasebook={phrasebook}
        pinnedPairIndices={pinnedPairIndices}
        pinError={pinError}
        onPinPair={handlePinInterpretPair}
      />

      <DebriefDiagnosticsGrid
        session={session}
        userTurns={userTurns}
        turnAudioBlobsById={turnAudioBlobsById}
        isRubyAst={isRubyAst}
        phoneticsLangAttr={phoneticsLangAttr}
      />

      <DebriefCoachingSection
        session={session}
        mistakes={mistakes}
        isRubyAst={isRubyAst}
        onLaunchRetryDrill={launchRetryDrill}
      />
    </div>
  );
}
