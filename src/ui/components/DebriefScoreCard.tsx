import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Clock,
  Flame,
  Gauge,
  MessageSquare,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { findMistakeByExtractedPattern } from '../../core/scoring/MistakeBankManager';
import type { LanguageCode, TurnRecord } from '../../core/storage/types';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { formatExamTypeLabel } from '../../state/sessionHelpers';
import { useSessionStore } from '../../state/sessionStore';
import { formatClock } from '../utils/formatClock';
import { formatUiError } from '../utils/formatUiError';
import {
  formatSpeedUnit,
  formatTrainingModeLabel,
  getPhoneticsLangAttr,
  isRubyAstLanguage,
} from '../utils/languageHelpers';
import { getMistakeCategoryLabel } from '../utils/mistakeLabels';
import { RubyText } from './RubyText';

interface DebriefTurnPlaybackItemProps {
  sessionId: string;
  turn: TurnRecord;
  turnNumber: number;
  language: LanguageCode;
  isRubyAst: boolean;
  phoneticsLangAttr?: string;
  storeBlob: Blob | null;
}

function DebriefTurnPlaybackItem({
  sessionId,
  turn,
  turnNumber,
  language,
  isRubyAst,
  phoneticsLangAttr,
  storeBlob,
}: DebriefTurnPlaybackItemProps) {
  const adapters = useAppStore((s) => s.adapters);
  const [lazyBlob, setLazyBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLazyBlob(null);
    if (storeBlob || !turn.hasAudioClip || !adapters) {
      return;
    }

    const loadBlob = async () => {
      try {
        const primary = await adapters.localDb.getAudioBlob(`${sessionId}:${turn.id}`);
        if (cancelled) {
          return;
        }
        const record = primary ?? (await adapters.localDb.getAudioBlob(turn.id));
        if (!cancelled) {
          setLazyBlob(record?.blob ?? null);
        }
      } catch {
        if (!cancelled) {
          setLazyBlob(null);
        }
      }
    };

    void loadBlob();
    return () => {
      cancelled = true;
    };
  }, [adapters, sessionId, storeBlob, turn.hasAudioClip, turn.id]);

  const effectiveBlob = storeBlob ?? lazyBlob;

  useEffect(() => {
    if (!effectiveBlob || typeof URL.createObjectURL !== 'function') {
      setAudioUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(effectiveBlob);
    setAudioUrl(objectUrl);

    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [effectiveBlob]);

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--state-ai-speaking)]">
          {t('components.debriefScoreCard.turnLabel', { index: turnNumber })}
        </span>
        <span className="tabular-nums text-xs text-[var(--text-secondary)]">
          {formatClock(turn.durationSec)}
        </span>
      </div>

      <p lang={language} className="text-sm text-[var(--text-primary)]">
        {turn.text ? isRubyAst ? <RubyText text={turn.text} /> : turn.text : '—'}
      </p>

      {turn.phonetics && (
        <p lang={phoneticsLangAttr} className="text-xs text-[var(--text-secondary)]">
          {turn.phonetics}
        </p>
      )}

      {audioUrl ? (
        <audio
          controls
          src={audioUrl}
          aria-label={t('components.debriefScoreCard.turnAudioLabel', { index: turnNumber })}
          className="h-9 w-full"
        />
      ) : turn.hasAudioClip ? (
        <p className="text-xs text-[var(--text-secondary)]">
          {t('components.debriefScoreCard.wavMissing')}
        </p>
      ) : null}
    </li>
  );
}

