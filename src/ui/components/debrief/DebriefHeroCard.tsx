import {
  AlertCircle,
  Award,
  Bookmark,
  Clock,
  Flame,
  Gauge,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useMemo } from 'react';
import { pickDebriefCelebration } from '../../../core/scoring/progressSeries';
import {
  computeSpeakingStreakSummary,
  describeStreakContext,
  toLocalDateKey,
} from '../../../core/scoring/SpeakingStreakCalculator';
import '../../../locales/lazy/progress';
import {
  classifyPaceAgainstBenchmark,
  getCefrPaceBenchmark,
} from '../../../core/scoring/WpmSpmCpmCalculator';
import type { LibraryTabId, SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { formatExamTypeLabel } from '../../../state/sessionHelpers';
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';
import { formatTrackLabel, formatTrainingModeLabel } from '../../utils/languageHelpers';
import { RubyText } from '../RubyText';
import { selectScoreWarnings, ScoreExplanation } from './ScoreExplanation';
import type { DebriefConfidenceLevel, DebriefViewModel } from './useDebriefViewModel';

export interface DebriefHeroCardProps {
  session: SessionRecord;
  viewModel: DebriefViewModel;
  isRubyAst: boolean;
  speedDisplay: string;
  /** `true` while an audio re-grade runs: the old numbers stay visible but marked as updating. */
  isUpdating?: boolean;
  /**
   * Phone layout: the hero keeps only identity, score and trust. "Cách tính", speaking metrics and
   * the daily impact are then rendered by the parent as `DebriefHeroDetails` below the next action.
   */
  compact?: boolean;
}

const RING_RADIUS = 34;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const CONFIDENCE_KEY = {
  high: 'uxDebrief.hero.levelHigh',
  medium: 'uxDebrief.hero.levelMedium',
  low: 'uxDebrief.hero.levelLow',
  none: 'uxDebrief.hero.levelNone',
} as const satisfies Record<DebriefConfidenceLevel, string>;

function formatGap(gap: number): string {
  return String(Math.round(gap * 10) / 10);
}

/**
 * Debrief hero v2 (`UX-DBF-10`, `UX-DBF-43`): answers "how well did I speak" first — score with its
 * trust level, target gap, one summary sentence — and demotes KPIs and streak to compact rows.
 * No session-starting CTA lives here; the Next Best Action card owns the single primary button.
 */
export function DebriefHeroCard({
  session,
  viewModel,
  isRubyAst,
  speedDisplay,
  isUpdating = false,
  compact = false,
}: DebriefHeroCardProps) {
  const evaluation = session.evaluation;
  const { trustLevel, trustedBand, showRing, ringPct, confidence, target, summaryLine } = viewModel;
  const isHskkExam =
    session.examType === 'hskk_basic' ||
    session.examType === 'hskk_inter' ||
    session.examType === 'hskk_adv';
  const isAudioTrusted = trustLevel === 'audio';
  const hasNoRealScore = trustedBand === null;
  const warnings = selectScoreWarnings(session);

  const confidenceText =
    confidence.pct !== null
      ? t('uxDebrief.hero.confidenceWithPct', {
          level: t(CONFIDENCE_KEY[confidence.level]),
          pct: confidence.pct,
        })
      : t('uxDebrief.hero.confidenceLabel', { level: t(CONFIDENCE_KEY[confidence.level]) });
  const targetText =
    target.gap === null
      ? t('uxDebrief.hero.target', { band: target.label })
      : target.gap > 0
        ? t('uxDebrief.hero.targetGap', { band: target.label, gap: formatGap(target.gap) })
        : t('uxDebrief.hero.targetReached', { band: target.label });

  return (
    <section
      data-testid="debrief-hero"
      aria-busy={isUpdating || undefined}
      className="relative flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)] max-sm:gap-2 max-sm:p-3 sm:p-5"
    >
      {isUpdating && (
        <p
          role="status"
          className="rounded-lg bg-[var(--tint-ai-bg)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)]"
        >
          {t('uxDebrief.hero.updating')}
        </p>
      )}

      <div
        className={`flex flex-col gap-4 max-sm:gap-2 ${isUpdating ? 'pointer-events-none opacity-60' : ''}`}
      >
        <div className="flex min-w-0 flex-col gap-1.5 max-sm:flex-row max-sm:items-center max-sm:gap-2">
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--tint-brand-bg)] px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
              {session.language}
            </span>
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)] max-sm:sr-only">
              {formatTrackLabel(session.track)} · {formatTrainingModeLabel(session.mode)}
            </span>
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] max-sm:min-w-0 max-sm:truncate max-sm:text-base">
            {isRubyAst ? (
              <RubyText text={session.topicTitle} lang={session.language} />
            ) : (
              session.topicTitle
            )}
          </h2>
        </div>

        {session.mode !== 'interpret' && (
          <div className="flex flex-col gap-3 max-sm:gap-2">
            <div
              className={`flex flex-col gap-3 ${
                isAudioTrusted
                  ? 'max-sm:flex-row max-sm:items-center max-sm:gap-3'
                  : 'max-sm:gap-1.5'
              }`}
            >
              <div className="flex min-w-0 shrink-0 items-center gap-4">
                {showRing && ringPct !== null && (
                  <svg
                    data-testid="debrief-score-ring"
                    aria-hidden="true"
                    viewBox="0 0 84 84"
                    className="h-16 w-16 shrink-0 -rotate-90 max-sm:hidden sm:h-20 sm:w-20"
                  >
                    <circle
                      cx="42"
                      cy="42"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="var(--bg-recessed)"
                      strokeWidth="7"
                    />
                    <circle
                      cx="42"
                      cy="42"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="var(--accent-text)"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={RING_CIRCUMFERENCE * (1 - ringPct / 100)}
                    />
                  </svg>
                )}

                <div
                  data-testid="debrief-hero-score"
                  data-trust={trustLevel}
                  className={`flex min-w-0 flex-col gap-1 ${isAudioTrusted ? 'max-sm:max-w-[6.5rem]' : ''}`}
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
                      <Award className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
                    ) : (
                      trustLevel === 'estimated' && (
                        <span className="rounded-md border border-[var(--border-chip)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                          {t('debriefTrust.estimatedBadge')}
                        </span>
                      )
                    )}
                    <span className="tabular-nums text-3xl font-bold text-[var(--text-primary)]">
                      {trustedBand ?? '—'}
                    </span>
                  </div>
                  {!isAudioTrusted && (
                    <span className="text-xs text-[var(--text-secondary)]">
                      {trustLevel === 'estimated'
                        ? t('debriefTrust.estimatedDesc')
                        : trustLevel === 'unscored'
                          ? t('debriefTrust.unscoredDesc')
                          : t('debriefTrust.placeholderDesc')}
                    </span>
                  )}
                </div>
              </div>

              {!hasNoRealScore && (
                <div
                  className={`flex min-w-0 flex-col gap-1 text-xs ${
                    isAudioTrusted
                      ? ''
                      : 'max-sm:flex-row max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-0.5'
                  }`}
                >
                  <span className="font-medium text-[var(--text-secondary)]">{targetText}</span>
                  <span data-testid="debrief-confidence" className="text-[var(--text-secondary)]">
                    {confidenceText}
                  </span>
                  {session.examType === 'toeic_speaking' &&
                    typeof evaluation?.scaledNumericScore === 'number' && (
                      <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.debriefScoreCard.toeicScoreLabel', {
                          score: evaluation.scaledNumericScore,
                        })}
                      </span>
                    )}
                  {session.examType === 'ielts_speaking' && evaluation?.overallBand && (
                    <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                      {t('components.debriefScoreCard.ieltsScoreLabel', {
                        score: evaluation.overallBand,
                      })}
                    </span>
                  )}
                  {isHskkExam && typeof evaluation?.scaledNumericScore === 'number' && (
                    <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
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
                      <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.debriefScoreCard.topikScoreLabel', {
                          score: evaluation.scaledNumericScore,
                        })}
                      </span>
                    )}
                  {session.examType === 'bjt' &&
                    typeof evaluation?.scaledNumericScore === 'number' && (
                      <span className="tabular-nums font-semibold text-[var(--state-ai-speaking)]">
                        {t('components.debriefScoreCard.bjtScoreLabel', {
                          score: evaluation.scaledNumericScore,
                        })}
                      </span>
                    )}
                  {evaluation?.cefrEquivalent && (
                    <span className="font-medium text-[var(--text-secondary)]">
                      {t('components.debriefScoreCard.cefrLabel', {
                        level: evaluation.cefrEquivalent,
                      })}
                    </span>
                  )}
                </div>
              )}
            </div>

            {warnings.primary && (
              <span
                data-testid="debrief-warning-chip"
                className="inline-flex w-fit max-w-full items-center gap-1 rounded-md border border-[var(--state-waiting)] bg-[var(--tint-wait-bg)] px-2 py-0.5 text-xs font-medium text-[var(--state-waiting)]"
              >
                {warnings.primary.kind === 'divergence' && (
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span
                  data-testid={
                    warnings.primary.kind === 'divergence'
                      ? 'debrief-calibration-divergence'
                      : undefined
                  }
                >
                  {warnings.primary.text}
                </span>
              </span>
            )}

            {summaryLine && !compact && (
              <p
                data-testid="debrief-summary-line"
                className="text-sm text-[var(--text-primary)] max-sm:line-clamp-2"
                lang={isRubyAst ? session.language : undefined}
              >
                {summaryLine}
              </p>
            )}
          </div>
        )}

        {!compact && (
          <DebriefHeroDetails
            session={session}
            viewModel={viewModel}
            speedDisplay={speedDisplay}
            isUpdating={isUpdating}
          />
        )}
      </div>
    </section>
  );
}

