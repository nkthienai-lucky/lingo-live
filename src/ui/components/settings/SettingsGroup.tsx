import type { ReactNode } from 'react';

export interface SettingsGroupProps {
  /** Stable suffix for the DOM ids (`settings-group-<id>`). */
  id: string;
  title: string;
  description?: string;
  tone?: 'default' | 'danger';
  children: ReactNode;
}

/**
 * One named group of the Settings page (`UX-NAV-46`): an `h2` + optional description above its
 * cards. Groups are plain stacked sections (the sub-page layout of `UX-NAV-49` is deferred).
 */
export function SettingsGroup({
  id,
  title,
  description,
  tone = 'default',
  children,
}: SettingsGroupProps) {
  const titleId = `settings-group-${id}-title`;
  return (
    <section
      id={`settings-group-${id}`}
      aria-labelledby={titleId}
      className="flex scroll-mt-24 flex-col gap-3"
    >
      <header className="flex flex-col gap-0.5 px-1">
        <h2
          id={titleId}
          className={`text-lg font-bold tracking-tight ${
            tone === 'danger' ? 'text-[var(--state-recording)]' : 'text-[var(--text-primary)]'
          }`}
        >
          {title}
        </h2>
        {description && <p className="text-xs text-[var(--text-secondary)]">{description}</p>}
      </header>
      {children}
    </section>
  );
}
