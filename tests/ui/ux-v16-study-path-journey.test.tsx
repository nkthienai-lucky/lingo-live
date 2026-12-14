import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackManifest, StudyPathLesson, StudyPathPack } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { StudyPathPanel } from '../../src/ui/components/m3/StudyPathPanel';

/** `SPEC-UX-01` §4.18: the 15-lesson path drawn as a journey (hero, stages, trail, finish line). */

function lesson(order: number): StudyPathLesson {
  const id = `en-sp-${String(order).padStart(2, '0')}`;
  return {
    id,
    order,
    titleVi: `Bài ${order}`,
    goalVi: `Mục tiêu ${order}`,
    track: 'everyday',
    mode: order % 2 === 0 ? 'shadowing' : 'roleplay',
    targetBand: 'A2',
    scenarioId: `scenario-${order}`,
    estimatedMinutes: 6,
  };
}

function makePack(count = 10): StudyPathPack {
  return {
    id: 'study-path-en',
    language: 'en',
    titleVi: 'Lộ trình thử',
    descriptionVi: 'Mô tả',
    lessons: Array.from({ length: count }, (_, i) => lesson(i + 1)),
  };
}

const manifest: PackManifest = {
  version: 1,
  scenarios: [],
  exams: [],
  studyPaths: [{ language: 'en', path: '/packs/study-paths/en.json' }],
} as unknown as PackManifest;

function seed(done: string[], count = 10) {
  const selectSetupAxis = vi.fn(async () => undefined);
  const setActiveScreen = vi.fn();
  useAppStore.setState({
    isSecureContext: true,
    manifest,
    selectSetupAxis,
    setActiveScreen,
    settings: {
      ...useAppStore.getState().settings,
      preferredLanguage: 'en',
      studyPathProgress: { en: { completedLessonIds: done, updatedAt: 1 } },
    },
    packLoader: {
      ...useAppStore.getState().packLoader,
      loadStudyPathPack: vi.fn(async () => makePack(count)),
    },
  });
  return { selectSetupAxis, setActiveScreen };
}

describe('StudyPathPanel journey (UX-1.6)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => cleanup());

  it('marks done, current and upcoming lessons and walks the trail only past done ones', async () => {
    seed(['en-sp-01', 'en-sp-02']);
    render(<StudyPathPanel language="en" />);
    const current = await screen.findByTestId('study-lesson-en-sp-03');

    expect(screen.getByTestId('study-lesson-en-sp-01')).toHaveAttribute('data-state', 'done');
    expect(current).toHaveAttribute('data-state', 'current');
    expect(current).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('study-lesson-en-sp-04')).toHaveAttribute('data-state', 'upcoming');
    expect(screen.getByTestId('study-lesson-en-sp-01').querySelector('.ll-trail')).toHaveAttribute(
      'data-walked',
      'true',
    );
    expect(current.querySelector('.ll-trail')).toHaveAttribute('data-walked', 'false');
    // Mode family colours the mode chip (identification only).
    expect(within(current).getByText('Roleplay')).toHaveClass('ll-badge--family-talk');
  });

  it('shows overall progress on a named ring and a finish line per stage', async () => {
    seed(['en-sp-01', 'en-sp-02', 'en-sp-03', 'en-sp-04', 'en-sp-05']);
    render(<StudyPathPanel language="en" />);
    await screen.findByTestId('study-lesson-en-sp-06');

    const ring = screen.getByRole('progressbar', { name: 'Hoàn thành 5/10 bài' });
    expect(ring).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByTestId('study-stage-goal-1')).toHaveTextContent('Đã vượt qua chặng 1!');
    expect(screen.getByTestId('study-stage-goal-2')).toHaveTextContent(
      'Đích chặng 2: còn 5 bài nữa',
    );
    expect(screen.getByText('Chặng 2/2')).toBeInTheDocument();
    expect(screen.getByText('Còn khoảng 30 phút')).toBeInTheDocument();
  });

  it('"Học tiếp" starts exactly the next lesson', async () => {
    const { selectSetupAxis, setActiveScreen } = seed(['en-sp-01']);
    render(<StudyPathPanel language="en" />);
    const continueBox = await screen.findByTestId('study-path-continue');
    expect(continueBox).toHaveTextContent('Bài 2');

    fireEvent.click(within(continueBox).getByRole('button', { name: 'Học tiếp' }));
    await waitFor(() => {
      expect(useAppStore.getState().activeStudyPathLessonId).toBe('en-sp-02');
      expect(selectSetupAxis).toHaveBeenCalledWith(
        expect.objectContaining({ language: 'en', scenarioId: 'scenario-2' }),
      );
      expect(setActiveScreen).toHaveBeenCalledWith('warmup');
    });
  });

  it('celebrates a finished path instead of offering a next lesson', async () => {
    seed(
      Array.from({ length: 5 }, (_, i) => `en-sp-0${i + 1}`),
      5,
    );
    render(<StudyPathPanel language="en" />);
    const continueBox = await screen.findByTestId('study-path-continue');
    expect(continueBox).toHaveTextContent('Bạn đã đi hết lộ trình!');
    expect(within(continueBox).queryByRole('button')).toBeNull();
  });
});
