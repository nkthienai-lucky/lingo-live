import '../../../locales/lazy/drill';
import { Lightbulb } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import type { RetellPhase } from '../../../state/sessionTypes';
import { Badge } from '../ui/Badge';
import { useTimerAnnouncer } from '../../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from '../mode/PhaseAnnouncer';
import { PhaseBar, type PhaseAction, type PhaseStep } from '../mode/PhaseBar';

const RETELL_PHASES: ReadonlyArray<{ id: RetellPhase; labelKey: string }> = [
  { id: 'listen_story', labelKey: 'uxDrill.retell.stepListen' },
  { id: 'user_retell', labelKey: 'uxDrill.retell.stepRetell' },
  { id: 'qa', labelKey: 'uxDrill.retell.stepQa' },
];
const RETELL_MIN_SEC = 60;
const RETELL_MAX_SEC = 90;
const RETELL_QA_QUESTIONS = 2;

/**
 * Lazy-loaded Stage phase bar for `retell` (`Nghe & Kể lại`, `SPEC-P4-M4` §4.1) on the shared
 * `PhaseBar` (`UX-MODE-21/22/23`): 3 phases, elapsed time from the store (amber at 60s, red at 90s,
 * both with text), `Câu hỏi n/2` and a single primary "Kết thúc & xem Debrief" after 2 Q&A turns.
 */
