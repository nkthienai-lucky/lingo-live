import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'area[href]',
  'summary',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(', ');

const FIELD_SELECTOR = 'input, textarea, select, [contenteditable]';

const handledEscapeEvents = new WeakSet<KeyboardEvent>();

function isRendered(el: HTMLElement): boolean {
  // `checkVisibility` is absent in older WebViews and jsdom; treat as visible there.
  return typeof el.checkVisibility === 'function' ? el.checkVisibility() : true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      !el.closest('[aria-hidden="true"], [inert], [hidden]') &&
      isRendered(el),
  );
}

interface DialogEntry {
  dialogEl: HTMLElement;
  onClose: () => void;
}

/** Open dialogs, bottom to top. Only the last entry reacts to Esc/Tab (`UX-DS-07`). */
const dialogStack: DialogEntry[] = [];

const inertApplied: Element[] = [];
let savedRootOverflow: string | null = null;

function layerOf(el: HTMLElement): Element | null {
  let node: HTMLElement | null = el;
  while (node && node.parentElement !== document.body) {
    node = node.parentElement;
  }
  return node;
}

/**
 * Re-derives page-level modal side effects from the dialog stack: scroll lock on `<html>` and
 * `inert` on every `<body>` child except the layer holding the top dialog (`UX-DS-06`, `UX-XC-12`).
 * Elements that were already `inert` (e.g. `App`'s own background mask) are never touched, so
 * they keep their state after the dialog closes.
 */
function syncPageLock(): void {
  for (const element of inertApplied) {
    element.removeAttribute('inert');
  }
  inertApplied.length = 0;

  const root = document.documentElement;
  if (dialogStack.length === 0) {
    if (savedRootOverflow !== null) {
      root.style.overflow = savedRootOverflow;
      savedRootOverflow = null;
    }
    return;
  }

  if (savedRootOverflow === null) {
    savedRootOverflow = root.style.overflow;
  }
  root.style.overflow = 'hidden';

  const topLayer = layerOf(dialogStack[dialogStack.length - 1].dialogEl);
  for (const child of Array.from(document.body.children)) {
    // `data-ll-live` hosts the global live regions (toasts); they must stay reachable under a modal.
    if (child === topLayer || child.hasAttribute('inert') || child.hasAttribute('data-ll-live')) {
      continue;
    }
    if (['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(child.tagName)) {
      continue;
    }
    child.setAttribute('inert', '');
    inertApplied.push(child);
  }
}

/**
 * Closes the topmost open dialog (used by back navigation). Returns `true` when a dialog was
 * closed so callers can stop handling the Back press.
 */
export function closeTopDialog(): boolean {
  const top = dialogStack[dialogStack.length - 1];
  if (!top) {
    return false;
  }
  top.onClose();
  return true;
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
 *
 * Also registers the dialog on a global stack so nested dialogs behave (only the top one handles
 * Esc/Tab), locks page scroll, masks the rest of the page with `inert`, and keeps a focused text
 * field visible above the virtual keyboard.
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

    const entry: DialogEntry = {
      dialogEl,
      onClose: () => onCloseRef.current?.(),
    };
    dialogStack.push(entry);
    syncPageLock();

    const focusables = getFocusableElements(dialogEl);
    const initialTarget = initialFocusRef?.current ?? focusables[0] ?? dialogEl;
    if (initialTarget && typeof initialTarget.focus === 'function') {
      initialTarget.focus({ preventScroll: true });
    }

    const isTop = () => dialogStack[dialogStack.length - 1] === entry;

    const handleEscape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        !onCloseRef.current ||
        handledEscapeEvents.has(event) ||
        !isTop()
      ) {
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

      if (event.key !== 'Tab' || !isTop()) {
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

    const revealField = (el: Element | null) => {
      if (el instanceof HTMLElement && el.matches(FIELD_SELECTOR) && dialogEl.contains(el)) {
        el.scrollIntoView?.({ block: 'nearest' });
      }
    };
    const handleFocusIn = (event: FocusEvent) => revealField(event.target as Element);
    const keepFieldVisible = () => revealField(document.activeElement);

    document.addEventListener('keydown', handleDocumentKeyDown);
    window.addEventListener('keydown', handleEscape);
    dialogEl.addEventListener('focusin', handleFocusIn);
    // The virtual keyboard resizes the visual viewport after focus; re-reveal the field then.
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    viewport?.addEventListener('resize', keepFieldVisible);
    return () => {
      document.removeEventListener('keydown', handleDocumentKeyDown);
      window.removeEventListener('keydown', handleEscape);
      dialogEl.removeEventListener('focusin', handleFocusIn);
      viewport?.removeEventListener('resize', keepFieldVisible);
      const idx = dialogStack.indexOf(entry);
      if (idx >= 0) {
        dialogStack.splice(idx, 1);
      }
      syncPageLock();
      if (
        previousActive &&
        previousActive.isConnected &&
        typeof previousActive.focus === 'function'
      ) {
        previousActive.focus({ preventScroll: true });
      }
    };
  }, [isOpen, dialogRef, initialFocusRef]);
}
