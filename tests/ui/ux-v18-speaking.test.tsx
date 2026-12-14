import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TrainingMode } from '../../src/core/storage/types';
import type { ScenarioPack } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { MODE_ICONS } from '../../src/ui/components/mode/modeVisuals';
import { PhaseBar } from '../../src/ui/components/mode/PhaseBar';
import { StageSceneHeader } from '../../src/ui/components/stage/StageSceneHeader';
import { WarmupCtaBar } from '../../src/ui/components/warmup/WarmupCtaBar';
import { WarmupMissionBrief } from '../../src/ui/components/warmup/WarmupMissionBrief';
import { WarmupScreen } from '../../src/ui/screens/WarmupScreen';
import { seriousAxeViolations } from './helpers/axeScan';

/** `SPEC-UX-01` §4.20 (`UX-1.8`): speaking screens in the sticker language. */

const ALL_MODES: TrainingMode[] = [
  'roleplay',
  'coach',
  'exam_sim',
  'shadowing',
  'placement',
  'diary',
  'drill_432',
  'debate',
  'interpret',
  'reflex',
  'pronunciation',
  'retell',
];

beforeEach(() => {
  resetAppStoreForTesting();
  resetSessionStoreForTesting();
});
afterEach(cleanup);

describe('mode visuals', () => {
  it('gives every training mode an icon', () => {
    for (const mode of ALL_MODES) expect(MODE_ICONS[mode]).toBeTruthy();
  });
});

describe('PhaseBar family band', () => {
  it('marks the family of the mode and keeps one primary action', async () => {
    const { container } = render(
      <PhaseBar
        mode="debate"
        title="Tranh luận"
        topic="Làm việc từ xa"
        steps={[
          { id: 'a', label: 'Mở đầu', state: 'done' },
          { id: 'b', label: 'Phản biện', state: 'active' },
        ]}
        timer={{ kind: 'down', seconds: 30 }}
        primaryAction={{ label: 'Xong lượt', onClick: () => {} }}
      />,
    );
    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveAttribute('data-family', 'talk');
    expect(bar).toHaveClass('ll-card--sticker');
    expect(container.querySelectorAll('.ll-btn--primary')).toHaveLength(1);
    expect(screen.getByRole('timer')).toHaveTextContent('00:30');
    expect(await seriousAxeViolations(container)).toEqual([]);
  });

  it('stays neutral without a mode', () => {
    const { container } = render(<PhaseBar title="m" steps={[]} />);
    expect(container.firstElementChild).not.toHaveAttribute('data-family');
  });
});

describe('StageSceneHeader', () => {
  it('falls back to the mode name when no situation is loaded', () => {
    render(<StageSceneHeader mode="shadowing" modeLabel="Nói đuổi" meta="Đời thường · B1" />);
    const header = screen.getByTestId('stage-scene-header');
    expect(header).toHaveAttribute('data-family', 'sound');
    expect(header).toHaveTextContent('Nói đuổi');
    expect(header).toHaveTextContent('Đời thường · B1');
  });

  it('shows the situation title when one is active', () => {
    useSessionStore.setState({
      activeScenario: { titleVi: 'Gọi món ở quán phở' } as unknown as ScenarioPack,
    });
    render(<StageSceneHeader mode="roleplay" modeLabel="Nhập vai" meta="m" />);
    expect(screen.getByTestId('stage-scene-header')).toHaveTextContent('Gọi món ở quán phở');
  });
});

describe('Warm-up', () => {
  it('names both roles for screen readers in the mission ticket', () => {
    render(
      <WarmupMissionBrief
        language="en"
        isRubyAst={false}
        userRoleLabel="Khách"
        aiRoleLabel="Phục vụ"
        bandLabel="B1"
        goal="Gọi một món"
        starter="Hi, can I order?"
      />,
    );
    const brief = screen.getByTestId('warmup-mission-brief');
    expect(within(brief).getByText(/Vai của bạn/)).toHaveClass('sr-only');
    expect(within(brief).getByText(/AI đóng vai/)).toHaveClass('sr-only');
    expect(brief).toHaveTextContent('Khách');
    expect(brief).toHaveTextContent('Phục vụ');
  });

  it('keeps one sticker CTA "Vào nói"', () => {
    render(<WarmupCtaBar isSecureContext onStart={() => {}} onGoHome={() => {}} />);
    const cta = screen.getByTestId('warmup-start-live-btn');
    expect(cta).toHaveAccessibleName('Vào nói');
    expect(cta.className).toContain('--shadow-sticker-lg');
    // Flat on phones: the CTA row is not a pinned layer over the phrase list.
    expect(cta.parentElement!.className).not.toMatch(/sticky|backdrop-blur/);
  });

  it('shows the hero with the three steps and one mascot', () => {
    useAppStore.setState({ scenariosByKey: {}, selectedScenarioId: null });
    const { container } = render(<WarmupScreen />);
    const hero = screen.getByTestId('warmup-hero');
    expect(within(hero).getByRole('heading', { level: 1 })).toBeInTheDocument();
    const steps = within(hero).getByRole('list', { name: 'Ba bước trước khi nói' });
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1Nghe mẫu', '2Thử micro', '3Vào nói']);
    expect(container.querySelectorAll('.ll-mascot')).toHaveLength(1);
  });
});
