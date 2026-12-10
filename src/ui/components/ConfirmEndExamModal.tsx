import '../../locales/lazy/components';
import { AlertTriangle } from 'lucide-react';
import { useId, useRef } from 'react';
import { t } from '../../locales';
import { formatClock } from '../utils/formatClock';
import { ModalShell } from './ModalShell';

export interface ConfirmEndExamModalProps {
  isOpen: boolean;
  completedCount: number;
  totalCount: number;
  /** Strict exam: the clock keeps running behind the dialog, so show what is left (`UX-MODE-08`). */
  strict?: boolean;
  remainingSec?: number;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Accessible confirmation dialog shown when ending an incomplete Exam Sim early (`SPEC-UX-01` §4).
 * Built on `ModalShell` as an `alertdialog`: the safe "continue" action takes initial focus, Esc
 * cancels, and a stray backdrop tap never submits or dismisses the exam.
 */
export function ConfirmEndExamModal({
  isOpen,
  completedCount,
  totalCount,
  strict = false,
  remainingSec = 0,
  onCancel,
  onConfirm,
}: ConfirmEndExamModalProps) {
  const descriptionId = useId();
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      role="alertdialog"
      title={t('components.confirmEndExamModal.title')}
      icon={<AlertTriangle className="h-5 w-5 text-[var(--state-waiting)]" aria-hidden="true" />}
      descriptionId={descriptionId}
      maxWidthClass="max-w-md"
      initialFocusRef={cancelButtonRef}
      closeOnBackdrop={false}
      hideCloseButton
      bodyClassName=""
      footer={
        <>
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
          >
            {t('components.confirmEndExamModal.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 sm:w-auto"
          >
            {t('components.confirmEndExamModal.confirm')}
          </button>
        </>
      }
    >
      <div id={descriptionId} className="flex flex-col gap-2">
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          {t('uxMode.exam.confirm.body', {
            completed: completedCount,
            total: totalCount,
            current: Math.min(completedCount + 1, Math.max(1, totalCount)),
          })}
        </p>
        <p
          data-testid="exam-confirm-clock-note"
          className="text-sm font-semibold text-[var(--text-primary)]"
        >
          {strict
            ? t('uxMode.exam.confirm.strictClock', { time: formatClock(remainingSec) })
            : t('uxMode.exam.confirm.practiceClock')}
        </p>
      </div>
    </ModalShell>
  );
}
