import { Lightbulb, ListChecks, MessageSquareQuote } from 'lucide-react';
import { useMemo, useState } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { useSessionStore } from '../../../state/sessionStore';
import { isRubyAstLanguage } from '../../utils/languageHelpers';
import { GuidedTemplatesBar } from '../GuidedTemplatesBar';
import { ObjectiveChecklistPanel } from '../m4/ObjectiveChecklistPanel';
import { RubyText } from '../RubyText';
import { Tabs, type TabItem } from '../ui/Tabs';

type RailTab = 'objectives' | 'hints' | 'templates';

export interface StageContextRailProps {
  /** Include the "Mẫu câu" tab (Beginner scaffolding). Off when the Stage shows templates elsewhere. */
  showTemplates?: boolean;
}

/**
 * One tabbed "Context Rail" for the secondary cards that used to stack above the mic
 * (Objectives, static hints, guided templates) so the learner faces a single panel at a time
 * (`UX-STG-29`). Tabs with no content are left out and a lone section renders without a tab strip.
 * Not mounted by `StageScreen` yet — `WP-2.5` places it.
 */
export function StageContextRail({ showTemplates = false }: StageContextRailProps) {
  const activeScenario = useSessionStore((s) => s.activeScenario);
  const activeLanguage = useSessionStore((s) => s.activeLanguage);
  const languageRegistry = useAppStore((s) => s.languageRegistry);
  const isRubyAst = isRubyAstLanguage(languageRegistry, activeLanguage);
  const [selected, setSelected] = useState<RailTab>('objectives');

  const objectiveCount = activeScenario?.objectiveChecklist?.length ?? 0;
  const hints = useMemo(() => activeScenario?.staticHints ?? [], [activeScenario]);
  const templateCount = showTemplates ? (activeScenario?.templates?.length ?? 0) : 0;

  const tabs = useMemo(() => {
    const items: Array<TabItem<RailTab>> = [];
    if (objectiveCount > 0) {
      items.push({ id: 'objectives', label: t('uxStage.rail.objectives'), icon: ListChecks });
    }
    if (hints.length > 0) {
      items.push({ id: 'hints', label: t('uxStage.rail.hints'), icon: Lightbulb });
    }
    if (templateCount > 0) {
      items.push({ id: 'templates', label: t('uxStage.rail.templates'), icon: MessageSquareQuote });
    }
    return items;
  }, [objectiveCount, hints.length, templateCount]);

  if (tabs.length === 0) {
    return null;
  }

  const active: RailTab = tabs.some((tab) => tab.id === selected) ? selected : tabs[0].id;

  const panel =
    active === 'objectives' ? (
      <ObjectiveChecklistPanel defaultExpanded />
    ) : active === 'hints' ? (
      <ul className="flex list-disc flex-col gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 ps-8 text-sm text-[var(--text-primary)]">
        {hints.map((hint, idx) => (
          <li key={`hint-${idx}`} lang={activeLanguage}>
            {isRubyAst ? <RubyText text={hint} lang={activeLanguage} /> : hint}
          </li>
        ))}
      </ul>
    ) : (
      <GuidedTemplatesBar />
    );

  return (
    <section aria-label={t('uxStage.rail.label')} className="flex flex-col gap-2">
      {tabs.length > 1 && (
        <Tabs
          idPrefix="stage-rail"
          ariaLabel={t('uxStage.rail.tabsLabel')}
          tabs={tabs}
          value={active}
          onChange={setSelected}
          className="flex gap-1"
        />
      )}
      <div
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        id={`stage-rail-panel-${active}`}
        aria-labelledby={tabs.length > 1 ? `stage-rail-tab-${active}` : undefined}
      >
        {panel}
      </div>
    </section>
  );
}

export default StageContextRail;
