import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { CloudSyncSettingsPanel } from '../../src/ui/components/CloudSyncSettingsPanel';
import { KeyVaultModal } from '../../src/ui/components/KeyVaultModal';
import { PwaUpdateBanner } from '../../src/ui/components/PwaUpdateBanner';
import { QuickSetupBar } from '../../src/ui/components/QuickSetupBar';
import { WarmupCard } from '../../src/ui/components/WarmupCard';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';
import { WarmupScreen } from '../../src/ui/screens/WarmupScreen';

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

      // Top 2 open EN mistakes sorted by occurrences desc
      const mistakePreview = screen.getByTestId('mistake-bank-preview');
      expect(within(mistakePreview).getByText(/Lỗi 2 \(nhiều nhất\)/)).toBeInTheDocument();
      expect(within(mistakePreview).getByText(/Lỗi 3 \(đứng nhì\)/)).toBeInTheDocument();
      expect(within(mistakePreview).queryByText(/Lỗi 1/)).not.toBeInTheDocument();
      expect(within(mistakePreview).queryByText(/Lỗi đã xong/)).not.toBeInTheDocument();
      expect(within(mistakePreview).queryByText(/Lỗi ZH/)).not.toBeInTheDocument();

      // Empty Key Vault CTA opens KeyVaultModal, and Start is disabled until at least 1 key exists
      expect(screen.getByRole('button', { name: /Bắt đầu ngay/i })).toBeDisabled();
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

      fireEvent.click(screen.getAllByRole('button', { name: /Quản lý API Key/i })[0]!);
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

    it('gates TOEIC_PARTS to toeic exams, excludes A0 on exam track, shows active Live model, and disables Start when beginner track has no scenarios', () => {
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
      expect(screen.getByText(/Model Live/i)).toBeInTheDocument();
      expect(screen.getByText('gemini-4-live')).toBeInTheDocument();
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
      const onSkip = vi.fn();

      render(<WarmupCard onStartLive={onStartLive} onSkip={onSkip} />);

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

      fireEvent.click(screen.getByRole('button', { name: /Vào nói luôn/i }));
      expect(onStartLive).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Bỏ qua/i }));
      expect(onSkip).toHaveBeenCalledTimes(1);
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
      expect(screen.getByRole('button', { name: /Vào nói luôn/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bỏ qua/i })).toBeInTheDocument();
    });

    it('wires Bỏ qua to start live session, Về trang chủ to resetToIdle+home, and blocks Start/Skip when apiKeys is empty', () => {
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

      expect(screen.getByRole('button', { name: /Vào nói luôn/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Bỏ qua/i })).toBeDisabled();
      fireEvent.click(screen.getByTestId('warmup-empty-key-vault-cta'));
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: /Về trang chủ/i }));
      expect(resetToIdleMock).toHaveBeenCalledTimes(1);
      expect(setActiveScreenMock).toHaveBeenCalledWith('home');

      useAppStore.setState({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
      rerender(
        <WarmupCard scenario={makeEnScenario()} language="en" onOpenKeyVault={onOpenKeyVault} />,
      );
      fireEvent.click(screen.getByRole('button', { name: /Bỏ qua/i }));
      expect(startSessionMock).toHaveBeenCalledTimes(1);
      expect(setActiveScreenMock).toHaveBeenCalledWith('stage');
    });

    it('blocks Vào nói luôn when !isSecureContext and displays accessible error if pinPhrase rejects', async () => {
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

      const startLiveBtn = screen.getByRole('button', { name: /Vào nói luôn/i });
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

    it('disables Live Start and Skip-to-Live and renders Key Vault CTA in WarmupCard when keys exist but none is active', () => {
      const onOpenKeyVault = vi.fn();
      const onStartLive = vi.fn();
      const onSkip = vi.fn();

      useAppStore.setState({
        apiKeys: [{ ...makeKey(), isActive: false }],
        activeKeyId: null,
      });

      render(
        <WarmupCard
          scenario={makeEnScenario()}
          language="en"
          onStartLive={onStartLive}
          onSkip={onSkip}
          onOpenKeyVault={onOpenKeyVault}
        />,
      );

      const vaultCta = screen.getByTestId('warmup-empty-key-vault-cta');
      expect(vaultCta).toBeInTheDocument();
      fireEvent.click(vaultCta);
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);

      const startLiveBtn = screen.getByRole('button', { name: /Vào nói luôn/i });
      const skipBtn = screen.getByRole('button', { name: /Bỏ qua/i });
      expect(startLiveBtn).toBeDisabled();
      expect(skipBtn).toBeDisabled();
      fireEvent.click(startLiveBtn);
      fireEvent.click(skipBtn);
      expect(onStartLive).not.toHaveBeenCalled();
      expect(onSkip).not.toHaveBeenCalled();
    });
  });

  describe('KeyVaultModal', () => {
    it('adds a valid key with masked input (TC-01), supports customModelId override (TC-03), and switches active key (TC-04)', async () => {
      const mockTestKey = 'AIzaSyTEST_MOCK_KEY_VALID_001';
      const addAndTestMock = vi.fn(async (label: string, _rawKey: string, customModel?: string) => {
        const profile = makeKey({
          id: 'key-2',
          label: label || 'Gemini Key',
          isActive: true,
          discoveredLiveModels: customModel
            ? [customModel, 'gemini-2.5-flash-native-audio-preview-09-2025']
            : ['gemini-2.5-flash-native-audio-preview-09-2025'],
          discoveredEvalModels: ['gemini-2.5-flash'],
        });
        useAppStore.setState((prev) => ({
          apiKeys: [...prev.apiKeys.map((k) => ({ ...k, isActive: false })), profile],
          activeKeyId: profile.id,
          settings: {
            ...prev.settings,
            liveModelId: customModel || 'gemini-2.5-flash-native-audio-preview-09-2025',
            evaluatorModelId: 'gemini-2.5-flash',
          },
        }));
        return {
          profile,
          discovered: {
            liveModels: profile.discoveredLiveModels,
            evalModels: profile.discoveredEvalModels,
            translateModels: [],
            recommendedLiveModel: profile.discoveredLiveModels[0] ?? null,
            recommendedEvalModel: 'gemini-2.5-flash',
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
      const updateSettingsMock = vi.fn(async (patch) => {
        useAppStore.setState((prev) => ({ settings: { ...prev.settings, ...patch } }));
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
        updateSettings: updateSettingsMock,
      });

      const { container } = render(<KeyVaultModal isOpen onClose={onClose} />);

      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveAttribute('aria-modal', 'true');

      const keyInput = screen.getByLabelText(/^Gemini API Key$/i) as HTMLInputElement;
      expect(keyInput.type).toBe('password');

      fireEvent.change(screen.getByLabelText(/Tên gợi nhớ/i), {
        target: { value: 'Key Dự Phòng' },
      });
      fireEvent.change(keyInput, { target: { value: mockTestKey } });
      fireEvent.change(screen.getByLabelText(/Custom Model ID/i), {
        target: { value: 'gemini-live-custom-override' },
      });

      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/i }));

      await waitFor(() => {
        expect(addAndTestMock).toHaveBeenCalledWith(
          'Key Dự Phòng',
          mockTestKey,
          'gemini-live-custom-override',
        );
      });

      // Raw key cleared from input and never exposed in DOM text
      expect(keyInput.value).toBe('');
      expect(container.textContent).not.toContain(mockTestKey);
      expect(screen.getByText('Key Dự Phòng')).toBeInTheDocument();

      // 1-tap switch active key back to key-1 (TC-04)
      const switchBtn = screen.getByRole('button', { name: /Chọn dùng/i });
      fireEvent.click(switchBtn);
      await waitFor(() => {
        expect(switchActiveMock).toHaveBeenCalledWith('key-1');
      });

      // Live & Eval model dropdowns update settings
      const evalSelect = screen.getByLabelText(/Evaluator Model/i);
      fireEvent.change(evalSelect, { target: { value: 'gemini-2.5-flash' } });
      expect(updateSettingsMock).toHaveBeenCalledWith({ evaluatorModelId: 'gemini-2.5-flash' });

      // Translate model dropdown renders when translate models are discovered
      act(() => {
        useAppStore.setState({
          apiKeys: [
            makeKey({ id: 'key-1', label: 'Key Cũ', isActive: false }),
            makeKey({
              id: 'key-2',
              label: 'Key Dự Phòng',
              isActive: true,
              discoveredTranslateModels: [
                'gemini-4-live-translate',
                'gemini-3.5-live-translate-preview',
              ],
            }),
          ],
          activeKeyId: 'key-2',
          settings: {
            ...useAppStore.getState().settings,
            translateModelId: 'gemini-4-live-translate',
          },
        });
      });
      const translateSelect = screen.getByLabelText(/Translate Model/i);
      fireEvent.change(translateSelect, {
        target: { value: 'gemini-3.5-live-translate-preview' },
      });
      expect(updateSettingsMock).toHaveBeenCalledWith({
        translateModelId: 'gemini-3.5-live-translate-preview',
      });

      // Live model override box (TC-03)
      const overrideInput = screen.getByLabelText(/Ghi đè Live Model thủ công/i);
      fireEvent.change(overrideInput, { target: { value: 'gemini-2.5-experimental-live' } });
      fireEvent.click(screen.getByRole('button', { name: /Áp dụng/i }));
      await waitFor(() => {
        expect(updateSettingsMock).toHaveBeenCalledWith({
          liveModelId: 'gemini-2.5-experimental-live',
        });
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

      const { container } = render(<KeyVaultModal isOpen onClose={vi.fn()} />);

      fireEvent.change(screen.getByLabelText(/^Gemini API Key$/i), {
        target: { value: invalidKey },
      });
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/i }));

      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(/LL-AUTH-102/);
      });
      expect(useAppStore.getState().apiKeys).toHaveLength(0);
      expect(container.textContent).not.toContain(invalidKey);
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
      fireEvent.change(screen.getByLabelText(/Custom Model ID/i), {
        target: { value: 'custom-draft-model' },
      });
      fireEvent.change(screen.getByLabelText(/Ghi đè Live Model thủ công/i), {
        target: { value: 'override-draft-model' },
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
      expect((screen.getByLabelText(/Custom Model ID/i) as HTMLInputElement).value).toBe('');
      expect((screen.getByLabelText(/Ghi đè Live Model thủ công/i) as HTMLInputElement).value).toBe(
        '',
      );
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

  describe('CloudSyncSettingsPanel (TC-41, TC-42)', () => {
    it('saves SYNC_TOKEN without exposing it, syncs with temporary E2EE passphrase, and distinguishes LL-SYNC-801 vs LL-SYNC-802', async () => {
      const saveSyncTokenMock = vi.fn(async () => {
        useAppStore.setState({ syncTokenConfigured: true });
      });
      const clearSyncTokenMock = vi.fn(async () => {
        useAppStore.setState({ syncTokenConfigured: false });
      });
      const testCloudSyncMock = vi.fn(async () => ({ ok: true, serverTime: 1_700_000_000_000 }));
      const runCloudSyncMock = vi.fn(async () => {
        useAppStore.setState((prev) => ({
          settings: { ...prev.settings, lastSyncedAt: 1_700_000_500_000 },
          syncLastResult: { pushed: 3, pulled: 1, lwwConflicts: 0 },
        }));
        return { pushed: 3, pulled: 1, lwwConflicts: 0 };
      });
      const updateSettingsMock = vi.fn(async (patch) => {
        useAppStore.setState((prev) => ({ settings: { ...prev.settings, ...patch } }));
      });

      useAppStore.setState({
        saveSyncToken: saveSyncTokenMock,
        clearSyncToken: clearSyncTokenMock,
        testCloudSync: testCloudSyncMock,
        runCloudSync: runCloudSyncMock,
        updateSettings: updateSettingsMock,
      });

      const { container } = render(<CloudSyncSettingsPanel />);

      // Enable sync & include API keys
      fireEvent.click(screen.getByLabelText(/Bật đồng bộ Cloud Sync/i));
      expect(updateSettingsMock).toHaveBeenCalledWith({ syncEnabled: true });

      const tokenInput = screen.getByLabelText(/Mã SYNC_TOKEN/i) as HTMLInputElement;
      expect(tokenInput.type).toBe('password');
      fireEvent.change(tokenInput, { target: { value: 'super-secret-sync-token' } });
      fireEvent.click(screen.getByRole('button', { name: /Lưu Token/i }));

      await waitFor(() => {
        expect(saveSyncTokenMock).toHaveBeenCalledWith('super-secret-sync-token');
      });
      expect(tokenInput.value).toBe('');
      expect(container.textContent).not.toContain('super-secret-sync-token');

      fireEvent.click(screen.getByLabelText(/Đồng bộ kèm API Key/i));
      expect(updateSettingsMock).toHaveBeenCalledWith({ syncIncludeApiKeys: true });

      const passInput = screen.getByLabelText(/Mật khẩu mã hóa E2EE/i) as HTMLInputElement;
      expect(passInput.type).toBe('password');
      fireEvent.change(passInput, { target: { value: 'e2ee-passphrase-123' } });

      fireEvent.click(screen.getByRole('button', { name: /Đồng bộ ngay/i }));
      await waitFor(() => {
        expect(runCloudSyncMock).toHaveBeenCalledWith('e2ee-passphrase-123');
      });
      expect(passInput.value).toBe('');
      expect(screen.getByText(/Đẩy lên: 3/i)).toBeInTheDocument();

      // Test connection & custom endpoint resets syncCursor and lastSyncedAt
      const endpointInput = screen.getByLabelText(/Sync Endpoint URL/i);
      fireEvent.change(endpointInput, { target: { value: 'https://custom.example/api/sync' } });
      fireEvent.blur(endpointInput);
      expect(updateSettingsMock).toHaveBeenCalledWith({
        syncEndpointUrl: 'https://custom.example/api/sync',
        syncCursor: null,
        lastSyncedAt: null,
      });

      // Invalid remote http:// URL shows LL-SYNC-802 alert and does not call updateSettings
      updateSettingsMock.mockClear();
      fireEvent.change(endpointInput, { target: { value: 'http://insecure.example/api/sync' } });
      fireEvent.blur(endpointInput);
      expect(updateSettingsMock).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-802/);

      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra kết nối/i }));
      await waitFor(() => {
        expect(testCloudSyncMock).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Kết nối Cloud Sync thành công/i)).toBeInTheDocument();
      });

      // Clear token
      fireEvent.click(screen.getByRole('button', { name: /Xóa Token/i }));
      expect(clearSyncTokenMock).toHaveBeenCalledTimes(1);

      // Test LL-SYNC-801 (401 auth error)
      runCloudSyncMock.mockRejectedValueOnce(createAppError('LL-SYNC-801', { httpStatus: 401 }));
      fireEvent.click(screen.getByRole('button', { name: /Đồng bộ ngay/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-801/);
      });

      // Test LL-SYNC-802 (503/Offline local-first still works)
      runCloudSyncMock.mockRejectedValueOnce(createAppError('LL-SYNC-802', { httpStatus: 503 }));
      fireEvent.click(screen.getByRole('button', { name: /Đồng bộ ngay/i }));
      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(/LL-SYNC-802/);
        expect(alert).toHaveTextContent(/vẫn được lưu an toàn trên máy|học bình thường/i);
      });
    });

    it('disables clearToken while syncBusy, syncs endpointDraft on external settings change, and handles clearSyncToken errors', async () => {
      const clearSyncTokenMock = vi.fn(async () => {
        throw createAppError('LL-DB-603');
      });
      useAppStore.setState({
        syncTokenConfigured: true,
        syncBusy: true,
        clearSyncToken: clearSyncTokenMock,
      });

      const { rerender } = render(<CloudSyncSettingsPanel />);

      const clearBtn = screen.getByRole('button', { name: /Xóa Token/i });
      expect(clearBtn).toBeDisabled();

      // Clear syncBusy and update settings.syncEndpointUrl externally (e.g. bootstrap / importBackup)
      useAppStore.setState({
        syncBusy: false,
        settings: {
          ...useAppStore.getState().settings,
          syncEndpointUrl: 'https://restored.example/api/sync',
        },
      });
      rerender(<CloudSyncSettingsPanel />);

      expect((screen.getByLabelText(/Sync Endpoint URL/i) as HTMLInputElement).value).toBe(
        'https://restored.example/api/sync',
      );
      expect(clearBtn).not.toBeDisabled();

      fireEvent.click(clearBtn);
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-DB-603/);
      });
    });

    it('clears connectionOk and displays error alert when testCloudSync resolves with { ok: false }', async () => {
      const testCloudSyncMock = vi
        .fn()
        .mockResolvedValueOnce({ ok: true, serverTime: 1_700_000_000_000 })
        .mockImplementationOnce(async () => {
          const err = createAppError('LL-SYNC-801', { httpStatus: 401 });
          useAppStore.setState({ lastAppError: err });
          return { ok: false, errorCode: 'LL-SYNC-801' as const };
        })
        .mockResolvedValueOnce({ ok: false });

      useAppStore.setState({
        testCloudSync: testCloudSyncMock,
      });

      render(<CloudSyncSettingsPanel />);

      // First: success shows connectionOk
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra kết nối/i }));
      await waitFor(() => {
        expect(screen.getByText(/Kết nối Cloud Sync thành công/i)).toBeInTheDocument();
      });

      // Second: { ok: false, errorCode: 'LL-SYNC-801' } clears connectionOk and shows LL-SYNC-801 alert
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra kết nối/i }));
      await waitFor(() => {
        expect(screen.queryByText(/Kết nối Cloud Sync thành công/i)).not.toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-801/);
      });

      // Third: bare { ok: false } without lastAppError still shows fallback error alert and no connectionOk
      useAppStore.setState({ lastAppError: null });
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra kết nối/i }));
      await waitFor(() => {
        expect(screen.queryByText(/Kết nối Cloud Sync thành công/i)).not.toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-802/);
      });
    });

    it('surfaces vaultPendingPassphrase notice and scrubs raw secrets from unexpected UI errors', async () => {
      const runCloudSyncMock = vi
        .fn()
        .mockRejectedValueOnce(
          new Error('Unexpected fetch failure for https://x?key=AIzaSyTEST_MOCK_KEY_UI_LEAK_12345'),
        );
      useAppStore.setState({
        runCloudSync: runCloudSyncMock,
        syncLastResult: {
          pushed: 0,
          pulled: 2,
          lwwConflicts: 0,
          vaultPendingPassphrase: true,
        },
      });

      render(<CloudSyncSettingsPanel />);

      expect(screen.getByText(/mật khẩu E2EE/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Đồng bộ ngay/i }));
      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert.textContent).not.toContain('AIzaSyTEST_MOCK_KEY');
        expect(alert.textContent).toContain('[REDACTED]');
      });
    });

    it('rejects relative /api/sync endpoints on non-web targets with LL-SYNC-802 guidance', async () => {
      const updateSettingsMock = vi.fn(async () => undefined);
      const testCloudSyncMock = vi.fn(async () => ({ ok: true }));
      const runCloudSyncMock = vi.fn(async () => ({ pushed: 0, pulled: 0, lwwConflicts: 0 }));
      useAppStore.setState({
        adapters: {
          target: 'capacitor',
        } as unknown as NonNullable<ReturnType<typeof useAppStore.getState>['adapters']>,
        updateSettings: updateSettingsMock,
        testCloudSync: testCloudSyncMock,
        runCloudSync: runCloudSyncMock,
      });

      render(<CloudSyncSettingsPanel />);

      // Clicking Test or Sync immediately with untouched default '/api/sync' must block with LL-SYNC-802
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra kết nối/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-802/);
      });
      expect(testCloudSyncMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /Đồng bộ ngay/i }));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(/LL-SYNC-802/);
      });
      expect(runCloudSyncMock).not.toHaveBeenCalled();

      const endpointInput = screen.getByLabelText(/Sync Endpoint URL/i) as HTMLInputElement;
      fireEvent.change(endpointInput, { target: { value: '/api/sync' } });
      fireEvent.blur(endpointInput);

      await waitFor(() => {
        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(/LL-SYNC-802/);
        expect(alert).toHaveTextContent(/https:\/\/<app>\.pages\.dev\/api\/sync/);
      });
      expect(updateSettingsMock).not.toHaveBeenCalled();
    });
  });
});
