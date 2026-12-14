import '../../../locales/lazy/drill';
import { Target } from 'lucide-react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatSpeedUnit } from '../../utils/languageHelpers';
import { useTimerAnnouncer } from '../../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from '../mode/PhaseAnnouncer';
import { PhaseBar, type PhaseAction, type PhaseStep } from '../mode/PhaseBar';

/**
 * Lazy-loaded control panel for `4-3-2 Fluency Drill` (`180s -> 120s -> 90s`, `FR-16`, `TC-47`) on
 * the shared `PhaseBar` (`UX-MODE-20/21/27/29`): `ready` before round 1, one primary action per
 * phase, 30/10/0s announcements, `<= 2` inter-round tips.
 */
export default function Drill432Panel() {
  const drill432State = useSessionStore((s) => s.drill432State);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const isMicPaused = useSessionStore((s) => s.isMicPaused);
  const topic = useSessionStore((s) => s.activeScenario?.titleVi);
  const completeDrill432Round = useSessionStore((s) => s.completeDrill432Round);
  const startNextDrill432Round = useSessionStore((s) => s.startNextDrill432Round);
  const startDrillSpeaking = useSessionStore((s) => s.startDrillSpeaking);
  const toggleHandsFreePause = useSessionStore((s) => s.toggleHandsFreePause);
  const languageRegistry = useAppStore((s) => s.languageRegistry);

  const announcement = useTimerAnnouncer({
    phaseKey: `${drill432State?.roundIndex ?? 0}:${drill432State?.phase ?? ''}`,
    phaseLabel: drill432State
      ? drill432State.phase === 'speaking'
        ? t('uxDrill.drill432.announceRound', {
            round: drill432State.roundIndex,
            seconds: drill432State.roundSeconds,
          })
        : drill432State.phase === 'ready'
          ? t('uxDrill.common.announceReady')
          : drill432State.phase === 'ready_next'
            ? t('uxDrill.drill432.announceTips')
            : ''
      : '',
    remainingSec: drill432State?.remainingSec ?? 0,
    enabled: drill432State?.phase === 'speaking' || drill432State?.phase === 'ready_next',
  });

  if (!drill432State) {
    return null;
  }

  const phase = drill432State.phase;
  const priorRoundsWithSpeed = drill432State.rounds.filter(
    (r) =>
      r.roundIndex < drill432State.roundIndex &&
      typeof r.speedMetric === 'number' &&
      Number.isFinite(r.speedMetric),
  );
  const bestPriorRound = priorRoundsWithSpeed.reduce<(typeof priorRoundsWithSpeed)[number] | null>(
    (best, r) => {
      if (!best || (r.speedMetric ?? 0) > (best.speedMetric ?? 0)) {
        return r;
      }
      return best;
    },
    null,
  );
  const targetSpeedToBeat =
    drill432State.roundIndex >= 2 && bestPriorRound?.speedMetric != null
      ? {
          value: bestPriorRound.speedMetric,
          unit: formatSpeedUnit(languageRegistry, activeLanguage, bestPriorRound.speedUnit),
          fromRound: bestPriorRound.roundIndex,
        }
      : null;

  const steps: PhaseStep[] = ([1, 2, 3] as const).map((round) => ({
    id: `round-${round}`,
    label: t('uxDrill.drill432.roundBadge', {
      round,
      seconds:
        round === drill432State.roundIndex
          ? drill432State.roundSeconds
          : [180, 120, 90][round - 1]!,
    }),
    state:
      round < drill432State.roundIndex
        ? 'done'
        : round === drill432State.roundIndex
          ? phase === 'ready_next' || phase === 'inter_round_tip'
            ? 'done'
            : 'active'
          : 'todo',
  }));

  const primaryAction: PhaseAction | undefined =
    phase === 'ready'
      ? {
          label: t('uxDrill.common.startSpeaking'),
          onClick: () => startDrillSpeaking(),
          testId: 'drill432-start-btn',
        }
      : phase === 'speaking'
        ? {
            label: t('uxDrill.drill432.finishRound'),
            onClick: () => {
              void completeDrill432Round();
            },
            testId: 'drill432-complete-round-btn',
          }
        : phase === 'ready_next'
          ? {
              label: t('uxDrill.drill432.startNext', { nextRound: drill432State.roundIndex + 1 }),
              onClick: () => startNextDrill432Round(),
              testId: 'drill432-next-round-btn',
            }
          : undefined;

  return (
    <section
      aria-label={t('uxDrill.drill432.title')}
      data-testid="drill432-panel"
      className="flex flex-col gap-2"
    >
      <PhaseAnnouncer message={announcement} />
      <PhaseBar
        mode="drill_432"
        title={t('uxDrill.drill432.title')}
        {...(topic ? { topic } : {})}
        steps={steps}
        timer={{
          kind: 'down',
          seconds: drill432State.remainingSec,
          size: 'lg',
          testId: 'drill432-clock',
        }}
        status={
          phase === 'ready' ? 'ready' : phase === 'speaking' && isMicPaused ? 'paused' : 'running'
        }
        {...(primaryAction ? { primaryAction } : {})}
        {...(phase === 'speaking' && isMicPaused
          ? {
              secondaryActions: [
                {
                  label: t('uxDrill.common.resume'),
                  onClick: () => toggleHandsFreePause(),
                  testId: 'drill432-resume-btn',
                },
              ] as const,
            }
          : {})}
      />
      <p className="text-xs text-[var(--text-secondary)]">
        <span data-testid="drill432-round-badge" className="tabular-nums font-semibold">
          {t('uxDrill.drill432.roundBadge', {
            round: drill432State.roundIndex,
            seconds: drill432State.roundSeconds,
          })}
        </span>
        {' · '}
        {phase === 'ready'
          ? t('uxDrill.drill432.readyRule')
          : phase === 'inter_round_tip'
            ? t('uxDrill.drill432.tipLoading')
            : phase === 'ready_next'
              ? t('uxDrill.drill432.readyNextNote', { nextRound: drill432State.roundIndex + 1 })
              : t('uxDrill.drill432.speakingNote')}
      </p>

      {targetSpeedToBeat && (
        <div
          data-testid="drill432-target-speed"
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-[var(--state-success)]/45 bg-[var(--tint-success-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--state-success)]"
        >
          <Target className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">
            {t('uxDrill.drill432.targetToBeat', {
              fromRound: targetSpeedToBeat.fromRound,
              value: targetSpeedToBeat.value,
              unit: targetSpeedToBeat.unit,
            })}
          </span>
        </div>
      )}

      {drill432State.currentTips.length > 0 && (
        <ul
          aria-label={t('uxDrill.drill432.tipsLabel')}
          data-testid="drill432-tips"
          className="flex flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]"
        >
          {drill432State.currentTips.map((tip, idx) => (
            <li key={idx}>• {tip}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
