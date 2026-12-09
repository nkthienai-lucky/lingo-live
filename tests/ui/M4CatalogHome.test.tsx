import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiKeyProfile,
  CatalogSituation,
  CustomScenarioRecord,
  ExamPack,
  PackManifest,
  SessionRecord,
  SpeakingDomainId,
  StudyPathPack,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetUiEphemeralStoreForTesting } from '../../src/state/uiEphemeralStore';
import {
  resetSessionStoreForTesting,
  useSessionStore,
  type StartSessionParams,
} from '../../src/state/sessionStore';
import { QuickSetupBar } from '../../src/ui/components/QuickSetupBar';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';
import { WarmupCard } from '../../src/ui/components/WarmupCard';
import { StudyPathPanel } from '../../src/ui/components/m3/StudyPathPanel';
import { AiExamGeneratorModal } from '../../src/ui/components/m4/AiExamGeneratorModal';
import { CatalogBrowser } from '../../src/ui/components/m4/CatalogBrowser';
import { HomeSpeakingHub } from '../../src/ui/components/m4/HomeSpeakingHub';
import { LibraryScreen } from '../../src/ui/screens/LibraryScreen';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';

const ALL_12_DOMAINS: SpeakingDomainId[] = [
  'daily_life',
  'food_shopping',
  'travel_transport',
  'health_emergency',
  'social_friends',
  'study_campus',
  'workplace_meetings',
  'job_interview',
  'business_negotiation',
  'tech_projects',
  'culture_media',
  'society_debate',
];

function makeKey(): ApiKeyProfile {
  return {
    id: 'key-m4',
    label: 'M4 Key',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-flash'],
    updatedAt: 1_700_000_000_000,
  };
}

function makeCatalogSituations(count = 25): CatalogSituation[] {
  return Array.from({ length: count }, (_, idx) => {
    const num = idx + 1;
    const padded = String(num).padStart(3, '0');
    const domain = ALL_12_DOMAINS[idx % ALL_12_DOMAINS.length]!;
    return {
      id: `en-a1-${padded}`,
      num,
      language: 'en',
      level: 'A1',
      domain,
      titleVi: `Tình huống mẫu ${padded}`,
      setting: `Setting for situation ${padded}`,
      userRole: `Khách hàng ${padded}`,
      aiRole: `Staff ${padded}`,
      goalVi: `Hoàn thành mục tiêu ${padded}`,
      twists: [
        `Biến cố 1 của bài ${padded}`,
        `Biến cố 2 của bài ${padded}`,
        `Biến cố 3 của bài ${padded}`,
      ],
      starterSentences: [
        `Hello, I need help with ${padded}.`,
        `Could you explain ${padded}?`,
        `Thank you for ${padded}.`,
      ],
    };
  });
}

function makeSession(
  activeSpeakingSec: number,
  overrides: Partial<SessionRecord> = {},
): SessionRecord {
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
    ...overrides,
  };
}

function makeStudyPathPack(): StudyPathPack {
  return {
    id: 'study-path-en',
    language: 'en',
    titleVi: 'Lộ trình Tiếng Anh 15 bài',
    descriptionVi: 'Mô tả lộ trình',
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
      {
        id: 'en-sp-03',
        order: 3,
        titleVi: 'Thi thử TOEIC Speaking',
        goalVi: 'Mục tiêu 3',
        track: 'exam',
        mode: 'exam_sim',
        targetBand: 'TOEIC 140+',
        examId: 'toeic-speaking-01',
        estimatedMinutes: 15,
      },
    ],
  };
}

