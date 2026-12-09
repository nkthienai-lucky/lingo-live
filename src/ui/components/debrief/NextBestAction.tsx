import { ArrowRight, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  NextBestAction as NextBestActionItem,
  NextBestActionPlan,
} from '../../../core/scoring/NextBestActionPlanner';
import type { SessionRecord } from '../../../core/storage/types';
import { t } from '../../../locales';
import {
  launchBatchRetryDrill,
  launchPlanItem,
  replayWithNewTwist,
  type DebriefLaunchResult,
} from '../../../state/debriefActions';
import { Button } from '../ui/Button';

/** Backoff before re-grading after a rate limit (`UX-XC-31`); a re-grade right away hits 429 again. */
export const REGRADE_BACKOFF_SECONDS = 60;

function useCooldown(seconds: number, resetKey: string, enabled: boolean): number {
  const [remaining, setRemaining] = useState(enabled ? seconds : 0);
  useEffect(() => {
    if (!enabled) {
      setRemaining(0);
      return;
    }
    // Wall-clock deadline (not a decrementing counter) so throttled background tabs and clock
    // jumps still end the wait on time.
    const deadline = Date.now() + seconds * 1000;
    setRemaining(seconds);
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [enabled, resetKey, seconds]);
  return remaining;
}

interface ActionCopy {
  title: string;
  desc: string | null;
  cta: string | null;
}

function describeAction(action: NextBestActionItem, goalReached: boolean): ActionCopy {
  switch (action.kind) {
    case 'regrade_audio':
      return {
        title: t('uxDebrief.nba.regrade.title'),
        desc: t('uxDebrief.nba.regrade.desc'),
        cta: t('uxDebrief.nba.regrade.cta'),
      };
    case 'check_mic':
      return {
        title: t('uxDebrief.nba.checkMic.title'),
        desc: t('uxDebrief.nba.checkMic.desc'),
        cta: t('uxDebrief.nba.checkMic.cta'),
      };
    case 'retry_drill':
      return {
        title: t('uxDebrief.nba.retryDrill.title', { count: action.count ?? 0 }),
        desc: t('uxDebrief.nba.retryDrill.desc'),
        cta: t('uxDebrief.nba.retryDrill.cta'),
      };
    case 'review_due':
      return {
        title: t('uxDebrief.nba.reviewDue.title', { count: action.count ?? 0 }),
        desc: t('uxDebrief.nba.reviewDue.desc'),
        cta: t('uxDebrief.nba.reviewDue.cta'),
      };
    case 'replay_twist':
      return {
        title: t('uxDebrief.nba.replay.title'),
        desc:
          !goalReached && action.minutesLeft !== undefined
            ? t('uxDebrief.nba.replay.descGoal', { minutes: action.minutesLeft })
            : t('uxDebrief.nba.replay.desc'),
        cta: t('uxDebrief.nba.replay.cta'),
      };
    case 'practice_weakest':
      return {
        title: t('uxDebrief.nba.weakest.title', {
          axis: action.axis ? t(`uxDebrief.nba.axis.${action.axis}`) : '',
        }),
        desc: t('uxDebrief.nba.weakest.desc'),
        cta: t('uxDebrief.nba.weakest.cta'),
      };
    case 'plan_primary':
      return {
        title: t('uxDebrief.nba.plan.title', { title: action.planItem?.titleVi ?? '' }),
        desc: t('uxDebrief.nba.plan.desc'),
        cta: t('uxDebrief.nba.plan.cta'),
      };
    case 'rest':
      return {
        title: t('uxDebrief.nba.rest.title'),
        desc: t('uxDebrief.nba.rest.desc'),
        cta: null,
      };
  }
}

export interface NextBestActionProps {
  plan: NextBestActionPlan;
  session: SessionRecord;
  /** `LL-EVAL-*` code of the last evaluator failure, used to pick the 429 vs 503 CTA. */
  evalErrorCode: string | null;
  isRegrading: boolean;
  /** `true` while a background evaluation runs: no session may be started meanwhile. */
  isBusy: boolean;
  onRegrade: () => void;
  onOpenKeyVault?: () => void;
  onOpenLibrary?: (tab: 'mistakes') => void;
  /** Phone layout: shorter card, description screen-reader only, alternatives behind a toggle. */
  compact?: boolean;
}

/**
 * Single "what next" card (`UX-DBF-13`, audit 05 §4.3): one primary CTA plus at most two text
 * alternatives. Session-starting CTAs unlock audio synchronously inside the click and refuse while
 * grading runs; a missing API key opens the key vault instead of failing silently.
 */
export function NextBestAction({
  plan,
  session,
  evalErrorCode,
  isRegrading,
  isBusy,
  onRegrade,
  onOpenKeyVault,
  onOpenLibrary,
  compact = false,
}: NextBestActionProps) {
  const { primary, secondary } = plan;
  const rateLimited = primary.kind === 'regrade_audio' && evalErrorCode === 'LL-EVAL-503';
  const cooldown = useCooldown(
    REGRADE_BACKOFF_SECONDS,
    `${session.id}:${evalErrorCode ?? ''}`,
    rateLimited,
  );
  const copy = describeAction(primary, plan.goalReached);
  const [alternativesOpen, setAlternativesOpen] = useState(false);

  const handleResult = (result: DebriefLaunchResult | void) => {
    if (result === 'no_key' || result === 'insecure') {
      onOpenKeyVault?.();
    }
  };

  const runAction = (action: NextBestActionItem): void => {
    switch (action.kind) {
      case 'regrade_audio':
        onRegrade();
        return;
      case 'check_mic':
      case 'replay_twist':
        void replayWithNewTwist(session).then(handleResult);
        return;
      case 'retry_drill':
        if (action.launch) {
          handleResult(
            launchBatchRetryDrill(
              session,
              action.launch.targetSentences,
              action.launch.targetMistakeIds,
            ),
          );
        }
        return;
      case 'review_due':
      case 'practice_weakest':
      case 'plan_primary':
        if (action.planItem) {
          void launchPlanItem(action.planItem).then(handleResult);
        } else if (action.kind === 'review_due') {
          onOpenLibrary?.('mistakes');
        }
        return;
      case 'rest':
        return;
    }
  };

  const primaryLabel = rateLimited
    ? t('uxDebrief.nba.switchKey.cta')
    : isRegrading && primary.kind === 'regrade_audio'
      ? t('uxDebrief.nba.regrade.retrying')
      : copy.cta;
  const primaryTitle = rateLimited ? t('uxDebrief.nba.switchKey.title') : copy.title;
  const primaryDesc = rateLimited ? t('uxDebrief.nba.switchKey.desc') : copy.desc;

  const alternativesList = (
    <ul id="debrief-nba-alternatives" className="flex flex-col">
      {secondary.map((action) => {
        const secondaryCopy = describeAction(action, plan.goalReached);
        return (
          <li key={action.kind}>
            <Button
              variant="ghost"
              data-testid={
                action.kind === 'replay_twist'
                  ? 'debrief-replay-new-twist-btn'
                  : `debrief-nba-secondary-${action.kind}`
              }
              disabled={isBusy}
              onClick={() => runAction(action)}
              className="w-full justify-between text-left sm:w-auto"
            >
              <span>{secondaryCopy.title}</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Button>
          </li>
        );
      })}
    </ul>
  );

  const primaryButton = primaryLabel ? (
    <Button
      variant="primary"
      size="lg"
      data-testid="debrief-nba-primary"
      disabled={isBusy || (isRegrading && primary.kind === 'regrade_audio')}
      loading={isRegrading && primary.kind === 'regrade_audio'}
      onClick={() => {
        if (rateLimited) {
          onOpenKeyVault?.();
          return;
        }
        runAction(primary);
      }}
      className={compact ? 'min-w-0 flex-1 whitespace-nowrap max-sm:px-3' : 'w-full sm:w-auto'}
    >
      {primaryLabel}
    </Button>
  ) : null;

  const estimate =
    primary.estMinutes !== null ? (
      <span className="shrink-0 tabular-nums text-xs text-[var(--text-secondary)]">
        {t('uxDebrief.nba.estimate', { minutes: primary.estMinutes })}
      </span>
    ) : null;

  return (
    <section
      data-testid="debrief-nba"
      aria-labelledby="debrief-nba-title"
      className={`flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] [box-shadow:var(--shadow-card)] ${
        compact ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      {compact ? (
        <h2 id="debrief-nba-title" className="sr-only">
          {t('uxDebrief.nba.title')}
        </h2>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <h2
            id="debrief-nba-title"
            className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
          >
            {t('uxDebrief.nba.title')}
          </h2>
          {estimate}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-base font-semibold text-[var(--text-primary)]">{primaryTitle}</p>
          {compact && estimate}
        </div>
        {primaryDesc && (
          <p className={`text-sm text-[var(--text-secondary)] ${compact ? 'sr-only' : ''}`}>
            {primaryDesc}
          </p>
        )}
        {plan.goalReached && primary.kind !== 'rest' && (
          <p className="text-xs text-[var(--text-secondary)]">{t('uxDebrief.nba.goalReached')}</p>
        )}
      </div>

      {compact
        ? (primaryButton || secondary.length > 0) && (
            <div className="flex items-stretch gap-2">
              {primaryButton}
              {secondary.length > 0 && (
                <button
                  type="button"
                  aria-expanded={alternativesOpen}
                  aria-controls="debrief-nba-alternatives"
                  aria-label={t('uxDebrief.nba.alternativesMoreLabel', { count: secondary.length })}
                  data-testid="debrief-nba-alternatives-toggle"
                  onClick={() => setAlternativesOpen((prev) => !prev)}
                  className="lingo-press lingo-focusable inline-flex min-h-12 shrink-0 items-center gap-1 rounded-xl px-3 text-sm font-medium text-[var(--accent-text)]"
                >
                  <span>{t('uxDebrief.nba.alternativesMore', { count: secondary.length })}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-4 w-4 transition-transform duration-150 motion-reduce:transition-none ${
                      alternativesOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}
            </div>
          )
        : primaryButton}

      {rateLimited && (
        <Button
          variant="secondary"
          data-testid="debrief-retry-later"
          disabled={cooldown > 0 || isRegrading || isBusy}
          onClick={onRegrade}
          className="w-full sm:w-auto"
        >
          {cooldown > 0
            ? t('uxDebrief.nba.switchKey.retryIn', { seconds: cooldown })
            : t('uxDebrief.nba.regrade.cta')}
        </Button>
      )}

      {isBusy && <p className="text-xs text-[var(--text-secondary)]">{t('uxDebrief.nba.busy')}</p>}

      {secondary.length > 0 &&
        (compact ? (
          alternativesOpen && (
            <div className="border-t border-[var(--border-subtle)] pt-1">{alternativesList}</div>
          )
        ) : (
          <div className="flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-2">
            <span className="text-xs text-[var(--text-secondary)]">
              {t('uxDebrief.nba.alternatives')}
            </span>
            {alternativesList}
          </div>
        ))}
    </section>
  );
}
