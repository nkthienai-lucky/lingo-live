import { AlertTriangle } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { ModalShell } from '../ModalShell';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  cancelLabel: string;
  confirmLabel: string;
  confirmTestId?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
}

/**
 * Destructive-action confirmation as an `alertdialog`: focus starts on the safe "cancel" button and
 * a stray backdrop tap never confirms (`ModalShell`, same contract as `ConfirmEndExamModal`).
 */
export function ConfirmDialog({
  isOpen,
  title,
  cancelLabel,
  confirmLabel,
  confirmTestId,
  busy = false,
  onCancel,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      role="alertdialog"
      title={title}
      icon={<AlertTriangle className="h-5 w-5 text-[var(--state-waiting)]" aria-hidden="true" />}
      descriptionId={descriptionId}
      maxWidthClass="max-w-md"
      initialFocusRef={cancelRef}
      closeOnBackdrop={false}
      hideCloseButton
      bodyClassName=""
      footer={
        <>
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid={confirmTestId}
            disabled={busy}
            onClick={onConfirm}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 sm:w-auto"
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div
        id={descriptionId}
        className="flex flex-col gap-2 text-sm leading-relaxed text-[var(--text-secondary)]"
      >
        {children}
      </div>
    </ModalShell>
  );
}