export function RetellPhaseBar() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const retellState = useSessionStore((s) => s.retellState);
  const replayRetellStory = useSessionStore((s) => s.replayRetellStory);
  const startRetellSpeaking = useSessionStore((s) => s.startRetellSpeaking);
  const finishRetellSpeaking = useSessionStore((s) => s.finishRetellSpeaking);
  const endSession = useSessionStore((s) => s.endSession);
  const factor = useAppStore((s) => s.settings.drillTimeExtension ?? 1);

  const [showKeyPointsHint, setShowKeyPointsHint] = useState(false);

  const currentPhase = retellState?.phase ?? null;
  const elapsedSec = retellState?.elapsedSec ?? 0;
  const minSec = Math.round(RETELL_MIN_SEC * factor);
  const maxSec = Math.round(RETELL_MAX_SEC * factor);
  const announcement = useTimerAnnouncer({
    phaseKey: currentPhase ?? '',
    phaseLabel:
      currentPhase === 'user_retell'
        ? t('uxDrill.retell.announceRetell')
        : currentPhase === 'qa'
          ? t('uxDrill.retell.announceQa')
          : '',
    remainingSec: 0,
  });

  if (!retellState || !currentPhase) {
    return null;
  }

  const isReady = sessionState === 'Ready';
  const currentIdx = RETELL_PHASES.findIndex((p) => p.id === currentPhase);
  const qaDone = retellState.qaTurnsCompleted >= RETELL_QA_QUESTIONS;
  const steps: PhaseStep[] = RETELL_PHASES.map((phase, idx) => ({
    id: phase.id,
    label: t(phase.labelKey as 'uxDrill.retell.stepListen'),
    state: idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : 'todo',
  }));

  const primaryAction: PhaseAction | undefined =
    currentPhase === 'listen_story'
      ? {
          label: t('uxDrill.retell.startRetell'),
          onClick: () => startRetellSpeaking(),
          disabled: !isReady,
          testId: 'retell-start-speaking-btn',
        }
      : currentPhase === 'user_retell'
        ? {
            label: t('uxDrill.retell.finishRetell'),
            onClick: () => finishRetellSpeaking(),
            disabled: !isReady,
            testId: 'retell-finish-speaking-btn',
          }
        : qaDone
          ? {
              label: t('uxDrill.common.finishToDebrief'),
              onClick: () => {
                void endSession();
              },
              testId: 'retell-finish-session-btn',
            }
          : undefined;
  const secondaryActions =
    currentPhase === 'listen_story'
      ? ([
          {
            label: t('uxDrill.retell.replaySlow'),
            onClick: () => replayRetellStory(0.85),
            disabled: !isReady,
            testId: 'retell-replay-slow-btn',
          },
        ] as const)
      : currentPhase === 'qa' && !qaDone
        ? ([
            {
              label: t('uxDrill.common.finishToDebrief'),
              onClick: () => {
                void endSession();
              },
              testId: 'retell-finish-session-early-btn',
            },
          ] as const)
        : undefined;

  const tone = elapsedSec >= maxSec ? 'danger' : elapsedSec >= minSec ? 'warning' : null;

  return (
    <section
      aria-label={t('uxDrill.retell.title')}
      data-testid="retell-phase-bar"
      className="flex flex-col gap-2"
    >
      <PhaseAnnouncer message={announcement} />
      <PhaseBar
        mode="retell"
        title={retellState.passage.titleVi || t('uxDrill.retell.title')}
        steps={steps}
        {...(currentPhase === 'user_retell'
          ? {
              timer: {
                kind: 'up' as const,
                seconds: elapsedSec,
                softLimitSec: maxSec,
                size: 'lg' as const,
                testId: 'retell-elapsed-clock',
              },
            }
          : {})}
        {...(currentPhase === 'qa'
          ? {
              progress: {
                label: t('uxDrill.retell.qaLabel'),
                current: Math.min(retellState.qaTurnsCompleted + 1, RETELL_QA_QUESTIONS),
                total: RETELL_QA_QUESTIONS,
                testId: 'retell-qa-question',
              },
            }
          : {})}
        status={sessionState === 'Reconnecting' ? 'reconnecting' : 'running'}
        {...(primaryAction ? { primaryAction } : {})}
        {...(secondaryActions ? { secondaryActions } : {})}
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          data-testid="retell-keypoint-count"
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--tint-brand-bg)] px-2.5 py-1 tabular-nums font-semibold text-[var(--accent-text)]"
        >
          {t('uxDrill.retell.keyPoints', { count: retellState.passage.keyPoints.length })}
        </span>
        {retellState.fallbackUsed && (
          <span className="rounded-lg bg-[var(--bg-elevated)] px-2 py-1 text-[var(--text-secondary)]">
            {t('uxDrill.retell.fallbackPassage')}
          </span>
        )}
        {currentPhase === 'user_retell' && tone && (
          <Badge tone={tone} data-testid="retell-elapsed-note">
            {tone === 'danger' ? t('uxDrill.retell.shouldFinish') : t('uxDrill.retell.minReached')}
          </Badge>
        )}
      </div>

      {currentPhase === 'user_retell' && (
        <div className="lingo-panel-in flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-brand-bg)] px-3.5 py-2.5">
          <p className="text-xs text-[var(--text-primary)]">{t('uxDrill.retell.retellHint')}</p>
          {retellState.passage.keyPoints.length > 0 && (
            <button
              type="button"
              data-testid="retell-keypoints-toggle"
              aria-expanded={showKeyPointsHint}
              onClick={() => setShowKeyPointsHint((prev) => !prev)}
              className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] sm:w-auto"
            >
              <Lightbulb className="h-3.5 w-3.5 text-[var(--state-waiting)]" aria-hidden="true" />
              <span>
                {showKeyPointsHint
                  ? t('uxDrill.retell.hideKeyPoints')
                  : t('uxDrill.retell.showKeyPoints')}
              </span>
            </button>
          )}
          {showKeyPointsHint && retellState.passage.keyPoints.length > 0 && (
            <ul
              data-testid="retell-keypoints-list"
              className="lingo-panel-in list-disc space-y-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pe-3 ps-6 text-xs text-[var(--text-primary)]"
            >
              {retellState.passage.keyPoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {currentPhase === 'qa' && (
        <div className="lingo-panel-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
          <span>{t('uxDrill.retell.qaHint')}</span>
          <span
            data-testid="retell-qa-count"
            className="tabular-nums font-semibold text-[var(--text-primary)]"
          >
            {t('uxDrill.retell.qaCount', { count: retellState.qaTurnsCompleted })}
          </span>
        </div>
      )}
    </section>
  );
}

export default RetellPhaseBar;
