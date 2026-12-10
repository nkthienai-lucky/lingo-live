import { useState } from 'react';
import { t } from '../../../locales';
import { useSettingsGroupsStore } from './groupsStore';

const GROUP_IDS = [
  'connect',
  'speaking',
  'a11y',
  'appearance',
  'data',
  'content',
  'advanced',
  'danger',
] as const;
type GroupId = (typeof GROUP_IDS)[number];

const TITLE_KEYS = {
  connect: 'uxSettings.groups.connect.title',
  speaking: 'uxSettings.groups.speaking.title',
  a11y: 'uxSettings.groups.a11y.title',
  appearance: 'uxSettings.groups.appearance.title',
  data: 'uxSettings.groups.data.title',
  content: 'uxSettings.groups.content.title',
  advanced: 'uxSettings.groups.advanced.title',
  danger: 'uxSettings.groups.danger.title',
} as const satisfies Record<GroupId, string>;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Jump list to the eight Settings groups (`UX-NAV-49`): a sticky side list from `lg`, a scrollable
 * chip row on phones. Plain buttons (no hash routing) that scroll to the group and move focus to its
 * heading, so keyboard and screen-reader users land where they asked.
 */
export function SettingsNav() {
  const [current, setCurrent] = useState<GroupId>('connect');

  const jump = (id: GroupId) => {
    setCurrent(id);
    useSettingsGroupsStore.getState().openGroup(id);
    const section = document.getElementById(`settings-group-${id}`);
    section?.scrollIntoView?.({
      block: 'start',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
    const heading = document.getElementById(`settings-group-${id}-title`);
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  };

  return (
    <nav
      aria-label={t('uxSettings.nav.label')}
      data-testid="settings-nav"
      className="lg:sticky lg:top-6 lg:self-start"
    >
      <ul className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
        {GROUP_IDS.map((id) => (
          <li key={id} className="shrink-0">
            <button
              type="button"
              data-testid={`settings-nav-${id}`}
              aria-current={current === id ? 'true' : undefined}
              onClick={() => jump(id)}
              className={`lingo-press lingo-focusable min-h-11 inline-flex w-full items-center whitespace-nowrap rounded-xl border px-3.5 py-2 text-left text-xs font-semibold lg:min-h-10 ${
                current === id
                  ? 'border-[var(--accent-text)]/50 bg-[var(--tint-brand-bg)] text-[var(--accent-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t(TITLE_KEYS[id])}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
