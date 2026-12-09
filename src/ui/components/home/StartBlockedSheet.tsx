import { t } from '../../../locales';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import type { StartBlock } from './startGuard';

export type BlockedKind = Extract<StartBlock, { kind: 'insecure' | 'offline' | 'invalid' }>;

export interface StartBlockedSheetProps {
  block: BlockedKind | null;
  onClose: () => void;
  onOpenHttps: () => void;
  onOpenMistakes: () => void;
  onOpenSetup: () => void;
  onOpenByo: () => void;
}

/**
 * Explains why "Nói ngay" cannot start and offers the fix (`UX-NAV-19`, `UX-NAV-50`): HTTP
 * (`LL-AUD-301`), offline, or an unusable axis combination. Never a dead button.
 */
export function StartBlockedSheet({
  block,
  onClose,
  onOpenHttps,
  onOpenMistakes,
  onOpenSetup,
  onOpenByo,
}: StartBlockedSheetProps) {
  if (!block) {
    return null;
  }
  let title: string;
  let body: string;
  let action: { label: string; run: () => void } | null = null;
  if (block.kind === 'insecure') {
    title = t('uxHome.blocked.https.title');
    body = t('uxHome.blocked.https.body');
    action = { label: t('uxHome.blocked.https.action'), run: onOpenHttps };
  } else if (block.kind === 'offline') {
    title = t('uxHome.blocked.offline.title');
    body = t('uxHome.blocked.offline.body');
    action = { label: t('uxHome.blocked.offline.action'), run: onOpenMistakes };
  } else {
    title = t('uxHome.blocked.invalid.title');
    body = t(`uxHome.blocked.invalid.reason.${block.reason}`);
    action =
      block.reason === 'empty_byo'
        ? { label: t('uxHome.blocked.invalid.createByo'), run: onOpenByo }
        : { label: t('uxHome.blocked.invalid.action'), run: onOpenSetup };
  }
  return (
    <Sheet
      isOpen
      onClose={onClose}
      title={title}
      dialogTestId="start-blocked-sheet"
      closeLabel={t('uxHome.blocked.close')}
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t('uxHome.blocked.close')}
          </Button>
          {action && (
            <Button variant="primary" data-testid="start-blocked-action" onClick={action.run}>
              {action.label}
            </Button>
          )}
        </div>
      }
    >
      <p data-testid="start-blocked-body" className="text-sm text-[var(--text-primary)]">
        {body}
      </p>
    </Sheet>
  );
}
