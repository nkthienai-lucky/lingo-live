import { KeyRound } from 'lucide-react';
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
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setResetCounter((c) => c + 1);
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
      <GeminiApiKeyPanel resetKey={resetCounter} />
    </ModalShell>
  );
}

export default KeyVaultModal;
