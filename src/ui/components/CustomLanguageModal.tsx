import '../../locales/lazy/settings';
import { FileUp, Globe, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { formatUiError } from '../utils/formatUiError';
import { ModalShell } from './ModalShell';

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

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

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
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('components.customLanguageModal.title')}
      icon={<Globe className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      closeLabel={t('components.customLanguageModal.close')}
      maxWidthClass="max-w-lg"
      initialFocusRef={closeButtonRef}
      closeButtonRef={closeButtonRef}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
        <label className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border-control)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs transition-colors hover:border-[var(--accent-solid-bg)]">
          <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
            <FileUp className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
            <span>{t('components.customLanguageModal.uploadLabel')}</span>
          </span>
          <span className="rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
            {t('uxSettings.content.chooseJson')}
          </span>
          <input
            type="file"
            accept=".json,application/json"
            aria-label={t('components.customLanguageModal.uploadLabel')}
            onChange={(e) => {
              void handleFileChange(e);
            }}
            className="sr-only"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('components.customLanguageModal.jsonLabel')}
          </span>
          <textarea
            rows={6}
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            placeholder={SAMPLE_PROFILE_PLACEHOLDER}
            className="w-full rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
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
            className="min-h-11 rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-solid-hover)] [box-shadow:var(--shadow-cta)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-50"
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
                  <span className="rounded bg-[var(--tint-brand-bg)] px-2 py-0.5 font-bold uppercase text-[var(--accent-text)]">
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
                  className="min-h-11 inline-flex items-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--state-recording)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('components.customLanguageModal.deleteBtn')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ModalShell>
  );
}

export default CustomLanguageModal;