function makeManifest(): PackManifest {
  return {
    version: 1,
    scenarios: [
      {
        id: 'en-everyday',
        language: 'en',
        track: 'everyday',
        path: '/packs/scenarios/en-everyday.json',
        count: 1,
      },
    ],
    exams: [
      {
        id: 'toeic-speaking-01',
        examType: 'toeic_speaking',
        language: 'en',
        titleVi: 'TOEIC Speaking 01',
        path: '/packs/exams/toeic-speaking-01.json',
      },
    ],
    studyPaths: [
      {
        id: 'study-path-en',
        language: 'en',
        titleVi: 'Lộ trình EN',
        path: '/packs/study-paths/en.json',
        lessonCount: 3,
      },
    ],
    catalogs: [
      {
        id: 'en-catalog',
        language: 'en',
        path: '/packs/catalog/en-catalog.json',
        count: 25,
      },
    ],
  };
}

describe('M4-A UI: HomeSpeakingHub, CatalogBrowser, AiExamGeneratorModal & HIGH-2 Fixes', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetUiEphemeralStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      isSecureContext: true,
      apiKeys: [makeKey()],
      activeKeyId: 'key-m4',
      manifest: makeManifest(),
      catalogsByLanguage: {
        en: makeCatalogSituations(25),
      },
      // The catalog now opens on the learner's band (`UX-NAV-26`); these fixtures are all A1.
      settings: { ...useAppStore.getState().settings, preferredBand: 'A1' },
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('HomeSpeakingHub', () => {
    it('enforces >= 60s daily streak rule, updates daily goal minutes, and continues next Study Path situationId lesson', async () => {
      const setDailySpeakingGoal = vi.fn(async () => undefined);
      const selectCatalogSituation = vi.fn(async () => undefined);
      const selectSetupAxis = vi.fn(async () => undefined);
      const setActiveStudyPathLesson = vi.fn();
      const loadStudyPathPack = vi.fn(async () => makeStudyPathPack());

      useAppStore.setState({
        sessions: [makeSession(50)],
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          preferredBand: 'TOEIC 140+',
          dailySpeakingGoalMinutes: 10,
          studyPathProgress: {
            en: { completedLessonIds: ['en-sp-01'], updatedAt: 1000 },
          },
        },
        packLoader: {
          ...useAppStore.getState().packLoader,
          loadStudyPathPack,
        },
        setDailySpeakingGoal,
        selectCatalogSituation,
        selectSetupAxis,
        setActiveStudyPathLesson,
      });

      const { rerender } = render(<HomeSpeakingHub />);

      expect(screen.getByTestId('speaking-streak-count')).toHaveTextContent('0 ngày');
      expect(screen.getByTestId('daily-goal-summary')).toHaveTextContent('0.8 / 10 phút');

      // Hero shows the planner's pick for the learner's level (UX v2: one CTA, exact lesson);
      // the next Study Path lesson moves to "Gợi ý khác".
      await waitFor(() => {
        expect(screen.getByTestId('home-hero-title')).toHaveTextContent(
          /Bài 3: Thi thử TOEIC Speaking/,
        );
      });
      expect(screen.getByTestId('continue-study-path-btn')).toHaveTextContent(/Đặt cà phê sáng/);

      // Goal picker now lives in the ring popover; change goal to 20 minutes
      fireEvent.click(screen.getByTestId('home-goal-toggle'));
      fireEvent.click(screen.getByRole('button', { name: 'Mục tiêu 20 phút mỗi ngày' }));
      expect(setDailySpeakingGoal).toHaveBeenCalledWith(20);

      // Adding >= 60s total today activates 1-day streak
      useAppStore.setState({
        sessions: [makeSession(50), makeSession(15)],
      });
      rerender(<HomeSpeakingHub />);
      expect(screen.getByTestId('speaking-streak-count')).toHaveTextContent('1 ngày');

      // Clicking the next-lesson row launches the situationId lesson
      const startSessionMock = vi.fn(async () => undefined);
      useSessionStore.setState({ startSession: startSessionMock });
      fireEvent.click(screen.getByTestId('continue-study-path-btn'));

      await waitFor(() => {
        expect(setActiveStudyPathLesson).toHaveBeenCalledWith('en-sp-02');
        expect(selectCatalogSituation).toHaveBeenCalledWith('en-a1-001');
        expect(startSessionMock).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('CatalogBrowser', () => {
    it('supports language level badges, 20/page pagination, 12 domains, search, twist, favorite, #101+ AI, and synchronous 0ms Nói ngay', async () => {
      const toggleFavoriteSituation = vi.fn(async () => undefined);
      const generateAiCatalogBatch = vi.fn(async () => []);
      const startSessionMock = vi.fn<(params?: StartSessionParams) => Promise<void>>(
        async () => undefined,
      );
      const setActiveScreenMock = vi.fn();

      const aiSituation: CatalogSituation = {
        id: 'en-a1-101',
        num: 101,
        language: 'en',
        level: 'A1',
        domain: 'tech_projects',
        titleVi: 'Báo lỗi API sản phẩm',
        setting: 'Engineering Slack huddle',
        userRole: 'Kỹ sư Frontend',
        aiRole: 'Backend Lead',
        goalVi: 'Mô tả lỗi 500 rõ ràng.',
        twists: ['Log bị xóa', 'Deploy gấp', 'Staging khác prod'],
        starterSentences: ['We hit a 500 error.', 'Can you check logs?', 'Let us rollback.'],
        isCustomAi: true,
      };
      const aiRecord: CustomScenarioRecord = {
        id: 'en-a1-101',
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
        pack: {
          id: 'en-a1-101',
          language: 'en',
          track: 'beginner',
          minBand: 'A1',
          maxBand: 'A1',
          titleVi: aiSituation.titleVi,
          aiPersona: 'Backend Lead',
          openingPrompt: 'What happened?',
          objectiveChecklist: ['Describe 500 error'],
          warmupPhrases: [],
          templates: [],
          staticHints: ['Speak clearly'],
          catalogMeta: aiSituation,
        },
      };

      useAppStore.setState({
        customScenarios: [aiRecord],
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          completedSituationIds: ['en-a1-001'],
          favoriteSituationIds: ['en-a1-002'],
        },
        toggleFavoriteSituation,
        generateAiCatalogBatch,
        setActiveScreen: setActiveScreenMock,
      });
      useSessionStore.setState({ startSession: startSessionMock });

      render(<CatalogBrowser />);

      // 25 static + 1 AI situation in A1 -> completion 1/26, 20 cards on page 1
      expect(screen.getByTestId('catalog-level-completion')).toHaveTextContent('1/26');
      expect(screen.getByTestId('catalog-pagination-info')).toHaveTextContent(
        'Trang 1/2 · 26 tình huống',
      );
      expect(screen.getByTestId('catalog-card-en-a1-001')).toBeInTheDocument();
      expect(screen.queryByTestId('catalog-card-en-a1-021')).not.toBeInTheDocument();

      // Page 2 shows #021..#025 + #101 AI
      fireEvent.click(screen.getByTestId('catalog-next-page'));
      expect(screen.getByTestId('catalog-card-en-a1-021')).toBeInTheDocument();
      expect(screen.getByTestId('catalog-card-en-a1-101')).toBeInTheDocument();

      // Search #001
      fireEvent.change(screen.getByTestId('catalog-search-input'), { target: { value: '#001' } });
      expect(screen.getByTestId('catalog-card-en-a1-001')).toBeInTheDocument();
      expect(screen.queryByTestId('catalog-card-en-a1-002')).not.toBeInTheDocument();

      // Clear search, filter by favorite
      fireEvent.change(screen.getByTestId('catalog-search-input'), { target: { value: '' } });
      fireEvent.change(screen.getByTestId('catalog-status-filter'), {
        target: { value: 'favorite' },
      });
      expect(screen.getByTestId('catalog-card-en-a1-002')).toBeInTheDocument();
      expect(screen.queryByTestId('catalog-card-en-a1-001')).not.toBeInTheDocument();

      // Reset status, filter by tech_projects domain
      fireEvent.change(screen.getByTestId('catalog-status-filter'), { target: { value: 'all' } });
      fireEvent.click(screen.getByTestId('catalog-domain-tech_projects'));
      expect(screen.getByTestId('catalog-card-en-a1-101')).toBeInTheDocument();

      // Toggle Random Twist & launch synchronously via "Nói ngay"
      fireEvent.click(screen.getByTestId('catalog-twist-btn-en-a1-101'));
      const twistPreview = screen.getByTestId('catalog-twist-preview-en-a1-101');
      expect(twistPreview).toHaveTextContent(/Biến cố:/);

      fireEvent.click(screen.getByTestId('catalog-fav-btn-en-a1-101'));
      expect(toggleFavoriteSituation).toHaveBeenCalledWith('en-a1-101');

      fireEvent.click(screen.getByTestId('catalog-start-btn-en-a1-101'));
      expect(startSessionMock).toHaveBeenCalledTimes(1);
      const startCallArg = startSessionMock.mock.calls[0]?.[0];
      expect(startCallArg?.scenario?.id).toBe('en-a1-101');
      expect(startCallArg?.situationId).toBe('en-a1-101');
      expect(startCallArg?.twistApplied).toBeTruthy();
      expect(startCallArg?.scenario?.aiPersona).toContain('Backend Lead');
      expect(setActiveScreenMock).toHaveBeenCalledWith('stage');

      // Expand +10 tình huống AI
      fireEvent.change(screen.getByLabelText('Từ khóa gợi ý kịch bản AI'), {
        target: { value: 'bán hàng B2B' },
      });
      fireEvent.click(screen.getByTestId('catalog-ai-expand-btn'));
      await waitFor(() => {
        expect(generateAiCatalogBatch).toHaveBeenCalledWith({
          language: 'en',
          level: 'A1',
          nativeLevel: 'A1',
          domain: 'tech_projects',
          topicHint: 'bán hàng B2B',
          count: 10,
        });
      });

      // Verify ZH / JA / KO native level tabs
      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, preferredLanguage: 'zh' },
      });
      await waitFor(() => {
        expect(screen.getByTestId('catalog-level-tab-HSK 1')).toHaveTextContent('HSK 1');
        expect(screen.getByTestId('catalog-level-tab-HSK 7-9')).toHaveTextContent('HSK 7–9');
      });

      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, preferredLanguage: 'ja' },
      });
      await waitFor(() => {
        expect(screen.getByTestId('catalog-level-tab-N5')).toHaveTextContent('N5');
        expect(screen.getByTestId('catalog-level-tab-N1+')).toHaveTextContent('N1+ / J1+');
      });

      useAppStore.setState({
        settings: { ...useAppStore.getState().settings, preferredLanguage: 'ko' },
      });
      await waitFor(() => {
        expect(screen.getByTestId('catalog-level-tab-TOPIK 3')).toHaveTextContent('TOPIK 3');
        expect(screen.getByTestId('catalog-level-tab-TOPIK 6')).toHaveTextContent('TOPIK 6');
      });
    });

    it('[HIGH #2] passes situationId and explicit twistApplied: undefined when launching another card without twist even with stale selectedSituationTwistIndex', () => {
      const startSessionMock = vi.fn<(params?: StartSessionParams) => Promise<void>>(
        async () => undefined,
      );
      const setActiveScreenMock = vi.fn();

      useAppStore.setState({
        selectedScenarioId: 'en-a1-001',
        selectedSituationTwistIndex: 2,
        setActiveScreen: setActiveScreenMock,
      });
      useSessionStore.setState({ startSession: startSessionMock });

      render(<CatalogBrowser />);
      fireEvent.click(screen.getByTestId('catalog-start-btn-en-a1-002'));

      expect(startSessionMock).toHaveBeenCalledTimes(1);
      const callArg = startSessionMock.mock.calls[0]?.[0];
      expect(callArg?.situationId).toBe('en-a1-002');
      expect(callArg && 'twistApplied' in callArg).toBe(true);
      expect(callArg?.twistApplied).toBeUndefined();
    });

    it('launches Khởi động from CatalogBrowser and hydrates WarmupCard with offline/429 static fallback', async () => {
      const enterWarmupMock = vi.fn();
      const setActiveScreenMock = vi.fn();
      const hydrateCatalogWarmup = vi.fn(async () => ({
        warmupPhrases: [],
        templates: [{ pattern: 'Hello, I need help with 001.', hintVi: 'Câu mẫu' }],
        staticHints: ['Giữ cấu trúc câu đơn giản.'],
        fromCache: false,
        fallbackUsed: true,
        fallbackReasonCode: 'LL-EVAL-503' as const,
      }));

      useAppStore.setState({
        hydrateCatalogWarmup,
        setActiveScreen: setActiveScreenMock,
      });
      useSessionStore.setState({ enterWarmup: enterWarmupMock });

      render(<CatalogBrowser />);
      fireEvent.click(screen.getByTestId('catalog-warmup-btn-en-a1-001'));

      await waitFor(() => {
        expect(enterWarmupMock).toHaveBeenCalledTimes(1);
        expect(setActiveScreenMock).toHaveBeenCalledWith('warmup');
      });
      // CatalogBrowser must not duplicate hydrateCatalogWarmup when navigating to Warmup
      expect(hydrateCatalogWarmup).not.toHaveBeenCalled();

      cleanup();
      useAppStore.setState({
        selectedScenarioId: 'en-a1-001',
        selectedSituationTwistIndex: 0,
        hydrateCatalogWarmup,
      });

      render(<WarmupCard />);
      await waitFor(() => {
        expect(hydrateCatalogWarmup).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('warmup-static-fallback-notice')).toBeInTheDocument();
        expect(screen.getByTestId('warmup-twist-badge')).toHaveTextContent('Biến cố 1 của bài 001');
        expect(screen.getByText('Hello, I need help with 001.')).toBeInTheDocument();
        expect(screen.getByTestId('warmup-static-hints')).toHaveTextContent(
          'Giữ cấu trúc câu đơn giản.',
        );
      });
    });

    it('clears CatalogBrowser loading banner after async loadCatalogForLanguage populates catalogsByLanguage', async () => {
      const jaCatalog = makeCatalogSituations(3).map((sit, idx) => ({
        ...sit,
        id: `ja-a1-00${idx + 1}`,
        language: 'ja',
      }));
      let resolveLoad!: (items: CatalogSituation[]) => void;
      const loadCatalogForLanguage = vi.fn(
        () =>
          new Promise<CatalogSituation[]>((resolve) => {
            resolveLoad = resolve;
          }),
      );

      useAppStore.setState({
        catalogsByLanguage: {},
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'ja',
        },
        loadCatalogForLanguage,
      });

      render(<CatalogBrowser />);
      expect(screen.getByText('Đang tải kho tình huống...')).toBeInTheDocument();

      useAppStore.setState({ catalogsByLanguage: { ja: jaCatalog } });
      resolveLoad(jaCatalog);

      await waitFor(() => {
        expect(screen.queryByText('Đang tải kho tình huống...')).not.toBeInTheDocument();
        expect(screen.getByTestId('catalog-card-ja-a1-001')).toBeInTheDocument();
      });
    });

    it('dismisses WarmupCard hydrating spinner once catalogWarmupById[id] resolves', async () => {
      let resolveHydrate!: (res: {
        warmupPhrases: Array<{ phrase: string; meaningVi: string; example: string }>;
        templates: Array<{ pattern: string; hintVi: string }>;
        staticHints: string[];
        fromCache: boolean;
        fallbackUsed: boolean;
      }) => void;
      const hydrateCatalogWarmup = vi.fn(
        () =>
          new Promise<{
            warmupPhrases: Array<{ phrase: string; meaningVi: string; example: string }>;
            templates: Array<{ pattern: string; hintVi: string }>;
            staticHints: string[];
            fromCache: boolean;
            fallbackUsed: boolean;
          }>((resolve) => {
            resolveHydrate = resolve;
          }),
      );

      useAppStore.setState({
        selectedScenarioId: 'en-a1-001',
        catalogWarmupById: {},
        hydrateCatalogWarmup,
      });

      render(<WarmupCard />);
      expect(
        screen.getByText('Đang tạo cụm từ khởi động riêng cho tình huống...'),
      ).toBeInTheDocument();

      const hydratedData = {
        warmupPhrases: [
          { phrase: 'custom warmup phrase', meaningVi: 'cụm khởi động', example: 'Example here.' },
        ],
        templates: [{ pattern: 'Could I [verb]?', hintVi: 'Mẫu câu' }],
        staticHints: ['Nói rõ ràng'],
      };
      useAppStore.setState({
        catalogWarmupById: { 'en-a1-001': hydratedData },
      });
      resolveHydrate({ ...hydratedData, fromCache: false, fallbackUsed: false });

      await waitFor(() => {
        expect(
          screen.queryByText('Đang tạo cụm từ khởi động riêng cho tình huống...'),
        ).not.toBeInTheDocument();
        expect(screen.getByText('custom warmup phrase')).toBeInTheDocument();
      });
      expect(hydrateCatalogWarmup).toHaveBeenCalledTimes(1);
    });
  });

  describe('AiExamGeneratorModal & HIGH-2 Integration Fixes', () => {
    it('generates, counts (x/8), deletes, and launches custom AI exams from AiExamGeneratorModal & the Home setup sheet', async () => {
      const generatedExam: ExamPack = {
        id: 'custom-toeic-1',
        examType: 'toeic_speaking',
        language: 'en',
        titleVi: 'AI TOEIC Remote Tech',
        questions: [
          {
            qNum: 1,
            partId: 'read_aloud',
            prepSeconds: 45,
            speakSeconds: 45,
            hasScratchpad: true,
            promptText: 'Welcome to our remote engineering summit.',
          },
        ],
      };
      const generateCustomExam = vi.fn(async () => {
        useAppStore.setState({
          settings: {
            ...useAppStore.getState().settings,
            customExams: [generatedExam],
          },
        });
        return generatedExam;
      });
      const deleteCustomExamPack = vi.fn(async () => undefined);
      const startSessionMock = vi.fn(async () => undefined);
      const setActiveScreenMock = vi.fn();

      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          preferredTrack: 'exam',
          preferredBand: 'TOEIC 140+',
          customExams: [],
        },
        selectedMode: 'exam_sim',
        generateCustomExam,
        deleteCustomExamPack,
        setActiveScreen: setActiveScreenMock,
      });
      useSessionStore.setState({ startSession: startSessionMock });

      const selectSetupAxisSpy = vi.fn(async () => undefined);
      useAppStore.setState({ selectSetupAxis: selectSetupAxisSpy });
      render(<HomeScreen />);
      fireEvent.click(await screen.findByTestId('home-config-chip'));
      fireEvent.click(await screen.findByTestId('open-ai-exam-btn'));

      const modal = await screen.findByTestId('ai-exam-modal');
      expect(within(modal).getByTestId('ai-exam-count')).toHaveTextContent('0/8');

      fireEvent.change(within(modal).getByTestId('ai-exam-topic-input'), {
        target: { value: 'Remote engineering' },
      });
      fireEvent.click(within(modal).getByTestId('ai-exam-submit-btn'));

      await waitFor(() => {
        expect(generateCustomExam).toHaveBeenCalledWith({
          examType: 'toeic_speaking',
          language: 'en',
          topicHint: 'Remote engineering',
        });
        expect(within(modal).getByTestId('ai-exam-created-banner')).toBeInTheDocument();
        expect(within(modal).getByTestId('ai-exam-count')).toHaveTextContent('1/8');
      });
      // UX-NAV-24: generating alone never rewrites the learner's setup.
      expect(selectSetupAxisSpy).not.toHaveBeenCalled();

      // Launch immediately
      fireEvent.click(within(modal).getByTestId('ai-exam-launch-now-btn'));
      expect(startSessionMock).toHaveBeenCalledWith({
        language: 'en',
        track: 'exam',
        targetBand: 'TOEIC 140+',
        mode: 'exam_sim',
        examPack: generatedExam,
      });
      expect(setActiveScreenMock).toHaveBeenCalledWith('stage');

      // The new exam is selectable from the setup sheet's exam dropdown
      fireEvent.click(await screen.findByTestId('home-config-chip'));
      const examSelect = await screen.findByLabelText(/Đề thi chuẩn/i);
      expect(
        within(examSelect).getByRole('option', { name: 'AI TOEIC Remote Tech' }),
      ).toBeInTheDocument();

      // Delete custom exam in modal standalone & verify cross-language BJT launch band ('J3')
      cleanup();
      const bjtExam: ExamPack = {
        id: 'custom-bjt-1',
        examType: 'bjt',
        language: 'ja',
        titleVi: 'AI BJT Keigo',
        questions: [
          {
            qNum: 1,
            partId: 'greeting_response',
            prepSeconds: 15,
            speakSeconds: 30,
            hasScratchpad: false,
            promptText: 'おはようございます。',
          },
        ],
      };
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          customExams: [generatedExam, bjtExam],
        },
        deleteCustomExamPack,
      });
      render(<AiExamGeneratorModal isOpen onClose={vi.fn()} />);
      const bjtRow = screen.getByTestId('custom-exam-item-custom-bjt-1');
      fireEvent.click(within(bjtRow).getByRole('button', { name: /Thi ngay/i }));
      // Another language than the one being practiced needs an explicit yes (UX-NAV-24).
      expect(startSessionMock).toHaveBeenCalledTimes(1);
      fireEvent.click(await screen.findByTestId('ai-exam-switch-yes'));
      expect(startSessionMock).toHaveBeenLastCalledWith({
        language: 'ja',
        track: 'exam',
        targetBand: 'J3',
        mode: 'exam_sim',
        examPack: bjtExam,
      });

      fireEvent.click(screen.getByRole('button', { name: /Xóa đề AI TOEIC Remote Tech/i }));
      expect(deleteCustomExamPack).toHaveBeenCalledWith('custom-toeic-1');
    });

    it('excludes catalogMeta from BYO track in QuickSetupBar & LibraryScreen, and launches situationId in StudyPathPanel', async () => {
      const aiSituation = makeCatalogSituations(1)[0]!;
      const aiRecord: CustomScenarioRecord = {
        id: 'en-a1-101',
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
        pack: {
          id: 'en-a1-101',
          language: 'en',
          track: 'beginner',
          minBand: 'A1',
          maxBand: 'A1',
          titleVi: 'AI Catalog Item Should Not Be BYO',
          aiPersona: 'Barista',
          openingPrompt: 'Hi!',
          objectiveChecklist: ['Order'],
          warmupPhrases: [],
          templates: [],
          staticHints: ['Speak clearly'],
          catalogMeta: { ...aiSituation, id: 'en-a1-101', num: 101, isCustomAi: true },
        },
      };
      const byoRecord: CustomScenarioRecord = {
        id: 'byo-real-1',
        createdAt: 1000,
        updatedAt: 1000,
        deletedAt: null,
        pack: {
          id: 'byo-real-1',
          language: 'en',
          track: 'byo',
          minBand: 'B1',
          maxBand: 'B1',
          titleVi: 'BYO Real Presentation',
          aiPersona: 'Audience',
          openingPrompt: 'Begin!',
          objectiveChecklist: ['Present'],
          warmupPhrases: [],
          templates: [],
          staticHints: ['Clear voice'],
        },
      };

      useAppStore.setState({
        customScenarios: [aiRecord, byoRecord],
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          preferredTrack: 'byo',
          preferredBand: 'B1',
        },
      });

      const { unmount } = render(<QuickSetupBar />);
      const scenarioSelect = screen.getByLabelText(/Tình huống/i);
      expect(within(scenarioSelect).getByText(/BYO Real Presentation/)).toBeInTheDocument();
      expect(
        within(scenarioSelect).queryByText(/AI Catalog Item Should Not Be BYO/),
      ).not.toBeInTheDocument();
      unmount();

      render(<LibraryScreen />);
      expect(within(screen.getByRole('tablist')).getAllByRole('tab')).toHaveLength(4);
      cleanup();

      render(<SettingsScreen />);
      expect(screen.getByText('Tài khoản Google & Đồng bộ đám mây')).toBeInTheDocument();
      expect(screen.queryByText('AI Catalog Item Should Not Be BYO')).not.toBeInTheDocument();
      cleanup();

      const selectCatalogSituation = vi.fn(async () => undefined);
      const selectSetupAxis = vi.fn(async () => undefined);
      const setActiveScreen = vi.fn();
      useAppStore.setState({
        selectCatalogSituation,
        selectSetupAxis,
        setActiveScreen,
        packLoader: {
          ...useAppStore.getState().packLoader,
          loadStudyPathPack: vi.fn(async () => makeStudyPathPack()),
        },
      });

      render(<StudyPathPanel language="en" />);
      await waitFor(() => {
        expect(screen.getByTestId('study-lesson-en-sp-02')).toBeInTheDocument();
      });
      fireEvent.click(
        within(screen.getByTestId('study-lesson-en-sp-02')).getByRole('button', {
          name: /Luyện bài này/i,
        }),
      );
      await waitFor(() => {
        expect(selectCatalogSituation).toHaveBeenCalledWith('en-a1-001');
        expect(setActiveScreen).toHaveBeenCalledWith('warmup');
      });
    });

    it('lists active-level catalog situations inside QuickSetupBar Tình huống dropdown and jump-to-catalog button', () => {
      const selectCatalogSituation = vi.fn(async () => undefined);
      const [a1Sit1, a1Sit2] = makeCatalogSituations(2);
      const b2Sit1: CatalogSituation = {
        ...a1Sit1!,
        id: 'en-b2-001',
        level: 'B2',
        titleVi: 'Thuyết trình báo cáo B2',
      };

      useAppStore.setState({
        catalogsByLanguage: {
          en: [a1Sit1!, a1Sit2!, b2Sit1],
        },
        selectCatalogSituation,
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          preferredTrack: 'everyday',
          preferredBand: 'A1',
        },
      });

      render(<QuickSetupBar />);

      const jumpBtn = screen.getByTestId('jump-to-catalog-btn');
      expect(jumpBtn).toHaveTextContent('Kho 3 tình huống (A0–C2)');

      const scenarioSelect = screen.getByLabelText(/Tình huống/i);
      expect(within(scenarioSelect).getByText(/#001 Tình huống mẫu 001/)).toBeInTheDocument();
      expect(within(scenarioSelect).getByText(/#002 Tình huống mẫu 002/)).toBeInTheDocument();
      expect(within(scenarioSelect).queryByText(/Thuyết trình báo cáo B2/)).not.toBeInTheDocument();

      fireEvent.change(scenarioSelect, { target: { value: a1Sit2!.id } });
      expect(selectCatalogSituation).toHaveBeenCalledWith(a1Sit2!.id, null);
    });
  });
});
