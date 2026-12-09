import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { LanguageRegistry } from '../../src/core/languages/LanguageRegistry';
import type {
  CustomScenarioRecord,
  ExamPack,
  LanguageProfile,
  PackManifest,
  ScenarioPack,
  SessionRecord,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { ByoContentModal } from '../../src/ui/components/ByoContentModal';
import { CustomLanguageModal } from '../../src/ui/components/CustomLanguageModal';
import { DebriefScoreCard } from '../../src/ui/components/DebriefScoreCard';
import { ExamControlHeader } from '../../src/ui/components/ExamControlHeader';
import { GuidedTemplatesBar } from '../../src/ui/components/GuidedTemplatesBar';
import { HintRescueSheet } from '../../src/ui/components/HintRescueSheet';
import { QuickPlacementModal } from '../../src/ui/components/QuickPlacementModal';
import { QuickSetupBar } from '../../src/ui/components/QuickSetupBar';
import { RubyText } from '../../src/ui/components/RubyText';
import { ShadowingStage } from '../../src/ui/components/ShadowingStage';
import { TranscriptPane } from '../../src/ui/components/TranscriptPane';
import { WarmupCard } from '../../src/ui/components/WarmupCard';
import { WordLookupModal } from '../../src/ui/components/WordLookupModal';
import { HomeScreen } from '../../src/ui/screens/HomeScreen';
import { LibraryScreen } from '../../src/ui/screens/LibraryScreen';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';
import { StageScreen } from '../../src/ui/screens/StageScreen';

function makeFullM2Manifest(): PackManifest {
  return {
    version: 1,
    scenarios: [
      {
        id: 'en-beginner',
        language: 'en',
        track: 'beginner',
        path: '/packs/scenarios/en-beginner.json',
        count: 2,
      },
      {
        id: 'ja-beginner',
        language: 'ja',
        track: 'beginner',
        path: '/packs/scenarios/ja-beginner.json',
        count: 2,
      },
      {
        id: 'ko-beginner',
        language: 'ko',
        track: 'beginner',
        path: '/packs/scenarios/ko-beginner.json',
        count: 2,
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
      {
        id: 'ielts-speaking-01',
        examType: 'ielts_speaking',
        language: 'en',
        titleVi: 'IELTS Speaking 01',
        path: '/packs/exams/ielts-speaking-01.json',
      },
      {
        id: 'hskk-basic-01',
        examType: 'hskk_basic',
        language: 'zh',
        titleVi: 'HSKK Sơ cấp 01',
        path: '/packs/exams/hskk-basic-01.json',
      },
      {
        id: 'hskk-inter-01',
        examType: 'hskk_inter',
        language: 'zh',
        titleVi: 'HSKK Trung cấp 01',
        path: '/packs/exams/hskk-inter-01.json',
      },
      {
        id: 'hskk-adv-01',
        examType: 'hskk_adv',
        language: 'zh',
        titleVi: 'HSKK Cao cấp 01',
        path: '/packs/exams/hskk-adv-01.json',
      },
      {
        id: 'topik-speaking-01',
        examType: 'topik_speaking',
        language: 'ko',
        titleVi: 'TOPIK Speaking 01',
        path: '/packs/exams/topik-speaking-01.json',
      },
      {
        id: 'bjt-01',
        examType: 'bjt',
        language: 'ja',
        titleVi: 'BJT Business Japanese 01',
        path: '/packs/exams/bjt-01.json',
      },
    ],
  };
}

function makeJaScenario(): ScenarioPack {
  return {
    id: 'ja-beg-1',
    language: 'ja',
    track: 'beginner',
    minBand: 'A0',
    maxBand: 'N5',
    titleVi: 'Giới thiệu bản thân tiếng Nhật',
    aiPersona: 'Patient Japanese tutor',
    openingPrompt: '{今日|きょう}は{会議|かいぎ}があります。',
    objectiveChecklist: ['Giới thiệu tên'],
    warmupPhrases: [
      {
        phrase: '{会議|かいぎ}',
        phonetics: 'ka-i-gi',
        meaningVi: 'cuộc họp',
        example: '{明日|あした}の{会議|かいぎ}に{参加|さんか}します。',
      },
    ],
    templates: [
      {
        pattern: '{私|わたし}は[Tên]です。',
        phonetics: 'Watashi wa [Tên] desu.',
        hintVi: 'Giới thiệu tên lịch sự với です',
      },
    ],
    staticHints: ['Dùng {丁寧|ていねい}な{言葉|ことば}'],
  };
}

function makeBaseSession(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'sess-m2-1',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_100_000,
    deletedAt: null,
    language: 'ja',
    track: 'exam',
    mode: 'exam_sim',
    targetBand: 'J2',
    modelUsed: 'gemini-2.5-flash',
    scenarioId: 'bjt-01',
    topicTitle: 'BJT Business Japanese 01',
    activeSpeakingSec: 45,
    totalWordCount: 150,
    speedMetric: 200,
    speedUnit: 'cpm',
    fillerCount: 1,
    injectedMistakeIds: [],
    turns: [
      {
        id: 'turn-u-1',
        speaker: 'user',
        text: '{会議|かいぎ}の{準備|じゅんび}をしました。',
        durationSec: 6,
        hasAudioClip: false,
        timestampMs: 1_700_000_010_000,
      },
    ],
    evaluationMode: 'multimodal_audio',
    ...overrides,
  };
}

describe('Phase 2 (M2) Task 5 UI Components & Screens', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      isSecureContext: true,
      manifest: makeFullM2Manifest(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('RubyText XSS safety & M2 wiring (TC-24, TC-25)', () => {
    it('renders {kanji|kana} as React <ruby>/<rt> with >= 0.6875em and neutralizes XSS HTML tags as escaped text', () => {
      const xssPayload = '{会議|かいぎ}<img src=x onerror=alert(1)>';
      const { container, rerender } = render(<RubyText text={xssPayload} lang="ja" />);

      const rubyEl = container.querySelector('ruby');
      const rtEl = container.querySelector('rt');
      expect(rubyEl).not.toBeNull();
      expect(rtEl).not.toBeNull();
      expect(rtEl).toHaveTextContent('かいぎ');
      // WP-1.1: `<rt>` size is owned by tokens.css (no inline shrinking class) with a >= 0.6875em floor.
      expect(rtEl?.getAttribute('class') ?? '').not.toMatch(/text-\[/);
      const tokensCss = readFileSync(resolve(__dirname, '../../src/ui/styles/tokens.css'), 'utf8');
      const rtRule = /(?:^|\n)rt\s*\{([^}]*)\}/.exec(tokensCss);
      expect(rtRule).not.toBeNull();
      const rtFontSize = /font-size:\s*max\(\s*([\d.]+)em\s*,\s*([\d.]+)rem\s*\)/.exec(rtRule![1]);
      expect(rtFontSize).not.toBeNull();
      expect(parseFloat(rtFontSize![1])).toBeGreaterThanOrEqual(0.6875);
      expect(parseFloat(rtFontSize![2])).toBeGreaterThanOrEqual(0.6875);
      // `<rp>` fallbacks surround `<rt>` for engines without ruby support; tags stay inert text (no <img>).
      expect(Array.from(container.querySelectorAll('rp')).map((rp) => rp.textContent)).toEqual([
        '(',
        ')',
      ]);
      expect(
        readFileSync(resolve(__dirname, '../../src/ui/components/RubyText.tsx'), 'utf8'),
      ).not.toMatch(/dangerouslySetInnerHTML\s*=|dangerouslySetInnerHTML:/);
      expect(container.querySelector('img')).toBeNull();
      expect(container).toHaveTextContent('会議(かいぎ)<img src=x onerror=alert(1)>');

      // showRuby={false} strips annotations cleanly
      rerender(<RubyText text="{会議|かいぎ}です" showRuby={false} />);
      expect(container.querySelector('ruby')).toBeNull();
      expect(container).toHaveTextContent('会議です');

      // Malformed syntax falls back safely without throwing
      rerender(<RubyText text="{broken" />);
      expect(container).toHaveTextContent('{broken');
    });

    it('wires RubyText into TranscriptPane, WarmupCard, WordLookupModal, HintRescueSheet, and renders KO Revised Romanization', async () => {
      const jaScenario = makeJaScenario();
      useSessionStore.setState({
        sessionState: 'Ready',
        activeLanguage: 'ja',
        activeScenario: jaScenario,
        transcriptLevel: 2,
        turns: [
          {
            id: 'ja-t1',
            speaker: 'ai',
            text: '{会議|かいぎ}を始めましょう。',
            durationSec: 2,
            hasAudioClip: false,
            timestampMs: 1_000,
          },
        ],
      });

      const { container, rerender } = render(
        <div>
          <TranscriptPane />
          <WarmupCard scenario={jaScenario} language="ja" />
          <HintRescueSheet isOpen={true} onToggle={vi.fn()} />
          <WordLookupModal
            isOpen={true}
            phrase="{会議|かいぎ}"
            contextSentence="{会議|かいぎ}を始めましょう。"
            onClose={vi.fn()}
          />
        </div>,
      );

      await waitFor(() => {
        expect(screen.getByText('cuộc họp')).toBeInTheDocument();
      });

      // Ruby elements rendered across all wired components
      expect(container.querySelectorAll('ruby').length).toBeGreaterThanOrEqual(4);

      // Level 1 hides ruby annotations in TranscriptPane
      act(() => {
        useSessionStore.setState({ transcriptLevel: 1 });
      });
      rerender(<TranscriptPane />);
      expect(screen.getByText('会議を始めましょう。')).toBeInTheDocument();

      // Korean Revised Romanization auto-resolves via LanguageRegistry when transcriptLevel >= 2
      act(() => {
        useSessionStore.setState({
          activeLanguage: 'ko',
          transcriptLevel: 2,
          turns: [
            {
              id: 'ko-t1',
              speaker: 'ai',
              text: '감사합니다',
              durationSec: 2,
              hasAudioClip: false,
              timestampMs: 2_000,
            },
          ],
        });
      });
      rerender(<TranscriptPane />);
      await waitFor(() => {
        expect(screen.getByText('gam-sa-ham-ni-da')).toBeInTheDocument();
      });
    });
    it('preserves Japanese <ruby> tokens in TranscriptPane level 3 word lookup (TC-24, TC-31)', () => {
      const onWordClick = vi.fn();
      useSessionStore.setState({
        activeLanguage: 'ja',
        transcriptLevel: 3,
        turns: [
          {
            id: 'ja-lvl3',
            speaker: 'ai',
            text: '{会議|かいぎ}を始めます。',
            durationSec: 2,
            hasAudioClip: false,
            timestampMs: 1_000,
          },
        ],
      });

      const { container } = render(<TranscriptPane onWordClick={onWordClick} />);
      expect(container.querySelector('ruby')).not.toBeNull();
      const rubyBtn = screen.getByRole('button', { name: /会議/ });
      fireEvent.click(rubyBtn);
      expect(onWordClick).toHaveBeenCalledWith('会議', '{会議|かいぎ}を始めます。');
    });
  });

  describe('ByoContentModal (TC-32, TC-39)', () => {
    it('blocks submit and displays LL-CNT-704 when UTF-16 length exceeds 4,000 and handles blank input', () => {
      const createByoScenario = vi.fn();
      useAppStore.setState({ createByoScenario });

      render(<ByoContentModal isOpen={true} onClose={vi.fn()} />);

      const textarea = screen.getByLabelText(/Nội dung bài đọc/i);
      const submitBtn = screen.getByRole('button', { name: /Tạo bài luyện nói/i });

      // Blank input feedback
      fireEvent.click(submitBtn);
      expect(screen.getByRole('alert')).toHaveTextContent(/Vui lòng nhập nội dung/i);
      expect(createByoScenario).not.toHaveBeenCalled();

      // 4001 UTF-16 chars triggers LL-CNT-704 and blocks submit
      fireEvent.change(textarea, { target: { value: 'a'.repeat(4001) } });
      expect(screen.getByTestId('byo-char-counter')).toHaveTextContent('4.001 / 4.000');
      expect(screen.getByRole('alert')).toHaveTextContent(/LL-CNT-704/);
      expect(screen.getByRole('alert')).toHaveTextContent('4.000');
      // UX-XC-10: error is bound to the textarea field, not only a floating alert.
      expect(textarea).toHaveAttribute('aria-invalid', 'true');
      expect(textarea).toHaveAttribute('aria-describedby', screen.getByRole('alert').id);
      expect(submitBtn).toBeDisabled();
      fireEvent.submit(textarea.closest('form') as HTMLFormElement);
      expect(createByoScenario).not.toHaveBeenCalled();

      // Exactly 4,000 UTF-16 chars is still allowed: no LL-CNT-704, submit enabled.
      fireEvent.change(textarea, { target: { value: 'a'.repeat(4000) } });
      expect(screen.getByTestId('byo-char-counter')).toHaveTextContent('4.000 / 4.000');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(submitBtn).toBeEnabled();
      // UX-XC-10: reaching the limit is announced politely (not per keystroke).
      expect(screen.getByTestId('byo-limit-announcer')).toHaveTextContent(/4\.000/);
    });

    it('submits valid BYO content, keeps modal open with byoFallbackNotice on 429 fallback, and closes on user action', async () => {
      const onClose = vi.fn();
      const onCreated = vi.fn();
      const createByoScenario = vi.fn(async () => {
        useAppStore.setState({ byoFallbackNotice: createAppError('LL-NET-205') });
        return {
          record: {
            id: 'byo-1',
            createdAt: 1,
            updatedAt: 1,
            deletedAt: null,
            pack: makeJaScenario(),
          },
          scenario: makeJaScenario(),
          usedLocalFallback: true,
          fallbackReasonCode: 'LL-NET-205' as const,
        };
      });
      useAppStore.setState({ createByoScenario });

      render(<ByoContentModal isOpen={true} onClose={onClose} onCreated={onCreated} />);

      fireEvent.change(screen.getByLabelText(/Chủ đề/i), { target: { value: 'Sprint Review' } });
      fireEvent.change(screen.getByLabelText(/Nội dung bài đọc/i), {
        target: { value: 'Discuss release velocity and blockers.' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Tạo bài luyện nói/i }));

      await waitFor(() => {
        expect(createByoScenario).toHaveBeenCalledWith(
          'Sprint Review\n\nDiscuss release velocity and blockers.',
          expect.objectContaining({ attitude: 'neutral' }),
        );
      });
      expect(onCreated).toHaveBeenCalledWith('ja-beg-1');
      // Modal stays open when 429 fallback banner is active until user confirms
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByTestId('byo-fallback-notice')).toHaveTextContent(/LL-NET-205/);

      fireEvent.click(screen.getByRole('button', { name: /Đóng & Mở bài học/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('ShadowingStage (TC-35)', () => {
    it('renders Model -> User (PTT) -> Compare phases, enforces mic lock during Model, and triggers A/B & Stop', () => {
      const startShadowingSentence = vi.fn();
      const selectShadowingSentence = vi.fn();
      const playShadowingModel = vi.fn(async () => undefined);
      const playShadowingAbComparison = vi.fn(async () => undefined);
      const stopShadowingPlayback = vi.fn();
      const setPttPressed = vi.fn();

      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'ShadowingModel',
        activeMode: 'shadowing',
        activeLanguage: 'ja',
        shadowingPhase: 'ShadowingModel',
        selectedSentenceIndex: 0,
        slowModeRate: 0.85,
        shadowingTurns: [
          {
            index: 0,
            promptText: '{会議|かいぎ}を始めます。',
            modelCacheTurnId: null,
            userTurnId: null,
            hasModelAudio: false,
            hasUserAudio: false,
          },
          {
            index: 1,
            promptText: 'よろしくお{願|ねが}いします。',
            modelCacheTurnId: 'm-2',
            userTurnId: 'u-2',
            hasModelAudio: true,
            hasUserAudio: true,
          },
        ],
        startShadowingSentence,
        selectShadowingSentence,
        playShadowingModel,
        playShadowingAbComparison,
        stopShadowingPlayback,
        setPttPressed,
      });

      const { container, rerender } = render(<ShadowingStage />);

      // RubyText rendered, PTT and A/B disabled during ShadowingModel (no user audio yet), while Play Model remains clickable when !isShadowingPlaying
      expect(container.querySelector('ruby')).not.toBeNull();
      // UX-MODE-24: no second record button, the main Mic control records.
      expect(screen.queryByTestId('shadowing-ptt-button')).toBeNull();
      expect(screen.getByRole('button', { name: /So sánh A\/B/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Nghe mẫu/i })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: /Nghe mẫu/i }));
      expect(startShadowingSentence).toHaveBeenCalledWith(0);

      fireEvent.click(screen.getByRole('button', { name: /Câu 2/i }));
      expect(selectShadowingSentence).toHaveBeenCalledWith(1);

      // Switch to Ready ShadowingUser on sentence 0 (hasUserAudio: false) -> A/B stays disabled
      act(() => {
        useSessionStore.setState({
          readySubState: 'ShadowingUser',
          shadowingPhase: 'ShadowingUser',
          selectedSentenceIndex: 0,
        });
      });
      rerender(<ShadowingStage />);
      expect(screen.getByRole('button', { name: /So sánh A\/B/i })).toBeDisabled();

      // Switch to sentence 2 in ShadowingUser -> PTT enabled, blur releases PTT, cached model + A/B compare work
      act(() => {
        useSessionStore.setState({
          readySubState: 'ShadowingUser',
          shadowingPhase: 'ShadowingUser',
          selectedSentenceIndex: 1,
        });
      });
      rerender(<ShadowingStage />);

      expect(screen.queryByTestId('shadowing-ptt-button')).toBeNull();
      expect(screen.getByText(/Dùng nút Micro chính/i)).toBeInTheDocument();
      // Sentence 2 already has a user clip: it carries a check for screen readers too.
      expect(screen.getByRole('button', { name: /Câu 2.*đã nhại/i })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Nghe mẫu/i }));
      expect(playShadowingModel).toHaveBeenCalledWith('m-2', 0.85);

      fireEvent.click(screen.getByRole('button', { name: /So sánh A\/B/i }));
      expect(playShadowingAbComparison).toHaveBeenCalledWith(1, 0.85);

      fireEvent.click(screen.getByRole('button', { name: /Dừng/i }));
      expect(stopShadowingPlayback).toHaveBeenCalledTimes(1);

      // In resting ShadowingCompare (after user PTT finishes), A/B Compare & Play Model stay enabled until isShadowingPlaying is true
      act(() => {
        useSessionStore.setState({
          readySubState: 'ShadowingCompare',
          shadowingPhase: 'ShadowingCompare',
          isShadowingPlaying: false,
          selectedSentenceIndex: 1,
        });
      });
      rerender(<ShadowingStage />);
      expect(screen.getByRole('button', { name: /So sánh A\/B/i })).toBeEnabled();
      expect(screen.getByRole('button', { name: /Nghe mẫu/i })).toBeEnabled();
      expect(screen.queryByText(/Dùng nút Micro chính/i)).toBeNull();

      act(() => {
        useSessionStore.setState({ isShadowingPlaying: true });
      });
      rerender(<ShadowingStage />);
      expect(screen.getByRole('button', { name: /So sánh A\/B/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Nghe mẫu/i })).toBeDisabled();
    });
  });

  describe('QuickPlacementModal (TC-37), CustomLanguageModal (FR-08) & GuidedTemplatesBar (TC-30)', () => {
    it('supports QuickPlacementModal real mic turn capture, skip -> A0 (0 REST calls), close reset, and language change reset', async () => {
      const skipPlacement = vi.fn(async () => {
        const outcome = {
          recommendedLevel: 'A0' as const,
          recommendedTrack: 'beginner' as const,
          recommendedBand: 'A0',
          rationaleVi: 'Bỏ qua kiểm tra nhanh — xếp A0.',
          usedRestCall: false,
        };
        useSessionStore.setState((prev) => ({
          placementState: prev.placementState
            ? { ...prev.placementState, status: 'completed', outcome }
            : null,
        }));
        return outcome;
      });
      const finishPlacement = vi.fn(async () => {
        const outcome = {
          recommendedLevel: 'A2' as const,
          recommendedTrack: 'everyday' as const,
          recommendedBand: 'A2',
          rationaleVi: 'Nói trôi chảy ở mức cơ bản.',
          usedRestCall: true,
        };
        useSessionStore.setState((prev) => ({
          placementState: prev.placementState
            ? { ...prev.placementState, status: 'completed', outcome }
            : null,
        }));
        return outcome;
      });
      const startPlacementTurnRecording = vi.fn(async () => {
        useSessionStore.setState((prev) => ({
          placementState: prev.placementState
            ? { ...prev.placementState, isRecordingTurn: true, recordingElapsedSec: 0 }
            : null,
        }));
      });
      const stopPlacementTurnRecording = vi.fn(async (transcript?: string) => {
        const turn = {
          rungIndex: 1 as const,
          durationLimitSec: 20 as const,
          transcript: transcript ?? '',
          activeSpeakingSec: 4,
        };
        useSessionStore.setState((prev) => ({
          placementState: prev.placementState
            ? {
                ...prev.placementState,
                isRecordingTurn: false,
                recordingElapsedSec: 4,
                currentRungIndex: prev.placementState.currentRungIndex + 1,
                turns: [...prev.placementState.turns, turn],
              }
            : null,
        }));
      });
      const baseResetPlacement = useSessionStore.getState().resetPlacement;
      const resetPlacement = vi.fn(() => {
        baseResetPlacement();
      });
      useSessionStore.setState({
        skipPlacement,
        finishPlacement,
        startPlacementTurnRecording,
        stopPlacementTurnRecording,
        resetPlacement,
      });

      const onClose = vi.fn();
      const { rerender } = render(<QuickPlacementModal isOpen={true} onClose={onClose} />);

      expect(screen.getByText(/Nấc 1 · Chào hỏi/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Bắt đầu nói nấc này/i }));
      await waitFor(() => {
        expect(startPlacementTurnRecording).toHaveBeenCalledTimes(1);
      });
      fireEvent.change(screen.getByLabelText(/Ghi chú câu trả lời/i), {
        target: { value: 'Hello I am Minh' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Lưu lượt nói/i }));
      await waitFor(() => {
        expect(stopPlacementTurnRecording).toHaveBeenCalledWith('Hello I am Minh');
      });
      expect(screen.getByText(/Nấc 2 · Thói quen/i)).toBeInTheDocument();

      // Changing preferredLanguage resets placement runtime cleanly to the new language
      act(() => {
        useAppStore.setState((prev) => ({
          settings: { ...prev.settings, preferredLanguage: 'ja' },
        }));
      });
      rerender(<QuickPlacementModal isOpen={true} onClose={onClose} />);
      await waitFor(() => {
        expect(useSessionStore.getState().placementState?.language).toBe('ja');
      });

      // UX-NAV-15: "Hoàn tất" needs >= 1 clip, and the skip action is a secondary link.
      expect(screen.getByTestId('placement-finish-btn')).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: /Tôi mới bắt đầu \(xếp A0\)/i }));

      await waitFor(() => {
        expect(skipPlacement).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Trình độ đề xuất: A0/i)).toBeInTheDocument();
        expect(screen.getByText(/0 REST call/i)).toBeInTheDocument();
      });

      // Closing modal via [X] calls resetPlacement()
      fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
      expect(resetPlacement).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);

      // Reopen and test finishPlacement
      rerender(<QuickPlacementModal isOpen={true} onClose={onClose} />);
      fireEvent.click(screen.getByRole('button', { name: /Bắt đầu nói nấc này/i }));
      await waitFor(() => {
        expect(startPlacementTurnRecording).toHaveBeenCalledTimes(2);
      });
      fireEvent.click(screen.getByRole('button', { name: /Lưu lượt nói/i }));
      await waitFor(() => {
        expect(screen.getByTestId('placement-finish-btn')).toBeEnabled();
      });
      fireEvent.click(screen.getByRole('button', { name: /Hoàn tất đánh giá/i }));
      await waitFor(() => {
        expect(finishPlacement).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Trình độ đề xuất: A2/i)).toBeInTheDocument();
      });

      // Closing via isOpen=false resets placementState and cancels any mid-stop finishPlacement
      let resolveDelayedStop!: () => void;
      const delayedStop = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveDelayedStop = resolve;
          }),
      );
      act(() => {
        useSessionStore.setState({
          stopPlacementTurnRecording: delayedStop,
          placementState: {
            status: 'active',
            language: 'ja',
            rungs: [
              {
                rungIndex: 1,
                durationLimitSec: 20,
                labelVi: 'Nấc 1 · Chào hỏi',
                promptHintVi: 'Giới thiệu bản thân',
              },
            ],
            currentRungIndex: 0,
            turns: [],
            clips: [],
            activeSpeakingSec: 0,
            isRecordingTurn: true,
            recordingElapsedSec: 3,
            transcriptDraft: 'Draft note',
            outcome: null,
            error: null,
          },
        });
      });
      rerender(<QuickPlacementModal isOpen={true} onClose={onClose} />);
      fireEvent.click(screen.getByRole('button', { name: /Hoàn tất đánh giá/i }));
      await waitFor(() => {
        expect(delayedStop).toHaveBeenCalledTimes(1);
      });
      rerender(<QuickPlacementModal isOpen={false} onClose={onClose} />);
      await act(async () => {
        resolveDelayedStop();
      });
      expect(finishPlacement).toHaveBeenCalledTimes(1);
    });

    it('registers and deletes custom LanguageProfile JSON in CustomLanguageModal (FR-08)', async () => {
      const customProfile: LanguageProfile = {
        code: 'fr',
        nameVi: 'Tiếng Pháp',
        bcp47: 'fr-FR',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Aoede',
        bandOptions: ['A0', 'A2', 'B1'],
        availableTracks: ['beginner', 'everyday'],
      };
      const registerCustomLanguageProfile = vi.fn(async () => {
        useAppStore.setState({ customLanguageProfiles: [customProfile] });
        return customProfile;
      });
      const removeCustomLanguageProfile = vi.fn(async () => {
        useAppStore.setState({ customLanguageProfiles: [] });
      });

      useAppStore.setState({
        registerCustomLanguageProfile,
        removeCustomLanguageProfile,
      });

      render(<CustomLanguageModal isOpen={true} onClose={vi.fn()} />);

      const jsonInput = screen.getByLabelText(/Dán JSON LanguageProfile/i);
      fireEvent.change(jsonInput, { target: { value: JSON.stringify(customProfile) } });
      fireEvent.click(screen.getByRole('button', { name: /Đăng ký ngôn ngữ/i }));

      await waitFor(() => {
        expect(registerCustomLanguageProfile).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Đã đăng ký ngôn ngữ Tiếng Pháp \(fr\)/i)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
      await waitFor(() => {
        expect(removeCustomLanguageProfile).toHaveBeenCalledWith('fr');
      });
    });

    it('renders GuidedTemplatesBar with Japanese RubyText & Vietnamese hintVi (TC-30)', () => {
      useSessionStore.setState({
        activeLanguage: 'ja',
        activeTrack: 'beginner',
        activeScenario: makeJaScenario(),
      });

      const { container } = render(<GuidedTemplatesBar />);

      expect(screen.getByText(/Khung câu gợi ý/i)).toBeInTheDocument();
      expect(screen.getByText(/Giới thiệu tên lịch sự với です/i)).toBeInTheDocument();
      expect(container.querySelector('ruby')).not.toBeNull();
    });
  });

  describe('QuickSetupBar, ExamControlHeader, DebriefScoreCard & LibraryScreen (M2 Full Coverage)', () => {
    it('renders all 4 built-in + custom languages, 5 tracks, 7 exams, shadowing mode, and lazy modal triggers', async () => {
      const registry = new LanguageRegistry();
      const frProfile: LanguageProfile = {
        code: 'fr',
        nameVi: 'Tiếng Pháp',
        bcp47: 'fr-FR',
        speedUnit: 'wpm',
        phoneticsMode: 'none',
        defaultVoiceName: 'Aoede',
        bandOptions: ['A0', 'B1'],
        availableTracks: ['beginner', 'everyday'],
      };
      registry.registerCustomProfile(frProfile);

      useAppStore.setState({
        languageRegistry: registry,
        customLanguageProfiles: [frProfile],
        settings: {
          ...useAppStore.getState().settings,
          preferredLanguage: 'zh',
          preferredTrack: 'exam',
        },
        selectedExamId: 'hskk-basic-01',
      });

      render(<QuickSetupBar />);

      const langSelect = screen.getByLabelText(/Ngôn ngữ/i);
      expect(within(langSelect).getByRole('option', { name: /EN/i })).toBeInTheDocument();
      expect(within(langSelect).getByRole('option', { name: /ZH/i })).toBeInTheDocument();
      expect(within(langSelect).getByRole('option', { name: /JA/i })).toBeInTheDocument();
      expect(within(langSelect).getByRole('option', { name: /KO/i })).toBeInTheDocument();
      expect(within(langSelect).getByRole('option', { name: /FR/i })).toBeInTheDocument();

      const trackSelect = screen.getByLabelText(/Chủ đề/i);
      expect(within(trackSelect).getByRole('option', { name: /Người mới/i })).toBeInTheDocument();
      expect(
        within(trackSelect).getByRole('option', { name: /Tự nhập \(BYO\)/i }),
      ).toBeInTheDocument();

      const examSelect = screen.getByLabelText(/Đề thi chuẩn/i);
      expect(within(examSelect).getByRole('option', { name: /HSKK Sơ cấp/i })).toBeInTheDocument();
      expect(
        within(examSelect).getByRole('option', { name: /HSKK Trung cấp/i }),
      ).toBeInTheDocument();
      expect(within(examSelect).getByRole('option', { name: /HSKK Cao cấp/i })).toBeInTheDocument();

      // Lazy modal trigger opens QuickPlacementModal
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra trình độ \(3 phút\)/i }));
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toHaveTextContent(/Kiểm tra trình độ nhanh/i);
      });

      // Empty BYO track renders byoEmptyCta instead of invalid-combo-notice and disables start
      act(() => {
        useAppStore.setState({
          settings: {
            ...useAppStore.getState().settings,
            preferredLanguage: 'en',
            preferredTrack: 'byo',
            preferredBand: 'A2',
          },
          customScenarios: [],
        });
      });
      expect(screen.queryByTestId('invalid-combo-notice')).not.toBeInTheDocument();
      expect(screen.getByTestId('quicksetup-byo-empty-cta')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bắt đầu ngay/i })).toBeDisabled();

      // Custom LanguageProfile ('fr') universally allows 'byo' and starts free conversation on 'everyday' without starter packs
      act(() => {
        useAppStore.setState({
          apiKeys: [
            {
              id: 'k-custom',
              label: 'Custom Key',
              apiKey: 'AIzaSyTEST_MOCK_KEY_CUSTOM_1111',
              updatedAt: 1,
              isActive: true,
              discoveredLiveModels: ['gemini-3.8-live'],
              discoveredEvalModels: ['gemini-3.6-flash'],
            },
          ],
          activeKeyId: 'k-custom',
          settings: {
            ...useAppStore.getState().settings,
            preferredLanguage: 'fr',
            preferredTrack: 'everyday',
            preferredBand: 'B1',
          },
        });
      });
      const frTrackSelect = screen.getByLabelText(/Chủ đề/i);
      expect(within(frTrackSelect).getByRole('option', { name: /Tự nhập \(BYO\)/i })).toBeEnabled();
      expect(screen.queryByTestId('invalid-combo-notice')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Bắt đầu ngay/i })).toBeEnabled();
    });

    it('masks HomeScreen <main> with inert when opening M2 modals via HomeScreen (SPEC-UX-01)', async () => {
      const { container } = render(<HomeScreen />);
      const main = container.querySelector('main');
      expect(main).not.toHaveAttribute('aria-hidden', 'true');

      fireEvent.click(screen.getByRole('button', { name: /Tạo bài từ nội dung của bạn/i }));
      await waitFor(() => {
        expect(screen.getByRole('dialog')).toHaveTextContent(/Tạo bài từ nội dung của bạn/i);
      });
      expect(main).toHaveAttribute('aria-hidden', 'true');
      expect(main?.hasAttribute('inert')).toBe(true);
      expect(main?.contains(screen.getByRole('dialog'))).toBe(false);
    });

    it('renders ExamControlHeader IELTS cueCardBullets, flexible_ptt [Xong câu trả lời], HSKK static_audio badge, and BJT RubyText (TC-29)', () => {
      const completeFlexibleExamTurn = vi.fn();
      const ieltsExam: ExamPack = {
        id: 'ielts-speaking-01',
        examType: 'ielts_speaking',
        language: 'en',
        titleVi: 'IELTS Speaking 01',
        questions: [
          {
            qNum: 1,
            partId: 'part1',
            turnControlMode: 'flexible_ptt',
            promptSource: 'ai_live',
            prepSeconds: 0,
            speakSeconds: 45,
            hasScratchpad: false,
            promptText: 'Tell me about your hometown.',
          },
          {
            qNum: 5,
            partId: 'part2',
            turnControlMode: 'locked_timer',
            promptSource: 'ai_live',
            prepSeconds: 60,
            speakSeconds: 120,
            hasScratchpad: true,
            promptText: 'Describe a skill you learned.',
            cueCardBullets: ['What the skill is', 'Who taught you'],
          },
        ],
      };

      useSessionStore.setState({
        activeMode: 'exam_sim',
        activeLanguage: 'en',
        examState: {
          examId: ieltsExam.id,
          titleVi: ieltsExam.titleVi,
          questions: ieltsExam.questions,
          questionIndex: 0,
          phase: 'speak',
          remainingSec: 30,
          scratchpadByQNum: {},
          announcementText: '',
        },
        completeFlexibleExamTurn,
      });

      const { container, rerender } = render(<ExamControlHeader onRequestEndExam={vi.fn()} />);

      // flexible_ptt hides duplicate toggle button when a11yTapToTogglePtt is false
      expect(
        screen.queryByRole('button', { name: /Chạm để bật \/ tắt Micro/i }),
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Xong câu trả lời/i }));
      expect(completeFlexibleExamTurn).toHaveBeenCalledTimes(1);

      // UX-MODE-14: even with a11yTapToTogglePtt the header never adds a second speaking control;
      // the main mic button already switches to tap-to-toggle.
      act(() => {
        useSessionStore.setState({ a11yTapToTogglePtt: true });
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(
        screen.queryByRole('button', { name: /Chạm để bật \/ tắt Micro/i }),
      ).not.toBeInTheDocument();

      // Part 2 cueCardBullets
      act(() => {
        useSessionStore.setState((prev) => ({
          examState: prev.examState ? { ...prev.examState, questionIndex: 1, phase: 'prep' } : null,
        }));
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(screen.getByText(/Thẻ gợi ý \(Cue Card\)/i)).toBeInTheDocument();
      expect(screen.getByText('What the skill is')).toBeInTheDocument();

      // HSKK static_audio badge
      act(() => {
        useSessionStore.setState({
          activeLanguage: 'zh',
          examState: {
            examId: 'hskk-basic-01',
            titleVi: 'HSKK Sơ cấp 01',
            questions: [
              {
                qNum: 1,
                partId: 'repeat',
                turnControlMode: 'locked_timer',
                promptSource: 'static_audio',
                audioAssetPath: '/packs/audio/hskk-basic-q1.m4a',
                prepSeconds: 0,
                speakSeconds: 10,
                hasScratchpad: false,
                promptText: '今天天气真好。',
              },
            ],
            questionIndex: 0,
            phase: 'reading',
            remainingSec: 0,
            scratchpadByQNum: {},
            announcementText: '',
          },
        });
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(screen.getByTestId('exam-static-audio-badge')).toHaveTextContent(/Đang phát đề nghe/i);

      // BJT Japanese RubyText in ExamControlHeader
      act(() => {
        useSessionStore.setState({
          activeLanguage: 'ja',
          examState: {
            examId: 'bjt-01',
            titleVi: 'BJT 01',
            questions: [
              {
                qNum: 2,
                partId: 'schedule_info',
                turnControlMode: 'locked_timer',
                promptSource: 'ai_live',
                prepSeconds: 30,
                speakSeconds: 45,
                hasScratchpad: true,
                promptText: '{会議|かいぎ}の{予定|よてい}を{案内|あんない}してください。',
              },
            ],
            questionIndex: 0,
            phase: 'prep',
            remainingSec: 25,
            scratchpadByQNum: {},
            announcementText: '',
          },
        });
      });
      rerender(<ExamControlHeader onRequestEndExam={vi.fn()} />);
      expect(container.querySelector('ruby')).not.toBeNull();
    });

    it('renders DebriefScoreCard for HSKK, TOPIK (with banmal penalty), BJT (with RubyText + CPM), and IELTS', () => {
      const bjtSession = makeBaseSession({
        examType: 'bjt',
        language: 'ja',
        speedMetric: 220,
        speedUnit: 'cpm',
        evaluation: {
          overallBand: '480 (J2)',
          scaledNumericScore: 480,
          cefrEquivalent: 'B2',
          dimensions: [{ key: 'keigo_accuracy', labelVi: 'Keigo', score: 130, maxScore: 200 }],
          audioPronunciationNotesVi: '{敬語|けいご}が自然です。',
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        },
      });

      useSessionStore.setState({
        sessionState: 'Debrief',
        emptySession: false,
        activeSessionRecord: bjtSession,
        turns: bjtSession.turns,
      });

      const { container, rerender } = render(<DebriefScoreCard />);
      expect(screen.getByText('480 (J2)')).toBeInTheDocument();
      expect(screen.getByText(/BJT Business Japanese: 480\/800/i)).toBeInTheDocument();
      expect(screen.getByTestId('debrief-speed-metric')).toHaveTextContent('220 CPM');
      expect(container.querySelector('ruby')).not.toBeNull();

      // HSKK
      const hskkSession = makeBaseSession({
        language: 'zh',
        examType: 'hskk_inter',
        speedMetric: 140,
        speedUnit: 'spm',
        evaluation: {
          overallBand: '78 / 100 (Đạt)',
          scaledNumericScore: 78,
          cefrEquivalent: 'B1',
          dimensions: [],
          audioPronunciationNotesVi: 'Thanh điệu tốt.',
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        },
      });
      act(() => {
        useSessionStore.setState({ activeSessionRecord: hskkSession, turns: hskkSession.turns });
      });
      rerender(<DebriefScoreCard />);
      expect(screen.getByText(/HSKK Trung cấp: 78\/100 · Đạt/i)).toBeInTheDocument();
      expect(screen.getByTestId('debrief-speed-metric')).toHaveTextContent('140 SPM');

      // TOPIK with honorificPenaltyApplied
      const topikSession = makeBaseSession({
        language: 'ko',
        examType: 'topik_speaking',
        speedMetric: 130,
        speedUnit: 'spm',
        evaluation: {
          overallBand: '145 (Cấp 5)',
          scaledNumericScore: 145,
          cefrEquivalent: 'C1',
          honorificPenaltyApplied: true,
          dimensions: [],
          audioPronunciationNotesVi: 'Chú ý kính ngữ.',
          upgradeLadder: [],
          extractedMistakes: [],
          resolvedMistakeIds: [],
        },
      });
      act(() => {
        useSessionStore.setState({ activeSessionRecord: topikSession, turns: topikSession.turns });
      });
      rerender(<DebriefScoreCard />);
      expect(screen.getByText(/TOPIK Speaking: 145\/200/i)).toBeInTheDocument();
      expect(screen.getByText(/trừ điểm kính ngữ \(-15%\)/i)).toBeInTheDocument();
    });

    it('renders lazy ShadowingStage & GuidedTemplatesBar inside StageScreen and manages BYO/CustomLang in LibraryScreen', async () => {
      const deleteCustomScenario = vi.fn(async () => undefined);
      const customScenario: CustomScenarioRecord = {
        id: 'byo-ja-1',
        createdAt: 100,
        updatedAt: 100,
        deletedAt: null,
        pack: { ...makeJaScenario(), id: 'byo-ja-1', track: 'byo', titleVi: 'BYO: Họp nhóm' },
      };

      useAppStore.setState({
        customScenarios: [customScenario],
        deleteCustomScenario,
      });

      useSessionStore.setState({
        sessionState: 'Ready',
        readySubState: 'ShadowingUser',
        activeLanguage: 'ja',
        activeTrack: 'beginner',
        activeMode: 'shadowing',
        activeScenario: makeJaScenario(),
        shadowingPhase: 'ShadowingUser',
        shadowingTurns: [
          {
            index: 0,
            promptText: '{会議|かいぎ}です。',
            modelCacheTurnId: 'm-1',
            userTurnId: null,
            hasModelAudio: true,
            hasUserAudio: false,
          },
        ],
      });

      const { unmount } = render(<StageScreen />);
      await waitFor(() => {
        expect(screen.getByText(/Luyện Shadowing/i)).toBeInTheDocument();
        expect(screen.getByText(/Khung câu gợi ý/i)).toBeInTheDocument();
      });
      unmount();

      render(<LibraryScreen />);
      expect(within(screen.getByRole('tablist')).getAllByRole('tab')).toHaveLength(4);
      // WP-2.4: BYO management moved out of Library into Settings "Nội dung của tôi".
      expect(screen.queryByText('BYO: Họp nhóm')).not.toBeInTheDocument();
      cleanup();

      render(<SettingsScreen />);
      expect(screen.getByText('Tài khoản Google & Đồng bộ đám mây')).toBeInTheDocument();
      expect(screen.getByLabelText(/^Gemini API Key$/i)).toBeInTheDocument();

      const myContent = screen.getByRole('region', { name: 'Nội dung của tôi' });
      expect(within(myContent).getByText('BYO: Họp nhóm')).toBeInTheDocument();

      // Deleting needs an explicit confirmation; "Giữ lại" cancels without deleting.
      fireEvent.click(within(myContent).getByRole('button', { name: 'Xóa bài BYO: Họp nhóm' }));
      expect(deleteCustomScenario).not.toHaveBeenCalled();
      fireEvent.click(within(myContent).getByRole('button', { name: /^Giữ lại$/i }));
      expect(deleteCustomScenario).not.toHaveBeenCalled();
      fireEvent.click(within(myContent).getByRole('button', { name: 'Xóa bài BYO: Họp nhóm' }));
      fireEvent.click(within(myContent).getByRole('button', { name: /^Xác nhận xóa$/i }));
      await waitFor(() => expect(deleteCustomScenario).toHaveBeenCalledWith('byo-ja-1'));

      // Custom-language manager opens as a dialog from the same section.
      fireEvent.click(
        within(myContent).getByRole('button', { name: /Quản lý ngôn ngữ tùy chỉnh/i }),
      );
      expect(await screen.findByRole('dialog')).toHaveTextContent(/ngôn ngữ/i);
    });
  });
});
