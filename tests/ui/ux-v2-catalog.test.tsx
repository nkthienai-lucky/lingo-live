import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiKeyProfile,
  CatalogSituation,
  CustomScenarioRecord,
  SpeakingDomainId,
  TrainingMode,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import {
  resetSessionStoreForTesting,
  useSessionStore,
  type StartSessionParams,
} from '../../src/state/sessionStore';
import {
  resetUiEphemeralStoreForTesting,
  useUiEphemeralStore,
} from '../../src/state/uiEphemeralStore';
import { CatalogBrowser } from '../../src/ui/components/m4/CatalogBrowser';
import { foldForSearch, pickCardMode } from '../../src/ui/components/m4/catalogDisplay';

function sit(
  num: number,
  level: CatalogSituation['level'],
  titleVi: string,
  extra: Partial<CatalogSituation> = {},
): CatalogSituation {
  const padded = String(num).padStart(3, '0');
  return {
    id: `en-${level.toLowerCase()}-${padded}`,
    num,
    language: 'en',
    level,
    domain: 'daily_life' as SpeakingDomainId,
    titleVi,
    setting: 's',
    userRole: 'Khách',
    aiRole: 'Staff',
    goalVi: `Mục tiêu ${padded}`,
    twists: ['a', 'b', 'c'],
    starterSentences: ['Hi', 'Hello', 'Hey'],
    ...extra,
  };
}

// Tests below replace store actions with mocks; keep the real ones to put them back.
const REAL_ACTIONS = {
  deleteCustomScenario: useAppStore.getState().deleteCustomScenario,
  restoreCustomScenario: useAppStore.getState().restoreCustomScenario,
  generateAiCatalogBatch: useAppStore.getState().generateAiCatalogBatch,
  selectCatalogSituation: useAppStore.getState().selectCatalogSituation,
  loadCatalogForLanguage: useAppStore.getState().loadCatalogForLanguage,
};

const KEY: ApiKeyProfile = {
  id: 'k',
  label: 'k',
  apiKey: '',
  isActive: true,
  discoveredLiveModels: ['m'],
  discoveredEvalModels: ['e'],
  updatedAt: 1,
};

function seed(items: CatalogSituation[], band = 'B1') {
  useAppStore.setState({
    isSecureContext: true,
    apiKeys: [KEY],
    activeKeyId: 'k',
    catalogsByLanguage: { en: items },
    settings: { ...useAppStore.getState().settings, preferredLanguage: 'en', preferredBand: band },
  });
}

const MIXED = [
  sit(1, 'A1', 'Gọi cà phê buổi sáng'),
  sit(2, 'A1', 'Hỏi đường đến ga'),
  sit(1, 'B1', 'Phỏng vấn xin việc', { recommendedModes: ['coach'] }),
  sit(2, 'B1', 'Họp nhóm hằng tuần', { recommendedModes: ['debate'] }),
  sit(1, 'B2', 'Đàm phán hợp đồng'),
];

