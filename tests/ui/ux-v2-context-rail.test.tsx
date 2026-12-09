import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScenarioPack } from '../../src/core/storage/types';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { ObjectiveChecklistPanel } from '../../src/ui/components/m4/ObjectiveChecklistPanel';
import { StageContextRail } from '../../src/ui/components/stage/StageContextRail';
import { seriousAxeViolations } from './helpers/axeScan';

function scenario(patch: Partial<ScenarioPack> = {}): ScenarioPack {
  return {
    id: 'sc-1',
    objectiveChecklist: ['Chào hỏi', 'Gọi đồ uống'],
    staticHints: ['Could I get a latte?'],
    templates: [{ pattern: 'I would like ...', hintVi: 'Tôi muốn ...' }],
    ...patch,
  } as unknown as ScenarioPack;
}

function seed(
  sc: ScenarioPack | null,
  extra: Partial<ReturnType<typeof useSessionStore.getState>> = {},
) {
  act(() => {
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'roleplay',
      activeLanguage: 'en',
      activeScenario: sc,
      checkedObjectives: [],
      autoCheckedObjectives: {},
      ...extra,
    });
  });
}

describe('StageContextRail & ObjectiveChecklistPanel (UX-STG-29)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => cleanup());

  it('groups objectives, hints and templates into one tabbed rail', () => {
    seed(scenario());
    render(<StageContextRail showTemplates />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Mục tiêu', 'Gợi ý', 'Mẫu câu']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('objective-checklist-panel')).toBeInTheDocument();

    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Gợi ý' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Could I get a latte?')).toBeInTheDocument();
    expect(screen.queryByTestId('objective-checklist-panel')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Mẫu câu' }));
    expect(screen.getByText('I would like ...')).toBeInTheDocument();
  });

  it('leaves out templates when the Stage already shows them elsewhere', () => {
    seed(scenario());
    render(<StageContextRail />);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Mục tiêu', 'Gợi ý']);
  });

  it('skips the tab strip when only one section has content', () => {
    seed(scenario({ staticHints: [], templates: [] }));
    render(<StageContextRail showTemplates />);
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByTestId('objective-checklist-panel')).toBeInTheDocument();
  });

  it('renders nothing without a scenario or content', () => {
    seed(null);
    const { container } = render(<StageContextRail showTemplates />);
    expect(container).toBeEmptyDOMElement();
  });

  it('opens the objective list expanded inside the rail and toggles items', () => {
    const toggle = vi.fn();
    seed(scenario(), { toggleObjectiveChecked: toggle });
    render(<StageContextRail />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Chào hỏi/ }));
    expect(toggle).toHaveBeenCalledWith(0);
  });

  it('gives each objective a touch target of at least 44px', () => {
    seed(scenario());
    render(<ObjectiveChecklistPanel />);
    for (const checkbox of screen.getAllByRole('checkbox')) {
      const label = checkbox.closest('label');
      expect(label?.className).toContain('min-h-11');
    }
  });

  it('has no serious axe violations', async () => {
    seed(scenario());
    const { container } = render(<StageContextRail showTemplates />);
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
