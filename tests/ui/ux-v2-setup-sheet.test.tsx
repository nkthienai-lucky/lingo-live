import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiKeyProfile,
  ExamPack,
  LanguageProfile,
  PackManifest,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { LanguageRegistry } from '../../src/core/languages/LanguageRegistry';

import { AiExamGeneratorModal } from '../../src/ui/components/m4/AiExamGeneratorModal';
import { SpeakingPartnerBar } from '../../src/ui/components/m4/SpeakingPartnerBar';
import { SetupSheet } from '../../src/ui/components/setup/SetupSheet';
import { PartnerSummary } from '../../src/ui/components/setup/PartnerSummary';
import {
  reconcileDraft,
  type SetupContext,
  type SetupDraft,
} from '../../src/ui/components/setup/useSetupAxes';
import { seriousAxeViolations } from './helpers/axeScan';

const KEY: ApiKeyProfile = {
  id: 'key-setup',
  label: 'Setup Key',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['gemini-4-live'],
  discoveredEvalModels: ['gemini-4-flash'],
  updatedAt: 1,
};

const MANIFEST: PackManifest = {
  version: 1,
  scenarios: [],
  exams: [
    {
      id: 'toeic-speaking-01',
      examType: 'toeic_speaking',
      language: 'en',
      titleVi: 'TOEIC Speaking 01',
      path: '/packs/exams/toeic-speaking-01.json',
    },
    {
      id: 'hskk-basic-01',
      examType: 'hskk_basic',
      language: 'zh',
      titleVi: 'HSKK Sơ cấp 01',
      path: '/packs/exams/hskk-basic-01.json',
    },
  ],
};

function makeExam(language: 'en' | 'zh'): ExamPack {
  return {
    id: `custom-${language}-1`,
    examType: language === 'zh' ? 'hskk_basic' : 'toeic_speaking',
    language,
    titleVi: `Đề AI ${language}`,
    questions: [],
  } as unknown as ExamPack;
}

function setSettings(patch: Record<string, unknown>) {
  useAppStore.setState({ settings: { ...useAppStore.getState().settings, ...patch } });
}

function seedSetup() {
  const selectSetupAxis = vi.fn(async () => undefined);
  const updateSettings = vi.fn(async () => undefined);
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [KEY],
    activeKeyId: KEY.id,
    manifest: MANIFEST,
    selectSetupAxis,
    updateSettings,
    selectedMode: 'roleplay',
  });
  setSettings({ preferredLanguage: 'en', preferredTrack: 'everyday', preferredBand: 'B1' });
  return { selectSetupAxis, updateSettings };
}

function renderSheet(overrides: Partial<Parameters<typeof SetupSheet>[0]> = {}) {
  const props = {
    isOpen: true,
    onClose: vi.fn(),
    onChangeLesson: vi.fn(),
    onOpenAiExam: vi.fn(),
    onApplied: vi.fn(),
    ...overrides,
  };
  render(<SetupSheet {...props} />);
  return props;
}

