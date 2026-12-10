import '../../../locales/lazy/components';
import { Bookmark, Clock, Flame, Gauge, Sparkles, TrendingUp } from 'lucide-react';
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
import { useSessionStore } from '../../../state/sessionStore';
import { formatClock } from '../../utils/formatClock';
import { selectScoreWarnings, ScoreExplanation } from './ScoreExplanation';
import type { DebriefViewModel } from './useDebriefViewModel';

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