describe('CatalogBrowser v2 (WP-2.7)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    useAppStore.setState(REAL_ACTIONS);
    resetSessionStoreForTesting();
    resetUiEphemeralStoreForTesting();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('level and search (UX-NAV-26, UX-NAV-27)', () => {
    it('opens on the learner band at the very first mount, not on A1', () => {
      seed(MIXED, 'B2');
      render(<CatalogBrowser />);
      expect(screen.getByTestId('catalog-level-tab-B2')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('catalog-level-tab-A1')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByText('Đàm phán hợp đồng')).toBeInTheDocument();
      expect(screen.queryByText('Gọi cà phê buổi sáng')).toBeNull();
    });

    it('falls back to the band default when the language or band changes', () => {
      seed(MIXED, 'A1');
      const { rerender } = render(<CatalogBrowser />);
      expect(screen.getByTestId('catalog-level-tab-A1')).toHaveAttribute('aria-pressed', 'true');
      act(() => {
        useAppStore.setState({
          settings: { ...useAppStore.getState().settings, preferredBand: 'B1' },
        });
      });
      rerender(<CatalogBrowser />);
      expect(screen.getByTestId('catalog-level-tab-B1')).toHaveAttribute('aria-pressed', 'true');
    });

    it('searches every level while a keyword is typed and offers a "Chỉ cấp" chip', () => {
      seed(MIXED, 'A1');
      render(<CatalogBrowser />);
      fireEvent.change(screen.getByTestId('catalog-search-input'), {
        target: { value: 'phỏng vấn' },
      });
      // The match lives in B1 although A1 is selected.
      expect(screen.getByText('Phỏng vấn xin việc')).toBeInTheDocument();
      const chip = screen.getByTestId('catalog-scope-chip');
      expect(chip).toHaveTextContent('Chỉ cấp A1');
      expect(chip).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(chip);
      expect(chip).toHaveAttribute('aria-pressed', 'true');
      expect(screen.queryByText('Phỏng vấn xin việc')).toBeNull();

      fireEvent.click(chip);
      expect(screen.getByText('Phỏng vấn xin việc')).toBeInTheDocument();
    });

    it('matches without Vietnamese diacritics (NFD)', () => {
      seed(MIXED, 'A1');
      render(<CatalogBrowser />);
      fireEvent.change(screen.getByTestId('catalog-search-input'), {
        target: { value: 'phong van' },
      });
      expect(screen.getByText('Phỏng vấn xin việc')).toBeInTheDocument();
      fireEvent.change(screen.getByTestId('catalog-search-input'), {
        target: { value: 'dam phan' },
      });
      expect(screen.getByText('Đàm phán hợp đồng')).toBeInTheDocument();
      expect(foldForSearch('Đường Phố')).toBe('duong pho');
    });
  });

  describe('empty, loading and error states (UX-NAV-28..30)', () => {
    it('offers clear-filters, search-all-levels and AI generation on an empty result', () => {
      seed(MIXED, 'A1');
      const generateAiCatalogBatch = vi.fn(async () => []);
      useAppStore.setState({ generateAiCatalogBatch });
      render(<CatalogBrowser />);
      fireEvent.change(screen.getByTestId('catalog-search-input'), { target: { value: 'zzz' } });
      fireEvent.click(screen.getByTestId('catalog-scope-chip')); // pin to level -> still empty

      expect(screen.getByTestId('catalog-empty')).toBeInTheDocument();
      expect(screen.getByTestId('catalog-empty-all-levels')).toBeInTheDocument();
      expect(screen.getByTestId('catalog-empty-generate')).toHaveTextContent(
        'Tạo 10 tình huống AI về “zzz”',
      );

      fireEvent.click(screen.getByTestId('catalog-empty-generate'));
      expect(generateAiCatalogBatch).toHaveBeenCalledWith(
        expect.objectContaining({ topicHint: 'zzz', count: 10 }),
      );

      fireEvent.click(screen.getByTestId('catalog-empty-clear'));
      expect(screen.getByTestId('catalog-search-input')).toHaveValue('');
      expect(screen.getByText('Gọi cà phê buổi sáng')).toBeInTheDocument();
    });

    it('shows a 6-card skeleton while the catalog loads', () => {
      seed([], 'A1');
      useAppStore.setState({
        catalogsByLanguage: {},
        loadCatalogForLanguage: vi.fn(() => new Promise<CatalogSituation[]>(() => undefined)),
      });
      render(<CatalogBrowser />);
      const skeleton = screen.getByTestId('catalog-skeleton');
      expect(skeleton).toHaveTextContent('Đang tải kho tình huống...');
      expect(skeleton.querySelectorAll('.lingo-shimmer')).toHaveLength(6);
    });

    it('shows a retryable error with no raw error text, and recovers on retry', async () => {
      seed([], 'A1');
      const loadCatalogForLanguage = vi
        .fn<(lang: string) => Promise<CatalogSituation[]>>()
        .mockRejectedValueOnce(new Error('Failed to fetch'))
        .mockImplementation(async () => {
          useAppStore.setState({ catalogsByLanguage: { en: MIXED } });
          return MIXED;
        });
      useAppStore.setState({ catalogsByLanguage: {}, loadCatalogForLanguage });
      render(<CatalogBrowser />);

      const error = await screen.findByTestId('catalog-load-error');
      expect(error).toHaveTextContent('Không tải được kho tình huống');
      expect(error).not.toHaveTextContent('Failed to fetch');
      expect(error).not.toHaveTextContent(/LL-/);

      fireEvent.click(screen.getByTestId('catalog-retry-btn'));
      await waitFor(() => expect(screen.getByTestId('catalog-card-en-a1-001')).toBeInTheDocument());
      expect(loadCatalogForLanguage).toHaveBeenCalledTimes(2);
    });

    it('uses the offline copy when the browser is offline', async () => {
      seed([], 'A1');
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      useAppStore.setState({
        catalogsByLanguage: {},
        loadCatalogForLanguage: vi.fn(async () => {
          throw new Error('x');
        }),
      });
      render(<CatalogBrowser />);
      expect(await screen.findByTestId('catalog-load-error')).toHaveTextContent('ngoại tuyến');
    });
  });

  describe('state kept across visits (UX-NAV-07)', () => {
    it('keeps level, query and page in the session-only store after a remount', () => {
      const many = Array.from({ length: 45 }, (_, i) => sit(i + 1, 'B1', `Tình huống ${i + 1}`));
      seed(many, 'B1');
      const first = render(<CatalogBrowser />);
      fireEvent.click(screen.getByTestId('catalog-level-tab-B2'));
      fireEvent.click(screen.getByTestId('catalog-level-tab-B1'));
      fireEvent.click(screen.getByTestId('catalog-next-page'));
      expect(screen.getByTestId('catalog-pagination-info')).toHaveTextContent('Trang 2/3');
      first.unmount();

      render(<CatalogBrowser />);
      expect(screen.getByTestId('catalog-pagination-info')).toHaveTextContent('Trang 2/3');
      expect(screen.getByTestId('catalog-level-tab-B1')).toHaveAttribute('aria-pressed', 'true');
      expect(useUiEphemeralStore.getState().catalog.page).toBe(2);
    });

    it('scrolls the grid back into view when the page changes (UX-NAV-32)', async () => {
      const many = Array.from({ length: 45 }, (_, i) => sit(i + 1, 'B1', `Tình huống ${i + 1}`));
      seed(many, 'B1');
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      render(<CatalogBrowser />);
      fireEvent.click(screen.getByTestId('catalog-next-page'));
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
      expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    });

    it('derives the situation count from data (UX-NAV-35)', () => {
      seed(MIXED, 'B1');
      render(<CatalogBrowser />);
      expect(screen.getByText(/^5 tình huống chuẩn hóa/)).toBeInTheDocument();
      expect(screen.queryByText(/2\.900/)).toBeNull();
    });
  });

  describe('card start mode (UX-NAV-23)', () => {
    it('starts with the situation first recommended mode, shown as a chip on the button', () => {
      seed(MIXED, 'B1');
      useAppStore.setState({ selectedMode: 'interpret' });
      const startSession = vi.fn<(params?: StartSessionParams) => Promise<void>>(
        async () => undefined,
      );
      useSessionStore.setState({ startSession });
      render(<CatalogBrowser />);

      const start = screen.getByTestId('catalog-start-btn-en-b1-001');
      expect(within(start).getByTestId('catalog-start-mode-en-b1-001')).toHaveTextContent(/Coach/i);
      fireEvent.click(start);
      expect(startSession.mock.calls[0]?.[0]?.mode).toBe('coach');
    });

    it('never starts a card in a mode that needs setup (debate -> roleplay) or a stale hidden mode', () => {
      const none = { recommendedModes: undefined };
      expect(pickCardMode({ recommendedModes: ['debate' as TrainingMode] }, 'interpret')).toBe(
        'roleplay',
      );
      expect(pickCardMode(none, 'interpret')).toBe('roleplay');
      expect(pickCardMode(none, 'coach')).toBe('coach');
      expect(pickCardMode({ recommendedModes: ['roleplay'] }, 'coach')).toBe('roleplay');
    });
  });

  describe('deleting an AI situation (UX-NAV-33)', () => {
    const aiSit = sit(101, 'B1', 'Tình huống AI thử', { isCustomAi: true });
    const record: CustomScenarioRecord = {
      id: aiSit.id,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      pack: {
        id: aiSit.id,
        language: 'en',
        track: 'everyday',
        minBand: 'B1',
        maxBand: 'B1',
        titleVi: aiSit.titleVi,
        aiPersona: 'p',
        openingPrompt: 'o',
        objectiveChecklist: [],
        warmupPhrases: [],
        templates: [],
        staticHints: [],
        catalogMeta: aiSit,
      },
    };

    it('shows an undo snackbar for 5 seconds and restores the record on "Hoàn tác"', async () => {
      seed(MIXED, 'B1');
      const deleteCustomScenario = vi.fn(async (id: string) => {
        useAppStore.setState({
          customScenarios: useAppStore.getState().customScenarios.filter((r) => r.id !== id),
        });
      });
      const restoreCustomScenario = vi.fn(async (r: CustomScenarioRecord) => {
        useAppStore.setState({ customScenarios: [r] });
      });
      useAppStore.setState({
        customScenarios: [record],
        deleteCustomScenario,
        restoreCustomScenario,
      });
      render(<CatalogBrowser />);

      fireEvent.click(screen.getByRole('button', { name: /Xóa tình huống AI #101/ }));
      expect(deleteCustomScenario).toHaveBeenCalledWith(aiSit.id);
      const bar = await screen.findByTestId('catalog-undo-snackbar');
      expect(bar).toHaveTextContent('Đã xóa tình huống AI #101');

      fireEvent.click(screen.getByTestId('catalog-undo-btn'));
      await waitFor(() => expect(restoreCustomScenario).toHaveBeenCalledWith(record));
      expect(screen.queryByTestId('catalog-undo-snackbar')).toBeNull();
    });

    it('drops the snackbar after 5 seconds', () => {
      vi.useFakeTimers();
      seed(MIXED, 'B1');
      useAppStore.setState({
        customScenarios: [record],
        deleteCustomScenario: vi.fn(async () => undefined),
      });
      render(<CatalogBrowser />);
      fireEvent.click(screen.getByRole('button', { name: /Xóa tình huống AI #101/ }));
      expect(screen.getByTestId('catalog-undo-snackbar')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(4_900);
      });
      expect(screen.getByTestId('catalog-undo-snackbar')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(screen.queryByTestId('catalog-undo-snackbar')).toBeNull();
    });
  });

  it('soft-deletes then restores an AI situation through the real store actions', async () => {
    const saved: CustomScenarioRecord[] = [];
    const saveCustomScenario = vi.fn(async (r: CustomScenarioRecord) => {
      saved.push(r);
    });
    const record = {
      id: 'en-b1-101',
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      pack: { id: 'en-b1-101', language: 'en' },
    } as unknown as CustomScenarioRecord;
    useAppStore.setState({
      adapters: { localDb: { saveCustomScenario } } as never,
      customScenarios: [record],
    });

    await useAppStore.getState().deleteCustomScenario(record.id);
    expect(useAppStore.getState().customScenarios).toHaveLength(0);
    expect(saved[0]?.deletedAt).toEqual(expect.any(Number));

    await useAppStore.getState().restoreCustomScenario(record);
    expect(useAppStore.getState().customScenarios.map((r) => r.id)).toEqual([record.id]);
    expect(saved[1]?.deletedAt).toBeNull();
  });

  it('selects (and never starts) the deep-linked situation once the catalog is there', async () => {
    seed(MIXED, 'A1');
    const startSession = vi.fn(async () => undefined);
    const selectCatalogSituation = vi.fn(async () => undefined);
    useSessionStore.setState({ startSession });
    useAppStore.setState({ selectCatalogSituation });
    useUiEphemeralStore.getState().setPendingSituation('en-b2-001');
    render(<CatalogBrowser />);
    await waitFor(() => expect(selectCatalogSituation).toHaveBeenCalledWith('en-b2-001', null));
    expect(screen.getByTestId('catalog-level-tab-B2')).toHaveAttribute('aria-pressed', 'true');
    expect(startSession).not.toHaveBeenCalled();
    expect(useUiEphemeralStore.getState().pendingSituationId).toBeNull();
  });

  describe('"Tạo thêm bằng AI" sheet (UX-NAV-34)', () => {
    it('replaces the inline hint field: one button opens a sheet that summarises level and domain', () => {
      seed(MIXED, 'A1');
      render(<CatalogBrowser />);
      expect(screen.queryByLabelText('Từ khóa gợi ý kịch bản AI')).toBeNull();
      expect(screen.queryByTestId('catalog-ai-expand-btn')).toBeNull();
      fireEvent.click(screen.getByTestId('catalog-ai-open-btn'));
      const sheet = screen.getByTestId('catalog-ai-sheet');
      expect(sheet).toHaveTextContent('Tạo thêm bằng AI');
      expect(sheet).toHaveTextContent('10 tình huống mới (#101+)');
    });

    it('generates 10 with the typed hint, closes the sheet and reports the result in the page', async () => {
      seed(MIXED, 'A1');
      const generateAiCatalogBatch = vi.fn(async () =>
        Array.from({ length: 10 }, () => ({}) as never),
      );
      useAppStore.setState({ generateAiCatalogBatch });
      render(<CatalogBrowser />);
      fireEvent.click(screen.getByTestId('catalog-ai-open-btn'));
      fireEvent.change(screen.getByTestId('catalog-ai-hint-input'), { target: { value: 'B2B' } });
      fireEvent.click(screen.getByTestId('catalog-ai-expand-btn'));
      await waitFor(() =>
        expect(generateAiCatalogBatch).toHaveBeenCalledWith(
          expect.objectContaining({ topicHint: 'B2B', count: 10 }),
        ),
      );
      await waitFor(() => expect(screen.queryByTestId('catalog-ai-sheet')).toBeNull());
      expect(screen.getByTestId('catalog-ai-status')).toHaveTextContent('Đã thêm 10 tình huống AI');
    });

    it('without an active key it closes the sheet, opens the key vault and generates nothing', async () => {
      seed(MIXED, 'A1');
      useAppStore.setState({ apiKeys: [], activeKeyId: null });
      const generateAiCatalogBatch = vi.fn(async () => []);
      useAppStore.setState({ generateAiCatalogBatch });
      const onOpenKeyVault = vi.fn();
      render(<CatalogBrowser onOpenKeyVault={onOpenKeyVault} />);
      fireEvent.click(screen.getByTestId('catalog-ai-open-btn'));
      fireEvent.click(screen.getByTestId('catalog-ai-expand-btn'));
      expect(onOpenKeyVault).toHaveBeenCalledTimes(1);
      expect(generateAiCatalogBatch).not.toHaveBeenCalled();
      expect(screen.queryByTestId('catalog-ai-sheet')).toBeNull();
      expect(screen.getByTestId('catalog-ai-status')).toHaveTextContent('thêm Gemini API key');
    });
  });
});
