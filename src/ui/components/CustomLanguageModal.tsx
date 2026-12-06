import { FileUp, Globe, Trash2, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { formatUiError } from '../utils/formatUiError';

export interface CustomLanguageModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function readJsonFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

const SAMPLE_PROFILE_PLACEHOLDER = JSON.stringify(
  {
    code: 'fr',
    nameVi: 'Tiếng Pháp',
    bcp47: 'fr-FR',
    speedUnit: 'wpm',
    phoneticsMode: 'none',
    defaultVoiceName: 'Aoede',
    bandOptions: ['A0', 'A2', 'B1', 'B2'],
    availableTracks: ['beginner', 'everyday'],
  },
  null,
  2,
);

/**
 * Lazy-loaded Custom `LanguageProfile` JSON import/management modal (`FR-08`).
 * Validates via `LanguageRegistry.registerCustomProfileJson` (`LL-CNT-702`) and persists via `appStore`.
 */
export function CustomLanguageModal({ isOpen, onClose }: CustomLanguageModalProps) {
  const customLanguageProfiles = useAppStore((s) => s.customLanguageProfiles);
  const registerCustomLanguageProfile = useAppStore((s) => s.registerCustomLanguageProfile);
  const removeCustomLanguageProfile = useAppStore((s) => s.removeCustomLanguageProfile);

  const [rawJson, setRawJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  if (!isOpen) {
    return null;
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setFeedback(null);
    try {
      const text = await readJsonFileText(file);
      setRawJson(text);
    } catch (err) {
      setFeedback({ kind: 'error', message: formatUiError(err) });
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    setFeedback(null);
    setBusy(true);
    try {
      const registered = await registerCustomLanguageProfile(rawJson);
      setRawJson('');
      setFeedback({
        kind: 'success',
        message: t('components.customLanguageModal.registerSuccess', {
          name: registered.nameVi,
          code: registered.code,
        }),
      });
    } catch (err) {
      setFeedback({ kind: 'error', message: formatUiError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (code: string) => {
    if (busy) {
      return;
    }
    setFeedback(null);
    setBusy(true);
    try {
      await removeCustomLanguageProfile(code);
    } catch (err) {
      setFeedback({ kind: 'error', message: formatUiError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-lang-modal-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[var(--state-ai-speaking)]" aria-hidden="true" />
            <h2
              id="custom-lang-modal-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {t('components.customLanguageModal.title')}
            </h2>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            aria-label={t('components.customLanguageModal.close')}
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
              <FileUp className="h-3.5 w-3.5 text-[var(--state-success)]" aria-hidden="true" />
              <span>{t('components.customLanguageModal.uploadLabel')}</span>
            </span>
            <input
              type="file"
              accept=".json,application/json"
              aria-label={t('components.customLanguageModal.uploadLabel')}
              onChange={(e) => {
                void handleFileChange(e);
              }}
              className="text-xs text-[var(--text-secondary)] file:me-3 file:rounded-lg file:border file:border-[var(--border-subtle)] file:bg-[var(--bg-elevated)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-primary)]"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-[var(--text-secondary)]">
              {t('components.customLanguageModal.jsonLabel')}
            </span>
            <textarea
              rows={6}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder={SAMPLE_PROFILE_PLACEHOLDER}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
            />
          </label>

          {feedback && (
            <p
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${
                feedback.kind === 'error'
                  ? 'text-[var(--state-recording)]'
                  : 'text-[var(--state-success)]'
              }`}
            >
              {feedback.message}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !rawJson.trim()}
              className="min-h-11 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t('components.customLanguageModal.registerBtn')}
            </button>
          </div>
        </form>

        <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            {t('components.customLanguageModal.registeredTitle')}
          </h3>

          {customLanguageProfiles.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('components.customLanguageModal.emptyRegistered')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {customLanguageProfiles.map((profile) => (
                <li
                  key={profile.code}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[var(--bg-surface)] px-2 py-0.5 font-bold uppercase text-[var(--state-ai-speaking)]">
                      {profile.code}
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">{profile.nameVi}</span>
                    <span className="text-[var(--text-secondary)]">({profile.bcp47})</span>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void handleRemove(profile.code);
                    }}
                    className="min-h-11 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)] disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('components.customLanguageModal.deleteBtn')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default CustomLanguageModal;
