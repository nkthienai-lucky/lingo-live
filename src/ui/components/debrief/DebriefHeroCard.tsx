import {
  AlertCircle,
  Award,
  Bookmark,
  Clock,
  Flame,
  Gauge,
  RefreshCw,
  Shuffle,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { compileCatalogSituationToScenario } from '../../../core/packs/CatalogCompiler';
import {
  computeSpeakingDailySummary,
  computeSpeakingStreakSummary,
  DEFAULT_DAILY_SPEAKING_GOAL_MINUTES,
} from '../../../core/scoring/SpeakingStreakCalculator';
import {
  classifyPaceAgainstBenchmark,
  getCefrPaceBenchmark,
} from '../../../core/scoring/WpmSpmCpmCalculator';
import type { CatalogSituation, LibraryTabId, SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { selectAiCatalogSituations, useAppStore } from '../../../state/appStore';
import { getEvaluationTrustLevel, getTrustedBandDisplay } from '../../../state/evaluationHelpers';
import { formatExamTypeLabel } from '../../../state/sessionHelpers';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';
import { formatTrackLabel, formatTrainingModeLabel } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';

export interface DebriefHeroCardProps {
  session: SessionRecord;
  isRubyAst: boolean;
  speedDisplay: string;
  canBatchRetry: boolean;
  onBatchRetry: () => void;
}

function estimateRingProgressPct(session: SessionRecord): number {
  const evaluation = session.evaluation;
  if (!evaluation) {
    return 72;
  }
  if (typeof evaluation.scaledNumericScore === 'number') {
    if (session.examType === 'toeic_speaking' || session.examType === 'topik_speaking') {
      return Math.max(12, Math.min(100, Math.round((evaluation.scaledNumericScore / 200) * 100)));
    }
    if (
      session.examType === 'hskk_basic' ||
      session.examType === 'hskk_inter' ||
      session.examType === 'hskk_adv'
    ) {
      return Math.max(12, Math.min(100, Math.round(evaluation.scaledNumericScore)));
    }
    if (session.examType === 'bjt') {
      return Math.max(12, Math.min(100, Math.round((evaluation.scaledNumericScore / 800) * 100)));
    }
  }
  const numeric = Number.parseFloat(evaluation.overallBand);
  if (Number.isFinite(numeric) && numeric > 0) {
    if (numeric <= 9) {
      return Math.max(12, Math.min(100, Math.round((numeric / 9) * 100)));
    }
    if (numeric <= 10) {
      return Math.max(12, Math.min(100, Math.round((numeric / 10) * 100)));
    }
  }
  switch (evaluation.cefrEquivalent) {
    case 'C2':
      return 96;
    case 'C1':
      return 88;
    case 'B2':
      return 78;
    case 'B1':
      return 66;
    case 'A2':
      return 52;
    case 'A1':
      return 38;
    case 'A0':
      return 22;
    default:
      return 70;
  }
}

function shouldSkipHeroAnimation(): boolean {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
    return true;
  }
  const maybeProcess = (globalThis as { process?: { env?: { NODE_ENV?: string } } }).process;
  if (maybeProcess?.env?.NODE_ENV === 'test') {
    return true;
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return true;
  }
  return false;
}

function formatScoreProgress(rawScore: string, progress: number): string {
  if (progress >= 1) {
    return rawScore;
  }
  const match = /^(\d+(?:\.\d+)?)(.*)$/.exec(rawScore.trim());
  if (!match) {
    return rawScore;
  }
  const numStr = match[1]!;
  const suffix = match[2] ?? '';
  const targetVal = Number.parseFloat(numStr);
  if (!Number.isFinite(targetVal) || targetVal <= 0) {
    return rawScore;
  }
  const dotIdx = numStr.indexOf('.');
  const decimals = dotIdx >= 0 ? numStr.length - dotIdx - 1 : 0;
  const current = targetVal * Math.max(0, Math.min(1, progress));
  return `${decimals > 0 ? current.toFixed(decimals) : Math.round(current)}${suffix}`;
}

/**
 * Celebratory Debrief hero score ring, exam calibration badges, 3-KPI strip, and batch retry CTA.
 */
export function DebriefHeroCard({
  session,
  isRubyAst,
  speedDisplay,
  canBatchRetry,
  onBatchRetry,
}: DebriefHeroCardProps) {
  const sessions = useAppStore((s) => s.sessions);
  const settings = useAppStore((s) => s.settings);
  const apiKeys = useAppStore((s) => s.apiKeys);
  const activeKeyId = useAppStore((s) => s.activeKeyId);
  const isSecureContext = useAppStore((s) => s.isSecureContext);
  const catalogsByLanguage = useAppStore((s) => s.catalogsByLanguage);
  const customScenarios = useAppStore((s) => s.customScenarios);
  const setActiveLibraryTab = useAppStore((s) => s.setActiveLibraryTab);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const startSession = useSessionStore((s) => s.startSession);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);

  const evaluation = session.evaluation;
  const isHskkExam =
    session.examType === 'hskk_basic' ||
    session.examType === 'hskk_inter' ||
    session.examType === 'hskk_adv';

  const trustLevel = getEvaluationTrustLevel(session);
  const trustedBand = getTrustedBandDisplay(session);
  const isAudioTrusted = trustLevel === 'audio';
  const hasNoRealScore = trustedBand === null;
  const ringPct = hasNoRealScore ? 0 : estimateRingProgressPct(session);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - ringPct / 100);
  const rawOverallScore = trustedBand ?? '—';
  const skipAnimation = shouldSkipHeroAnimation();
  const [ringAnimated, setRingAnimated] = useState(skipAnimation);
  const [scoreAnimProgress, setScoreAnimProgress] = useState(() => (skipAnimation ? 1 : 0));

  useEffect(() => {
    if (shouldSkipHeroAnimation()) {
      setRingAnimated(true);
      setScoreAnimProgress(1);
      return;
    }
    setRingAnimated(false);
    setScoreAnimProgress(0);

    let rafId = 0;
    const durationMs = 450;
    let startTs: number | null = null;

    const tick = (now: number) => {
      if (startTs === null) {
        startTs = now;
        setRingAnimated(true);
      }
      const elapsed = now - startTs;
      const linear = Math.min(1, elapsed / durationMs);
      // Cubic ease-out for crisp studio count-up
      const eased = 1 - Math.pow(1 - linear, 3);
      setScoreAnimProgress(eased);
      if (linear < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [session.id, rawOverallScore]);

  const animatedScoreLabel = formatScoreProgress(rawOverallScore, scoreAnimProgress);
  const paceBenchmark = getCefrPaceBenchmark(session.language, session.targetBand);
  const paceClass = classifyPaceAgainstBenchmark(session.speedMetric, paceBenchmark);
  const isTextFallback = session.evaluationMode === 'text_fallback';
  const fillerDisplay = isTextFallback ? '—' : session.fillerCount;
  const calibrationDivergenceVi = evaluation?.decisionCalibration?.calibrationDivergenceVi;

  const hasActiveKey = apiKeys.some((k) => k.id === activeKeyId || k.isActive);
  const canReplayNow = isSecureContext && hasActiveKey && session.mode !== 'interpret';

  const impact = useMemo(() => {
    const goalMinutes = settings.dailySpeakingGoalMinutes ?? DEFAULT_DAILY_SPEAKING_GOAL_MINUTES;
    const hasCurrentSession = sessions.some((s) => s.id === session.id);
    const sessionsWithCurrent = hasCurrentSession ? sessions : [...sessions, session];
    const dailySummary = computeSpeakingDailySummary(sessionsWithCurrent, goalMinutes);
    const streakSummary = computeSpeakingStreakSummary(sessionsWithCurrent, goalMinutes);
    const sessionDeltaMin = Math.round((session.activeSpeakingSec / 60) * 10) / 10;

    const prior5 = sessions
      .filter(
        (s) =>
          s.deletedAt == null &&
          s.id !== session.id &&
          s.language === session.language &&
          s.createdAt <= session.createdAt,
      )
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 5);

    const priorSpeeds = prior5.filter(
      (s) => typeof s.speedMetric === 'number' && s.speedUnit === session.speedUnit,
    );
    let speedDelta: number | null = null;
    if (typeof session.speedMetric === 'number' && priorSpeeds.length > 0) {
      const avgSpeed =
        priorSpeeds.reduce((sum, item) => sum + (item.speedMetric ?? 0), 0) / priorSpeeds.length;
      speedDelta = Math.round(session.speedMetric - avgSpeed);
    }

    const priorFillers = prior5.filter((s) => s.evaluationMode !== 'text_fallback');
    const currentFiller = evaluation?.contextualFillerCount ?? session.fillerCount;
    let fillerDelta: number | null = null;
    if (!isTextFallback && priorFillers.length > 0) {
      const avgFiller =
        priorFillers.reduce(
          (sum, item) => sum + (item.evaluation?.contextualFillerCount ?? item.fillerCount ?? 0),
          0,
        ) / priorFillers.length;
      fillerDelta = Math.round((currentFiller - avgFiller) * 10) / 10;
    }

    const resolvedIds = new Set<string>(evaluation?.resolvedMistakeIds ?? []);
    for (const s of session.pronunciationMetrics?.sentences ?? []) {
      for (const id of s.avoidedMistakeIds ?? []) {
        resolvedIds.add(id);
      }
    }

    return {
      sessionDeltaMin,
      todayMinutes: dailySummary.todayMinutes,
      goalMinutes: dailySummary.goalMinutes,
      streakDays: streakSummary.streakDays,
      resolvedCount: resolvedIds.size,
      speedDelta,
      fillerDelta,
    };
  }, [evaluation, isTextFallback, session, sessions, settings.dailySpeakingGoalMinutes]);

  const handleOpenLibrary = (tab: LibraryTabId) => {
    resetToIdle();
    setActiveLibraryTab(tab);
    setActiveScreen('library');
  };

  const handleReplayWithNewTwist = () => {
    if (!canReplayNow) {
      return;
    }
    let catalogSit: CatalogSituation | undefined;
    if (session.situationId) {
      catalogSit =
        (catalogsByLanguage[session.language] ?? []).find((s) => s.id === session.situationId) ??
        selectAiCatalogSituations(customScenarios, session.language).find(
          (s) => s.id === session.situationId,
        );
    }
    if (catalogSit) {
      const candidates = [0, 1, 2].filter(
        (idx) => catalogSit!.twists[idx] && catalogSit!.twists[idx] !== session.twistApplied,
      );
      const nextTwistIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
      const compiled = compileCatalogSituationToScenario(catalogSit, {
        twistIndex: nextTwistIdx,
        personaMood: settings.personaMood,
      });
      void startSession({
        language: session.language,
        track: session.track,
        targetBand: session.targetBand,
        mode: session.mode,
        scenario: compiled,
        situationId: catalogSit.id,
        twistApplied: compiled.catalogMeta?.twists[nextTwistIdx],
      });
      setActiveScreen('stage');
      return;
    }

    const appState = useAppStore.getState();
    const matchedExam = session.examType ? appState.examPacksById?.[session.scenarioId] : undefined;
    const matchedScenario = !session.examType
      ? (Object.values(appState.scenariosByKey ?? {})
          .flat()
          .find((item) => item.id === session.scenarioId) ??
        (appState.customScenarios ?? []).find(
          (item) => item.id === session.scenarioId || item.pack.id === session.scenarioId,
        )?.pack)
      : undefined;

    if (matchedExam || matchedScenario) {
      void startSession({
        language: session.language,
        track: session.track,
        targetBand: session.targetBand,
        mode: session.mode,
        ...(matchedExam ? { examPack: matchedExam } : {}),
        ...(matchedScenario ? { scenario: matchedScenario } : {}),
      });
      setActiveScreen('stage');
      return;
    }

    void (async () => {
      try {
        void appState.adapters?.audio.initOnUserGesture().catch(() => undefined);
        if (typeof appState.selectSetupAxis === 'function' && session.mode !== 'placement') {
          await appState.selectSetupAxis({
            language: session.language,
            track: session.track,
            band: session.targetBand,
            mode: session.mode,
            ...(session.examType
              ? { examId: session.scenarioId }
              : { scenarioId: session.scenarioId }),
          });
        }
      } finally {
        void startSession({
          language: session.language,
          track: session.track,
          targetBand: session.targetBand,
          mode: session.mode,
        });
        setActiveScreen('stage');
      }
    })();
  };

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-[var(--border-subtle)] bg-[linear-gradient(145deg,var(--tint-brand-bg)_0%,var(--bg-surface)_42%,var(--bg-surface)_100%)] p-4 [box-shadow:var(--shadow-card)] sm:p-5">
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
              {session.language}
            </span>
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {formatTrackLabel(session.track)} · {formatTrainingModeLabel(session.mode)}
            </span>
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">
            {isRubyAst ? (
              <RubyText text={session.topicTitle} lang={session.language} />
            ) : (
              session.topicTitle
            )}
          </h2>
          <div className="grid w-full grid-cols-1 gap-2 pt-1 xl:grid-cols-2">
            {canBatchRetry && (
              <button
                type="button"
                onClick={onBatchRetry}
                className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Luyện nói lại tất cả câu cần sửa</span>
              </button>
            )}

            {session.mode !== 'interpret' && (
              <button
                type="button"
                data-testid="debrief-replay-new-twist-btn"
                disabled={!canReplayNow}
                onClick={handleReplayWithNewTwist}
                className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-recessed)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Shuffle className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
                <span>Nói lại ngay (+ Biến cố mới)</span>
              </button>
            )}
          </div>
        </div>

        {session.mode !== 'interpret' && (
          <div className="flex w-full items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 sm:w-auto sm:justify-start">
            <svg aria-hidden="true" viewBox="0 0 84 84" className="h-20 w-20 shrink-0 -rotate-90">
              <circle
                cx="42"
                cy="42"
                r={40}
                fill="none"
                stroke="var(--border-control)"
                strokeOpacity={0.55}
                strokeWidth="2"
                strokeDasharray="2 6"
              />
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke="var(--bg-recessed)"
                strokeWidth="7"
              />
              <circle
                cx="42"
                cy="42"
                r={radius}
                fill="none"
                stroke={isAudioTrusted ? 'var(--state-success)' : 'var(--text-secondary)'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={ringAnimated ? strokeDashoffset : circumference}
                className="transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none"
              />
            </svg>

            <div
              data-testid="debrief-hero-score"
              data-trust={trustLevel}
              className="flex max-w-xs flex-col items-end gap-1 text-end"
            >
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {isAudioTrusted
                  ? t('components.debriefScoreCard.overallBand')
                  : trustLevel === 'unscored'
                    ? t('debriefTrust.unscoredTitle')
                    : t('debriefTrust.estimatedTitle')}
              </span>
              <div className="flex items-baseline gap-1.5">
                {isAudioTrusted ? (
                  <Award className="h-5 w-5 text-[var(--state-success)]" aria-hidden="true" />
                ) : (
                  trustLevel === 'estimated' && (
                    <span className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      {t('debriefTrust.estimatedBadge')}
                    </span>
                  )
                )}
                <span
                  className={`tabular-nums text-2xl font-bold ${
                    isAudioTrusted ? 'text-[var(--state-success)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {animatedScoreLabel}
                </span>
              </div>
              {!isAudioTrusted && (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {trustLevel === 'estimated'
                    ? t('debriefTrust.estimatedDesc')
                    : trustLevel === 'unscored'
                      ? t('debriefTrust.unscoredDesc')
                      : t('debriefTrust.placeholderDesc')}
                </span>
              )}
              {!hasNoRealScore &&
                session.examType === 'toeic_speaking' &&
                typeof evaluation?.scaledNumericScore === 'number' && (
                  <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                    {t('components.debriefScoreCard.toeicScoreLabel', {
                      score: evaluation.scaledNumericScore,
                    })}
                  </span>
                )}
              {!hasNoRealScore &&
                session.examType === 'ielts_speaking' &&
                evaluation?.overallBand && (
                  <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                    {t('components.debriefScoreCard.ieltsScoreLabel', {
                      score: evaluation.overallBand,
                    })}
                  </span>
                )}
              {!hasNoRealScore &&
                isHskkExam &&
                typeof evaluation?.scaledNumericScore === 'number' && (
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
              {!hasNoRealScore &&
                session.examType === 'topik_speaking' &&
                typeof evaluation?.scaledNumericScore === 'number' && (
                  <>
                    <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.debriefScoreCard.topikScoreLabel', {
                        score: evaluation.scaledNumericScore,
                      })}
                    </span>
                    {evaluation.honorificPenaltyApplied && (
                      <span className="rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                        {t('components.debriefScoreCard.topikPenaltyNotice')}
                      </span>
                    )}
                  </>
                )}
              {!hasNoRealScore &&
                session.examType === 'bjt' &&
                typeof evaluation?.scaledNumericScore === 'number' && (
                  <span className="tabular-nums text-xs font-semibold text-[var(--state-ai-speaking)]">
                    {t('components.debriefScoreCard.bjtScoreLabel', {
                      score: evaluation.scaledNumericScore,
                    })}
                  </span>
                )}
              {evaluation?.partialSampleWarning === true && (
                <span className="rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]">
                  {t('components.debriefScoreCard.partialSampleBadge')}
                </span>
              )}
              {!hasNoRealScore && evaluation?.cefrEquivalent && (
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  {t('components.debriefScoreCard.cefrLabel', { level: evaluation.cefrEquivalent })}
                </span>
              )}
              {calibrationDivergenceVi && (
                <span
                  data-testid="debrief-calibration-divergence"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--state-waiting)]"
                >
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{calibrationDivergenceVi}</span>
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-success-bg)] text-[var(--state-success)]">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </div>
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

        <div className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]">
            <Gauge className="h-4 w-4" aria-hidden="true" />
          </div>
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
            <span
              data-testid="debrief-pace-benchmark"
              className={`mt-0.5 inline-flex w-fit rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                paceClass === 'optimal'
                  ? 'bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : paceClass === 'slow'
                    ? 'bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]'
                    : paceClass === 'fast'
                      ? 'bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]'
                      : 'text-[var(--text-secondary)]'
              }`}
            >
              {paceClass === 'optimal'
                ? `Đạt chuẩn ${paceBenchmark.cefr} (${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal})`
                : paceClass === 'slow'
                  ? `Hơi chậm · Chuẩn ${paceBenchmark.cefr}: ${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal}`
                  : paceClass === 'fast'
                    ? `Nhanh · Chuẩn ${paceBenchmark.cefr}: ${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal}`
                    : `Chuẩn ${paceBenchmark.cefr}: ${paceBenchmark.minOptimal}–${paceBenchmark.maxOptimal} ${paceBenchmark.unit.toUpperCase()}`}
            </span>
          </div>
        </div>

        <div className="lingo-card-hover flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-wait-bg)] text-[var(--state-waiting)]">
            <Flame className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-[var(--text-secondary)]">
              {t('components.debriefScoreCard.fillerLabel')}
            </span>
            <span
              data-testid="debrief-filler-count"
              className="tabular-nums text-base font-bold text-[var(--text-primary)]"
            >
              {fillerDisplay}
            </span>
          </div>
        </div>
      </div>

      <div
        data-testid="debrief-impact-banner"
        className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] px-3.5 py-2.5 text-xs lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold tabular-nums text-[var(--text-primary)]">
            <Clock className="h-3 w-3 text-[var(--accent-text)]" aria-hidden="true" />
            <span>
              +{impact.sessionDeltaMin} phút → {impact.todayMinutes}/{impact.goalMinutes} phút
            </span>
          </span>

          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--tint-wait-bg)] px-2.5 py-1 font-semibold tabular-nums text-[var(--state-waiting)]">
            <Flame className="h-3 w-3" aria-hidden="true" />
            <span>Streak {impact.streakDays} ngày</span>
          </span>

          {impact.resolvedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-chip)] bg-[var(--tint-success-bg)] px-2.5 py-1 font-semibold tabular-nums text-[var(--state-success)]">
              <span>Đã xử lý {impact.resolvedCount} lỗi</span>
            </span>
          )}

          {impact.speedDelta !== null && (
            <span
              className={`rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium tabular-nums ${
                impact.speedDelta >= 0
                  ? 'text-[var(--state-success)]'
                  : 'text-[var(--state-waiting)]'
              }`}
            >
              Tốc độ {impact.speedDelta >= 0 ? `+${impact.speedDelta}` : impact.speedDelta}{' '}
              {session.speedUnit.toUpperCase()} vs 5 buổi trước
            </span>
          )}

          {impact.fillerDelta !== null && (
            <span
              className={`rounded-lg border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium tabular-nums ${
                impact.fillerDelta <= 0
                  ? 'text-[var(--state-success)]'
                  : 'text-[var(--state-waiting)]'
              }`}
            >
              Từ đệm {impact.fillerDelta > 0 ? `+${impact.fillerDelta}` : impact.fillerDelta} vs 5
              buổi trước
            </span>
          )}
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            data-testid="debrief-open-phrasebook-pill"
            onClick={() => handleOpenLibrary('phrasebook')}
            className="lingo-press lingo-focusable min-h-9 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--accent-text)] hover:bg-[var(--bg-elevated)]"
          >
            <Bookmark className="h-3 w-3" aria-hidden="true" />
            <span>Sổ cụm từ →</span>
          </button>
          <button
            type="button"
            data-testid="debrief-open-progress-pill"
            onClick={() => handleOpenLibrary('progress')}
            className="lingo-press lingo-focusable min-h-9 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--accent-text)] hover:bg-[var(--bg-elevated)]"
          >
            <TrendingUp className="h-3 w-3" aria-hidden="true" />
            <span>Tiến độ &amp; Radar →</span>
          </button>
        </div>
      </div>
    </section>
  );
}
