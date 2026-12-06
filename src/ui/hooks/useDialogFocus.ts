import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(', ');

const handledEscapeEvents = new WeakSet<KeyboardEvent>();

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && !el.closest('[aria-hidden="true"], [inert], [hidden]'),
  );
}

export interface UseDialogFocusOptions {
  isOpen: boolean;
  dialogRef: RefObject<HTMLElement | null>;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose?: () => void;
}

/**
 * Moves focus into an open modal dialog, traps `Tab` / `Shift+Tab` inside it,
 * closes on `Escape` when `onClose` is provided, and restores focus to the prior
 * `document.activeElement` upon close (`SPEC-UX-01` §5).
 */
export function useDialogFocus({
  isOpen,
  dialogRef,
  initialFocusRef,
  onClose,
}: UseDialogFocusOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const dialogEl = dialogRef.current;
    if (!dialogEl) {
      return;
    }

    const previousActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusables = getFocusableElements(dialogEl);
    const initialTarget = initialFocusRef?.current ?? focusables[0] ?? dialogEl;
    if (initialTarget && typeof initialTarget.focus === 'function') {
      initialTarget.focus();
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !onCloseRef.current || handledEscapeEvents.has(event)) {
        return;
      }
      handledEscapeEvents.add(event);
      event.preventDefault();
      onCloseRef.current();
    };

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleEscape(event);
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const currentFocusables = getFocusableElements(dialogEl);
      if (currentFocusables.length === 0) {
        event.preventDefault();
        dialogEl.focus();
        return;
      }

      const first = currentFocusables[0];
      const last = currentFocusables[currentFocusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || active === dialogEl || !dialogEl.contains(active)) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (active === last || active === dialogEl || !dialogEl.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleDocumentKeyDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown);
      window.removeEventListener('keydown', handleEscape);
      if (
        previousActive &&
        previousActive.isConnected &&
        typeof previousActive.focus === 'function'
      ) {
        previousActive.focus();
      }
    };
  }, [isOpen, dialogRef, initialFocusRef]);
}
