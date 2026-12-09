import { MoreHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../../../locales';

export interface StageDockMenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  /** Set for a single-choice entry (mic mode): rendered as `menuitemradio`. */
  checked?: boolean;
  testId?: string;
}

export interface StageDockMenuProps {
  items: ReadonlyArray<StageDockMenuItem>;
  buttonClassName: string;
}

/**
 * The dock's "⋯" overflow menu (`UX-STG-05`): secondary actions live here so the dock keeps one
 * primary mic and at most two quick buttons per side. A real `menu`: focus moves into it, arrows
 * move between items, Esc/outside click close it and Esc is swallowed so it cannot also end the session.
 */
export function StageDockMenu({ items, buttonClassName }: StageDockMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    rootRef.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  if (items.length === 0) {
    return null;
  }

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onKeyDown={(event) => {
        if (!open) {
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          close(true);
          return;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const nodes = Array.from(
            rootRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [],
          );
          const at = nodes.indexOf(document.activeElement as HTMLButtonElement);
          const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length;
          nodes[next]?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        data-testid="stage-dock-more-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t('uxMode.dock.more')}
        onClick={() => setOpen((prev) => !prev)}
        className={buttonClassName}
      >
        <MoreHorizontal className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <span>{t('uxMode.dock.moreShort')}</span>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t('uxMode.dock.more')}
          className="absolute bottom-full right-0 z-30 mb-2 flex min-w-48 flex-col gap-0.5 rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] p-1 [box-shadow:var(--shadow-card)]"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              data-testid={item.testId}
              onClick={() => {
                close(false);
                item.onSelect();
              }}
              className="lingo-focusable min-h-11 rounded-lg px-3 py-2 text-start text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
