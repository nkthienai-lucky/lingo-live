import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { useRef, useState } from 'react';
import { t } from '../../locales';
import { ModalShell } from './ModalShell';

export interface ExamImageZoomProps {
  src: string;
  alt: string;
}

/**
 * Exam picture prompt (`UX-MODE-11`): a tap opens it full size in a `ModalShell` lightbox. The image
 * scrolls inside the dialog, `touch-action` leaves the native pinch gesture to the browser and a
 * button toggles a 2x view for mouse/keyboard users. `alt` is the neutral `imageAltVi`.
 */
export function ExamImageZoom({ src, alt }: ExamImageZoomProps) {
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    setZoomed(false);
    triggerRef.current?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="exam-image-zoom-trigger"
        aria-label={t('uxMode.exam.stimulus.zoomOpen')}
        onClick={() => setOpen(true)}
        className="group relative block w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] lingo-focusable"
      >
        <img src={src} alt={alt} className="max-h-64 w-full object-contain" />
        <span
          aria-hidden="true"
          className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)]/90 px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          {t('uxMode.exam.stimulus.zoomHint')}
        </span>
      </button>
      <ModalShell
        isOpen={open}
        onClose={close}
        title={t('uxMode.exam.stimulus.zoomTitle')}
        closeLabel={t('uxMode.exam.stimulus.zoomClose')}
        closeButtonRef={closeRef}
        initialFocusRef={closeRef}
        dialogTestId="exam-image-lightbox"
        maxWidthClass="max-w-4xl"
        bodyClassName="flex flex-col gap-3"
        footer={
          <button
            type="button"
            data-testid="exam-image-zoom-toggle"
            aria-pressed={zoomed}
            onClick={() => setZoomed((v) => !v)}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] lingo-focusable"
          >
            {zoomed ? (
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {zoomed ? t('uxMode.exam.stimulus.zoomOut') : t('uxMode.exam.stimulus.zoomIn')}
            </span>
          </button>
        }
      >
        <div
          className="max-h-[70dvh] overflow-auto rounded-xl bg-[var(--bg-canvas)]"
          style={{ touchAction: 'pan-x pan-y pinch-zoom' }}
        >
          <img
            src={src}
            alt={alt}
            data-testid="exam-image-lightbox-img"
            className={zoomed ? 'max-w-none' : 'mx-auto max-h-[68dvh] w-auto max-w-full'}
            style={zoomed ? { width: '200%' } : undefined}
          />
        </div>
      </ModalShell>
    </>
  );
}
