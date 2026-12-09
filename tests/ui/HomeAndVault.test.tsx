import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { createAppError } from '../../src/core/errors/AppError';
import type {
  ApiKeyProfile,
  MistakeEntry,
  PackManifest,
  ScenarioPack,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { useOnboardingStore } from '../../src/state/onboardingStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { CloudSyncSettingsPanel } from '../../src/ui/components/CloudSyncSettingsPanel';
import { KeyVaultModal } from '../../src/ui/components/KeyVaultModal';
import { PwaUpdateBanner } from '../../src/ui/components/PwaUpdateBanner';
import { QuickSetupBar } from '../../src/ui/components/QuickSetupBar';
import { WarmupCard } from '../../src/ui/components/WarmupCard';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';
import { WarmupScreen } from '../../src/ui/screens/WarmupScreen';
import { ModalShell } from '../../src/ui/components/ModalShell';
import { SegmentedControl } from '../../src/ui/components/ui/SegmentedControl';
import { t } from '../../src/locales';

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
      {
        id: 'zh-everyday',
        language: 'zh',
        track: 'everyday',
        path: '/packs/scenarios/zh-everyday.json',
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
  };
}

function makeEnScenario(): ScenarioPack {
  return {
    id: 'en-ev-coffee',
    language: 'en',
    track: 'everyday',
    minBand: 'A2',
    maxBand: 'B2',
    titleVi: 'Gọi đồ uống & trò chuyện ngắn ở quán cà phê',
    aiPersona: 'Friendly barista',
    openingPrompt: 'Good morning! What can I get started for you today?',
    objectiveChecklist: ['Order a drink', 'Ask about seating'],
    warmupPhrases: [
      {
        phrase: 'oat milk latte',
        phonetics: '/oʊt mɪlk ˈlɑːteɪ/',
        meaningVi: 'cà phê sữa yến mạch',
        example: 'Could I have an iced oat milk latte, please?',
      },
      {
        phrase: 'for here or to go',
        phonetics: '/fɔːr hɪr ɔːr tə ɡoʊ/',
        meaningVi: 'dùng tại quán hay mang đi',
        example: 'Is that for here or to go?',
      },
    ],
    templates: [{ pattern: 'Could I get a ...', hintVi: 'Gọi món lịch sự' }],
    staticHints: ['Say medium or large'],
  };
}

function makeZhScenario(): ScenarioPack {
  return {
    id: 'zh-ev-restaurant',
    language: 'zh',
    track: 'everyday',
    minBand: 'HSK 2',
    maxBand: 'HSK 4',
    titleVi: 'Gọi món ăn tại nhà hàng',
    aiPersona: 'Waiter',
    openingPrompt: '欢迎光临！',
    objectiveChecklist: ['Order food'],
    warmupPhrases: [
      {
        phrase: '招牌菜',
        phonetics: 'zhāopáicài',
        meaningVi: 'món đặc sản',
        example: '请问你们这里有什么招牌菜？',
      },
    ],
    templates: [{ pattern: '请给我...', phonetics: 'Qǐng gěi wǒ...', hintVi: 'Gọi món' }],
    staticHints: ['Hỏi món đặc sản'],
  };
}

function makeMistake(overrides: Partial<MistakeEntry> = {}): MistakeEntry {
  return {
    id: 'mistake-1',
    language: 'en',
    category: 'ending_sound',
    patternSummary: 'Thiếu âm cuối /d/ ở thì quá khứ',
    userUtterance: 'Yesterday I work late',
    correctedUtterance: 'Yesterday I worked late',
    explanationVi: 'Phát âm rõ âm /t/ hoặc /d/ cuối động từ.',
    occurrences: 3,
    resolvedCount: 1,
    status: 'open',
    lastSeenAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    ...overrides,
  };
}

