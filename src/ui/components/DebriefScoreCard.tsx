import '../../locales/lazy/components';
import { AlertTriangle, MessageSquare, RefreshCw } from 'lucide-react';
import { InlineAlert } from './ui/InlineAlert';
import { useState } from 'react';
import type { SessionRecord } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { launchRetryDrill } from '../../state/debriefActions';
import { getEvaluationTrustLevel } from '../../state/evaluationHelpers';
import { useSessionStore } from '../../state/sessionStore';
import { useToastStore } from '../../state/toastStore';
import { formatUiError } from '../utils/formatUiError';
import { formatSpeedUnit, getPhoneticsLangAttr, isRubyAstLanguage } from '../utils/languageHelpers';
import { DebriefCoachingSection } from './debrief/DebriefCoachingSection';
import {
  DebriefCriteriaAccordion,
  DebriefPlaybackAccordion,
} from './debrief/DebriefDiagnosticsGrid';
import { DebriefHeroCard } from './debrief/DebriefHeroCard';
import { DebriefHeroDetails } from './debrief/DebriefHeroDetails';
import { DebriefModeSummary } from './debrief/DebriefModeSummary';
import { EvaluatingProgress } from './debrief/EvaluatingProgress';
import { NextBestAction } from './debrief/NextBestAction';
import { useCompactViewport } from './debrief/useCompactViewport';
import { useDebriefViewModel } from './debrief/useDebriefViewModel';
import { Button } from './ui/Button';

export interface DebriefScoreCardProps {
  /** Opens the Key Vault (429 "Đổi API key", missing key on a session-starting CTA). */
  onOpenKeyVault?: () => void;
}

/**
 * Post-session Debrief orchestrator (`DOC-03` §2.3, `SPEC-UX-01` §4), ordered to answer three
 * questions in 10 seconds: how well did I speak (score + trust), what is the main mistake, and
 * what do I do next (`UX-DBF-10..13`). Detail sits in accordions below.
 * Handles empty-session (`TC-20`), `429` text-fallback + audio retry (`TC-19`),
 * `< 6s` null speed (`TC-18`), and WAV ObjectURL lifecycle cleanup.
 */
export function DebriefScoreCard({ onOpenKeyVault }: DebriefScoreCardProps = {}) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const evaluatingOrigin = useSessionStore((s) => s.evaluatingOrigin);
  const activeSessionRecord = useSessionStore((s) => s.activeSessionRecord);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);

  const isEvaluating = sessionState === 'Evaluating';
  if (isEvaluating && (evaluatingOrigin !== 'debrief' || !activeSessionRecord)) {
    return (
      <EvaluatingProgress
        onGoHome={() => {
          // Leaving must not reset the session: that would discard the in-flight evaluation.
          setActiveScreen('home');
        }}
      />
    );
  }

  if (!activeSessionRecord) {
    return <EmptyDebrief />;
  }
  return <DebriefBody session={activeSessionRecord} onOpenKeyVault={onOpenKeyVault} />;
}

function EmptyDebrief() {
  const emptySession = useSessionStore((s) => s.emptySession);
  if (emptySession) {
    return <EmptySessionCard />;
  }
  return (
    <section className="lingo-panel-in rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)] [box-shadow:var(--shadow-card)]">
      {t('components.debriefScoreCard.empty')}
    </section>
  );
}

function EmptySessionCard() {
  return (
    <section
      aria-label={t('components.debriefScoreCard.emptySessionTitle')}
      className="lingo-panel-in flex flex-col items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center [box-shadow:var(--shadow-card)] sm:p-8"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
        <MessageSquare className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold text-[var(--text-primary)]">
        {t('components.debriefScoreCard.emptySessionTitle')}
      </h2>
      <p className="max-w-md text-sm text-[var(--text-secondary)]">{t('uxDebrief.empty.desc')}</p>
      <details data-testid="debrief-empty-details" className="w-full max-w-md text-left text-xs">
        <summary className="lingo-focusable flex min-h-11 cursor-pointer items-center justify-center text-[var(--text-secondary)]">
          {t('uxDebrief.empty.detailsTitle')}
        </summary>
        <p className="pb-2 text-[var(--text-secondary)]">
          {t('uxDebrief.empty.detailsBody', { code: 'LL-EVAL-505' })}
        </p>
      </details>
    </section>
  );
}

