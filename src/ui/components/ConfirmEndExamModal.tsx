import { AlertTriangle } from 'lucide-react';
import { useRef } from 'react';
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
 * Accessible confirmation dialog shown when ending an incomplete TOEIC Exam Sim early (`SPEC-UX-01` §4).
 */
export function ConfirmEndExamModal({
  isOpen,
  completedCount,
  totalCount,
  onCancel,
  onConfirm,
}: ConfirmEndExamModalProps) {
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-end-exam-title"
        className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl focus:outline-none"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--state-waiting)]"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1.5">
            <h2
              id="confirm-end-exam-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {t('components.confirmEndExamModal.title')}
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {t('components.confirmEndExamModal.incompleteWarning', {
                completed: completedCount,
                total: totalCount,
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            {t('components.confirmEndExamModal.cancel')}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            className="rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-[var(--state-ai-speaking)]"
          >
            {t('components.confirmEndExamModal.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
