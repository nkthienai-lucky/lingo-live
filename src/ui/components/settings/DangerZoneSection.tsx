import { Trash2, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { formatUiError } from '../../utils/formatUiError';
import { ConfirmDialog } from './ConfirmDialog';
import { EXPORT_BACKUP_BUTTON_ID } from './ids';
import { SettingsGroup } from './SettingsGroup';

type Outcome = { kind: 'done' | 'error'; message: string } | null;

/**
 * "Vùng nguy hiểm": erase everything on this device. Blocked unless `SessionState ∈ {Idle, Debrief}`
 * (`BR-31`); asks for confirmation and nudges to export a backup first.
 */
export function DangerZoneSection() {
  const sessionState = useSessionStore((s) => s.sessionState);
  const eraseAllLocalData = useAppStore((s) => s.eraseAllLocalData);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const blockedId = useId();
  const blocked = sessionState !== 'Idle' && sessionState !== 'Debrief';

  const exportFirst = () => {
    setOpen(false);
    const button = document.getElementById(EXPORT_BACKUP_BUTTON_ID);
    button?.scrollIntoView?.({ block: 'center' });
    button?.focus({ preventScroll: true });
  };

  const confirm = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const erased = await eraseAllLocalData();
      setOutcome(
        erased
          ? { kind: 'done', message: t('uxSettings.danger.done') }
          : { kind: 'error', message: t('uxSettings.danger.refused') },
      );
    } catch (err) {
      setOutcome({ kind: 'error', message: formatUiError(err) });
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <SettingsGroup
      id="danger"
      icon={TriangleAlert}
      tone="danger"
      title={t('uxSettings.groups.danger.title')}
      description={t('uxSettings.groups.danger.desc')}
    >
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--state-recording)]/45 bg-[var(--tint-rec-bg)]/40 p-5">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {t('uxSettings.danger.eraseTitle')}
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">{t('uxSettings.danger.eraseDesc')}</p>
        </div>
        <button
          type="button"
          disabled={blocked || busy}
          aria-describedby={blocked ? blockedId : undefined}
          onClick={() => setOpen(true)}
          className="lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-2 self-start rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <span>{t('uxSettings.danger.eraseBtn')}</span>
        </button>
        {blocked && (
          <p id={blockedId} className="text-xs font-medium text-[var(--text-secondary)]">
            {t('uxSettings.danger.blocked')}
          </p>
        )}
        {outcome && (
          <p
            role={outcome.kind === 'error' ? 'alert' : 'status'}
            className={`text-xs font-medium ${
              outcome.kind === 'error'
                ? 'text-[var(--state-recording)]'
                : 'text-[var(--state-success)]'
            }`}
          >
            {outcome.message}
          </p>
        )}
      </div>

      <ConfirmDialog
        isOpen={open}
        title={t('uxSettings.danger.dialogTitle')}
        cancelLabel={t('uxSettings.danger.keep')}
        confirmLabel={busy ? t('uxSettings.danger.working') : t('uxSettings.danger.confirm')}
        busy={busy}
        onCancel={() => setOpen(false)}
        onConfirm={() => void confirm()}
      >
        <p>{t('uxSettings.danger.dialogBody')}</p>
        <p>{t('uxSettings.danger.dialogCloud')}</p>
        <p>{t('uxSettings.danger.dialogBackup')}</p>
        <button
          type="button"
          onClick={exportFirst}
          className="lingo-press lingo-focusable min-h-11 self-start rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)]"
        >
          {t('uxSettings.danger.exportFirst')}
        </button>
      </ConfirmDialog>
    </SettingsGroup>
  );
}
