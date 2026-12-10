import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomScenarioRecord, ScenarioPack } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { ByoContentModal } from '../../src/ui/components/ByoContentModal';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';
import { useSettingsGroupsStore } from '../../src/ui/components/settings/groupsStore';

// These tests drive controls inside several groups: start with every group open (the page itself collapses all but one).
beforeEach(() => {
  useSettingsGroupsStore.setState({ open: {}, initialized: true });
});

function makePack(id: string, titleVi: string, extra: Partial<ScenarioPack> = {}): ScenarioPack {
  return {
    id,
    language: 'en',
    track: 'byo',
    minBand: 'B1',
    maxBand: 'B1',
    titleVi,
    aiPersona: 'Coach',
    openingPrompt: 'Start!',
    objectiveChecklist: ['Speak'],
    warmupPhrases: [],
    templates: [],
    staticHints: [],
    ...extra,
  };
}

function makeRecord(id: string, titleVi: string, extra: Partial<ScenarioPack> = {}) {
  return {
    id,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    pack: makePack(id, titleVi, extra),
  } satisfies CustomScenarioRecord;
}

describe('WP-2.4 "Nội dung của tôi" (UX-NAV-45)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lists only BYO lessons and summarises AI situations without listing them', () => {
    const aiPack = makePack('ai-1', 'Tình huống AI tạo', {
      track: 'beginner',
      catalogMeta: { id: 'ai-1', num: 101, isCustomAi: true } as never,
    });
    useAppStore.setState({
      customScenarios: [
        makeRecord('byo-1', 'Thuyết trình Q4'),
        { ...makeRecord('byo-2', 'Họp nhóm'), pack: makePack('byo-2', 'Họp nhóm') },
        { id: 'ai-1', createdAt: 1, updatedAt: 1, deletedAt: null, pack: aiPack },
      ],
    });
    render(<SettingsScreen />);
    const region = screen.getByRole('region', { name: 'Nội dung của tôi' });

    expect(within(region).getByText('Thuyết trình Q4')).toBeInTheDocument();
    expect(within(region).getByText('Họp nhóm')).toBeInTheDocument();
    expect(within(region).queryByText('Tình huống AI tạo')).not.toBeInTheDocument();
    expect(within(region).getByText(/1 tình huống do AI tạo/i)).toBeInTheDocument();
  });

  it('shows an empty state with a create action', () => {
    render(<SettingsScreen />);
    const region = screen.getByRole('region', { name: 'Nội dung của tôi' });
    expect(within(region).getByText(/Chưa có bài BYO/i)).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: /Tạo bài BYO/i })).toBeInTheDocument();
  });

  it('deletes a BYO lesson only after an explicit confirmation', async () => {
    const deleteCustomScenario = vi.fn(async () => undefined);
    useAppStore.setState({
      customScenarios: [makeRecord('byo-1', 'Thuyết trình Q4')],
      deleteCustomScenario,
    });
    render(<SettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Xóa bài Thuyết trình Q4' }));
    expect(deleteCustomScenario).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Xác nhận xóa$/i }));

    await waitFor(() => expect(deleteCustomScenario).toHaveBeenCalledWith('byo-1'));
  });

  it('cancelling the delete confirmation keeps the lesson', () => {
    const deleteCustomScenario = vi.fn(async () => undefined);
    useAppStore.setState({
      customScenarios: [makeRecord('byo-1', 'Thuyết trình Q4')],
      deleteCustomScenario,
    });
    render(<SettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Xóa bài Thuyết trình Q4' }));
    fireEvent.click(screen.getByRole('button', { name: /^Giữ lại$/i }));

    expect(deleteCustomScenario).not.toHaveBeenCalled();
    expect(screen.getByText('Thuyết trình Q4')).toBeInTheDocument();
  });

  it('selects the lesson and goes Home when the learner chooses to practise it', async () => {
    const selectSetupAxis = vi.fn(async () => undefined);
    const setActiveScreen = vi.fn();
    useAppStore.setState({
      customScenarios: [makeRecord('byo-1', 'Thuyết trình Q4')],
      selectSetupAxis,
      setActiveScreen,
    });
    render(<SettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Luyện bài Thuyết trình Q4' }));

    await waitFor(() => {
      expect(selectSetupAxis).toHaveBeenCalledWith({
        language: 'en',
        track: 'byo',
        scenarioId: 'byo-1',
      });
      expect(setActiveScreen).toHaveBeenCalledWith('home');
    });
  });

  it('opens the custom language manager and the BYO creator as dialogs', async () => {
    render(<SettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: /Quản lý ngôn ngữ tùy chỉnh/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/ngôn ngữ/i);
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Tạo bài BYO/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/BYO/);
  });
});

describe('WP-2.4 BYO counter (UX-XC-10)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => cleanup());

  it('formats the counter with the UI locale (4.000, not 4,000)', () => {
    render(<ByoContentModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Nội dung bài đọc/i), {
      target: { value: 'a'.repeat(1234) },
    });
    expect(screen.getByTestId('byo-char-counter')).toHaveTextContent('1.234 / 4.000');
  });

  it('keeps the visible counter silent and announces only at 90% and 100%', () => {
    render(<ByoContentModal isOpen onClose={vi.fn()} />);
    const textarea = screen.getByLabelText(/Nội dung bài đọc/i);
    const counter = screen.getByTestId('byo-char-counter');
    const announcer = screen.getByTestId('byo-limit-announcer');

    expect(counter).not.toHaveAttribute('aria-live');
    expect(announcer).toHaveAttribute('aria-live', 'polite');

    fireEvent.change(textarea, { target: { value: 'a'.repeat(100) } });
    expect(announcer).toHaveTextContent('');
    fireEvent.change(textarea, { target: { value: 'a'.repeat(3599) } });
    expect(announcer).toHaveTextContent('');
    fireEvent.change(textarea, { target: { value: 'a'.repeat(3600) } });
    expect(announcer).toHaveTextContent(/90%/);
    fireEvent.change(textarea, { target: { value: 'a'.repeat(3700) } });
    expect(announcer).toHaveTextContent(/90%/);
    fireEvent.change(textarea, { target: { value: 'a'.repeat(4000) } });
    expect(announcer).toHaveTextContent(/giới hạn/i);
  });

  it('binds the limit error to the textarea (aria-invalid + aria-describedby)', () => {
    render(<ByoContentModal isOpen onClose={vi.fn()} />);
    const textarea = screen.getByLabelText(/Nội dung bài đọc/i);
    fireEvent.change(textarea, { target: { value: 'a'.repeat(4001) } });

    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    const describedBy = textarea.getAttribute('aria-describedby') ?? '';
    const alert = screen.getByRole('alert');
    expect(describedBy.split(' ')).toContain(alert.id);
  });
});
