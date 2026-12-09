import '../../../locales/lazy/onboarding';
import '../../../locales/lazy/home';
import { KeyRound } from 'lucide-react';
import { t } from '../../../locales';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export interface HomeKeyCardsProps {
  /** True for a brand-new learner (no key, no session, not dismissed): show the first-run card. */
  showFirstRun: boolean;
  onOpenWizard: () => void;
  onOpenTrial: () => void;
  onOpenKeyVault: () => void;
  onDismissFirstRun: () => void;
}

/**
 * Home's "no key yet" cards (lazy, so none of this ships in the entry chunk): the first-run card
 * (wizard, key, keyless trial, "Để sau") or, afterwards, the plain "Kết nối key" card with the
 * keyless trial one tap away (`OD-04`, `UX-NAV-08`).
 */
export function HomeKeyCards({
  showFirstRun,
  onOpenWizard,
  onOpenTrial,
  onOpenKeyVault,
  onDismissFirstRun,
}: HomeKeyCardsProps) {
  const title = showFirstRun ? t('uxOnboarding.home.firstRunTitle') : t('uxHome.connectKey.title');
  const body = showFirstRun ? t('uxOnboarding.home.firstRunBody') : t('uxHome.connectKey.body');
  return (
    <Card
      as="section"
      aria-label={title}
      data-testid={showFirstRun ? 'home-first-run' : undefined}
      className="flex flex-col gap-3 p-4"
    >
      <div className="flex items-start gap-2.5">
        <KeyRound
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]"
          aria-hidden="true"
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{title}</h2>
          <p className="text-sm text-[var(--text-secondary)]">{body}</p>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {showFirstRun && (
          <Button variant="secondary" data-testid="first-run-wizard-btn" onClick={onOpenWizard}>
            {t('uxOnboarding.home.wizardCta')}
          </Button>
        )}
        <Button variant="secondary" data-testid="empty-key-vault-cta" onClick={onOpenKeyVault}>
          {t('uxHome.connectKey.cta')}
        </Button>
        <Button
          variant={showFirstRun ? 'secondary' : 'ghost'}
          data-testid="try-without-key-btn"
          onClick={onOpenTrial}
        >
          {t('uxOnboarding.home.tryCta')}
        </Button>
        {showFirstRun && (
          <Button variant="ghost" data-testid="first-run-later-btn" onClick={onDismissFirstRun}>
            {t('uxOnboarding.home.later')}
          </Button>
        )}
      </div>
    </Card>
  );
}

export default HomeKeyCards;
