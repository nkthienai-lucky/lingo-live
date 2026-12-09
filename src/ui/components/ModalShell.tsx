import { X } from 'lucide-react';
import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  headerBadge?: ReactNode;
  closeLabel?: string;
  maxWidthClass?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeButtonRef?: RefObject<HTMLButtonElement | null>;
  dialogTestId?: string;
  bodyClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Shared accessible modal primitive (`SPEC-UX-01` §5):
 * - Backdrop blur + sticky header + scrollable body + optional sticky footer
 * - Focus trapping, Escape close, and focus restoration via `useDialogFocus`
 * - Guaranteed `tabIndex={-1}` and uniform `min-h-11 min-w-11` close target
 */
export function ModalShell({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  headerBadge,
  closeLabel = 'Đóng',
  maxWidthClass = 'max-w-xl',
  initialFocusRef,
  closeButtonRef,
  dialogTestId,
  bodyClassName = 'flex flex-col gap-4',
  footer,
  children,
}: ModalShellProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef,
    onClose,
  });

  if (!isOpen) {
    return null;
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="lingo-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={dialogTestId}
        className={`lingo-modal-in flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-white/10 shadow-2xl focus:outline-none`}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <div className="flex min-w-0 items-start gap-3">
            {icon && (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                {icon}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id={titleId}
                  className="text-base font-semibold leading-snug text-[var(--text-primary)] sm:text-lg"
                >
                  {title}
                </h2>
                {headerBadge}
              </div>
              {subtitle && (
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
              )}
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className={`flex-1 overflow-y-auto px-5 py-4 ${bodyClassName}`}>{children}</div>

        {footer && (
          <footer className="grid shrink-0 grid-cols-1 gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 max-sm:[&>button]:w-full sm:flex sm:items-center sm:justify-end sm:gap-2.5">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}

export default ModalShell;
