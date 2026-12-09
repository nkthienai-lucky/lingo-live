import { X } from 'lucide-react';
import {
  useId,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../locales';
import { closeTopDialog, useDialogFocus } from '../hooks/useDialogFocus';

/** Back handling closes the top dialog through this wrapper so `useDialogFocus` stays in this chunk (`WP-2.7`). */
export function closeTopModal(): boolean {
  return closeTopDialog();
}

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
  /** `alertdialog` for confirmations that interrupt the user (`ConfirmEndExamModal`). */
  role?: 'dialog' | 'alertdialog';
  /** Id of the element inside `children` that describes the dialog (`aria-describedby`). */
  descriptionId?: string;
  /** Tapping the dim backdrop closes the dialog (default). Disable for destructive confirmations. */
  closeOnBackdrop?: boolean;
  /** Hide the header "X" for dialogs whose footer already offers an explicit cancel. */
  hideCloseButton?: boolean;
  /** `sheet` anchors the panel to the bottom edge on mobile (used by `ui/Sheet`). */
  placement?: 'center' | 'sheet';
  children: ReactNode;
}

/**
 * Shared accessible modal primitive (`SPEC-UX-01` §5):
 * - Rendered in a portal on `document.body`, so ancestor transforms/`inert` never affect it
 * - Backdrop closes only when both press and release land on it (drag-select safe)
 * - Focus trapping, top-of-stack Escape, scroll lock and background `inert` via `useDialogFocus`
 * - Sticky header + scrollable body + optional sticky footer, height in `dvh`
 * - Guaranteed `tabIndex={-1}` and uniform `min-h-11 min-w-11` close target
 */
export function ModalShell({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  headerBadge,
  closeLabel,
  maxWidthClass = 'max-w-xl',
  initialFocusRef,
  closeButtonRef,
  dialogTestId,
  bodyClassName = 'flex flex-col gap-4',
  footer,
  role = 'dialog',
  descriptionId,
  closeOnBackdrop = true,
  hideCloseButton = false,
  placement = 'center',
  children,
}: ModalShellProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const pressedOnBackdropRef = useRef(false);

  useDialogFocus({
    isOpen,
    dialogRef,
    initialFocusRef,
    onClose,
  });

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const handleBackdropPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    pressedOnBackdropRef.current = event.target === event.currentTarget;
  };

  const isSheet = placement === 'sheet';

  return createPortal(
    <div
      onPointerDown={handleBackdropPointerDown}
      onClick={(e) => {
        const pressedOnBackdrop = pressedOnBackdropRef.current;
        pressedOnBackdropRef.current = false;
        if (closeOnBackdrop && pressedOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`lingo-backdrop-in fixed inset-0 z-50 flex justify-center bg-[var(--scrim,rgb(2_6_23/0.7))] p-3 backdrop-blur-sm max-sm:backdrop-blur-none sm:p-4 ${
        isSheet ? 'items-end max-sm:p-0 sm:items-center' : 'items-center'
      }`}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-testid={dialogTestId}
        className={`lingo-modal-in flex max-h-[min(90dvh,calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] ring-1 ring-[var(--ring-inset-highlight,rgb(255_255_255/0.1))] shadow-2xl focus:outline-none ${
          isSheet ? 'max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]' : ''
        }`}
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

          {!hideCloseButton && (
            <button
              ref={closeButtonRef}
              type="button"
              aria-label={closeLabel ?? t('uxOverlay.modal.close')}
              onClick={onClose}
              className="lingo-press lingo-focusable min-h-11 min-w-11 inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </header>

        <div className={`flex-1 overflow-y-auto overscroll-contain px-5 py-4 ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <footer className="grid shrink-0 grid-cols-1 gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 max-sm:[&>button]:w-full sm:flex sm:items-center sm:justify-end sm:gap-2.5">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

export default ModalShell;
