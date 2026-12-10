import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSettingsGroupsStore } from './groupsStore';

export interface SettingsGroupProps {
  /** Stable suffix for the DOM ids (`settings-group-<id>`). */
  id: string;
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  children: ReactNode;
}

/**
 * One named group of the Settings page (`UX-NAV-46`). Collapsible: the heading is a disclosure
 * button (`aria-expanded`) so the page reads as a short list of rows instead of one endless scroll;
 * only the group the learner needs first starts open. The content stays mounted while closed, so
 * unsaved input survives a collapse.
 */
export function SettingsGroup({
  id,
  title,
  description,
  tone = 'default',
  children,
}: SettingsGroupProps) {
  const titleId = `settings-group-${id}-title`;
  const panelId = `settings-group-${id}-panel`;
  const descId = `settings-group-${id}-desc`;
  const isOpen = useSettingsGroupsStore((s) => s.open[id] ?? true);
  const toggle = useSettingsGroupsStore((s) => s.toggle);
  return (
    <section
      id={`settings-group-${id}`}
      aria-labelledby={titleId}
      className="flex scroll-mt-24 flex-col gap-3"
    >
      <header className="ll-card flex flex-col gap-0.5 px-4 py-2">
        <h2 id={titleId} className="text-base font-bold tracking-tight">
          <button
            type="button"
            data-testid={`settings-group-toggle-${id}`}
            aria-expanded={isOpen}
            aria-controls={panelId}
            aria-describedby={description ? descId : undefined}
            onClick={() => toggle(id)}
            className={`lingo-focusable flex min-h-11 w-full items-center justify-between gap-3 text-left ${
              tone === 'danger' ? 'text-[var(--state-recording)]' : 'text-[var(--text-primary)]'
            }`}
          >
            <span>{title}</span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform motion-reduce:transition-none ${
                isOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </h2>
        {description && (
          <p id={descId} className="pb-1 text-xs text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </header>
      <div id={panelId} hidden={!isOpen} className={isOpen ? 'flex flex-col gap-3' : 'hidden'}>
        {children}
      </div>
    </section>
  );
}
