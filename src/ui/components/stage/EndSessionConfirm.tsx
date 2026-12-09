import { LogOut } from 'lucide-react';
import { useId, useRef } from 'react';
import { t } from '../../../locales';
import { ModalShell } from '../ModalShell';

export interface EndSessionConfirmProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Two-step confirmation before ending a live session (`UX-STG-10`): ending spends Evaluator quota
 * (`BR-15`) and cannot be undone. `Enter` confirms (initial focus is on the confirm button), `Esc`
 * keeps the session running.
 */
export function EndSessionConfirm({ isOpen, onCancel, onConfirm }: EndSessionConfirmProps) {
  const descriptionId = useId();
  const confirmRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      role="alertdialog"
      title={t('uxMic.endConfirm.title')}
      icon={<LogOut className="h-5 w-5 text-[var(--state-recording)]" aria-hidden="true" />}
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
            data-testid="end-session-cancel-btn"
            onClick={onCancel}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
          >
            {t('uxMic.endConfirm.cancel')}
          </button>
          <button
            ref={confirmRef}
            type="button"
            data-testid="end-session-confirm-btn"
            onClick={onConfirm}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 sm:w-auto"
          >
            {t('uxMic.endConfirm.confirm')}
          </button>
        </>
      }
    >
      <p id={descriptionId} className="text-sm leading-relaxed text-[var(--text-secondary)]">
        {t('uxMic.endConfirm.body')}
      </p>
    </ModalShell>
  );
}
