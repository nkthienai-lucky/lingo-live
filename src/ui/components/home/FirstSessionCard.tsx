import { Check } from 'lucide-react';
import { t } from '../../../locales';
import { Card } from '../ui/Card';

export interface FirstSessionCardProps {
  hasKey: boolean;
}

/** Welcome card for learners with 0 sessions; replaces the empty streak/goal widgets (`UX-NAV-51`). */
export function FirstSessionCard({ hasKey }: FirstSessionCardProps) {
  const steps = [
    { label: t('uxHome.first.step1'), done: hasKey },
    { label: t('uxHome.first.step2'), done: false },
    { label: t('uxHome.first.step3'), done: false },
  ];
  return (
    <Card as="section" data-testid="home-first-session" className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          {t('uxHome.first.title')}
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">{t('uxHome.first.subtitle')}</p>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, index) => (
          <li key={step.label} className="flex items-center gap-2.5 text-sm">
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                step.done
                  ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)] text-[var(--state-success)]'
                  : 'border-[var(--border-chip)] text-[var(--text-secondary)]'
              }`}
            >
              {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
            </span>
            <span
              className={step.done ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'}
            >
              {step.label}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