function selectValue(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('WP-2.8 SetupSheet (UX-NAV-17/25, UX-MODE-06)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('applies axis changes in one selectSetupAxis call and closes', async () => {
    const { selectSetupAxis } = seedSetup();
    const props = renderSheet();

    selectValue(/^Chế độ$/, 'coach');
    selectValue(/^Trình độ mục tiêu$/, 'B2');
    expect(selectSetupAxis).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
    expect(selectSetupAxis).toHaveBeenCalledTimes(1);
    expect(selectSetupAxis).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'en', track: 'everyday', band: 'B2', mode: 'coach' }),
    );
    expect(props.onApplied).toHaveBeenCalledTimes(1);
  });

  it('moves the default transcript scaffold only when the band crosses the A2/B1 line (UX-BM-12)', async () => {
    const { updateSettings } = seedSetup();
    const first = renderSheet();
    selectValue(/^Trình độ mục tiêu$/, 'B2');
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    expect(updateSettings).not.toHaveBeenCalled();
    cleanup();

    renderSheet();
    selectValue(/^Trình độ mục tiêu$/, 'A2');
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledWith({ transcriptLevel: 3 }));
    cleanup();

    setSettings({ preferredBand: 'A2' });
    renderSheet();
    selectValue(/^Trình độ mục tiêu$/, 'B1');
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(updateSettings).toHaveBeenLastCalledWith({ transcriptLevel: 1 }));
  });

  it('changes nothing when cancelled', () => {
    const { selectSetupAxis, updateSettings } = seedSetup();
    const props = renderSheet();

    selectValue(/^Chế độ$/, 'diary');
    selectValue(/^Ngôn ngữ$/, 'zh');
    fireEvent.click(screen.getByTestId('setup-cancel-btn'));

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onApplied).not.toHaveBeenCalled();
    expect(selectSetupAxis).not.toHaveBeenCalled();
    expect(updateSettings).not.toHaveBeenCalled();
    const state = useAppStore.getState();
    expect(state.settings.preferredLanguage).toBe('en');
    expect(state.selectedMode).toBe('roleplay');
  });

  it('gives the debate motion back when the sheet closes without applying (UX-NAV-25)', async () => {
    seedSetup();
    useAppStore.setState({ debateDraft: { motion: 'Old motion', userStance: 'pro' } });
    const { unmount } = render(
      <SetupSheet isOpen onClose={vi.fn()} onChangeLesson={vi.fn()} onOpenAiExam={vi.fn()} />,
    );
    useAppStore.getState().setDebateDraft({ motion: 'Edited in the sheet', userStance: 'con' });
    unmount();
    expect(useAppStore.getState().debateDraft).toEqual({ motion: 'Old motion', userStance: 'pro' });
  });

  it('keeps the debate edits once the sheet was applied', async () => {
    seedSetup();
    useAppStore.setState({ debateDraft: { motion: 'Old motion', userStance: 'pro' } });
    const props = renderSheet();
    useAppStore.getState().setDebateDraft({ motion: 'New motion' });
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(props.onApplied).toHaveBeenCalled());
    cleanup();
    expect(useAppStore.getState().debateDraft.motion).toBe('New motion');
  });

  it('keeps the draft valid when the language changes (track and band follow the new language)', async () => {
    const { selectSetupAxis } = seedSetup();
    renderSheet();

    selectValue(/^Ngôn ngữ$/, 'zh');
    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() => expect(selectSetupAxis).toHaveBeenCalledTimes(1));
    const patch = (selectSetupAxis.mock.calls as unknown as Array<[Record<string, string>]>)[0]![0];
    expect(patch.language).toBe('zh');
    // `B1` is a CEFR band; Chinese uses `HSK n`, so the draft must have moved to an allowed band.
    expect(patch.band).toMatch(/^HSK/);
  });

  it('reconcileDraft repairs exam tracks that the language does not have', () => {
    seedSetup();
    const state = useAppStore.getState();
    const ctx: SetupContext = {
      registry: state.languageRegistry,
      manifest: state.manifest,
      settings: state.settings,
    };
    const draft: SetupDraft = {
      language: 'en',
      track: 'exam',
      band: 'TOEIC 140+',
      mode: 'exam_sim',
      examId: 'toeic-speaking-01',
      examPartFilter: 'all',
    };
    const next = reconcileDraft(draft, { language: 'ja' }, ctx);
    expect(next.language).toBe('ja');
    expect(next.track).not.toBe('exam');
    expect(next.mode).not.toBe('exam_sim');
  });

  it('on the exam track locks the mode, offers part + strictness and saves strictness on apply', async () => {
    const { selectSetupAxis, updateSettings } = seedSetup();
    setSettings({ preferredTrack: 'exam', preferredBand: 'TOEIC 140+' });
    useAppStore.setState({ selectedExamId: 'toeic-speaking-01' });
    renderSheet();

    expect(screen.getByLabelText(/^Chế độ$/)).toBeDisabled();
    expect(screen.getByLabelText(/Phần thi TOEIC/)).toBeInTheDocument();
    expect(screen.getByTestId('open-ai-exam-btn')).toBeInTheDocument();
    const strict = screen.getByRole('radio', { name: 'Thi nghiêm ngặt' });
    fireEvent.click(strict);
    selectValue(/Phần thi TOEIC/, 'opinion');

    fireEvent.click(screen.getByTestId('setup-apply-btn'));
    await waitFor(() =>
      expect(updateSettings).toHaveBeenCalledWith({ examStrictnessDefault: 'strict' }),
    );
    expect(selectSetupAxis).toHaveBeenCalledWith(
      expect.objectContaining({
        track: 'exam',
        examId: 'toeic-speaking-01',
        examPartFilter: 'opinion',
      }),
    );
    expect((selectSetupAxis.mock.calls as unknown[][])[0]![0]).not.toHaveProperty('mode');
  });

  it('lists built-in and custom languages, tracks (incl. BYO) and exam options on the exam track (ported from QuickSetupBar)', () => {
    seedSetup();
    const registry = new LanguageRegistry();
    const fr: LanguageProfile = {
      code: 'fr',
      nameVi: 'Tiếng Pháp',
      bcp47: 'fr-FR',
      speedUnit: 'wpm',
      phoneticsMode: 'none',
      defaultVoiceName: 'Aoede',
      bandOptions: ['A0', 'B1'],
      availableTracks: ['beginner', 'everyday'],
    };
    registry.registerCustomProfile(fr);
    useAppStore.setState({ languageRegistry: registry, customLanguageProfiles: [fr] });
    renderSheet();

    const lang = screen.getByLabelText(/^Ngôn ngữ$/);
    for (const code of [/EN/i, /ZH/i, /JA/i, /KO/i, /FR/i]) {
      expect(within(lang).getByRole('option', { name: code })).toBeInTheDocument();
    }
    const track = screen.getByLabelText(/^Chủ đề$/);
    expect(within(track).getByRole('option', { name: /Người mới/i })).toBeInTheDocument();
    expect(within(track).getByRole('option', { name: /Tự nhập \(BYO\)/i })).toBeInTheDocument();
  });

  it('on a language without exam packs the exam track is disabled (ported invalid-combo guard)', () => {
    seedSetup();
    setSettings({ preferredLanguage: 'ja', preferredTrack: 'everyday', preferredBand: 'N5' });
    renderSheet();
    const track = screen.getByLabelText(/^Chủ đề$/);
    const exam = within(track).queryByRole('option', { name: /Luyện thi/i });
    if (exam) {
      expect(exam).toBeDisabled();
    }
  });

  it('hides the TOEIC part filter for IELTS and excludes A0 on the exam track (ported)', () => {
    seedSetup();
    useAppStore.setState({
      manifest: {
        ...MANIFEST,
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
      selectedExamId: 'ielts-speaking-01',
    });
    setSettings({ preferredTrack: 'exam', preferredBand: 'IELTS 5.5' });
    renderSheet();

    expect(screen.getByLabelText(/Đề thi chuẩn/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Phần thi TOEIC/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Model Live/i)).not.toBeInTheDocument();
    const band = screen.getByLabelText(/^Trình độ mục tiêu$/);
    expect(within(band).queryByRole('option', { name: 'A0' })).not.toBeInTheDocument();
  });

  it('summarizes the AI partner on one line and "Đổi bài" hands over to Explore', () => {
    seedSetup();
    const props = renderSheet();

    expect(screen.getByTestId('toggle-speaking-partner-btn')).toHaveTextContent(
      /Sửa Cân bằng · Tự nhiên · Thân thiện · Giọng/,
    );
    fireEvent.click(screen.getByTestId('setup-change-lesson-btn'));
    expect(props.onChangeLesson).toHaveBeenCalledTimes(1);
  });

  it('has no serious axe violations', async () => {
    seedSetup();
    renderSheet();
    expect(await seriousAxeViolations(screen.getByTestId('setup-sheet'))).toEqual([]);
  });
});