export interface DebriefHeroDetailsProps {
  session: SessionRecord;
  viewModel: DebriefViewModel;
  speedDisplay: string;
  isUpdating?: boolean;
  /**
   * `true` renders its own card (phone layout, below the next action) and also carries the one-line
   * summary that the compact hero leaves out; `false` embeds the blocks in the hero card (desktop).
   */
  standalone?: boolean;
  isRubyAst?: boolean;
}

/**
 * "Cách tính", speaking metrics and today's impact (`UX-DBF-05`, `UX-DBF-43`): the detail that
 * explains the score but is not needed to read it. On a phone it sits below the Next Best Action so
 * score, main mistake and CTA fit in the first screen.
 */
export function DebriefHeroDetails({
  session,
  viewModel,
  speedDisplay,
  isUpdating = false,
  standalone = false,
  isRubyAst = false,
}: DebriefHeroDetailsProps) {
  const setActiveLibraryTab = useAppStore((s) => s.setActiveLibraryTab);
  const setActiveScreen = useAppStore((s) => s.setActiveScreen);
  const resetToIdle = useSessionStore((s) => s.resetToIdle);

  const { trustLevel, today, mistakeProgress, deltas } = viewModel;
  const sessions = useAppStore((s) => s.sessions);
  const celebrationsEnabled = useAppStore((s) => s.settings.celebrationsEnabled);
  const streakContext = useMemo(() => {
    const withCurrent = sessions.some((item) => item.id === session.id)
      ? sessions
      : [...sessions, session];
    return describeStreakContext(computeSpeakingStreakSummary(withCurrent, today.goalMinutes));
  }, [sessions, session, today.goalMinutes]);
  const celebration = useMemo(
    () =>
      celebrationsEnabled === false || isUpdating
        ? null
        : pickDebriefCelebration({
            session,
            sessions,
            masteredMistakes: mistakeProgress.mastered,
            // Daily-goal wording is only true for a session that ended today.
            todayMinutes:
              toLocalDateKey(session.endedAt ?? session.createdAt) === toLocalDateKey(Date.now())
                ? today.todayMinutes
                : 0,
            sessionMinutes: today.sessionDeltaMin,
            goalMinutes: today.goalMinutes,
          }),
    [celebrationsEnabled, isUpdating, session, sessions, mistakeProgress.mastered, today],
  );
  const warnings = selectScoreWarnings(session);
  const paceBenchmark = getCefrPaceBenchmark(session.language, session.targetBand);
  const paceClass = classifyPaceAgainstBenchmark(session.speedMetric, paceBenchmark);
  const isTextFallback = session.evaluationMode === 'text_fallback';
  const fillerDisplay = isTextFallback ? '—' : session.fillerCount;

  const paceVars = {
    cefr: paceBenchmark.cefr,
    min: paceBenchmark.minOptimal,
    max: paceBenchmark.maxOptimal,
  };
  const paceLabel =
    paceClass === 'optimal'
      ? t('uxDebrief.hero.paceOptimal', paceVars)
      : paceClass === 'slow'
        ? t('uxDebrief.hero.paceSlow', paceVars)
        : paceClass === 'fast'
          ? t('uxDebrief.hero.paceFast', paceVars)
          : t('uxDebrief.hero.paceRange', { ...paceVars, unit: paceBenchmark.unit.toUpperCase() });

  const handleOpenLibrary = (tab: LibraryTabId) => {
    // `pointer-events-none` stops the mouse only; Tab + Enter would still drop the re-graded result.
    if (isUpdating) {
      return;
    }
    resetToIdle();
    setActiveLibraryTab(tab);
    setActiveScreen('library');
  };

  const summaryLine = standalone ? viewModel.summaryLine : null;
  const blocks = (
    <>
      {summaryLine && session.mode !== 'interpret' && (
        <p
          data-testid="debrief-summary-line"
          className="text-sm text-[var(--text-primary)]"
          lang={isRubyAst ? session.language : undefined}
        >
          {summaryLine}
        </p>
      )}
      {session.mode !== 'interpret' && (
        <ScoreExplanation
          session={session}
          trustLevel={trustLevel}
          demotedWarnings={warnings.demoted}
        />
      )}

      <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          {t('uxDebrief.hero.statsTitle')}
        </h3>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {t('components.debriefScoreCard.activeSpeakingLabel')}
            </dt>
            <dd
              data-testid="debrief-active-speaking"
              className="tabular-nums font-bold text-[var(--text-primary)]"
            >
              {formatClock(session.activeSpeakingSec)}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
              <Gauge className="h-3 w-3" aria-hidden="true" />
              {t('components.debriefScoreCard.speedLabel')}
            </dt>
            <dd
              data-testid="debrief-speed-metric"
              className="tabular-nums font-bold text-[var(--text-primary)]"
            >
              {speedDisplay}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
              <Flame className="h-3 w-3" aria-hidden="true" />
              {t('components.debriefScoreCard.fillerLabel')}
            </dt>
            <dd
              data-testid="debrief-filler-count"
              className="tabular-nums font-bold text-[var(--text-primary)]"
            >
              {fillerDisplay}
            </dd>
          </div>
        </dl>
        <p data-testid="debrief-pace-benchmark" className="text-xs text-[var(--text-secondary)]">
          {paceLabel}
        </p>
        {isTextFallback && (
          <p className="text-xs text-[var(--text-secondary)]">
            {t('uxDebrief.hero.fillerUnavailable')}
          </p>
        )}
      </div>

      <div
        data-testid="debrief-impact-banner"
        className="flex flex-col gap-2 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] px-3 py-2.5 text-xs"
      >
        <h3 className="sr-only">{t('uxDebrief.hero.todayTitle')}</h3>
        {celebration && (
          <p
            role="status"
            data-testid="debrief-celebration"
            data-kind={celebration.kind}
            className="lingo-panel-in inline-flex items-center gap-1.5 font-semibold text-[var(--state-success)]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {celebration.kind === 'personalBest'
              ? t('uxProgress.celebrate.personalBest', {
                  value: celebration.value,
                  unit: celebration.unit,
                })
              : celebration.kind === 'mistakeMastered'
                ? t('uxProgress.celebrate.mistakeMastered', { count: celebration.count })
                : t('uxProgress.celebrate.goalMet', { minutes: celebration.goalMinutes })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums text-[var(--text-primary)]">
          <span className="inline-flex items-center gap-1 font-semibold">
            <Clock className="h-3 w-3 text-[var(--accent-text)]" aria-hidden="true" />
            {t('uxDebrief.hero.todayMinutes', {
              sessionMinutes: today.sessionDeltaMin,
              minutes: today.todayMinutes,
              goal: today.goalMinutes,
            })}
          </span>
          {streakContext.kind !== 'hidden' && (
            <span
              data-testid="debrief-streak-chip"
              className="inline-flex items-center gap-1 font-semibold"
            >
              <Flame className="h-3 w-3 text-[var(--state-waiting)]" aria-hidden="true" />
              {streakContext.kind === 'counted'
                ? t('uxProgress.streak.counted', { day: streakContext.day })
                : t('uxProgress.streak.needMore', { seconds: streakContext.secondsLeft })}
            </span>
          )}
          {mistakeProgress.progressed > 0 && (
            <span className="font-semibold">
              {mistakeProgress.single
                ? t('uxDebrief.hero.mistakeStepSingle', {
                    resolved: mistakeProgress.single.resolved,
                  })
                : t('uxDebrief.hero.mistakeStep', { count: mistakeProgress.progressed })}
            </span>
          )}
          {mistakeProgress.mastered > 0 && (
            <span className="font-semibold text-[var(--state-success)]">
              {t('uxDebrief.hero.mistakeMastered', { count: mistakeProgress.mastered })}
            </span>
          )}
        </div>
        {(deltas.speed !== null || deltas.filler !== null) && (
          <div className="flex flex-col gap-0.5 tabular-nums text-[var(--text-secondary)]">
            {deltas.speed !== null && (
              <span>
                {t('uxDebrief.hero.speedDelta', {
                  delta: deltas.speed >= 0 ? `+${deltas.speed}` : deltas.speed,
                  unit: session.speedUnit.toUpperCase(),
                })}
              </span>
            )}
            {deltas.filler !== null && (
              <span>
                {t('uxDebrief.hero.fillerDelta', {
                  delta: deltas.filler > 0 ? `+${deltas.filler}` : deltas.filler,
                })}
              </span>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4">
          <button
            type="button"
            data-testid="debrief-open-phrasebook-pill"
            aria-disabled={isUpdating || undefined}
            onClick={() => handleOpenLibrary('phrasebook')}
            className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-1 rounded-lg px-1 font-medium text-[var(--accent-text)] hover:underline"
          >
            <Bookmark className="h-3 w-3" aria-hidden="true" />
            <span>{t('uxDebrief.hero.phrasebookLink')}</span>
          </button>
          <button
            type="button"
            data-testid="debrief-open-progress-pill"
            aria-disabled={isUpdating || undefined}
            onClick={() => handleOpenLibrary('progress')}
            className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-1 rounded-lg px-1 font-medium text-[var(--accent-text)] hover:underline"
          >
            <TrendingUp className="h-3 w-3" aria-hidden="true" />
            <span>{t('uxDebrief.hero.progressLink')}</span>
          </button>
        </div>
      </div>
    </>
  );

  if (!standalone) {
    return blocks;
  }
  return (
    <section
      data-testid="debrief-hero-details"
      aria-busy={isUpdating || undefined}
      className={`flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 [box-shadow:var(--shadow-card)] ${
        isUpdating ? 'pointer-events-none opacity-60' : ''
      }`}
    >
      {blocks}
    </section>
  );
}
