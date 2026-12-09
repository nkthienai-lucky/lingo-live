import '@testing-library/jest-dom/vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionRecord, StudyPathPack } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { useDebriefViewModel } from '../../src/ui/components/debrief/useDebriefViewModel';

const PACK: StudyPathPack = {
  id: 'study-path-en',
  language: 'en',
  titleVi: 'Lộ trình',
  descriptionVi: 'x',
  lessons: [1, 2].map((order) => ({
    id: `en-sp-0${order}`,
    order,
    titleVi: `Bài ${order}`,
    goalVi: 'goal',
    track: 'everyday' as const,
    mode: 'roleplay' as const,
    targetBand: 'B1',
    estimatedMinutes: 5,
  })),
};

const SESSION: SessionRecord = {
  id: 's1',
  createdAt: 1,
  updatedAt: 1,
  language: 'en',
  track: 'everyday',
  mode: 'roleplay',
  targetBand: 'B1',
  modelUsed: 'm',
  scenarioId: 'sc',
  topicTitle: 'Order food',
  activeSpeakingSec: 60,
  totalWordCount: 50,
  speedMetric: 100,
  speedUnit: 'wpm',
  fillerCount: 0,
  injectedMistakeIds: [],
  turns: [],
};

describe('Debrief next best action loads the Study Path (§0.5 #10)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
  });

  it('offers the next uncompleted lesson as plan_primary once the pack has loaded', async () => {
    const loadStudyPathPack = vi.fn().mockResolvedValue(PACK);
    useAppStore.setState({
      isSecureContext: false, // no replay candidate: the plan item is the first suggestion
      manifest: {
        version: 1,
        scenarios: [],
        exams: [],
        studyPaths: [
          {
            id: 'study-path-en',
            language: 'en',
            titleVi: 'x',
            path: '/packs/study-paths/en.json',
            lessonCount: 2,
          },
        ],
      },
      packLoader: { ...useAppStore.getState().packLoader, loadStudyPathPack },
      settings: {
        ...useAppStore.getState().settings,
        studyPathProgress: { en: { completedLessonIds: ['en-sp-01'] } },
      } as ReturnType<typeof useAppStore.getState>['settings'],
    });

    const { result } = renderHook(() =>
      useDebriefViewModel({ session: SESSION, hasWav: false, emptySession: false }),
    );
    await waitFor(() => expect(result.current.nextBestAction.primary.kind).toBe('plan_primary'));
    expect(result.current.nextBestAction.primary.planItem?.lessonId).toBe('en-sp-02');
    expect(loadStudyPathPack).toHaveBeenCalledWith('/packs/study-paths/en.json');
  });
});
