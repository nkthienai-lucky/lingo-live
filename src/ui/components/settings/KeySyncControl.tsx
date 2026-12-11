import { KeyRound, ShieldCheck } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { LingoAppError, createAppError } from '../../../core/errors/AppError';
import { t } from '../../../locales';
import {
  MIN_SYNC_PASSPHRASE_LENGTH,
  useAppStore,
  type KeySyncStart,
  type KeySyncStartMode,
} from '../../../state/appStore';
import { formatUiError, resolveErrorMessage } from '../../utils/formatUiError';
import { ModalShell } from '../ModalShell';
import { useKeySyncState } from './KeySyncNotice';

const FIELD =
  'lingo-field min-h-11 w-full rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] [box-shadow:var(--shadow-control)]';
const BTN_SECONDARY =
  'lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] hover:bg-[var(--surface-control-hover)] disabled:opacity-50';
const BTN_PRIMARY =
  'lingo-press lingo-focusable min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-60';

type KeySyncFailure = (err: unknown) => void;

function PassphraseDialog({
  mode,
  legacyPreview,
  onClose,
  onFail,
}: {
  mode: KeySyncStartMode;
  legacyPreview?: Array<{ id: string; label: string }>;
  onClose: () => void;
  onFail: KeySyncFailure;
}) {
  const enableKeySync = useAppStore((s) => s.enableKeySync);
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyId = useId();
  const needsConfirm = mode !== 'enter';
  const tooShort = needsConfirm && passphrase.length < MIN_SYNC_PASSPHRASE_LENGTH;
  const mismatch = needsConfirm && confirm.length > 0 && confirm !== passphrase;
  const canSubmit =
    !busy && passphrase.length > 0 && !tooShort && (!needsConfirm || confirm === passphrase);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await enableKeySync(passphrase, mode);
      setPassphrase('');
      setConfirm('');
      onClose();
    } catch (err) {
      if (err instanceof LingoAppError && err.code === 'LL-SYNC-804') {
        setError(resolveErrorMessage(err));
      } else {
        onFail(err);
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const title = t(`uxSettings.keySync.${mode}Title`);
  const body = t(`uxSettings.keySync.${mode}Body`, { count: MIN_SYNC_PASSPHRASE_LENGTH });
  const submit = t(`uxSettings.keySync.${mode}Submit`);
  return (
    <ModalShell
      isOpen
      onClose={onClose}
      title={title}
      icon={<KeyRound className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      descriptionId={bodyId}
      maxWidthClass="max-w-md"
      closeOnBackdrop={false}
      dialogTestId="key-sync-dialog"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
        <p id={bodyId} className="text-sm text-[var(--text-secondary)]">
          {body}
        </p>
        {mode === 'migrate' && legacyPreview && (
          <div
            data-testid="key-sync-legacy-preview"
            className="rounded-xl border border-[var(--state-waiting)]/50 bg-[var(--tint-wait-bg)] p-3 text-xs text-[var(--text-primary)]"
          >
            <p className="font-medium">
              {t('uxSettings.keySync.migratePreview', { count: legacyPreview.length })}
            </p>
            <ul className="mt-1 list-disc pl-4">
              {legacyPreview.map((item) => (
                <li key={item.id}>{item.label}</li>
              ))}
            </ul>
            <p className="mt-1 text-[var(--text-secondary)]">
              {t('uxSettings.keySync.migrateUnknown')}
            </p>
          </div>
        )}
        {needsConfirm && (
          <p className="text-xs text-[var(--text-secondary)]">
            {t('uxSettings.keySync.createWarning')}
          </p>
        )}
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--text-primary)]">
            {t('uxSettings.keySync.passphraseLabel')}
          </span>
          <input
            type="password"
            data-testid="key-sync-passphrase"
            autoComplete={needsConfirm ? 'new-password' : 'current-password'}
            value={passphrase}
            onChange={(e) => {
              setPassphrase(e.target.value);
              setError(null);
            }}
            className={FIELD}
          />
        </label>
        {needsConfirm && (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--text-primary)]">
              {t('uxSettings.keySync.confirmLabel')}
            </span>
            <input
              type="password"
              data-testid="key-sync-passphrase-confirm"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={FIELD}
            />
          </label>
        )}
        {needsConfirm && passphrase.length > 0 && tooShort && (
          <p role="status" className="text-xs text-[var(--state-waiting)]">
            {t('uxSettings.keySync.tooShort', { count: MIN_SYNC_PASSPHRASE_LENGTH })}
          </p>
        )}
        {mismatch && (
          <p role="status" className="text-xs text-[var(--state-waiting)]">
            {t('uxSettings.keySync.mismatch')}
          </p>
        )}
        {error && (
          <p
            role="alert"
            data-testid="key-sync-error"
            className="text-xs text-[var(--state-recording)]"
          >
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {t('uxSettings.keySync.cancel')}
          </button>
          <button
            type="submit"
            data-testid="key-sync-submit"
            disabled={!canSubmit}
            className={BTN_PRIMARY}
          >
            {submit}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function DisableDialog({ onClose, onFail }: { onClose: () => void; onFail: KeySyncFailure }) {
  const disableKeySync = useAppStore((s) => s.disableKeySync);
  const [removeFromServer, setRemoveFromServer] = useState(true);
  const [busy, setBusy] = useState(false);
  const bodyId = useId();
  const handleConfirm = async () => {
    setBusy(true);
    try {
      await disableKeySync({ removeFromServer });
    } catch (err) {
      onFail(err);
    } finally {
      setBusy(false);
      onClose();
    }
  };
  return (
    <ModalShell
      isOpen
      onClose={onClose}
      role="alertdialog"
      title={t('uxSettings.keySync.disableTitle')}
      descriptionId={bodyId}
      maxWidthClass="max-w-md"
      closeOnBackdrop={false}
      dialogTestId="key-sync-disable-dialog"
    >
      <div className="flex flex-col gap-3">
        <p id={bodyId} className="text-sm text-[var(--text-secondary)]">
          {t('uxSettings.keySync.disableBody')}
        </p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
          <input
            type="checkbox"
            data-testid="key-sync-disable-remove"
            checked={removeFromServer}
            onChange={(e) => setRemoveFromServer(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--border-control)]"
          />
          <span>{t('uxSettings.keySync.disableRemove')}</span>
        </label>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            {t('uxSettings.keySync.cancel')}
          </button>
          <button
            type="button"
            data-testid="key-sync-disable-confirm"
            disabled={busy}
            className={BTN_PRIMARY}
            onClick={() => void handleConfirm()}
          >
            {t('uxSettings.keySync.disableConfirm')}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/**
 * Opt-in control for syncing the API key between devices, end-to-end encrypted with the user's own
 * Sync Passphrase (`BR-35`, `ADR-005` §4.2). Rendered only for a signed-in web user.
 */
export function KeySyncControl({ onError }: { onError: KeySyncFailure }) {
  const state = useKeySyncState();
  const startKeySync = useAppStore((s) => s.startKeySync);
  const syncBusy = useAppStore((s) => s.syncBusy);
  const [starting, setStarting] = useState(false);
  const [start, setStart] = useState<KeySyncStart | null>(null);
  const [disabling, setDisabling] = useState(false);

  if (state === 'native' || state === 'local') {
    return null;
  }

  const handleStart = async () => {
    setStarting(true);
    try {
      setStart(await startKeySync());
    } catch (err) {
      onError(
        err instanceof LingoAppError
          ? err
          : createAppError('LL-SYNC-802', { userMessageVi: formatUiError(err) }),
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {state === 'off' && (
        <button
          type="button"
          data-testid="key-sync-enable-btn"
          disabled={starting || syncBusy}
          onClick={() => void handleStart()}
          className={BTN_SECONDARY}
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>
            {starting ? t('uxSettings.keySync.starting') : t('uxSettings.keySync.enableBtn')}
          </span>
        </button>
      )}
      {state === 'locked' && (
        <button
          type="button"
          data-testid="key-sync-unlock-btn"
          disabled={starting || syncBusy}
          onClick={() => setStart({ mode: 'enter' })}
          className={BTN_SECONDARY}
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>{t('uxSettings.keySync.unlockBtn')}</span>
        </button>
      )}
      {(state === 'locked' || state === 'synced') && (
        <button
          type="button"
          data-testid="key-sync-disable-btn"
          disabled={syncBusy}
          onClick={() => setDisabling(true)}
          className={BTN_SECONDARY}
        >
          <span>{t('uxSettings.keySync.disableBtn')}</span>
        </button>
      )}
      {start !== null && (
        <PassphraseDialog
          mode={start.mode}
          {...(start.legacyPreview ? { legacyPreview: start.legacyPreview } : {})}
          onClose={() => setStart(null)}
          onFail={onError}
        />
      )}
      {disabling && <DisableDialog onClose={() => setDisabling(false)} onFail={onError} />}
    </div>
  );
}
