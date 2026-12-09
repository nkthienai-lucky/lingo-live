import { useRef, type ComponentType, type KeyboardEvent } from 'react';
import { t } from '../../../locales';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>;
  /** Shown as a pill when > 0; also read by screen readers via an `sr-only` suffix. */
  badgeCount?: number;
}

export interface TabsProps<T extends string> {
  /** Tab/panel ids are `${idPrefix}-tab-${id}` / `${idPrefix}-panel-${id}`; the caller renders panels. */
  idPrefix: string;
  ariaLabel: string;
  tabs: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  className?: string;
}

const TAB_BASE =
  'lingo-press lingo-focusable min-h-11 min-w-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-xs font-medium md:gap-2 md:px-3.5 md:text-sm';
const TAB_ON =
  'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]';
const TAB_OFF =
  'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/50 hover:text-[var(--text-primary)]';

const BADGE_ON = 'bg-[var(--tint-brand-bg)] text-[var(--accent-text)]';
const BADGE_OFF = 'bg-[var(--bg-surface)] text-[var(--text-secondary)]';

/** WAI-ARIA tablist with roving tabindex, arrow/Home/End keys and SR-readable badge counts (`UX-DS-24`). */
export function Tabs<T extends string>({
  idPrefix,
  ariaLabel,
  tabs,
  value,
  onChange,
  className = '',
}: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null || !tabs[next]) return;
    event.preventDefault();
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 ${className}`.trim()}
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        const Icon = tab.icon;
        const count = tab.badgeCount ?? 0;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            id={`${idPrefix}-tab-${tab.id}`}
            role="tab"
            type="button"
            tabIndex={selected ? 0 : -1}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={`${TAB_BASE} ${selected ? TAB_ON : TAB_OFF}`}
          >
            {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span className="truncate">{tab.label}</span>
            {count > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className={`shrink-0 tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                    selected ? BADGE_ON : BADGE_OFF
                  }`}
                >
                  {count}
                </span>
                <span className="sr-only">{`, ${t('uxPrimitives.tabs.badgeCount', { count })}`}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