describe('WP-2.8 AI exam generator does not rewrite the setup (UX-NAV-24)', () => {
  const generateCustomExam = vi.fn();

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    generateCustomExam.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function seedModal(exam: ExamPack) {
    const { selectSetupAxis } = seedSetup();
    generateCustomExam.mockResolvedValue(exam);
    const startSession = vi.fn(async () => undefined);
    const setActiveScreen = vi.fn();
    useAppStore.setState({
      generateCustomExam,
      setActiveScreen,
      settings: {
        ...useAppStore.getState().settings,
        customExams: [exam],
      },
    });
    useSessionStore.setState({ startSession });
    return { selectSetupAxis, startSession, setActiveScreen };
  }

  it('generating selects nothing; a same-language "Thi ngay" starts without a prompt', async () => {
    const exam = makeExam('en');
    const { selectSetupAxis, startSession } = seedModal(exam);
    render(<AiExamGeneratorModal isOpen onClose={vi.fn()} />);

    fireEvent.click(screen.getByTestId('ai-exam-submit-btn'));
    const banner = await screen.findByTestId('ai-exam-created-banner');
    expect(selectSetupAxis).not.toHaveBeenCalled();

    fireEvent.click(within(banner).getByTestId('ai-exam-launch-now-btn'));
    expect(screen.queryByTestId('ai-exam-switch-confirm')).not.toBeInTheDocument();
    expect(startSession).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(selectSetupAxis).toHaveBeenCalledTimes(1));
  });

  it('asks before switching language for "Thi ngay" and "Chọn đề"', async () => {
    const exam = makeExam('zh');
    const { selectSetupAxis, startSession } = seedModal(exam);
    render(<AiExamGeneratorModal isOpen onClose={vi.fn()} />);

    const row = screen.getByTestId(`custom-exam-item-${exam.id}`);
    fireEvent.click(within(row).getByRole('button', { name: 'Chọn đề' }));
    const confirm = await screen.findByTestId('ai-exam-switch-confirm');
    expect(confirm).toHaveTextContent(/Đổi sang/);
    expect(selectSetupAxis).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole('button', { name: 'Giữ nguyên' }));
    expect(screen.queryByTestId('ai-exam-switch-confirm')).not.toBeInTheDocument();
    expect(selectSetupAxis).not.toHaveBeenCalled();

    fireEvent.click(within(row).getByRole('button', { name: /Thi ngay/ }));
    fireEvent.click(await screen.findByTestId('ai-exam-switch-yes'));
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'zh', track: 'exam', mode: 'exam_sim' }),
    );
  });
});

describe('WP-2.8 voice preview (UX-STG-34, decision D-3)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
  });
  afterEach(() => cleanup());

  it('hides "Nghe thử" while no static voice clip exists', () => {
    render(<SpeakingPartnerBar activeLanguage="en" defaultVoiceName="Aoede" />);
    expect(screen.getByTestId('partner-voice-select')).toBeInTheDocument();
    expect(screen.queryByTestId('partner-voice-preview-btn')).not.toBeInTheDocument();
  });
});

describe('WP-3.6 partner sheet (UX-NAV-25 / UX-STG-34)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
  });
  afterEach(() => cleanup());

  it('opens the partner bar in its own dialog and "Xong" closes it', () => {
    render(<PartnerSummary profile={{ code: 'en', defaultVoiceName: 'Aoede' }} />);
    expect(screen.queryByTestId('partner-sheet')).toBeNull();
    const trigger = screen.getByTestId('toggle-speaking-partner-btn');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    fireEvent.click(trigger);
    const sheet = screen.getByTestId('partner-sheet');
    expect(within(sheet).getByTestId('speaking-partner-bar')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Xong' }));
    expect(screen.queryByTestId('partner-sheet')).toBeNull();
  });
});
