import { Mic } from 'lucide-react';
import { useId, useRef } from 'react';
import { t } from '../../../locales';
import { ModalShell } from '../ModalShell';
import { useSuspendMicWhile } from './useSuspendMicWhile';

export interface MicModeSwitchConfirmProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Confirms a hands-free <-> push-to-talk switch mid-session (`UX-STG-12`): it resets the transport
 * (~1s reconnect), so a stray tap must not trigger it.
 */
export function MicModeSwitchConfirm({ isOpen, onCancel, onConfirm }: MicModeSwitchConfirmProps) {
  const descriptionId = useId();
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  useSuspendMicWhile(isOpen, 'mic_mode_confirm');

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      role="alertdialog"
      title={t('uxMic.modeSwitch.title')}
      icon={<Mic className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />}
      descriptionId={descriptionId}
      maxWidthClass="max-w-md"
      initialFocusRef={confirmRef}
      closeOnBackdrop={false}
      hideCloseButton
      bodyClassName=""
      footer={
        <>
          <button
            type="button"
            data-testid="mic-mode-switch-cancel-btn"
            onClick={onCancel}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
          >
            {t('uxMic.modeSwitch.cancel')}
          </button>
          <button
            ref={confirmRef}
            type="button"
            data-testid="mic-mode-switch-confirm-btn"
            onClick={onConfirm}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl bg-[var(--accent-solid-bg)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-solid-hover)] sm:w-auto"
          >
            {t('uxMic.modeSwitch.confirm')}
          </button>
        </>
      }
    >
      <p id={descriptionId} className="text-sm leading-relaxed text-[var(--text-secondary)]">
        {t('uxMic.modeSwitch.body')}
      </p>
    </ModalShell>
  );
}