function makeKey(overrides: Partial<ApiKeyProfile> = {}): ApiKeyProfile {
  return {
    id: 'key-1',
    label: 'Key Cá Nhân 1',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['gemini-2.5-flash-native-audio-preview-09-2025'],
    discoveredEvalModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('Task 4 UI: Home, QuickSetupBar, Warmup, KeyVault, PwaBanner, CloudSync', () => {
  const originalSpeechSynthesis = window.speechSynthesis;
  const originalUtterance = window.SpeechSynthesisUtterance;

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      isSecureContext: true,
      manifest: makeManifest(),
      scenariosByKey: {
        'en:everyday': [makeEnScenario()],
        'zh:everyday': [makeZhScenario()],
      },
      selectedScenarioId: 'en-ev-coffee',
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: originalSpeechSynthesis,
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      writable: true,
      value: originalUtterance,
    });
    vi.restoreAllMocks();
  });

  describe('HomeScreen & QuickSetupBar', () => {
    it('renders HTTPS LL-AUD-301 warning and blocks start when !isSecureContext (TC-12)', () => {
      const startSessionMock = vi.fn(async () => undefined);
      useSessionStore.setState({ startSession: startSessionMock });
      useAppStore.setState({ isSecureContext: false });

      render(<QuickSetupBar />);

      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(/LL-AUD-301/);
      expect(alert).toHaveTextContent(/HTTPS/i);

      const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
      expect(startBtn).toBeDisabled();
      fireEvent.click(startBtn);
      expect(startSessionMock).not.toHaveBeenCalled();
    });

    it('shows empty Key Vault CTA opening KeyVaultModal, headphone tip, and top-2 open mistakes (BR-07, BR-18)', async () => {
      const mistakes: MistakeEntry[] = [
        makeMistake({ id: 'm1', patternSummary: 'Lỗi 1 (ít hơn)', occurrences: 2 }),
        makeMistake({ id: 'm2', patternSummary: 'Lỗi 2 (nhiều nhất)', occurrences: 5 }),
        makeMistake({ id: 'm3', patternSummary: 'Lỗi 3 (đứng nhì)', occurrences: 4 }),
        makeMistake({
          id: 'm4',
          patternSummary: 'Lỗi đã xong',
          status: 'resolved',
          occurrences: 9,
        }),
        makeMistake({ id: 'm5', language: 'zh', patternSummary: 'Lỗi ZH', occurrences: 10 }),
      ];
      useAppStore.setState({
        apiKeys: [],
        mistakes,
        sessions: [
          {
            id: 's1',
            createdAt: 100,
            updatedAt: 100,
            language: 'en',
            track: 'everyday',
            mode: 'roleplay',
            targetBand: 'B1',
            modelUsed: 'gemini-live',
            scenarioId: 'en-ev-coffee',
            topicTitle: 'Coffee',
            activeSpeakingSec: 30,
            totalWordCount: 40,
            speedMetric: 80,
            speedUnit: 'wpm',
            fillerCount: 0,
            injectedMistakeIds: [],
            turns: [],
          },
        ],
        phrasebook: [
          {
            id: 'p1',
            language: 'en',
            phrase: 'oat milk latte',
            meaningVi: 'cà phê sữa yến mạch',
            targetBand: 'B1',
            createdAt: 100,
            updatedAt: 100,
          },
        ],
      });

      render(<HomeScreen />);

      // Quick stats summary (4 open mistakes across EN+ZH, 1 session, 1 phrase)
      expect(screen.getByRole('region', { name: /Tổng quan luyện tập/i })).toBeInTheDocument();
      expect(screen.getByTestId('home-stat-sessions')).toHaveTextContent('1');
      expect(screen.getByTestId('home-stat-mistakes')).toHaveTextContent('4');
      expect(screen.getByTestId('home-stat-phrases')).toHaveTextContent('1');

      // Headphone tip (BR-07)
      expect(screen.getByText(/tai nghe/i)).toBeInTheDocument();

      // Top 2 open EN mistakes sorted by occurrences desc (one "Ôn nhanh" card, UX-NAV-20)
      const mistakePreview = await screen.findByTestId('mistake-bank-preview');
      expect(screen.getAllByTestId('home-quick-review')).toHaveLength(1);
      expect(within(mistakePreview).getByText(/Lỗi 2 \(nhiều nhất\)/)).toBeInTheDocument();
      expect(within(mistakePreview).getByText(/Lỗi 3 \(đứng nhì\)/)).toBeInTheDocument();
      expect(within(mistakePreview).queryByText(/Lỗi 1/)).not.toBeInTheDocument();
      expect(within(mistakePreview).queryByText(/Lỗi đã xong/)).not.toBeInTheDocument();
      expect(within(mistakePreview).queryByText(/Lỗi ZH/)).not.toBeInTheDocument();

      // Empty Key Vault CTA opens KeyVaultModal; the hero CTA is never disabled (UX-NAV-19)
      expect(await screen.findByTestId('start-session-btn')).not.toBeDisabled();
      const vaultCta = screen.getByTestId('empty-key-vault-cta');
      fireEvent.click(vaultCta);
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });

    it('renders single KeyVaultModal instance when HomeScreen is hosted inside App and marks background inert', async () => {
      useAppStore.setState({
        bootstrapped: true,
        activeScreen: 'home',
        apiKeys: [],
      });

      render(<App />);

      fireEvent.click(screen.getByTestId('empty-key-vault-cta'));
      const dialogs = await screen.findAllByRole('dialog');
      expect(dialogs).toHaveLength(1);

      const main = document.querySelector('main');
      expect(main?.closest('[inert]')).not.toBeNull();
      expect(main?.closest('[aria-hidden="true"]')).not.toBeNull();

      fireEvent.click(within(dialogs[0]!).getByRole('button', { name: 'Đóng' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.querySelector('[inert]')).toBeNull();
    });

    it('triggers selectSetupAxis on axis switches, locks exam_sim with TOEIC part filter on exam track, and starts session synchronously', async () => {
      const selectSetupAxisMock = vi.fn(async () => undefined);
      const startSessionMock = vi.fn(async () => undefined);
      const enterWarmupMock = vi.fn();
      const setActiveScreenMock = vi.fn();

      useAppStore.setState({
        apiKeys: [makeKey()],
        activeKeyId: 'key-1',
        selectSetupAxis: selectSetupAxisMock,
        setActiveScreen: setActiveScreenMock,
      });
      useSessionStore.setState({
        startSession: startSessionMock,
        enterWarmup: enterWarmupMock,
      });

      const { rerender } = render(<QuickSetupBar />);

      const langSelect = screen.getByLabelText(/Ngôn ngữ/i);
      fireEvent.change(langSelect, { target: { value: 'zh' } });
      expect(selectSetupAxisMock).toHaveBeenCalledWith({ language: 'zh' });

      const trackSelect = screen.getByLabelText(/Chủ đề/i);
      fireEvent.change(trackSelect, { target: { value: 'exam' } });
      expect(selectSetupAxisMock).toHaveBeenCalledWith({ track: 'exam' });

      // Simulate store updated to exam track
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredTrack: 'exam',
        },
        selectedMode: 'exam_sim',
      });
      rerender(<QuickSetupBar />);

      const modeSelect = screen.getByLabelText(/Chế độ/i) as HTMLSelectElement;
      expect(modeSelect).toBeDisabled();
      expect(modeSelect.value).toBe('exam_sim');

      const partSelect = screen.getByLabelText(/Phần thi TOEIC/i);
      fireEvent.change(partSelect, { target: { value: 'picture' } });
      expect(selectSetupAxisMock).toHaveBeenCalledWith({ examPartFilter: 'picture' });

      // Switch back to everyday to verify Warm-up CTA & Start CTA
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredTrack: 'everyday',
        },
        selectedMode: 'roleplay',
      });
      rerender(<QuickSetupBar />);

      const warmupBtn = screen.getByRole('button', { name: /Warm-up 30s/i });
      fireEvent.click(warmupBtn);
      expect(enterWarmupMock).toHaveBeenCalledTimes(1);
      expect(setActiveScreenMock).toHaveBeenCalledWith('warmup');

      const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
      fireEvent.click(startBtn);
      expect(startSessionMock).toHaveBeenCalledTimes(1);
    });

    it('hides TOEIC_PARTS, disables exam option & Start, and displays invalidComboNotice for zh + exam when no zh exam exists', () => {
      const startSessionMock = vi.fn(async () => undefined);
      useSessionStore.setState({ startSession: startSessionMock });
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'zh',
          preferredTrack: 'everyday',
          preferredBand: 'HSK 3',
        },
        selectedScenarioId: 'zh-ev-restaurant',
      });

      const { rerender } = render(<QuickSetupBar />);

      const trackSelect = screen.getByLabelText(/Chủ đề/i) as HTMLSelectElement;
      const examOption = within(trackSelect).getByRole('option', {
        name: /Luyện thi/i,
      }) as HTMLOptionElement;
      expect(examOption).toBeDisabled();

      // Simulate store state reaching zh + exam (e.g. switching language from en+exam)
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'zh',
          preferredTrack: 'exam',
          preferredBand: 'HSK 3',
        },
        selectedMode: 'exam_sim',
      });
      rerender(<QuickSetupBar />);

      expect(screen.queryByLabelText(/Phần thi TOEIC/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Đề thi chuẩn/i)).not.toBeInTheDocument();
      expect(
        screen.getByText(/Tổ hợp trình độ và mục tiêu này không khả dụng/i),
      ).toBeInTheDocument();

      const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
      expect(startBtn).toBeDisabled();
      fireEvent.click(startBtn);
      expect(startSessionMock).not.toHaveBeenCalled();
    });

    it('gates TOEIC_PARTS to toeic exams, excludes A0 on exam track, hides technical live model badge, and disables Start when beginner track has no scenarios', () => {
      useAppStore.setState({
        apiKeys: [makeKey()],
        activeKeyId: 'key-1',
        manifest: {
          ...makeManifest(),
          exams: [
            {
              id: 'ielts-speaking-01',
              examType: 'ielts_speaking',
              language: 'en',
              titleVi: 'IELTS Speaking 01',
              path: '/packs/exams/ielts-speaking-01.json',
            },
          ],
        },
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          preferredTrack: 'exam',
          liveModelId: 'gemini-4-live',
        },
        selectedExamId: 'ielts-speaking-01',
        selectedMode: 'exam_sim',
      });

      const { rerender } = render(<QuickSetupBar />);
      expect(screen.getByLabelText(/Đề thi chuẩn/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/Phần thi TOEIC/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Model Live/i)).not.toBeInTheDocument();
      const bandSelect = screen.getByLabelText(/Trình độ mục tiêu/i);
      expect(within(bandSelect).queryByRole('option', { name: 'A0' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bắt đầu ngay/i })).not.toBeDisabled();

      // Beginner track with no beginner scenarios in manifest
      useAppStore.setState({
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'en',
          preferredTrack: 'beginner',
        },
        selectedMode: 'roleplay',
      });
      rerender(<QuickSetupBar />);
      expect(
        screen.getByText(/Tổ hợp trình độ và mục tiêu này không khả dụng/i),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bắt đầu ngay/i })).toBeDisabled();
    });

    it('disables Start and Warm-up and renders Key Vault CTA in QuickSetupBar when keys exist but none is active', () => {
      const onOpenKeyVault = vi.fn();
      const enterWarmupMock = vi.fn();
      const startSessionMock = vi.fn(async () => undefined);
      useSessionStore.setState({
        enterWarmup: enterWarmupMock,
        startSession: startSessionMock,
      });
      useAppStore.setState({
        apiKeys: [{ ...makeKey(), isActive: false }],
        activeKeyId: null,
      });

      render(<QuickSetupBar onOpenKeyVault={onOpenKeyVault} />);

      const vaultCta = screen.getByTestId('empty-key-vault-cta');
      expect(vaultCta).toBeInTheDocument();
      fireEvent.click(vaultCta);
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);

      const warmupBtn = screen.getByRole('button', { name: /Warm-up 30s/i });
      const startBtn = screen.getByRole('button', { name: /Bắt đầu ngay/i });
      expect(warmupBtn).toBeDisabled();
      expect(startBtn).toBeDisabled();
      fireEvent.click(warmupBtn);
      fireEvent.click(startBtn);
      expect(enterWarmupMock).not.toHaveBeenCalled();
      expect(startSessionMock).not.toHaveBeenCalled();
    });
  });

  describe('WarmupCard & WarmupScreen', () => {
    it('renders ZH phonetics with lang="zh", speaks safely, pins phrasebook (BR-34, TC-31), and triggers start/skip', async () => {
      const pinPhraseMock = vi.fn(async () => ({
        id: 'phrase-1',
        language: 'zh',
        phrase: '招牌菜',
        phonetics: 'zhāopáicài',
        meaningVi: 'món đặc sản',
        targetBand: 'HSK 3',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
      }));
      useAppStore.setState({
        apiKeys: [makeKey()],
        activeKeyId: 'key-1',
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'zh',
        },
        selectedScenarioId: 'zh-ev-restaurant',
        pinPhrase: pinPhraseMock,
      });

      const speakSpy = vi.fn();
      const cancelSpy = vi.fn();
      class MockUtterance {
        lang = '';
        constructor(public text: string) {}
      }
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        writable: true,
        value: { speak: speakSpy, cancel: cancelSpy },
      });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        configurable: true,
        writable: true,
        value: MockUtterance,
      });

      const onStartLive = vi.fn();

      render(<WarmupCard onStartLive={onStartLive} />);

      const phraseEl = screen.getByText('招牌菜');
      expect(phraseEl.closest('[lang="zh"]')).not.toBeNull();
      expect(screen.getByText('zhāopáicài')).toBeInTheDocument();
      expect(screen.getByText('món đặc sản')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Nghe mẫu/i }));
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(speakSpy).toHaveBeenCalledTimes(1);
      expect(speakSpy.mock.calls[0]?.[0]).toMatchObject({ text: '招牌菜', lang: 'cmn-CN' });

      const pinBtn = screen.getByRole('button', { name: /Ghim vào Phrasebook/i });
      fireEvent.click(pinBtn);
      await waitFor(() => {
        expect(pinPhraseMock).toHaveBeenCalledWith({
          language: 'zh',
          phrase: '招牌菜',
          phonetics: 'zhāopáicài',
          meaningVi: 'món đặc sản',
          contextNote: '请问你们这里有什么招牌菜？',
        });
      });

      // Simulate phrasebook updated -> button becomes disabled "Đã ghim"
      useAppStore.setState({
        phrasebook: [
          {
            id: 'phrase-1',
            language: 'zh',
            phrase: '招牌菜',
            phonetics: 'zhāopáicài',
            meaningVi: 'món đặc sản',
            targetBand: 'HSK 3',
            createdAt: 1,
            updatedAt: 1,
            deletedAt: null,
          },
        ],
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Đã ghim/i })).toBeDisabled();
      });

      fireEvent.click(screen.getByRole('button', { name: /^Vào nói$/i }));
      expect(onStartLive).toHaveBeenCalledTimes(1);
      // UX-STG-30: one primary CTA only, no second "Bỏ qua" with the same meaning.
      expect(screen.queryByRole('button', { name: /Bỏ qua/i })).toBeNull();
    });

    it('renders WarmupScreen fallback notice cleanly when no scenario is loaded and speechSynthesis is missing', () => {
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        writable: true,
        value: undefined,
      });
      useAppStore.setState({
        scenariosByKey: {},
        selectedScenarioId: null,
      });

      render(<WarmupScreen />);
      expect(screen.getByText(/Chưa có cụm từ khởi động/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Vào nói$/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Về trang chủ/i })).toBeInTheDocument();
    });

    it('wires Vào nói to start live session and Về trang chủ to resetToIdle+home; without a key Vào nói opens the key vault with a pending intent (UX-NAV-37)', () => {
      const startSessionMock = vi.fn(async () => undefined);
      const resetToIdleMock = vi.fn();
      const setActiveScreenMock = vi.fn();
      const onOpenKeyVault = vi.fn();

      useAppStore.setState({
        apiKeys: [],
        setActiveScreen: setActiveScreenMock,
      });
      useSessionStore.setState({
        startSession: startSessionMock,
        resetToIdle: resetToIdleMock,
      });

      const { rerender } = render(
        <WarmupCard scenario={makeEnScenario()} language="en" onOpenKeyVault={onOpenKeyVault} />,
      );

      expect(screen.getByRole('button', { name: /^Vào nói$/i })).toBeEnabled();
      fireEvent.click(screen.getByTestId('warmup-empty-key-vault-cta'));
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /^Vào nói$/i }));
      expect(onOpenKeyVault).toHaveBeenCalledTimes(2);
      expect(startSessionMock).not.toHaveBeenCalled();
      expect(useOnboardingStore.getState().pendingIntent).not.toBeNull();
      useOnboardingStore.getState().setPendingIntent(null);

      fireEvent.click(screen.getByRole('button', { name: /Về trang chủ/i }));
      expect(resetToIdleMock).toHaveBeenCalledTimes(1);
      expect(setActiveScreenMock).toHaveBeenCalledWith('home');

      useAppStore.setState({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
      rerender(
        <WarmupCard scenario={makeEnScenario()} language="en" onOpenKeyVault={onOpenKeyVault} />,
      );
      fireEvent.click(screen.getByRole('button', { name: /^Vào nói$/i }));
      expect(startSessionMock).toHaveBeenCalledTimes(1);
      expect(setActiveScreenMock).toHaveBeenCalledWith('stage');
    });

    it('blocks Vào nói when !isSecureContext and displays accessible error if pinPhrase rejects', async () => {
      const onStartLive = vi.fn();
      const pinPhraseMock = vi.fn(async () => {
        throw createAppError('LL-DB-603');
      });
      useAppStore.setState({
        isSecureContext: false,
        pinPhrase: pinPhraseMock,
      });

      render(<WarmupCard scenario={makeEnScenario()} language="en" onStartLive={onStartLive} />);

      const alerts = screen.getAllByRole('alert');
      expect(alerts[0]).toHaveTextContent(/LL-AUD-301/);

      const startLiveBtn = screen.getByRole('button', { name: /^Vào nói$/i });
      expect(startLiveBtn).toBeDisabled();
      fireEvent.click(startLiveBtn);
      expect(onStartLive).not.toHaveBeenCalled();

      const pinBtns = screen.getAllByRole('button', { name: /Ghim vào Phrasebook/i });
      fireEvent.click(pinBtns[0]!);
      await waitFor(() => {
        expect(
          screen.getAllByRole('alert').some((el) => /LL-DB-603/.test(el.textContent ?? '')),
        ).toBe(true);
      });
    });

    it('keeps Vào nói clickable (opens key vault) and renders Key Vault CTA in WarmupCard when keys exist but none is active', () => {
      const onOpenKeyVault = vi.fn();
      const onStartLive = vi.fn();

      useAppStore.setState({
        apiKeys: [{ ...makeKey(), isActive: false }],
        activeKeyId: null,
      });

      render(
        <WarmupCard
          scenario={makeEnScenario()}
          language="en"
          onStartLive={onStartLive}
          onOpenKeyVault={onOpenKeyVault}
        />,
      );

      const vaultCta = screen.getByTestId('warmup-empty-key-vault-cta');
      expect(vaultCta).toBeInTheDocument();
      fireEvent.click(vaultCta);
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);

      const startLiveBtn = screen.getByRole('button', { name: /^Vào nói$/i });
      expect(startLiveBtn).toBeEnabled();
      fireEvent.click(startLiveBtn);
      expect(onOpenKeyVault).toHaveBeenCalledTimes(2);
      expect(onStartLive).not.toHaveBeenCalled();
      useOnboardingStore.getState().setPendingIntent(null);
    });
  });

  describe('KeyVaultModal', () => {
    it('adds a valid key with masked input (TC-01), displays auto-selected model read-only, and switches active key (TC-04)', async () => {
      const mockTestKey = 'AIzaSyTEST_MOCK_KEY_VALID_001';
      const addAndTestMock = vi.fn(async (label: string) => {
        const profile = makeKey({
          id: 'key-2',
          label: label || 'Gemini Key',
          isActive: true,
          discoveredLiveModels: ['gemini-4-live'],
          discoveredEvalModels: ['gemini-4-hydrogen'],
        });
        useAppStore.setState((prev) => ({
          apiKeys: [...prev.apiKeys.map((k) => ({ ...k, isActive: false })), profile],
          activeKeyId: profile.id,
          settings: {
            ...prev.settings,
            liveModelId: 'gemini-4-live',
            evaluatorModelId: 'gemini-4-hydrogen',
          },
        }));
        return {
          profile,
          discovered: {
            liveModels: profile.discoveredLiveModels,
            evalModels: profile.discoveredEvalModels,
            translateModels: [],
            recommendedLiveModel: 'gemini-4-live',
            recommendedEvalModel: 'gemini-4-hydrogen',
            recommendedTranslateModel: null,
          },
        };
      });
      const switchActiveMock = vi.fn(async (id: string) => {
        useAppStore.setState((prev) => ({
          apiKeys: prev.apiKeys.map((k) => ({ ...k, isActive: k.id === id })),
          activeKeyId: id,
        }));
      });
      const deleteApiKeyMock = vi.fn(async (id: string) => {
        useAppStore.setState((prev) => ({
          apiKeys: prev.apiKeys.filter((k) => k.id !== id),
        }));
      });
      const onClose = vi.fn();

      useAppStore.setState({
        apiKeys: [makeKey({ id: 'key-1', label: 'Key Cũ', isActive: true })],
        activeKeyId: 'key-1',
        addAndTestApiKey: addAndTestMock,
        switchActiveKey: switchActiveMock,
        deleteApiKey: deleteApiKeyMock,
      });

      render(<KeyVaultModal isOpen onClose={onClose} />);

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(screen.queryByLabelText(/Custom Model ID/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Live Model/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Evaluator Model/i)).not.toBeInTheDocument();

      const keyInput = screen.getByLabelText(/^Gemini API Key$/i) as HTMLInputElement;
      expect(keyInput.type).toBe('password');

      fireEvent.change(screen.getByLabelText(/Tên gợi nhớ/i), {
        target: { value: 'Key Dự Phòng' },
      });
      fireEvent.change(keyInput, { target: { value: mockTestKey } });

      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/i }));

      await waitFor(() => {
        expect(addAndTestMock).toHaveBeenCalledWith('Key Dự Phòng', mockTestKey);
      });

      // Raw key cleared from input and never exposed in DOM text
      expect(keyInput.value).toBe('');
      expect(document.body.textContent).not.toContain(mockTestKey);
      expect(screen.getByText('Key Dự Phòng')).toBeInTheDocument();
      expect(screen.getByText(/Model Gemini tự động:/i)).toBeInTheDocument();
      expect(screen.getByText('gemini-4-live')).toBeInTheDocument();

      // 1-tap switch active key back to key-1 (TC-04)
      const switchBtn = screen.getByRole('button', { name: /Chọn dùng/i });
      fireEvent.click(switchBtn);
      await waitFor(() => {
        expect(switchActiveMock).toHaveBeenCalledWith('key-1');
      });

      // Delete key inline confirmation flow
      fireEvent.click(screen.getByRole('button', { name: /Xóa Key Dự Phòng/i }));
      fireEvent.click(screen.getByRole('button', { name: /Xác nhận xóa/i }));
      await waitFor(() => {
        expect(deleteApiKeyMock).toHaveBeenCalledWith('key-2');
      });

      // Esc closes modal
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('rejects invalid 401 key with inline LL-AUTH-102 error without modifying apiKeys (TC-02)', async () => {
      const invalidKey = 'AIzaSyTEST_MOCK_KEY_BAD_401';
      const addAndTestMock = vi.fn(async () => {
        throw createAppError('LL-AUTH-102', { httpStatus: 401 });
      });
      useAppStore.setState({
        apiKeys: [],
        addAndTestApiKey: addAndTestMock,
      });

      render(<KeyVaultModal isOpen onClose={vi.fn()} />);

      fireEvent.change(screen.getByLabelText(/^Gemini API Key$/i), {
        target: { value: invalidKey },
      });
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/i }));

      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(/LL-AUTH-102/);
      });
      expect(useAppStore.getState().apiKeys).toHaveLength(0);
      expect(document.body.textContent).not.toContain(invalidKey);
    });

    it('resets transient inputs/errors/confirmDeleteId on close and surfaces switchActiveKey/deleteApiKey errors cleanly', async () => {
      const switchActiveMock = vi.fn(async () => {
        throw createAppError('LL-DB-603');
      });
      const deleteApiKeyMock = vi.fn(async () => {
        throw createAppError('LL-DB-604');
      });
      useAppStore.setState({
        apiKeys: [
          makeKey({ id: 'key-1', label: 'Key Một', isActive: true }),
          makeKey({ id: 'key-2', label: 'Key Hai', isActive: false }),
        ],
        activeKeyId: 'key-1',
        switchActiveKey: switchActiveMock,
        deleteApiKey: deleteApiKeyMock,
      });

      const { rerender } = render(<KeyVaultModal isOpen onClose={vi.fn()} />);

      fireEvent.change(screen.getByLabelText(/Tên gợi nhớ/i), {
        target: { value: 'Draft Label' },
      });
      fireEvent.change(screen.getByLabelText(/^Gemini API Key$/i), {
        target: { value: 'AIzaSyTEMP_SECRET' },
      });

      // Trigger switchActiveKey error
      fireEvent.click(screen.getByRole('button', { name: /Chọn dùng/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-603/);
      });

      // Trigger deleteApiKey confirmation & error
      fireEvent.click(screen.getByRole('button', { name: /Xóa Key Một/i }));
      expect(screen.getByRole('button', { name: /Xác nhận xóa/i })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Xác nhận xóa/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-604/);
      });

      // Re-open delete confirmation so we can test it resets when closed
      fireEvent.click(screen.getByRole('button', { name: /Xóa Key Một/i }));
      expect(screen.getByRole('button', { name: /Xác nhận xóa/i })).toBeInTheDocument();

      // Close modal -> reopen modal
      rerender(<KeyVaultModal isOpen={false} onClose={vi.fn()} />);
      rerender(<KeyVaultModal isOpen onClose={vi.fn()} />);

      expect((screen.getByLabelText(/Tên gợi nhớ/i) as HTMLInputElement).value).toBe('');
      expect((screen.getByLabelText(/^Gemini API Key$/i) as HTMLInputElement).value).toBe('');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Xác nhận xóa/i })).not.toBeInTheDocument();
    });
  });

  describe('PwaUpdateBanner (BR-31, TC-36)', () => {
    it('renders ONLY in Idle and Debrief when pwaUpdateAvailable is true, and hides during active speaking states', async () => {
      const triggerMock = vi.fn(async () => undefined);
      useAppStore.setState({
        pwaUpdateAvailable: true,
        triggerPwaUpdate: triggerMock,
      });

      // 1. Idle -> visible
      useSessionStore.setState({ sessionState: 'Idle', readySubState: 'Listening' });
      const { rerender } = render(<PwaUpdateBanner />);
      expect(screen.getByText(/Đã có bản cập nhật mới/i)).toBeInTheDocument();

      // 2. Active / non-Idle / non-Debrief states -> hidden
      for (const hiddenState of [
        'Warmup',
        'Connecting',
        'SetupPending',
        'Ready',
        'Reconnecting',
        'Evaluating',
        'ErrorFallback',
      ] as const) {
        useSessionStore.setState({ sessionState: hiddenState, readySubState: 'UserSpeaking' });
        rerender(<PwaUpdateBanner />);
        expect(screen.queryByText(/Đã có bản cập nhật mới/i)).not.toBeInTheDocument();
      }

      // 3. Debrief -> visible again and triggers update
      useSessionStore.setState({ sessionState: 'Debrief' });
      rerender(<PwaUpdateBanner />);
      const reloadBtn = screen.getByRole('button', { name: /Tải lại ngay/i });
      fireEvent.click(reloadBtn);
      expect(triggerMock).toHaveBeenCalledTimes(1);
    });

    it('displays accessible error alert if triggerPwaUpdate rejects', async () => {
      const triggerMock = vi.fn(async () => {
        throw createAppError('LL-CNT-706');
      });
      useAppStore.setState({
        pwaUpdateAvailable: true,
        triggerPwaUpdate: triggerMock,
      });
      useSessionStore.setState({ sessionState: 'Idle' });

      render(<PwaUpdateBanner />);
      fireEvent.click(screen.getByRole('button', { name: /Tải lại ngay/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-CNT-706/);
      });
    });
  });

  describe('CloudSyncSettingsPanel (Google OAuth + D1 Cloud Sync)', () => {
    it('renders Google sign-in button when signed out and omits legacy Sync Token UI', () => {
      const signInMock = vi.fn();
      useAppStore.setState({
        googleAuthStatus: 'signed_out',
        googleUser: null,
        googleDbReady: true,
        signInWithGoogle: signInMock,
      });

      render(<CloudSyncSettingsPanel />);

      expect(screen.queryByTestId('legacy-sync-token-details')).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Mã SYNC_TOKEN/i)).not.toBeInTheDocument();
      expect(screen.getByText('Chưa đăng nhập')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('google-signin-btn'));
      expect(signInMock).toHaveBeenCalledWith('/?screen=settings');
    });

    it('syncs immediately when signed in with Google, supports sign out, and distinguishes LL-SYNC-801 vs LL-SYNC-802', async () => {
      const signOutMock = vi.fn(async () => undefined);
      const runCloudSyncMock = vi.fn(async () => {
        useAppStore.setState((prev) => ({
          settings: { ...prev.settings, lastSyncedAt: 1_700_000_500_000 },
          syncLastResult: { pushed: 3, pulled: 1, lwwConflicts: 0 },
        }));
        return { pushed: 3, pulled: 1, lwwConflicts: 0 };
      });

      useAppStore.setState({
        googleAuthStatus: 'signed_in',
        googleUser: {
          id: 'google:123',
          email: 'learner@example.com',
          name: 'Minh Nguyen',
        },
        googleDbReady: true,
        runCloudSync: runCloudSyncMock,
        signOutGoogle: signOutMock,
      });

      render(<CloudSyncSettingsPanel />);

      expect(screen.getByText('Đã kết nối Google')).toBeInTheDocument();
      expect(screen.getByText('Minh Nguyen')).toBeInTheDocument();
      expect(screen.getByText('learner@example.com')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('google-sync-now-btn'));
      await waitFor(() => {
        expect(runCloudSyncMock).toHaveBeenCalledWith();
      });
      expect(screen.getByText(/Đẩy lên: 3/i)).toBeInTheDocument();

      // Test LL-SYNC-801 (401 auth error)
      runCloudSyncMock.mockRejectedValueOnce(createAppError('LL-SYNC-801', { httpStatus: 401 }));
      fireEvent.click(screen.getByTestId('google-sync-now-btn'));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-801/);
      });

      // Test LL-SYNC-802 (503/Offline local-first still works)
      runCloudSyncMock.mockRejectedValueOnce(createAppError('LL-SYNC-802', { httpStatus: 503 }));
      fireEvent.click(screen.getByTestId('google-sync-now-btn'));
      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(/LL-SYNC-802/);
        expect(alert).toHaveTextContent(/vẫn được lưu an toàn trên máy|học bình thường/i);
      });

      // UX-NAV-47: sign-out is confirmed first and says the local key/data are kept.
      fireEvent.click(screen.getByTestId('google-signout-btn'));
      expect(signOutMock).not.toHaveBeenCalled();
      const dialog = await screen.findByRole('alertdialog');
      expect(dialog).toHaveTextContent(/Key và dữ liệu trên máy này vẫn được giữ/i);

      // Cancelling ("Ở lại") never signs out.
      fireEvent.click(within(dialog).getByRole('button', { name: 'Ở lại' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(signOutMock).not.toHaveBeenCalled();

      // Confirming signs out exactly once.
      fireEvent.click(screen.getByTestId('google-signout-btn'));
      fireEvent.click(await screen.findByTestId('google-signout-confirm-btn'));
      expect(signOutMock).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    });

    it('scrubs raw secrets from unexpected sync UI errors and surfaces googleAuthError cleanly', async () => {
      const clearGoogleAuthErrorMock = vi.fn(() => {
        useAppStore.setState({ googleAuthError: null });
      });
      const runCloudSyncMock = vi
        .fn()
        .mockRejectedValueOnce(
          new Error('Unexpected fetch failure for https://x?key=AIzaSyTEST_MOCK_KEY_UI_LEAK_12345'),
        );
      useAppStore.setState({
        googleAuthStatus: 'signed_in',
        googleUser: { id: 'google:1', email: 'u@example.com', name: 'User' },
        googleDbReady: true,
        googleAuthError: 'Google OAuth chưa sẵn sàng',
        clearGoogleAuthError: clearGoogleAuthErrorMock,
        runCloudSync: runCloudSyncMock,
      });

      render(<CloudSyncSettingsPanel />);

      expect(screen.getByText('Google OAuth chưa sẵn sàng')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
      expect(clearGoogleAuthErrorMock).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('google-sync-now-btn'));
      await waitFor(() => {
        const alert = screen.getByRole('alert');
        // UX-XC-29: non-AppError failures surface the generic message, never the raw error text.
        expect(alert).toHaveTextContent(t('errors.generic'));
      });
      // Scan the whole document (overlays render in portals): no secret may appear anywhere.
      const pageText = document.body.textContent ?? '';
      expect(pageText).not.toContain('AIzaSyTEST_MOCK_KEY');
      expect(pageText).not.toContain('UI_LEAK');
      expect(pageText).not.toContain('?key=');
      expect(pageText).not.toContain('Unexpected fetch failure');
      expect(document.body.innerHTML).not.toContain('AIzaSyTEST_MOCK_KEY');
    });
  });

  describe('UI Primitives & Warmup Tap-to-Lookup', () => {
    it('renders SegmentedControl with equal-column grid on fullWidth and omits scroll-fade-x when not overflowing', () => {
      const { rerender } = render(
        <SegmentedControl
          ariaLabel="Thái độ"
          fullWidth
          value="neutral"
          onChange={vi.fn()}
          options={[
            { value: 'friendly', label: 'Thân thiện' },
            { value: 'neutral', label: 'Trung lập' },
            { value: 'strict', label: 'Khó tính' },
          ]}
        />,
      );
      const group = screen.getByRole('group', { name: 'Thái độ' });
      expect(group.className).toContain('grid-flow-col');
      expect(group.className).toContain('auto-cols-fr');
      expect(group.className).not.toContain('flex-wrap');

      rerender(
        <SegmentedControl
          ariaLabel="Ngôn ngữ"
          scrollable
          value="all"
          onChange={vi.fn()}
          options={[
            { value: 'all', label: 'Tất cả' },
            { value: 'en', label: 'EN' },
          ]}
        />,
      );
      const scrollGroup = screen.getByRole('group', { name: 'Ngôn ngữ' });
      expect(scrollGroup.className).not.toContain('scroll-fade-x');
    });

    it('closes ModalShell on backdrop click while ignoring clicks inside the dialog surface', () => {
      const onClose = vi.fn();
      render(
        <ModalShell isOpen={true} onClose={onClose} title="Cửa sổ thử nghiệm">
          <p>Nội dung hộp thoại</p>
        </ModalShell>,
      );

      fireEvent.pointerDown(screen.getByText('Nội dung hộp thoại'));
      fireEvent.click(screen.getByText('Nội dung hộp thoại'));
      expect(onClose).not.toHaveBeenCalled();

      // ModalShell is portaled to <body>; the backdrop is the dialog's parent (WP-1.2, UX-DS-06).
      const backdrop = screen.getByRole('dialog').parentElement as HTMLElement;
      fireEvent.pointerDown(backdrop);
      fireEvent.click(backdrop);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('opens WordLookupModal when tapping a word inside WarmupCard phrase text', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
        async () =>
          new Response(
            JSON.stringify({
              phrase: 'reschedule',
              phonetics: '/ɹiːˈʃɛdjuːl/',
              meaningVi: 'lên lịch lại',
              definitionL2: 'To schedule again or at a different time.',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
      );

      try {
        render(
          <WarmupCard
            scenario={{
              ...makeEnScenario(),
              warmupPhrases: [
                {
                  phrase: 'Can we reschedule tomorrow?',
                  meaningVi: 'Chúng ta dời lịch sang ngày mai được không?',
                  example: 'Let us reschedule tomorrow morning.',
                },
              ],
            }}
            language="en"
            onStartLive={vi.fn()}
            onOpenKeyVault={vi.fn()}
          />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Can we reschedule tomorrow?' }));

        await waitFor(() => {
          expect(screen.getByRole('dialog')).toBeInTheDocument();
          expect(
            screen.getByText('Chúng ta dời lịch sang ngày mai được không?'),
          ).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: 'reschedule' }));
        await waitFor(() => {
          expect(screen.getByText('lên lịch lại')).toBeInTheDocument();
          expect(screen.getByTestId('word-lookup-back-btn')).toBeInTheDocument();
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });
});
