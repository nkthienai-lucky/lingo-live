import '../../../locales/lazy/drill';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';
import { useTimerAnnouncer } from '../../hooks/useTimerAnnouncer';
import { PhaseAnnouncer } from '../mode/PhaseAnnouncer';
import { PhaseBar, type PhaseStep } from '../mode/PhaseBar';

/**
 * Lazy-loaded header bar for `Daily Voice Diary` (`120s` monologue, `FR-16`, `TC-47`) on the shared
 * `PhaseBar` (`UX-MODE-20/21/27/29`): a `ready` phase first, then the countdown with 30/10/0s
 * announcements; AI audio stays silenced until finished.
 */
export default function DiaryTimerBar() {
  const diaryState = useSessionStore((s) => s.diaryState);
  const isMicPaused = useSessionStore((s) => s.isMicPaused);
  const topic = useSessionStore((s) => s.activeScenario?.titleVi);
  const finishDiaryEarly = useSessionStore((s) => s.finishDiaryEarly);
  const startDrillSpeaking = useSessionStore((s) => s.startDrillSpeaking);
  const toggleHandsFreePause = useSessionStore((s) => s.toggleHandsFreePause);

  const phase = diaryState?.phase ?? 'ready';
  const announcement = useTimerAnnouncer({
    phaseKey: phase,
    phaseLabel:
      phase === 'ready'
        ? t('uxDrill.common.announceReady')
        : phase === 'monologue'
          ? t('uxDrill.common.announceSpeaking')
          : t('uxDrill.common.announceDone'),
    remainingSec: diaryState?.remainingSec ?? 0,
    enabled: phase === 'monologue' || phase === 'draining' || phase === 'ready',
  });

  if (!diaryState) {
    return null;
  }

  const steps: PhaseStep[] = [
    {
      id: 'ready',
      label: t('uxDrill.common.stepReady'),
      state: phase === 'ready' ? 'active' : 'done',
    },
    {
      id: 'speaking',
      label: t('uxDrill.common.stepSpeaking'),
      state: phase === 'ready' ? 'todo' : phase === 'monologue' ? 'active' : 'done',
    },
    {
      id: 'done',
      label: t('uxDrill.common.stepDone'),
      state: phase === 'draining' ? 'active' : 'todo',
    },
  ];

  return (
    <section
      aria-label={t('uxDrill.diary.title')}
      data-testid="diary-timer-bar"
      className="flex flex-col gap-2"
    >
      <PhaseAnnouncer message={announcement} />
      <PhaseBar
        mode="diary"
        title={t('uxDrill.diary.title')}
        {...(topic ? { topic } : {})}
        steps={steps}
        timer={{
          kind: 'down',
          seconds: diaryState.remainingSec,
          size: 'lg',
          testId: 'diary-remaining-clock',
        }}
        status={
          phase === 'ready'
            ? 'ready'
            : phase === 'draining'
              ? 'done'
              : isMicPaused
                ? 'paused'
                : 'running'
        }
        {...(phase === 'ready'
          ? {
              primaryAction: {
                label: t('uxDrill.common.startSpeaking'),
                onClick: () => startDrillSpeaking(),
                testId: 'diary-start-btn',
              },
            }
          : {
              primaryAction: {
                label: t('uxDrill.diary.finishEarly'),
                onClick: () => {
                  void finishDiaryEarly();
                },
                disabled: phase !== 'monologue',
                testId: 'diary-finish-early-btn',
              },
            })}
        {...(phase === 'monologue' && isMicPaused
          ? {
              secondaryActions: [
                {
                  label: t('uxDrill.common.resume'),
                  onClick: () => toggleHandsFreePause(),
                  testId: 'diary-resume-btn',
                },
              ] as const,
            }
          : {})}
      />
      <p className="text-xs text-[var(--text-secondary)]">
        {phase === 'ready'
          ? t('uxDrill.diary.readyRule')
          : phase === 'draining'
            ? t('uxDrill.diary.drainingNote')
            : t('uxDrill.diary.silentNote')}
      </p>
      <ul
        aria-label={t('uxDrill.diary.promptsLabel')}
        data-testid="diary-reflection-prompts"
        className="grid grid-cols-1 gap-1.5 text-xs text-[var(--text-secondary)] sm:grid-cols-3"
      >
        {(['prompt1', 'prompt2', 'prompt3'] as const).map((key) => (
          <li
            key={key}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1"
          >
            {t(`uxDrill.diary.${key}`)}
          </li>
        ))}
      </ul>
    </section>
  );
}
