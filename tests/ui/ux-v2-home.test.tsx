import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type {
  ApiKeyProfile,
  CatalogSituation,
  MistakeEntry,
  PackManifest,
  SessionRecord,
  StudyPathPack,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { resetUiEphemeralStoreForTesting } from '../../src/state/uiEphemeralStore';
import { HomeSpeakingHub } from '../../src/ui/components/m4/HomeSpeakingHub';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';
import { seriousAxeViolations } from './helpers/axeScan';

const KEY: ApiKeyProfile = {
  id: 'key-home',
  label: 'Home Key',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['gemini-4-live'],
  discoveredEvalModels: ['gemini-4-flash'],
  updatedAt: 1,
};

function makeSession(activeSpeakingSec: number): SessionRecord {
  const now = Date.now();
  return {
    id: `sess-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
    endedAt: now,
    deletedAt: null,
    language: 'en',
    track: 'beginner',
    mode: 'roleplay',
    targetBand: 'A1',
    modelUsed: 'gemini-4-live',
    scenarioId: 'en-a1-001',
    topicTitle: 'Coffee',
    activeSpeakingSec,
    totalWordCount: 40,
    speedMetric: 80,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: [],
  };
}

function makeMistake(overrides: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id: 'mistake-1',
    language: 'en',
    category: 'ending_sound',
    patternSummary: 'Thiếu âm cuối /d/',
    userUtterance: 'Yesterday I work late',
    correctedUtterance: 'Yesterday I worked late',
    explanationVi: 'Phát âm rõ âm cuối.',
    occurrences: 3,
    resolvedCount: 0,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    ...overrides,
  };
}

function makeCatalog(): CatalogSituation[] {
  return [
    {
      id: 'en-a1-001',
      num: 1,
      language: 'en',
      level: 'A1',
      domain: 'food_shopping',
      titleVi: 'Đặt cà phê sáng',
      setting: 'Cafe',
      userRole: 'Khách',
      aiRole: 'Barista',
      goalVi: 'Gọi một ly cà phê',
      twists: ['t1', 't2', 't3'],
      starterSentences: ['Hello', 'Hi', 'Hey'],
    },
  ];
}

const MANIFEST: PackManifest = {
  version: 1,
  scenarios: [],
  exams: [],
  studyPaths: [
    {
      id: 'study-path-en',
      language: 'en',
      titleVi: 'Lộ trình EN',
      path: '/packs/study-paths/en.json',
      lessonCount: 2,
    },
  ],
};

const STUDY_PATH: StudyPathPack = {
  id: 'study-path-en',
  language: 'en',
  titleVi: 'Lộ trình Tiếng Anh',
  descriptionVi: 'Mô tả',
  lessons: [
    {
      id: 'en-sp-01',
      order: 1,
      titleVi: 'Bài 1 đã xong',
      goalVi: 'Mục tiêu 1',
      track: 'beginner',
      mode: 'coach',
      targetBand: 'A0',
      scenarioId: 'en-beginner-sound-bootcamp',
      estimatedMinutes: 5,
    },
    {
      id: 'en-sp-02',
      order: 2,
      titleVi: 'Đặt cà phê sáng',
      goalVi: 'Mục tiêu 2',
      track: 'beginner',
      mode: 'roleplay',
      targetBand: 'A1',
      situationId: 'en-a1-001',
      estimatedMinutes: 6,
    },
  ],
};

type AppState = ReturnType<typeof useAppStore.getState>;

interface Mocks {
  init: Mock<() => Promise<undefined>>;
  startSession: Mock<ReturnType<typeof useSessionStore.getState>['startSession']>;
  setActiveScreen: Mock<AppState['setActiveScreen']>;
  selectCatalogSituation: Mock<AppState['selectCatalogSituation']>;
  selectSetupAxis: Mock<AppState['selectSetupAxis']>;
  setActiveStudyPathLesson: Mock<AppState['setActiveStudyPathLesson']>;
  loadStudyPathPack: Mock<NonNullable<AppState['packLoader']['loadStudyPathPack']>>;
}

function seedHome(overrides: Partial<ReturnType<typeof useAppStore.getState>> = {}): Mocks {
  const mocks: Mocks = {
    init: vi.fn(async () => undefined),
    startSession: vi.fn(async () => undefined),
    setActiveScreen: vi.fn(),
    selectCatalogSituation: vi.fn(async () => undefined),
    selectSetupAxis: vi.fn(async () => undefined),
    setActiveStudyPathLesson: vi.fn(),
    loadStudyPathPack: vi.fn(async () => STUDY_PATH),
  };
  const base = useAppStore.getState();
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [KEY],
    activeKeyId: KEY.id,
    manifest: MANIFEST,
    sessions: [makeSession(120)],
    catalogsByLanguage: { en: makeCatalog() },
    settings: {
      ...base.settings,
      preferredLanguage: 'en',
      preferredTrack: 'beginner',
      preferredBand: 'A1',
      studyPathProgress: { en: { completedLessonIds: ['en-sp-01'], updatedAt: 1 } },
    },
    packLoader: { ...base.packLoader, loadStudyPathPack: mocks.loadStudyPathPack },
    adapters: { audio: { initOnUserGesture: mocks.init } } as never,
    setActiveScreen: mocks.setActiveScreen,
    selectCatalogSituation: mocks.selectCatalogSituation,
    selectSetupAxis: mocks.selectSetupAxis,
    setActiveStudyPathLesson: mocks.setActiveStudyPathLesson,
    ...overrides,
  });
  useSessionStore.setState({ startSession: mocks.startSession });
  return mocks;
}

describe('WP-2.8 Home v2: hero and start guard', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetUiEphemeralStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the planner lesson (name, level, mode, minutes) and the CTA starts exactly that lesson', async () => {
    const mocks = seedHome();
    render(<HomeSpeakingHub />);

    const title = await screen.findByTestId('home-hero-title');
    expect(title).toHaveTextContent('Bài 2: Đặt cà phê sáng');
    const meta = screen.getByTestId('home-hero-meta');
    expect(meta).toHaveTextContent('A1');
    expect(meta).toHaveTextContent('Roleplay');
    expect(meta).toHaveTextContent('~6 phút');

    fireEvent.click(screen.getByTestId('start-session-btn'));
    // ADR-002: AudioContext unlock happens synchronously in the click, before any await.
    expect(mocks.init).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(mocks.startSession).toHaveBeenCalledTimes(1));
    expect(mocks.startSession).toHaveBeenCalledWith(
      expect.objectContaining({
        language: 'en',
        track: 'beginner',
        targetBand: 'A1',
        mode: 'roleplay',
        situationId: 'en-a1-001',
      }),
    );
    expect(mocks.init.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.startSession.mock.invocationCallOrder[0]!,
    );
    expect(mocks.setActiveStudyPathLesson).toHaveBeenCalledWith('en-sp-02');
    expect(mocks.setActiveScreen).toHaveBeenCalledWith('stage');
  });

  it('never disables the CTA: a missing key opens the Key Vault instead of starting', async () => {
    const mocks = seedHome({ apiKeys: [], activeKeyId: null });
    const onOpenKeyVault = vi.fn();
    render(<HomeSpeakingHub onOpenKeyVault={onOpenKeyVault} />);

    const cta = await screen.findByTestId('start-session-btn');
    expect(cta).not.toBeDisabled();
    expect(cta).not.toHaveAttribute('aria-disabled');
    fireEvent.click(cta);
    expect(onOpenKeyVault).toHaveBeenCalledTimes(1);
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it('explains LL-AUD-301 on HTTP instead of starting', async () => {
    const mocks = seedHome({ isSecureContext: false });
    render(<HomeSpeakingHub />);

    const cta = await screen.findByTestId('start-session-btn');
    expect(cta).not.toBeDisabled();
    fireEvent.click(cta);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('start-blocked-body')).toHaveTextContent(/LL-AUD-301/);
    expect(within(dialog).getByTestId('start-blocked-body')).toHaveTextContent(/HTTPS/);
    expect(within(dialog).getByTestId('start-blocked-action')).toHaveTextContent(/Mở bản HTTPS/);
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it('explains that Live needs a network when offline, and offers the offline Mistake Bank', async () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const mocks = seedHome();
    const openLibraryTab = vi.fn();
    useAppStore.setState({ openLibraryTab });
    render(<HomeSpeakingHub />);

    fireEvent.click(await screen.findByTestId('start-session-btn'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('start-blocked-body')).toHaveTextContent(/cần có mạng/i);
    expect(mocks.startSession).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByTestId('start-blocked-action'));
    expect(openLibraryTab).toHaveBeenCalledWith('mistakes');
  });

  it('names the reason for an invalid combination and offers a fix that opens the setup sheet', async () => {
    const mocks = seedHome({
      manifest: { version: 1, scenarios: [], exams: [] },
      catalogsByLanguage: {},
      sessions: [makeSession(120)],
      settings: { ...useAppStore.getState().settings, preferredTrack: 'exam', preferredBand: 'B1' },
    });
    const onOpenSetup = vi.fn();
    render(<HomeSpeakingHub onOpenSetup={onOpenSetup} />);

    fireEvent.click(await screen.findByTestId('start-session-btn'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('start-blocked-body')).toHaveTextContent(/chưa có đề thi/i);
    fireEvent.click(within(dialog).getByTestId('start-blocked-action'));
    expect(onOpenSetup).toHaveBeenCalledTimes(1);
    expect(mocks.startSession).not.toHaveBeenCalled();
  });

  it('keeps the CTA clickable while a background grade runs and lets the store explain', async () => {
    const mocks = seedHome();
    useSessionStore.setState({ sessionState: 'Evaluating' });
    render(<HomeSpeakingHub />);

    const cta = await screen.findByTestId('start-session-btn');
    expect(cta).not.toBeDisabled();
    expect(cta).toHaveAttribute('aria-disabled', 'true');
    expect(cta).toHaveTextContent(/Đang chấm bài trước/);
    fireEvent.click(cta);
    expect(mocks.startSession).toHaveBeenCalledTimes(1);
    expect(mocks.startSession).toHaveBeenCalledWith();
    expect(mocks.setActiveScreen).not.toHaveBeenCalled();
  });

  it('"Đổi bài" opens the Explore tab', async () => {
    const mocks = seedHome();
    render(<HomeSpeakingHub />);
    fireEvent.click(await screen.findByTestId('home-change-lesson-btn'));
    expect(mocks.setActiveScreen).toHaveBeenCalledWith('explore');
  });

  it('switches the hero to the lesson picked while Home is open (BYO/scenario), so the CTA starts it', async () => {
    const mocks = seedHome();
    render(<HomeSpeakingHub />);
    expect(await screen.findByText('Bài hôm nay')).toBeInTheDocument();

    act(() => useAppStore.setState({ selectedScenarioId: 'en-a1-001' }));
    expect(await screen.findByText('Bài đang chọn')).toBeInTheDocument();
    expect(screen.getByTestId('home-hero-title')).toHaveTextContent('Đặt cà phê sáng');

    fireEvent.click(screen.getByTestId('start-session-btn'));
    await waitFor(() => expect(mocks.startSession).toHaveBeenCalledTimes(1));
    // The setup source starts with the stored axes, not the planner's item.
    expect(mocks.startSession).toHaveBeenCalledWith();
    expect(mocks.setActiveStudyPathLesson).not.toHaveBeenCalled();
  });

  it('keeps a lesson picked in Explore as the hero after Home remounts', async () => {
    seedHome();
    const first = render(<HomeSpeakingHub />);
    expect(await screen.findByText('Bài hôm nay')).toBeInTheDocument();
    first.unmount();

    // The learner picks a lesson in Explore while Home is not mounted, then returns.
    act(() => useAppStore.setState({ selectedScenarioId: 'en-a1-001' }));
    render(<HomeSpeakingHub />);
    expect(await screen.findByText('Bài đang chọn')).toBeInTheDocument();
    expect(screen.getByTestId('home-hero-title')).toHaveTextContent('Đặt cà phê sáng');
  });

  it('opens the setup sheet from the config chip and shows "Về gợi ý hôm nay" after it was applied', async () => {
    seedHome();
    const onOpenSetup = vi.fn<(opts?: { onApplied?: () => void }) => void>();
    render(<HomeSpeakingHub onOpenSetup={onOpenSetup} />);

    fireEvent.click(await screen.findByTestId('home-config-chip'));
    expect(onOpenSetup).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('home-back-to-plan-btn')).not.toBeInTheDocument();

    act(() => onOpenSetup.mock.calls[0]![0]!.onApplied!());
    expect(await screen.findByTestId('home-back-to-plan-btn')).toBeInTheDocument();
    expect(screen.getByText('Bài đang chọn')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('home-back-to-plan-btn'));
    expect(screen.getByText('Bài hôm nay')).toBeInTheDocument();
  });
});

describe('WP-2.8 Home v2: layout and states', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    resetUiEphemeralStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the first-session card and hides streak and goal ring for 0 sessions', async () => {
    seedHome({ sessions: [] });
    render(<HomeSpeakingHub />);

    expect(await screen.findByTestId('home-first-session')).toHaveTextContent(/60 giây/);
    expect(screen.queryByTestId('speaking-streak-count')).not.toBeInTheDocument();
    expect(screen.queryByTestId('daily-goal-summary')).not.toBeInTheDocument();
  });

  it('has exactly one primary button on Home, with a key and without one', async () => {
    seedHome();
    const { container, unmount } = render(<HomeScreen />);
    await screen.findByTestId('start-session-btn');
    const primaries = container.querySelectorAll('.ll-btn--primary');
    expect(primaries).toHaveLength(1);
    expect(primaries[0]).toBe(screen.getByTestId('start-session-btn'));
    unmount();

    seedHome({ apiKeys: [], activeKeyId: null });
    const second = render(<HomeScreen />);
    await screen.findByTestId('start-session-btn');
    const vaultCta = await screen.findByTestId('empty-key-vault-cta');
    expect(vaultCta).not.toHaveClass('ll-btn--primary');
    expect(second.container.querySelectorAll('.ll-btn--primary')).toHaveLength(1);
  });

  it('drops the ~100-option scenario select and the catalog from Home', async () => {
    seedHome();
    const { container } = render(<HomeScreen />);
    await screen.findByTestId('start-session-btn');
    expect(container.querySelector('#quicksetup-scenario-select')).toBeNull();
    expect(screen.queryByTestId('catalog-browser')).not.toBeInTheDocument();
    expect(screen.queryByTestId('jump-to-catalog-btn')).not.toBeInTheDocument();
  });

  it('collapses open mistakes into a single "Ôn nhanh" card with the top 2 and one drill CTA', async () => {
    const mocks = seedHome({
      mistakes: [
        makeMistake({ id: 'm1', patternSummary: 'Lỗi A', occurrences: 5 }),
        makeMistake({ id: 'm2', patternSummary: 'Lỗi B', occurrences: 4 }),
        makeMistake({ id: 'm3', patternSummary: 'Lỗi C', occurrences: 1 }),
      ],
    });
    render(<HomeScreen />);

    const card = await screen.findByTestId('home-quick-review');
    expect(screen.getAllByTestId('home-quick-review')).toHaveLength(1);
    expect(within(card).getByTestId('home-review-summary')).toHaveTextContent(/3 lỗi/);
    const preview = within(card).getByTestId('mistake-bank-preview');
    expect(within(preview).getByText('Lỗi A')).toBeInTheDocument();
    expect(within(preview).getByText('Lỗi B')).toBeInTheDocument();
    expect(within(preview).queryByText('Lỗi C')).not.toBeInTheDocument();
    expect(screen.queryByTestId('home-daily-plan-strip')).not.toBeInTheDocument();

    fireEvent.click(within(card).getByTestId('home-review-start-btn'));
    await waitFor(() => expect(mocks.startSession).toHaveBeenCalledTimes(1));
    expect(mocks.startSession).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'pronunciation', targetMistakeIds: ['m1', 'm2', 'm3'] }),
    );
  });

  it('moves the goal picker into the ring popover and saves the chosen minutes', async () => {
    seedHome();
    const setDailySpeakingGoal = vi.fn(async () => undefined);
    useAppStore.setState({ setDailySpeakingGoal });
    render(<HomeSpeakingHub />);

    expect(
      screen.queryByRole('button', { name: 'Mục tiêu 20 phút mỗi ngày' }),
    ).not.toBeInTheDocument();
    const ring = await screen.findByTestId('home-goal-toggle');
    expect(ring).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(ring);
    fireEvent.click(screen.getByRole('button', { name: 'Mục tiêu 20 phút mỗi ngày' }));
    expect(setDailySpeakingGoal).toHaveBeenCalledWith(20);
  });

  it('shows a retryable error when the Study Path fails to load instead of swallowing it', async () => {
    const mocks = seedHome();
    mocks.loadStudyPathPack.mockRejectedValueOnce(new Error('network down'));
    render(<HomeSpeakingHub />);

    const alert = await screen.findByTestId('home-path-error');
    expect(alert).toHaveTextContent(/Chưa tải được lộ trình/);
    fireEvent.click(screen.getByTestId('home-path-retry'));
    await waitFor(() => expect(mocks.loadStudyPathPack).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('home-path-error')).not.toBeInTheDocument());
    expect(await screen.findByTestId('home-hero-title')).toHaveTextContent('Đặt cà phê sáng');
  });

  it('keeps every Home tap target at least 44px tall and text at least 12px (class contract)', async () => {
    seedHome({ mistakes: [makeMistake()] });
    const { container } = render(<HomeScreen />);
    await screen.findByTestId('start-session-btn');
    const tooSmall = container.querySelectorAll(
      '.min-h-9, .min-h-10, .text-\\[10px\\], .text-\\[11px\\]',
    );
    expect(tooSmall).toHaveLength(0);
  });

  it('has no serious axe violations (hero, progress, review, suggestions)', async () => {
    seedHome({ mistakes: [makeMistake()] });
    const { container } = render(<HomeScreen />);
    await screen.findByTestId('start-session-btn');
    expect(await seriousAxeViolations(container)).toEqual([]);
  });
});
