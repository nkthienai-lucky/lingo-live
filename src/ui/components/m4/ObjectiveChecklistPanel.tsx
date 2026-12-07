import { ChevronDown, ChevronUp, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { useSessionStore } from '../../../state/sessionStore';

/**
 * Lazy-loaded Live Objective Checklist (`SPEC-P4-M4` §4.2):
 * renders scenario `objectiveChecklist` items with interactive checkboxes,
 * always visible side-by-side on Desktop and 1-tap collapsible on Mobile.
 */
export function ObjectiveChecklistPanel() {
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const checkedObjectives = useSessionStore((s) => s.checkedObjectives);
  const autoCheckedObjectives = useSessionStore((s) => s.autoCheckedObjectives);
  const toggleObjectiveChecked = useSessionStore((s) => s.toggleObjectiveChecked);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const objectives = activeScenario?.objectiveChecklist ?? [];
  if (objectives.length === 0) {
    return null;
  }

  const completedCount = objectives.filter((_, idx) => Boolean(checkedObjectives[idx])).length;
  const completionPct = Math.round((completedCount / objectives.length) * 100);

  return (
    <section
      aria-label="Mục tiêu cần đạt"
      data-testid="objective-checklist-panel"
      className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 [box-shadow:var(--shadow-card)]"
    >
      <div className="hidden items-center justify-between gap-2 lg:flex">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <ListChecks className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
          <span>Mục tiêu cần đạt</span>
        </div>
        <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
          {completedCount}/{objectives.length}
        </span>
      </div>

      <button
        type="button"
        data-testid="objective-checklist-toggle"
        aria-expanded={mobileExpanded}
        onClick={() => setMobileExpanded((prev) => !prev)}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-sm font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] lg:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-[var(--state-success)]" aria-hidden="true" />
          <span className="tabular-nums">
            Mục tiêu cần đạt ({completedCount}/{objectives.length})
          </span>
        </span>
        {mobileExpanded ? (
          <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        )}
      </button>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-recessed)]"
      >
        <div
          style={{ width: `${completionPct}%` }}
          className="h-full rounded-full bg-[var(--state-success)] transition-all duration-200"
        />
      </div>

      <ul className={`${mobileExpanded ? 'flex' : 'hidden'} flex-col gap-2 lg:flex`}>
        {objectives.map((item, idx) => {
          const checked = Boolean(checkedObjectives[idx]);
          const autoInfo = autoCheckedObjectives[idx];
          return (
            <li key={`${idx}-${item.slice(0, 20)}`}>
              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 text-xs text-[var(--text-primary)] transition-colors ${
                  checked
                    ? 'border-[var(--state-success)] bg-[var(--tint-success-bg)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleObjectiveChecked(idx)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border-control)] accent-[var(--state-success)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]"
                />
                <span className="flex flex-1 flex-wrap items-center justify-between gap-1.5">
                  <span className={checked ? 'line-through text-[var(--text-secondary)]' : ''}>
                    {item}
                  </span>
                  {checked && autoInfo && (
                    <span
                      data-testid={`objective-auto-badge-${idx}`}
                      className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--state-success)]"
                    >
                      AI xác nhận · {Math.round(autoInfo.confidence * 100)}%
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
