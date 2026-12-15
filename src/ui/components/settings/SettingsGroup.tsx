import { ChevronDown, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSettingsGroupsStore } from './groupsStore';

export interface SettingsGroupProps {
  /** Stable suffix for the DOM ids (`settings-group-<id>`). */
  id: string;
  title: string;
  /** Short explanation, shown at the top of the opened group. */
  description?: string;
  /** One-line summary of the current values, so a closed row already answers "what is it set to?". */
  summary?: string;
  icon: LucideIcon;
  tone?: 'default' | 'danger';
  children: ReactNode;
}

/**
 * One row of the Settings list (`UX-NAV-46`). The row and its content are ONE surface: the heading
 * is a disclosure button (`aria-expanded`) made of an icon, the title and a live summary of the
 * current values, and opening it reveals the controls right below, inside the same card. Rows are
 * stacked by `SettingsGroupList`, so the whole page reads as a single calm list. The content stays
 * mounted while closed, so unsaved input survives a collapse.
 */
export function SettingsGroup({
  id,
  title,
  description,
  summary,
  icon: Icon,
  tone = 'default',
  children,
}: SettingsGroupProps) {
  const titleId = `settings-group-${id}-title`;
  const nameId = `settings-group-${id}-name`;
  const panelId = `settings-group-${id}-panel`;
  const summaryId = `settings-group-${id}-summary`;
  const isOpen = useSettingsGroupsStore((s) => s.open[id] ?? true);
  // A closed group's body is only built once the group is first opened, then kept (unsaved input
  // still survives a collapse). Settings used to build all eight bodies on every visit (`UX-PERF-16`).
  const [hasOpened, setHasOpened] = useState(isOpen);
  if (isOpen && !hasOpened) {
    setHasOpened(true);
  }
  const toggle = useSettingsGroupsStore((s) => s.toggle);
  const danger = tone === 'danger';
  return (
    <section id={`settings-group-${id}`} aria-labelledby={nameId} className="scroll-mt-24">
      <h2 id={titleId} className="text-[15px] font-semibold tracking-tight">
        <button
          type="button"
          data-testid={`settings-group-toggle-${id}`}
          aria-expanded={isOpen}
          aria-controls={panelId}
          aria-describedby={summary ? summaryId : undefined}
          onClick={() => toggle(id)}
          className="lingo-focusable flex min-h-[3.75rem] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[var(--bg-elevated)]/60"
        >
          <span
            aria-hidden="true"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              danger
                ? 'bg-[var(--tint-rec-bg)] text-[var(--state-recording)]'
                : 'bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
            }`}
          >
            <Icon className="h-[18px] w-[18px]" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span
              id={nameId}
              className={danger ? 'text-[var(--state-recording)]' : 'text-[var(--text-primary)]'}
            >
              {title}
            </span>
            {summary && (
              <span
                id={summaryId}
                data-testid={`settings-group-summary-${id}`}
                className="truncate text-xs font-normal text-[var(--text-secondary)]"
              >
                {summary}
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform motion-reduce:transition-none ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div
        id={panelId}
        hidden={!isOpen}
        className={isOpen ? 'flex flex-col gap-5 px-4 pb-5 pt-1' : 'hidden'}
      >
        {hasOpened && (
          <>
            {description && <p className="text-xs text-[var(--text-secondary)]">{description}</p>}
            {children}
          </>
        )}
      </div>
    </section>
  );
}

/** All Settings rows inside ONE rounded surface, separated by hairlines. */
export function SettingsGroupList({ children }: { children: ReactNode }) {
  return (
    <div className="ll-card flex flex-col divide-y divide-[var(--border-subtle)] overflow-hidden !p-0">
      {children}
    </div>
  );
}