function DebriefBody({
  session,
  onOpenKeyVault,
}: {
  session: SessionRecord;
  onOpenKeyVault: (() => void) | undefined;
}) {
  const sessionState = useSessionStore((s) => s.sessionState);
  const evaluatingOrigin = useSessionStore((s) => s.evaluatingOrigin);
  const emptySession = useSessionStore((s) => s.emptySession);
  const evaluationNotice = useSessionStore((s) => s.evaluationNotice);
  const turns = useSessionStore((s) => s.turns);
  const turnAudioBlobsById = useSessionStore((s) => s.turnAudioBlobsById);
  const pendingTurnClips = useSessionStore((s) => s.pendingTurnClips);
  const error = useSessionStore((s) => s.error);
  const retryAudioEvaluation = useSessionStore((s) => s.retryAudioEvaluation);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const phrasebook = useAppStore((s) => s.phrasebook);
  const mistakes = useAppStore((s) => s.mistakes);
  const pinPhrase = useAppStore((s) => s.pinPhrase);
  const setActiveLibraryTab = useAppStore((s) => s.setActiveLibraryTab);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);
  const compact = useCompactViewport();

  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinnedPairIndices, setPinnedPairIndices] = useState<Set<number>>(() => new Set());

  const canRetryAudio = pendingTurnClips.length > 0;
  const viewModel = useDebriefViewModel({
    session,
    hasWav: canRetryAudio,
    emptySession,
  });
  const isBackgroundRegrade = sessionState === 'Evaluating' && evaluatingOrigin === 'debrief';
  const isRegrading = isRetrying || isBackgroundRegrade;
  const evaluation = session.evaluation;
  const userTurns = (session.turns.length > 0 ? session.turns : turns).filter(
    (turn) => turn.speaker === 'user',
  );
  const activeRetryError =
    retryError ?? (error && error.code !== 'LL-EVAL-505' ? formatUiError(error) : null);

  const handleRetryAudio = async () => {
    if (!canRetryAudio || isRetrying) {
      return;
    }
    setRetryError(null);
    setIsRetrying(true);
    try {
      await retryAudioEvaluation();
      const latest = useSessionStore.getState().activeSessionRecord;
      if (latest && getEvaluationTrustLevel(latest) === 'audio') {
        useToastStore.getState().push({ tone: 'success', message: t('uxDebrief.toast.regraded') });
      }
    } catch (err) {
      setRetryError(formatUiError(err));
    } finally {
      setIsRetrying(false);
    }
  };

  const handleOpenLibrary = (tab: 'mistakes') => {
    // Leaving now would drop the re-graded result that is still being written (`§0.5 #11`).
    if (sessionState === 'Evaluating') {
      return;
    }
    resetToIdle();
    setActiveLibraryTab(tab);
    setActiveScreen('library');
  };

  const isRubyAst = isRubyAstLanguage(languageRegistry, session.language);
  const phoneticsLangAttr = getPhoneticsLangAttr(languageRegistry, session.language);
  const speedUnitDisplay = formatSpeedUnit(languageRegistry, session.language, session.speedUnit);
  const speedDisplay =
    session.speedMetric === null ? '—' : `${session.speedMetric} ${speedUnitDisplay}`;

  if (emptySession) {
    return (
      <div className="lingo-panel-in flex flex-col gap-4">
        <EmptySessionCard />
        <NextBestAction
          plan={viewModel.nextBestAction}
          session={session}
          evalErrorCode={null}
          isRegrading={false}
          isBusy={sessionState === 'Evaluating'}
          onRegrade={() => undefined}
          {...(onOpenKeyVault ? { onOpenKeyVault } : {})}
        />
      </div>
    );
  }

  // HF-01 / UX-DBF-03: warn on a persisted text_fallback that is still the local placeholder or
  // that had WAVs (429/503 fallback, incl. FIFO-purged BR-25). A reopened text-only evaluator
  // success (real estimate, no WAV) stays banner-free; a fresh one keeps its own notice.
  const hadAudioClips = session.turns.some((turn) => turn.hasAudioClip);
  const showTextFallbackNotice =
    evaluationNotice === 'text_fallback' ||
    (evaluationNotice !== 'text_only_success' &&
      session.evaluationMode === 'text_fallback' &&
      (viewModel.trustLevel === 'placeholder' || hadAudioClips));
  const evalErrorCode = error?.code ?? null;
  const noticeText =
    evalErrorCode === 'LL-EVAL-503'
      ? t('debriefTrust.noticeRateLimited')
      : error
        ? t('debriefTrust.noticeBusy')
        : evaluationNotice === 'text_fallback'
          ? t('debriefTrust.noticeQuickView')
          : t('debriefTrust.noticeReopened');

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
    <div className="lingo-panel-in flex flex-col gap-2 sm:gap-5">
      {isBackgroundRegrade && <EvaluatingProgress variant="inline" />}

      {showTextFallbackNotice && (
        <aside
          role="status"
          aria-live="polite"
          data-testid="debrief-fallback-notice"
          className="flex flex-col gap-2 rounded-2xl border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] p-4 text-sm"
        >
          <div className="flex items-start gap-2 font-medium text-[var(--text-primary)]">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-waiting)]"
              aria-hidden="true"
            />
            <span>{noticeText}</span>
          </div>
          {canRetryAudio && (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('debriefTrust.noticeWavKept')}
            </p>
          )}
          {activeRetryError && (
            <InlineAlert tone="danger" className="text-xs">
              {activeRetryError}
            </InlineAlert>
          )}
          {!canRetryAudio && (
            <>
              <p
                data-testid="debrief-no-wav-notice"
                className="text-xs text-[var(--text-secondary)]"
              >
                {hadAudioClips ? t('debriefTrust.audioPurged') : t('debriefTrust.noAudioRecorded')}
              </p>
              <Button variant="secondary" disabled className="w-full sm:w-auto">
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('uxDebrief.nba.regrade.cta')}</span>
              </Button>
            </>
          )}
          {evalErrorCode && (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('debriefTrust.noticeDetails')} ·{' '}
              {t('debriefTrust.noticeCode', { code: evalErrorCode })}
            </p>
          )}
        </aside>
      )}

      <DebriefHeroCard
        session={session}
        viewModel={viewModel}
        isRubyAst={isRubyAst}
        speedDisplay={speedDisplay}
        isUpdating={isBackgroundRegrade}
        compact={compact}
      />

      <DebriefCoachingSection
        part="mistakes"
        compact={compact}
        session={session}
        mistakes={mistakes}
        isRubyAst={isRubyAst}
        rankedMistakes={viewModel.rankedMistakes}
        onLaunchRetryDrill={(sentences, mistakeIds, options) => {
          launchRetryDrill(session, sentences, mistakeIds, options);
        }}
      />

      {session.mode !== 'interpret' && (
        <NextBestAction
          plan={viewModel.nextBestAction}
          session={session}
          evalErrorCode={evalErrorCode}
          isRegrading={isRegrading}
          isBusy={sessionState === 'Evaluating'}
          onRegrade={() => {
            void handleRetryAudio();
          }}
          {...(onOpenKeyVault ? { onOpenKeyVault } : {})}
          onOpenLibrary={handleOpenLibrary}
          compact={compact}
        />
      )}

      {compact && (
        <DebriefHeroDetails
          session={session}
          viewModel={viewModel}
          speedDisplay={speedDisplay}
          isUpdating={isBackgroundRegrade}
          isRubyAst={isRubyAst}
          standalone
        />
      )}

      <DebriefModeSummary
        session={session}
        isRubyAst={isRubyAst}
        pronunciationRows={pronunciationRows}
        phrasebook={phrasebook}
        pinnedPairIndices={pinnedPairIndices}
        pinError={pinError}
        onPinPair={handlePinInterpretPair}
      />

      <DebriefCoachingSection
        part="ladder"
        compact={compact}
        session={session}
        mistakes={mistakes}
        isRubyAst={isRubyAst}
        onLaunchRetryDrill={(sentences, mistakeIds, options) => {
          launchRetryDrill(session, sentences, mistakeIds, options);
        }}
      />

      <DebriefCriteriaAccordion session={session} isRubyAst={isRubyAst} />

      <DebriefPlaybackAccordion
        session={session}
        userTurns={userTurns}
        turnAudioBlobsById={turnAudioBlobsById}
        isRubyAst={isRubyAst}
        phoneticsLangAttr={phoneticsLangAttr}
      />
    </div>
  );
}
