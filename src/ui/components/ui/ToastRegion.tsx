import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useToastStore, type ToastItem } from '../../../state/toastStore';
import { InlineAlert } from './InlineAlert';

function ToastEntry({ toast }: { toast: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  useEffect(() => {
    if (toast.ttlMs <= 0) {
      return;
    }
    const timer = setTimeout(() => dismiss(toast.id), toast.ttlMs);
    return () => clearTimeout(timer);
  }, [dismiss, toast.id, toast.ttlMs]);

  return (
    <div data-testid="toast-item" className="pointer-events-auto">
      <InlineAlert
        tone={toast.tone}
        role="status"
        onDismiss={() => dismiss(toast.id)}
        className="shadow-lg"
      >
        {toast.message}
      </InlineAlert>
    </div>
  );
}

export const LIVE_ROOT_ID = 'll-live-root';

/**
 * The always-present `<body>` child that hosts live regions. It is excluded from the page-level
 * `inert` mask (`data-ll-live`, see `syncPageLock`) so toasts stay readable and clickable while a
 * modal is open. `index.html` ships it empty; this creates it when missing (tests, other shells).
 */
function ensureLiveRoot(): HTMLElement {
  let root = document.getElementById(LIVE_ROOT_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = LIVE_ROOT_ID;
    document.body.appendChild(root);
  }
  root.setAttribute('data-ll-live', '');
  return root;
}

/**
 * The one global live region of the app (`UX-DS-22`). It stays mounted so screen readers register it
 * before the first message; toasts are always `polite` so they never talk over the AI voice.
 */
export function ToastRegion() {
  const toasts = useToastStore((s) => s.toasts);
  const [liveRoot] = useState(ensureLiveRoot);
  return createPortal(
    <div
      data-testid="toast-region"
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] mx-auto flex w-full max-w-md flex-col gap-2 px-4 sm:bottom-6"
    >
      {toasts.map((toast) => (
        <ToastEntry key={toast.id} toast={toast} />
      ))}
    </div>,
    liveRoot,
  );
}
