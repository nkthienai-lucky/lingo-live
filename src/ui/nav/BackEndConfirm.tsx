import { AlertTriangle } from 'lucide-react';
import '../../locales/lazy/nav';
import { useId, useRef } from 'react';
import { t } from '../../locales';
import { ModalShell } from '../components/ModalShell';

export interface BackEndConfirmProps {
  isOpen: boolean;
  /** Keeps the session running. */
  onStay: () => void;
  /** The learner confirmed: only now may the session end. */
  onEnd: () => void;
}

/**
 * Shown when Back (browser, PWA or Android) is pressed during a live session. Back itself never
 * ends the session or reloads the page (`BR-31`); this dialog is the only way out. Focus starts on
 * the safe option ("Ở lại").
 */
export default function BackEndConfirm({ isOpen, onStay, onEnd }: BackEndConfirmProps) {
  const descriptionId = useId();
  const stayRef = useRef<HTMLButtonElement | null>(null);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onStay}
      role="alertdialog"
      title={t('uxNav.backConfirm.title')}
      icon={<AlertTriangle className="h-5 w-5 text-[var(--state-recording)]" aria-hidden="true" />}
      descriptionId={descriptionId}
      maxWidthClass="max-w-md"
      initialFocusRef={stayRef}
      closeOnBackdrop={false}
      hideCloseButton
      bodyClassName=""
      footer={
        <>
          <button
            ref={stayRef}
            type="button"
            data-testid="back-confirm-stay-btn"
            onClick={onStay}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-control-hover)] sm:w-auto"
          >
            {t('uxNav.backConfirm.stay')}
          </button>
          <button
            type="button"
            data-testid="back-confirm-end-btn"
            onClick={onEnd}
            className="lingo-press lingo-focusable min-h-11 inline-flex w-full items-center justify-center rounded-xl bg-[var(--state-recording-btn)] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 sm:w-auto"
          >
            {t('uxNav.backConfirm.end')}
          </button>
        </>
      }
    >
      <p id={descriptionId} className="text-sm leading-relaxed text-[var(--text-secondary)]">
        {t('uxNav.backConfirm.body')}
      </p>
    </ModalShell>
  );
}
