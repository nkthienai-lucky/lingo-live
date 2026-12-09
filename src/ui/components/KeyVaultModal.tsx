import '../../locales/lazy/settings';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../locales';
import { GeminiApiKeyPanel } from './GeminiApiKeyPanel';
import { ModalShell } from './ModalShell';

export interface KeyVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Accessible Gemini API Key Modal (`SPEC-UX-01` §4, `TC-01..04`).
 * Hosts `GeminiApiKeyPanel` when triggered from Home/Warmup/Stage missing-key prompts.
 */
export function KeyVaultModal({ isOpen, onClose }: KeyVaultModalProps) {
  const [resetCounter, setResetCounter] = useState(0);
  const [justSavedKey, setJustSavedKey] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setResetCounter((c) => c + 1);
      setJustSavedKey(false);
    }
  }, [isOpen]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('components.keyVaultModal.title')}
      icon={<KeyRound className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      closeLabel={t('components.keyVaultModal.close')}
      maxWidthClass="max-w-xl"
      initialFocusRef={closeButtonRef}
      closeButtonRef={closeButtonRef}
      bodyClassName="flex flex-col gap-4"
    >
      {justSavedKey && (
        <div
          role="status"
          data-testid="key-vault-saved-banner"
          className="lingo-panel-in flex flex-col gap-2.5 rounded-xl border border-[var(--state-success)] bg-[var(--tint-success-bg)] p-3.5 text-xs text-[var(--state-success)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2 font-medium">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Đã lưu API Key! Bạn có thể đóng cửa sổ để bắt đầu nói ngay.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lingo-press lingo-focusable min-h-10 inline-flex w-full shrink-0 items-center justify-center rounded-xl bg-[var(--state-success-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--on-success)] hover:bg-[var(--state-success-solid-hover)] sm:w-auto"
          >
            Hoàn tất &amp; Bắt đầu
          </button>
        </div>
      )}

      <GeminiApiKeyPanel resetKey={resetCounter} onKeyAdded={() => setJustSavedKey(true)} />
    </ModalShell>
  );
}

export default KeyVaultModal;
