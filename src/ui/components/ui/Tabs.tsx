import { useRef, type ComponentType, type KeyboardEvent } from 'react';
import type { ModeFamily } from '../../../core/scoring/modeFamily';
import { t } from '../../../locales';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>;
  /** Shown as a pill when > 0; also read by screen readers via an `sr-only` suffix. */
  badgeCount?: number;
  /** `tiles` variant only: one short decorative line under the label (hidden on phones and from the tab's name). */
  hint?: string;
  /** `tiles` variant only: mode-family colour pair of the tile (identification, not state). */
  tone?: ModeFamily;
}

export interface TabsProps<T extends string> {
  /** Tab/panel ids are `${idPrefix}-tab-${id}` / `${idPrefix}-panel-${id}`; the caller renders panels. */
  idPrefix: string;
  ariaLabel: string;
  tabs: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  className?: string;
  /**
   * `pill` (default): segmented row. `tiles` (`UX-1.7`, Explore): sticker tiles with an icon
   * disc and a hint; the selected tile takes its family colour pair and the sticker shadow.
   */
  variant?: 'pill' | 'tiles';
}

const TAB_BASE =
  'lingo-press lingo-focusable min-h-11 min-w-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-xs font-medium md:gap-2 md:px-3.5 md:text-sm';
const TAB_ON =
  'bg-[var(--bg-surface)] text-[var(--accent-text)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]';
const TAB_OFF =
  'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/50 hover:text-[var(--text-primary)]';

const TILE_BASE =
  'lingo-press lingo-focusable group relative flex min-h-11 min-w-0 flex-col items-center gap-1.5 rounded-2xl border-[length:var(--border-sticker)] px-2 py-2.5 text-center sm:flex-row sm:gap-3 sm:px-3.5 sm:py-3 sm:text-left';
const TILE_OFF =
  'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--sticker-border-color)]';
const TILE_TONE: Record<ModeFamily, { on: string; disc: string; hint: string }> = {
  talk: {
    on: 'border-[var(--sticker-border-color)] bg-[var(--family-talk-bg)] text-[var(--family-talk-fg)] [box-shadow:var(--shadow-sticker)]',
    disc: 'bg-[var(--family-talk-bg)] text-[var(--family-talk-fg)]',
    hint: 'text-[var(--family-talk-fg)]',
  },
  sound: {
    on: 'border-[var(--sticker-border-color)] bg-[var(--family-sound-bg)] text-[var(--family-sound-fg)] [box-shadow:var(--shadow-sticker)]',
    disc: 'bg-[var(--family-sound-bg)] text-[var(--family-sound-fg)]',
    hint: 'text-[var(--family-sound-fg)]',
  },
  exam: {
    on: 'border-[var(--sticker-border-color)] bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)] [box-shadow:var(--shadow-sticker)]',
    disc: 'bg-[var(--family-exam-bg)] text-[var(--family-exam-fg)]',
    hint: 'text-[var(--family-exam-fg)]',
  },
  reflex: {
    on: 'border-[var(--sticker-border-color)] bg-[var(--family-reflex-bg)] text-[var(--family-reflex-fg)] [box-shadow:var(--shadow-sticker)]',
    disc: 'bg-[var(--family-reflex-bg)] text-[var(--family-reflex-fg)]',
    hint: 'text-[var(--family-reflex-fg)]',
  },
};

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
  variant = 'pill',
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
      data-variant={variant}
      className={
        variant === 'tiles'
          ? className
          : `rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1.5 ${className}`.trim()
      }
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        const Icon = tab.icon;
        const count = tab.badgeCount ?? 0;
        const tone = tab.tone ?? 'talk';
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
            className={
              variant === 'tiles'
                ? `${TILE_BASE} ${selected ? TILE_TONE[tone].on : TILE_OFF}`
                : `${TAB_BASE} ${selected ? TAB_ON : TAB_OFF}`
            }
          >
            {variant === 'tiles' ? (
              <>
                {Icon && (
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10 ${
                      selected
                        ? 'bg-[var(--ink)] text-[var(--on-ink)]'
                        : `${TILE_TONE[tone].disc} transition-transform duration-[var(--dur-fast)] group-hover:-rotate-6`
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-xs font-bold sm:text-sm">{tab.label}</span>
                  {tab.hint && (
                    <span
                      aria-hidden="true"
                      className={`truncate text-2xs font-medium max-sm:hidden ${
                        selected ? TILE_TONE[tone].hint : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {tab.hint}
                    </span>
                  )}
                </span>
              </>
            ) : (
              <>
                {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                <span className="truncate">{tab.label}</span>
              </>
            )}
            {count > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className={`shrink-0 tabular-nums rounded-full px-1.5 py-0.5 text-2xs font-semibold leading-none ${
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
