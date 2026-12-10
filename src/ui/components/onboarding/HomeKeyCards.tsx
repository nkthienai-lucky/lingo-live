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
  /** Pre-bootstrap first paint: actions need the adapters, so they wait until boot finishes. */
  inert?: boolean;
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
  inert = false,
}: HomeKeyCardsProps) {
  const title = showFirstRun ? t('uxHome.firstRun.title') : t('uxHome.connectKey.title');
  const body = showFirstRun ? t('uxHome.firstRun.body') : t('uxHome.connectKey.body');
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
          <Button
            variant="secondary"
            data-testid="first-run-wizard-btn"
            disabled={inert}
            onClick={onOpenWizard}
          >
            {t('uxHome.firstRun.wizardCta')}
          </Button>
        )}
        <Button
          variant="secondary"
          data-testid="empty-key-vault-cta"
          disabled={inert}
          onClick={onOpenKeyVault}
        >
          {t('uxHome.connectKey.cta')}
        </Button>
        <Button
          variant={showFirstRun ? 'secondary' : 'ghost'}
          data-testid="try-without-key-btn"
          disabled={inert}
          onClick={onOpenTrial}
        >
          {t('uxHome.firstRun.tryCta')}
        </Button>
        {showFirstRun && (
          <Button
            variant="ghost"
            data-testid="first-run-later-btn"
            disabled={inert}
            onClick={onDismissFirstRun}
          >
            {t('uxHome.firstRun.later')}
          </Button>
        )}
      </div>
    </Card>
  );
}

export default HomeKeyCards;
