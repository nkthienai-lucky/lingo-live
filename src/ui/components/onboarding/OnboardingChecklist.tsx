import '../../../locales/lazy/onboarding';
import '../../../locales/lazy/home';
import { Check } from 'lucide-react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useOnboardingStore } from '../../../state/onboardingStore';
import { Card } from '../ui/Card';

/** A first session counts as done once the learner spoke this long (`UX-NAV-09`). */
export const FIRST_SESSION_MIN_SPEAKING_SEC = 60;

type StepState = 'done' | 'current' | 'todo';

/**
 * 3-step checklist (key -> level -> first 60s of speaking) with ✓ / ● / ○ states; each step is a
 * button (`UX-NAV-09`). Hidden once a session with >= 60s of active speaking exists.
 */
export function OnboardingChecklist() {
  const hasKey = useAppStore((s) => s.apiKeys.some((k) => k.id === s.activeKeyId || k.isActive));
  const sessions = useAppStore((s) => s.sessions);
  const levelConfirmed = useOnboardingStore((s) => s.levelConfirmed);
  const requestKeyVault = useOnboardingStore((s) => s.requestKeyVault);
  const requestPlacement = useOnboardingStore((s) => s.requestPlacement);

  const live = sessions.filter((s) => !s.deletedAt);
  const spokeEnough = live.some((s) => s.activeSpeakingSec >= FIRST_SESSION_MIN_SPEAKING_SEC);
  if (spokeEnough) {
    return null;
  }

  const levelDone = levelConfirmed || live.some((s) => s.mode === 'placement');
  const done = [hasKey, levelDone, false];
  const currentIndex = done.findIndex((d) => !d);
  const steps = [
    {
      id: 'key',
      label: t('uxOnboarding.checklist.stepKey'),
      onClick: requestKeyVault,
    },
    {
      id: 'level',
      label: t('uxOnboarding.checklist.stepLevel'),
      onClick: requestPlacement,
    },
    {
      id: 'speak',
      label: t('uxOnboarding.checklist.stepSpeak'),
      onClick: () => {
        if (!hasKey) {
          requestKeyVault();
          return;
        }
        document.querySelector<HTMLElement>('[data-testid="start-session-btn"]')?.focus();
      },
    },
  ].map((step, index): typeof step & { state: StepState } => ({
    ...step,
    state: done[index] ? 'done' : index === currentIndex ? 'current' : 'todo',
  }));

  return (
    <Card as="section" data-testid="home-first-session" className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          {t('uxHome.first.title')}
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">{t('uxHome.first.subtitle')}</p>
      </div>
      <ol aria-label={t('uxOnboarding.checklist.title')} className="flex flex-col gap-1">
        {steps.map((step, index) => (
          <li key={step.id}>
            <button
              type="button"
              data-testid={`onboarding-step-${step.id}`}
              data-state={step.state}
              aria-current={step.state === 'current' ? 'step' : undefined}
              onClick={step.onClick}
              className="lingo-press lingo-focusable flex min-h-11 w-full items-center gap-2.5 rounded-xl px-1.5 text-left text-sm hover:bg-[var(--bg-elevated)]"
            >
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                  step.state === 'done'
                    ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                    : step.state === 'current'
                      ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                      : 'border-[var(--border-chip)] text-[var(--text-secondary)]'
                }`}
              >
                {step.state === 'done' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : step.state === 'current' ? (
                  '●'
                ) : (
                  '○'
                )}
              </span>
              <span
                className={
                  step.state === 'done'
                    ? 'text-[var(--text-secondary)]'
                    : 'text-[var(--text-primary)]'
                }
              >
                {index + 1}. {step.label}
              </span>
              <span className="sr-only">
                {' '}
                ({t(`uxOnboarding.checklist.${step.state}` as 'uxOnboarding.checklist.done')})
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default OnboardingChecklist;
