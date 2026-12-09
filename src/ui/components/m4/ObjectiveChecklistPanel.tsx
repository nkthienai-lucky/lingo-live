import { ChevronDown, ChevronUp, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { t } from '../../../locales';
import { useSessionStore } from '../../../state/sessionStore';

/**
 * Lazy-loaded Live Objective Checklist (`SPEC-P4-M4` §4.2):
 * renders scenario `objectiveChecklist` items with interactive checkboxes,
 * always visible side-by-side on Desktop and 1-tap collapsible on Mobile.
 */
export interface ObjectiveChecklistPanelProps {
  /** Start with the list open on mobile (used inside `StageContextRail`, which already collapses). */
  defaultExpanded?: boolean;
}

export function ObjectiveChecklistPanel({ defaultExpanded = false }: ObjectiveChecklistPanelProps) {
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const checkedObjectives = useSessionStore((s) => s.checkedObjectives);
  const autoCheckedObjectives = useSessionStore((s) => s.autoCheckedObjectives);
  const toggleObjectiveChecked = useSessionStore((s) => s.toggleObjectiveChecked);
  const [mobileExpanded, setMobileExpanded] = useState(defaultExpanded);

  const objectives = activeScenario?.objectiveChecklist ?? [];
  if (objectives.length === 0) {
    return null;
  }

  const completedCount = objectives.filter((_, idx) => Boolean(checkedObjectives[idx])).length;
  const completionPct = Math.round((completedCount / objectives.length) * 100);

  return (
    <section
      aria-label={t('uxStage.objectives.title')}
      data-testid="objective-checklist-panel"
      className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)]/75 bg-[var(--bg-surface)]/75 p-3.5"
    >
      <div className="hidden items-center justify-between gap-2 lg:flex">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          <ListChecks className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
          <span>{t('uxStage.objectives.title')}</span>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-recessed)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)]">
          <span className="tabular-nums">
            {t('uxStage.objectives.count', { done: completedCount, total: objectives.length })}
          </span>
          <span
            aria-hidden="true"
            className="inline-block h-1.5 w-12 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
          >
            <span
              style={{ transform: `scaleX(${completionPct / 100})` }}
              className="block h-full w-full origin-left rounded-full bg-[var(--state-success)] transition-transform duration-200"
            />
          </span>
        </span>
      </div>

      <button
        type="button"
        data-testid="objective-checklist-toggle"
        aria-expanded={mobileExpanded}
        onClick={() => setMobileExpanded((prev) => !prev)}
        className="lingo-focusable flex min-h-11 w-full items-center justify-between gap-2 rounded-xl text-left text-sm font-semibold text-[var(--text-primary)] lg:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
          <span>{t('uxStage.objectives.title')}</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-recessed)] px-2.5 py-0.5 tabular-nums text-xs font-medium text-[var(--text-secondary)]">
            <span>
              {t('uxStage.objectives.count', { done: completedCount, total: objectives.length })}
            </span>
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-8 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
            >
              <span
                style={{ transform: `scaleX(${completionPct / 100})` }}
                className="block h-full w-full origin-left rounded-full bg-[var(--state-success)] transition-transform duration-200"
              />
            </span>
          </span>
          {mobileExpanded ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
          )}
        </span>
      </button>

      <ul className={`${mobileExpanded ? 'flex lingo-panel-in' : 'hidden'} flex-col gap-1 lg:flex`}>
        {objectives.map((item, idx) => {
          const checked = Boolean(checkedObjectives[idx]);
          const autoInfo = autoCheckedObjectives[idx];
          return (
            <li key={`${idx}-${item.slice(0, 20)}`}>
              <label
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)] transition-colors ${
                  checked ? 'bg-[var(--tint-success-bg)]/60' : 'hover:bg-[var(--bg-elevated)]/60'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleObjectiveChecked(idx)}
                  className="h-5 w-5 shrink-0 rounded border-[var(--border-control)] accent-[var(--state-success)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                />
                <span className="flex flex-1 flex-wrap items-center justify-between gap-1.5">
                  <span className={checked ? 'line-through text-[var(--text-secondary)]' : ''}>
                    {item}
                  </span>
                  {checked && autoInfo && (
                    <span
                      data-testid={`objective-auto-badge-${idx}`}
                      className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--state-success)]"
                    >
                      {t('uxStage.objectives.autoConfirmed', {
                        pct: Math.round(autoInfo.confidence * 100),
                      })}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default ObjectiveChecklistPanel;