/**
 * Post-session Multimodal Debrief & Self-Playback Card (`DOC-03` §2.3, `SPEC-UX-01` §4).
 * Handles empty-session (`TC-20`), `429` text-fallback + audio retry (`TC-19`),
 * `< 6s` null speed (`TC-18`), TOEIC 0-200 / 5 tasks, and WAV ObjectURL lifecycle cleanup.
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
    return (
      <section
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)]"
      >
        {t('components.debriefScoreCard.analyzing')}
      </section>
    );
  }

  if (emptySession) {
    return (
      <section
        aria-label={t('components.debriefScoreCard.emptySessionTitle')}
        className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center"
      >
        <MessageSquare className="h-8 w-8 text-[var(--text-secondary)]" aria-hidden="true" />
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
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--text-secondary)]">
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
  const isHskkExam =
    session.examType === 'hskk_basic' ||
    session.examType === 'hskk_inter' ||
    session.examType === 'hskk_adv';
  const showTextFallbackBanner =
    evaluationNotice === 'text_fallback' ||
    (evaluationNotice === null &&
      session.evaluationMode === 'text_fallback' &&
      session.turns.some((turn) => turn.hasAudioClip));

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

  const pronunciationRows =
    session.pronunciationMetrics?.sentences ??
    evaluation?.pronunciationSentenceResults?.map((item) => ({
      promptText: item.promptText,
      attempts: item.attempts ?? 1,
      passed: item.passed,
      feedbackVi: item.feedbackVi,
    })) ??
    [];

  return (
    <div className="flex flex-col gap-5">
      {showTextFallbackBanner && (
        <aside
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--state-waiting)] bg-[var(--bg-elevated)] p-4 text-sm"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 font-semibold text-[var(--state-waiting)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('components.debriefScoreCard.textFallbackBanner')}</span>
            </div>
            {activeRetryError && (
              <p role="alert" className="text-xs text-[var(--state-recording)]">
                {activeRetryError}
              </p>
            )}
            {!canRetryAudio && (
              <p className="text-xs text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.retryDisabledNoWav')}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!canRetryAudio || isRetrying || sessionState === 'Evaluating'}
            onClick={() => {
              void handleRetryAudio();
            }}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-waiting)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--state-waiting)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRetrying ? 'animate-spin' : ''}`}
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

      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--state-ai-speaking)]">
              {session.language.toUpperCase()} · {session.track} ·{' '}
              {formatTrainingModeLabel(session.mode)}
            </span>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">
              {isRubyAst ? <RubyText text={session.topicTitle} /> : session.topicTitle}
            </h2>
          </div>

          {session.mode !== 'interpret' && (
            <div className="flex flex-col items-end gap-1 text-end">
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.overallBand')}
              </span>
              <div className="flex items-baseline gap-2">
                <Award className="h-5 w-5 text-[var(--state-success)]" aria-hidden="true" />
                <span className="tabular-nums text-2xl font-bold text-[var(--state-success)]">
                  {evaluation?.overallBand ?? session.targetBand}
                </span>
              </div>
              {session.examType === 'toeic_speaking' &&
                typeof evaluation?.scaledNumericScore === 'number' && (
                  <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                    {t('components.debriefScoreCard.toeicScoreLabel', {
                      score: evaluation.scaledNumericScore,
                    })}
                  </span>
                )}
              {session.examType === 'ielts_speaking' && evaluation?.overallBand && (
                <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.ieltsScoreLabel', {
                    score: evaluation.overallBand,
                  })}
                </span>
              )}
              {isHskkExam && typeof evaluation?.scaledNumericScore === 'number' && (
                <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.hskkScoreLabel', {
                    label: formatExamTypeLabel(session.examType),
                    score: evaluation.scaledNumericScore,
                  })}{' '}
                  ·{' '}
                  {evaluation.scaledNumericScore >= 60
                    ? t('components.debriefScoreCard.hskkPassed')
                    : t('components.debriefScoreCard.hskkFailed')}
                </span>
              )}
              {session.examType === 'topik_speaking' &&
                typeof evaluation?.scaledNumericScore === 'number' && (
                  <>
                    <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.debriefScoreCard.topikScoreLabel', {
                        score: evaluation.scaledNumericScore,
                      })}
                    </span>
                    {evaluation.honorificPenaltyApplied && (
                      <span className="rounded-md border border-[var(--state-waiting)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                        {t('components.debriefScoreCard.topikPenaltyNotice')}
                      </span>
                    )}
                  </>
                )}
              {session.examType === 'bjt' && typeof evaluation?.scaledNumericScore === 'number' && (
                <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.bjtScoreLabel', {
                    score: evaluation.scaledNumericScore,
                  })}
                </span>
              )}
              {evaluation?.partialSampleWarning === true && (
                <span className="rounded-md border border-[var(--state-waiting)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                  {t('components.debriefScoreCard.partialSampleBadge')}
                </span>
              )}
              {evaluation?.cefrEquivalent && (
                <span className="text-xs text-[var(--text-secondary)]">
                  {t('components.debriefScoreCard.cefrLabel', { level: evaluation.cefrEquivalent })}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <Clock className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.activeSpeakingLabel')}
              </span>
              <span
                data-testid="debrief-active-speaking"
                className="tabular-nums text-base font-bold text-[var(--text-primary)]"
              >
                {formatClock(session.activeSpeakingSec)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <Gauge className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.speedLabel')}
              </span>
              <span
                data-testid="debrief-speed-metric"
                className="tabular-nums text-base font-bold text-[var(--text-primary)]"
              >
                {speedDisplay}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
            <Flame className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
            <div className="flex flex-col">
              <span className="text-xs text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.fillerLabel')}
              </span>
              <span
                data-testid="debrief-filler-count"
                className="tabular-nums text-base font-bold text-[var(--text-primary)]"
              >
                {session.fillerCount}
              </span>
            </div>
          </div>
        </div>

        {session.mode === 'interpret' && session.interpretMetrics && (
          <section
            data-testid="debrief-interpret-summary"
            className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {t('components.debriefScoreCard.interpretSummaryTitle')}
              </h3>
              <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
                <span className="tabular-nums">
                  {t('components.debriefScoreCard.interpretAvgLatency', {
                    ms: session.interpretMetrics.avgLatencyMs,
                  })}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {t('components.debriefScoreCard.interpretP95Latency', {
                    ms: session.interpretMetrics.p95LatencyMs,
                  })}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {t('components.debriefScoreCard.interpretPeakTpm', {
                    tokens: session.interpretMetrics.peakTpmTokens,
                  })}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  {t('components.debriefScoreCard.interpretRollovers', {
                    count: session.interpretMetrics.rolloverCount,
                  })}
                </span>
              </div>
            </div>

            {pinError && (
              <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
                {pinError}
              </p>
            )}
            {session.interpretMetrics.bilingualPairs.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.interpretNoPairs')}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {session.interpretMetrics.bilingualPairs.map((pair, idx) => {
                  const targetPhrase =
                    pair.direction === 'to_target' ? pair.translatedText : pair.sourceText;
                  const meaningVi =
                    pair.direction === 'to_target' ? pair.sourceText : pair.translatedText;
                  const isPinned =
                    pinnedPairIndices.has(idx) ||
                    phrasebook.some(
                      (p) =>
                        p.deletedAt == null &&
                        p.language === session.language &&
                        p.phrase === targetPhrase,
                    );
                  return (
                    <li
                      key={`${idx}-${pair.sourceText.slice(0, 16)}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="font-medium text-[var(--text-primary)]">
                          {pair.sourceText || '—'}
                        </span>
                        <span className="text-[var(--state-ai-speaking)]">
                          {pair.translatedText || '—'}
                        </span>
                      </div>
                      {targetPhrase.trim().length > 0 && (
                        <button
                          type="button"
                          disabled={isPinned}
                          onClick={() => {
                            setPinError(null);
                            void pinPhrase({
                              language: session.language,
                              phrase: targetPhrase,
                              meaningVi: meaningVi || targetPhrase,
                              contextNote: 'Live Interpret',
                            })
                              .then(() => {
                                setPinnedPairIndices((prev) => new Set(prev).add(idx));
                              })
                              .catch((err) => {
                                setPinError(formatUiError(err));
                              });
                          }}
                          className="min-h-11 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] disabled:opacity-60"
                        >
                          {isPinned
                            ? t('components.debriefScoreCard.interpretPinned')
                            : t('components.debriefScoreCard.interpretPinBtn')}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {session.drill432Rounds && session.drill432Rounds.length > 0 && (
          <div
            data-testid="debrief-drill432-summary"
            className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.drill432Title')}
            </h3>
            <ul className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
              {session.drill432Rounds.map((round) => (
                <li key={round.roundIndex} className="tabular-nums">
                  {t('components.debriefScoreCard.drill432RoundRow', {
                    round: round.roundIndex,
                    limit: round.durationLimitSec,
                    speed: round.speedMetric ?? '—',
                    unit: round.speedUnit.toUpperCase(),
                    words: round.wordCount,
                    sec: Math.round(round.activeSpeakingSec),
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}

        {session.reflexMetrics && (
          <div
            data-testid="debrief-reflex-summary"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs"
          >
            <span className="font-semibold text-[var(--text-primary)]">Phản xạ nhanh</span>
            <span className="tabular-nums text-[var(--text-secondary)]">
              Đúng nhịp: {session.reflexMetrics.onTimeTurns}/{session.reflexMetrics.totalTurns} · TB{' '}
              {session.reflexMetrics.avgResponseLatencyMs} ms (giới hạn{' '}
              {session.reflexMetrics.turnTimeLimitSec}s)
            </span>
          </div>
        )}

        {evaluation?.retellKeyPointsCovered && (
          <div
            data-testid="debrief-retell-keypoints"
            className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Ý chính Nghe &amp; Kể lại
              </h3>
              <span className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 tabular-nums text-xs font-bold text-[var(--state-success)]">
                {evaluation.retellKeyPointsCovered.covered} /{' '}
                {evaluation.retellKeyPointsCovered.total} ý chính
              </span>
            </div>
            {evaluation.retellKeyPointsCovered.missedPointsVi.length > 0 && (
              <ul className="flex flex-col gap-1 text-xs text-[var(--state-waiting)]">
                {evaluation.retellKeyPointsCovered.missedPointsVi.map((missed, idx) => (
                  <li key={idx}>• Chưa nêu đủ: {missed}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {pronunciationRows.length > 0 && (
          <div
            data-testid="debrief-pronunciation-summary"
            className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Kết quả từng câu Phát âm &amp; Nhịp
              </h3>
              <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                {pronunciationRows.filter((r) => r.passed).length}/{pronunciationRows.length} câu
                đạt
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {pronunciationRows.map((row, idx) => (
                <li
                  key={`${idx}-${row.promptText.slice(0, 16)}`}
                  className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      lang={session.language}
                      className="font-medium text-[var(--text-primary)]"
                    >
                      {isRubyAst ? <RubyText text={row.promptText} /> : row.promptText}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-semibold ${
                        row.passed
                          ? 'bg-[var(--bg-elevated)] text-[var(--state-success)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--state-waiting)]'
                      }`}
                    >
                      {row.passed ? 'Đạt' : `Cần luyện (${row.attempts} lượt)`}
                    </span>
                  </div>
                  {row.feedbackVi && (
                    <p className="text-[var(--text-secondary)]">{row.feedbackVi}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {(evaluation?.diaryNaturalRewrite || evaluation?.diaryPlusOneRewrite) && (
          <div
            data-testid="debrief-diary-rewrites"
            className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm"
          >
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.diaryRewriteTitle')}
            </h3>
            {evaluation.diaryNaturalRewrite && (
              <div>
                <span className="text-xs font-medium text-[var(--state-ai-speaking)]">
                  {t('components.debriefScoreCard.diaryNaturalLabel')}
                </span>
                <p lang={session.language} className="text-[var(--text-primary)]">
                  {evaluation.diaryNaturalRewrite}
                </p>
              </div>
            )}
            {evaluation.diaryPlusOneRewrite && (
              <div>
                <span className="text-xs font-medium text-[var(--state-success)]">
                  {t('components.debriefScoreCard.diaryPlusOneLabel')}
                </span>
                <p lang={session.language} className="text-[var(--text-primary)]">
                  {evaluation.diaryPlusOneRewrite}
                </p>
              </div>
            )}
          </div>
        )}

        {session.mode !== 'interpret' && evaluation && evaluation.dimensions.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.criteriaTitle')}
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {evaluation.dimensions.map((dim) => {
                const ratioPct =
                  dim.maxScore > 0
                    ? Math.min(100, Math.round((dim.score / dim.maxScore) * 100))
                    : 0;
                return (
                  <div
                    key={dim.key}
                    className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">
                        {dim.labelVi}
                      </span>
                      <span className="tabular-nums font-bold text-[var(--text-primary)]">
                        {dim.score}/{dim.maxScore}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                      <div
                        className="h-full rounded-full bg-[var(--state-ai-speaking)]"
                        style={{ width: `${ratioPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {session.mode !== 'interpret' && evaluation?.decisionCalibration && (
          <div
            data-testid="debrief-decision-calibration"
            className="flex flex-col gap-3 rounded-xl border border-[var(--state-ai-speaking)]/35 bg-[var(--bg-elevated)] p-4 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Hiệu chuẩn bởi Gemini Decision 1
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-semibold text-[var(--state-ai-speaking)]">
                  CEFR {evaluation.decisionCalibration.calibratedCefr} ·{' '}
                  {Math.round(evaluation.decisionCalibration.cefrConfidence * 100)}% tin cậy
                </span>
                <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums">
                  0 output tokens
                  {evaluation.decisionCalibration.latencyMs !== undefined
                    ? ` · ${evaluation.decisionCalibration.latencyMs}ms`
                    : ''}
                </span>
              </div>
            </div>

            {Object.keys(evaluation.decisionCalibration.cefrProbabilities).length > 0 && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {(['A0', 'A1', 'A2', 'B1', 'B2', 'C1'] as const).map((lvl) => {
                  const prob = evaluation.decisionCalibration!.cefrProbabilities[lvl] ?? 0;
                  const pct = Math.round(prob * 100);
                  return (
                    <div
                      key={lvl}
                      className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                    >
                      <div className="flex items-center justify-between font-medium">
                        <span className="text-[var(--text-primary)]">{lvl}</span>
                        <span className="tabular-nums text-[var(--text-secondary)]">{pct}%</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                        <div
                          className="h-full rounded-full bg-[var(--state-ai-speaking)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {evaluation.decisionCalibration.rubricScores.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {evaluation.decisionCalibration.rubricScores.map((rs) => (
                  <div
                    key={rs.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2"
                  >
                    <span className="font-medium text-[var(--text-secondary)]">{rs.labelVi}</span>
                    <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                      {rs.score}/{rs.maxScore} · {Math.round(rs.confidence * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            {t('components.debriefScoreCard.selfPlaybackTitle')}
          </h3>
        </div>
        {userTurns.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            {t('components.debriefScoreCard.noUserTurns')}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {userTurns.map((turn, idx) => (
              <DebriefTurnPlaybackItem
                key={`${session.id}:${turn.id}`}
                sessionId={session.id}
                turn={turn}
                turnNumber={idx + 1}
                language={session.language}
                isRubyAst={isRubyAst}
                phoneticsLangAttr={phoneticsLangAttr}
                storeBlob={turnAudioBlobsById[turn.id]?.blob ?? null}
              />
            ))}
          </ul>
        )}
      </section>

      {session.mode !== 'interpret' && (
        <>
          <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.audioNotesTitle')}
            </h3>
            <p className="text-sm text-[var(--text-secondary)]">
              {evaluation?.audioPronunciationNotesVi ? (
                isRubyAst ? (
                  <RubyText text={evaluation.audioPronunciationNotesVi} />
                ) : (
                  evaluation.audioPronunciationNotesVi
                )
              ) : (
                t('components.debriefScoreCard.noAudioNotes')
              )}
            </p>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('components.debriefScoreCard.upgradeLadderTitle')}
            </h3>
            {!evaluation || evaluation.upgradeLadder.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.noUpgradeLadder')}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {evaluation.upgradeLadder.map((item, idx) => {
                  const normalizedSaid = item.userSaid.trim().toLowerCase();
                  const matchingMistake = mistakes.find(
                    (m) =>
                      m.deletedAt == null &&
                      m.status === 'open' &&
                      m.language === session.language &&
                      m.userUtterance.trim().toLowerCase() === normalizedSaid,
                  );
                  return (
                    <li
                      key={`${idx}-${item.userSaid.slice(0, 24)}`}
                      className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm"
                    >
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          {t('components.debriefScoreCard.userSaidLabel')}
                        </span>
                        <p lang={session.language} className="text-[var(--text-primary)]">
                          {isRubyAst ? <RubyText text={item.userSaid} /> : item.userSaid}
                        </p>
                      </div>

                      <div className="flex items-start gap-2">
                        <ArrowRight
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-ai-speaking)]"
                          aria-hidden="true"
                        />
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-medium text-[var(--state-ai-speaking)]">
                            {t('components.debriefScoreCard.naturalTargetLabel', {
                              band: session.targetBand,
                            })}
                          </span>
                          <p lang={session.language} className="text-[var(--text-primary)]">
                            {isRubyAst ? (
                              <RubyText text={item.naturalTargetBand} />
                            ) : (
                              item.naturalTargetBand
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-start gap-2">
                        <ArrowRight
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--state-success)]"
                          aria-hidden="true"
                        />
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-medium text-[var(--state-success)]">
                            {t('components.debriefScoreCard.plusOneBandLabel')}
                          </span>
                          <p
                            lang={session.language}
                            className="font-medium text-[var(--text-primary)]"
                          >
                            {isRubyAst ? <RubyText text={item.plusOneBand} /> : item.plusOneBand}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[var(--text-secondary)]">
                          <strong className="font-semibold text-[var(--text-primary)]">
                            {t('components.debriefScoreCard.whyBetterLabel')}:{' '}
                          </strong>
                          {item.whyBetterVi}
                        </p>

                        <button
                          type="button"
                          data-testid={`retry-upgrade-${idx}`}
                          onClick={() =>
                            launchRetryDrill(
                              [item.naturalTargetBand, item.plusOneBand],
                              matchingMistake ? [matchingMistake.id] : [],
                            )
                          }
                          className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Luyện nói lại câu này</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[var(--state-waiting)]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {t('components.debriefScoreCard.extractedMistakesTitle')}
              </h3>
            </div>
            {!evaluation || evaluation.extractedMistakes.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                {t('components.debriefScoreCard.noExtractedMistakes')}
              </p>
            ) : (
              <>
                <p className="text-xs text-[var(--state-success)]">
                  {t('components.debriefScoreCard.extractedMistakesNote')}
                </p>
                <ul className="flex flex-col gap-2.5">
                  {evaluation.extractedMistakes.map((mistake, idx) => {
                    const matchedEntry = findMistakeByExtractedPattern(
                      mistakes,
                      session.language,
                      mistake.category,
                      mistake.patternSummary,
                    );
                    const resolvedCount = matchedEntry?.resolvedCount ?? 0;
                    return (
                      <li
                        key={`${mistake.category}-${idx}`}
                        className="flex flex-col gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-semibold text-[var(--state-waiting)]">
                              {getMistakeCategoryLabel(mistake.category)}
                            </span>
                            <span className="font-medium text-[var(--text-primary)]">
                              {isRubyAst ? (
                                <RubyText text={mistake.patternSummary} />
                              ) : (
                                mistake.patternSummary
                              )}
                            </span>
                          </div>
                          <span
                            data-testid={`debrief-mistake-progress-${idx}`}
                            className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]"
                          >
                            Đã sửa {resolvedCount}/3 lần
                          </span>
                        </div>
                        <p lang={session.language} className="text-xs text-[var(--text-secondary)]">
                          <span className="text-[var(--state-recording)]">
                            {isRubyAst ? (
                              <RubyText text={mistake.userUtterance} />
                            ) : (
                              mistake.userUtterance
                            )}
                          </span>
                          {' → '}
                          <span className="text-[var(--state-success)]">
                            {isRubyAst ? (
                              <RubyText text={mistake.correctedUtterance} />
                            ) : (
                              mistake.correctedUtterance
                            )}
                          </span>
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-[var(--text-secondary)]">
                            {mistake.explanationVi}
                          </p>
                          <button
                            type="button"
                            data-testid={`retry-mistake-${idx}`}
                            onClick={() =>
                              launchRetryDrill(
                                [mistake.correctedUtterance],
                                matchedEntry ? [matchedEntry.id] : [],
                              )
                            }
                            className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-[var(--state-ai-speaking)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--state-ai-speaking)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Luyện nói lại câu này</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
