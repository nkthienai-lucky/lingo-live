import { AlertTriangle } from 'lucide-react';
import { useId, useRef } from 'react';
import { t } from '../../locales';
import { useDialogFocus } from '../hooks/useDialogFocus';

export interface ConfirmEndExamModalProps {
  isOpen: boolean;
  completedCount: number;
  totalCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Accessible confirmation dialog shown when ending an incomplete Exam Sim early (`SPEC-UX-01` §4).
 * Uses `ModalShell` visual structure while preserving `cancelButtonRef` as the initial/first focusable control.
 */
export function ConfirmEndExamModal({
  isOpen,
  completedCount,
  totalCount,
  onCancel,
  onConfirm,
}: ConfirmEndExamModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef: cancelButtonRef,
    onClose: onCancel,
  });

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl focus:outline-none"
      >
        <header className="flex shrink-0 items-start gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--state-waiting)]/40 bg-[var(--tint-wait-bg)]">
            <AlertTriangle className="h-5 w-5 text-[var(--state-waiting)]" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-base font-semibold leading-snug text-[var(--text-primary)] sm:text-lg"
            >
              {t('components.confirmEndExamModal.title')}
            </h2>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {t('components.confirmEndExamModal.incompleteWarning', {
              completed: completedCount,
              total: totalCount,
            })}
          </p>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            {t('components.confirmEndExamModal.cancel')}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            className="min-h-11 rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
          >
            {t('components.confirmEndExamModal.confirm')}
          </button>
        </footer>
      </div>
    </div>
  );
}
