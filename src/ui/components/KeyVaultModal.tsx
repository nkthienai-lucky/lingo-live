import '../../locales/lazy/components';
import '../../locales/lazy/settings';
import { formatNumber } from '../utils/format';
import '../../locales/lazy/onboarding';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { speakingMinutesToTokens } from '../../core/config/speakingCost';
import { t } from '../../locales';
import { useAppStore } from '../../state/appStore';
import { useOnboardingStore } from '../../state/onboardingStore';
import { GeminiApiKeyPanel } from './GeminiApiKeyPanel';
import { ModalShell } from './ModalShell';
import { DataWhereBlock } from './onboarding/DataWhereBlock';

export interface KeyVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const COST_EXAMPLE_MINUTES = 10;

/**
 * Accessible Gemini API Key Modal (`SPEC-UX-01` §4, `TC-01..04`).
 * Hosts `GeminiApiKeyPanel` when triggered from Home/Warmup/Stage missing-key prompts. With no key
 * yet, focus lands in the key field (`UX-NAV-12`). If the learner came here from a "Nói" action, the
 * saved banner offers "Tiếp tục: …": a NEW tap runs it so `AudioContext` unlocks in that click
 * (`UX-NAV-08`, `ADR-002`); saving a key never starts a session by itself.
 */
export function KeyVaultModal({ isOpen, onClose }: KeyVaultModalProps) {
  const [resetCounter, setResetCounter] = useState(0);
  const [justSavedKey, setJustSavedKey] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const keyInputRef = useRef<HTMLInputElement | null>(null);
  const hadNoKeyOnOpenRef = useRef(useAppStore.getState().apiKeys.length === 0);
  const pendingIntent = useOnboardingStore((s) => s.pendingIntent);
  const setPendingIntent = useOnboardingStore((s) => s.setPendingIntent);

  useEffect(() => {
    if (!isOpen) {
      setResetCounter((c) => c + 1);
      setJustSavedKey(false);
    }
  }, [isOpen]);

  /** An unused intent must not leak into a later, unrelated key-vault visit. */
  const handleClose = () => {
    setPendingIntent(null);
    onClose();
  };

  const handleContinue = () => {
    const intent = pendingIntent;
    setPendingIntent(null);
    onClose();
    // Synchronous, inside this click: the intent unlocks AudioContext before any await.
    intent?.run();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={handleClose}
      title={t('components.keyVaultModal.title')}
      icon={<KeyRound className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      closeLabel={t('components.keyVaultModal.close')}
      maxWidthClass="max-w-xl"
      initialFocusRef={hadNoKeyOnOpenRef.current ? keyInputRef : closeButtonRef}
      closeButtonRef={closeButtonRef}
      bodyClassName="flex flex-col gap-4"
    >
      {justSavedKey && (
        <div
          role="status"
          data-testid="key-vault-saved-banner"
          className="lingo-panel-in flex flex-col gap-2.5 rounded-xl border border-[var(--state-success)] bg-[var(--tint-success-bg)] p-3.5 text-xs text-[var(--state-success)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-col gap-0.5 font-medium">
            <span className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('uxOnboarding.keyVault.saved')}</span>
            </span>
            {pendingIntent && (
              <span className="pl-6 font-normal">{t('uxOnboarding.keyVault.continueHint')}</span>
            )}
          </div>
          <button
            type="button"
            data-testid={pendingIntent ? 'key-vault-continue-btn' : 'key-vault-done-btn'}
            onClick={pendingIntent ? handleContinue : handleClose}
            className="lingo-press lingo-focusable min-h-10 max-sm:min-h-11 inline-flex w-full shrink-0 items-center justify-center rounded-xl bg-[var(--state-success-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--on-success)] hover:bg-[var(--state-success-solid-hover)] sm:w-auto"
          >
            {pendingIntent
              ? t('uxOnboarding.keyVault.continue', { label: pendingIntent.label })
              : t('uxOnboarding.keyVault.done')}
          </button>
        </div>
      )}

      <GeminiApiKeyPanel
        resetKey={resetCounter}
        keyInputRef={keyInputRef}
        onKeyAdded={() => setJustSavedKey(true)}
      />

      <DataWhereBlock />
      <p data-testid="key-vault-cost-line" className="text-xs text-[var(--text-secondary)]">
        {t('uxOnboarding.keyVault.costLine', {
          tokens: formatNumber(speakingMinutesToTokens(COST_EXAMPLE_MINUTES)),
        })}
      </p>
    </ModalShell>
  );
}

export default KeyVaultModal;
