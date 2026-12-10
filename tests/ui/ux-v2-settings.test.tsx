import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiKeyProfile } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting } from '../../src/state/sessionStore';
import { CloudSyncSettingsPanel } from '../../src/ui/components/CloudSyncSettingsPanel';
import { GeminiApiKeyPanel } from '../../src/ui/components/GeminiApiKeyPanel';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';
import { seriousAxeViolations } from './helpers/axeScan';
import { useSettingsGroupsStore } from '../../src/ui/components/settings/groupsStore';

// These tests drive controls inside several groups: start with every group open (the page itself collapses all but one).
beforeEach(() => {
  useSettingsGroupsStore.setState({ open: {}, initialized: true });
});

const FORBIDDEN_WHEN_SYNCED = /chỉ lưu cục bộ|chỉ trên máy này/i;

function makeKey(overrides: Partial<ApiKeyProfile> = {}): ApiKeyProfile {
  return {
    id: 'key-1',
    label: 'Key chính',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: ['test-live-a', 'test-live-b'],
    discoveredEvalModels: ['test-eval-a', 'test-eval-b'],
    discoveredTranslateModels: ['test-translate-a', 'test-translate-b'],
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

function signedIn(extra: Record<string, unknown> = {}) {
  useAppStore.setState((s) => ({
    googleAuthStatus: 'signed_in',
    googleDbReady: true,
    keySyncUnlocked: true,
    settings: { ...s.settings, syncIncludeApiKeys: true },
    googleUser: { id: 'g:1', email: 'lan@example.com', name: 'Lan Pham' },
    ...extra,
  }));
}

describe('WP-2.4 Settings v2', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('group order & structure (UX-NAV-46)', () => {
    it('renders the eight groups in priority order as h2 headings', () => {
      render(<SettingsScreen />);
      const h2 = screen
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.querySelector('[id$="-name"]')?.textContent);
      expect(h2).toEqual([
        'Kết nối AI',
        'Luyện nói',
        'Trợ năng',
        'Giao diện',
        'Dữ liệu & Đồng bộ',
        'Nội dung của tôi',
        'Nâng cao',
        'Vùng nguy hiểm',
      ]);
    });

    it('shows a "minutes of speaking to tokens" table next to the key (UX-BM-07)', () => {
      render(<SettingsScreen />);
      const table = within(screen.getByTestId('settings-token-table')).getByRole('table');
      expect(within(table).getAllByRole('row')).toHaveLength(4);
      expect(table).toHaveTextContent('10 phút');
      expect(table).toHaveTextContent('≈ 15.000');
      expect(screen.getByTestId('settings-token-table')).toHaveTextContent('chưa tính phần AI');
    });

    it('is ONE surface: every row carries a summary of its current values and there is no jump nav', () => {
      useSettingsGroupsStore.setState({ open: {}, initialized: true });
      useAppStore.setState({ apiKeys: [], activeKeyId: null });
      render(<SettingsScreen />);
      expect(screen.queryByRole('navigation', { name: /nhóm cài đặt/i })).toBeNull();
      const summary = (id: string) => screen.getByTestId(`settings-group-summary-${id}`);
      expect(summary('connect')).toHaveTextContent('Chưa có key');
      expect(summary('speaking')).toHaveTextContent(/Nhấn và giữ · \d+ phút\/ngày/);
      expect(summary('a11y')).toHaveTextContent('Mặc định');
      expect(summary('appearance')).toHaveTextContent(/Tiếng Việt/);
      expect(summary('data')).toHaveTextContent('Chỉ trên máy này');
      expect(summary('content')).toHaveTextContent('Chưa có nội dung');
      expect(summary('advanced')).toHaveTextContent('Model tự động');
      // Row and content share a card: the heading's section is the only container of its own panel.
      const section = document.getElementById('settings-group-speaking') as HTMLElement;
      expect(section.querySelector('#settings-group-speaking-panel')).not.toBeNull();
    });

    it('counts changed accessibility options in the summary', () => {
      useSettingsGroupsStore.setState({ open: {}, initialized: true });
      useAppStore.setState((s) => ({
        settings: { ...s.settings, hapticsEnabled: false, transcriptFontScale: 'lg' },
      }));
      render(<SettingsScreen />);
      expect(screen.getByTestId('settings-group-summary-a11y')).toHaveTextContent('2 tuỳ chỉnh');
    });

    it('has no serious/critical axe violations', async () => {
      useAppStore.setState({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
      const { container } = render(<SettingsScreen />);
      expect(await seriousAxeViolations(container)).toEqual([]);
    });
  });

  describe('speaking & accessibility controls (UX-NAV-44, UX-XC-03/08/15/47, UX-STG-21)', () => {
    it('writes Tap-to-Toggle PTT from a labelled switch', () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({ updateSettings });
      render(<SettingsScreen />);

      const toggle = screen.getByRole('switch', { name: /Chạm một lần để bật\/tắt mic/i });
      expect(toggle).not.toBeChecked();
      fireEvent.click(toggle);

      expect(updateSettings).toHaveBeenCalledWith({ a11yTapToTogglePtt: true });
    });

    it('writes the VAD silence threshold from a radio group (1.2s / 2.5s)', () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({ updateSettings });
      render(<SettingsScreen />);

      const group = screen.getByRole('radiogroup', { name: /Ngưỡng im lặng/i });
      expect(within(group).getAllByRole('radio')).toHaveLength(2);
      expect(within(group).getByRole('radio', { name: /Nhanh/i })).toBeChecked();
      fireEvent.click(within(group).getByRole('radio', { name: /Thong thả/i }));

      expect(updateSettings).toHaveBeenCalledWith({ vadSilenceMs: 2500 });
    });

    it('writes the live correction level from a radio group (UX-BM-03)', () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({ updateSettings });
      render(<SettingsScreen />);

      const group = screen.getByRole('radiogroup', { name: /Sửa lỗi trong lúc nói/i });
      expect(within(group).getAllByRole('radio')).toHaveLength(3);
      expect(within(group).getByRole('radio', { name: 'Nhẹ nhàng' })).toBeChecked();
      fireEvent.click(within(group).getByRole('radio', { name: 'Không sửa' }));
      expect(updateSettings).toHaveBeenCalledWith({ correctionLevel: 'none' });
    });

    it('writes the daily goal from the Speaking group', () => {
      const setDailySpeakingGoal = vi.fn(async () => undefined);
      useAppStore.setState({ setDailySpeakingGoal });
      render(<SettingsScreen />);

      const group = screen.getByRole('radiogroup', { name: /Mục tiêu mỗi ngày/i });
      fireEvent.click(within(group).getByRole('radio', { name: /15 phút/i }));

      expect(setDailySpeakingGoal).toHaveBeenCalledWith(15);
    });

    it('offers every accessibility option and persists each one', () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({ updateSettings });
      render(<SettingsScreen />);
      const region = screen.getByRole('region', { name: 'Trợ năng' });

      // Defaults resolve through resolveUxSettings (legacy records have no UX fields).
      expect(within(region).getByRole('switch', { name: /Phím tắt một phím/i })).toBeChecked();
      fireEvent.click(within(region).getByRole('switch', { name: /Phím tắt một phím/i }));
      expect(updateSettings).toHaveBeenLastCalledWith({ singleKeyShortcuts: false });

      fireEvent.click(within(region).getByRole('switch', { name: /Rung phản hồi/i }));
      expect(updateSettings).toHaveBeenLastCalledWith({ hapticsEnabled: false });

      fireEvent.click(within(region).getByRole('switch', { name: /Xác nhận khi kết thúc phiên/i }));
      expect(updateSettings).toHaveBeenLastCalledWith({ confirmEndSession: false });

      const motion = within(region).getByRole('radiogroup', { name: /Giảm chuyển động/i });
      fireEvent.click(within(motion).getByRole('radio', { name: /Luôn giảm/i }));
      expect(updateSettings).toHaveBeenLastCalledWith({ motionPreference: 'reduce' });

      const fontScale = within(region).getByRole('radiogroup', { name: /Cỡ chữ lời thoại/i });
      fireEvent.click(within(fontScale).getByRole('radio', { name: /Lớn/i }));
      expect(updateSettings).toHaveBeenLastCalledWith({ transcriptFontScale: 'lg' });

      const sr = within(region).getByRole('radiogroup', { name: /Thông báo trạng thái lượt/i });
      fireEvent.click(within(sr).getByRole('radio', { name: /Đầy đủ/i }));
      expect(updateSettings).toHaveBeenLastCalledWith({ srAnnouncements: 'full' });

      const extra = within(region).getByRole('radiogroup', { name: /Gia hạn thời gian luyện/i });
      fireEvent.click(within(extra).getByRole('radio', { name: /×2/ }));
      expect(updateSettings).toHaveBeenLastCalledWith({ drillTimeExtension: 2 });
      expect(within(region).getByText(/không áp dụng cho Thi thử/i)).toBeInTheDocument();
      expect(
        within(region).getByText(/Nhật ký giọng nói và Luyện trôi chảy 4-3-2/),
      ).toBeInTheDocument();
    });

    it('shows a persistent error when saving a preference fails', async () => {
      useAppStore.setState({ updateSettings: vi.fn().mockRejectedValue(new Error('boom')) });
      render(<SettingsScreen />);
      fireEvent.click(screen.getByRole('switch', { name: /Rung phản hồi/i }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();
    });
  });

  describe('honest key & sync copy (UX-NAV-10/11, UX-BM-08, UX-XC-48)', () => {
    it('says the key is only on this device while signed out', () => {
      useAppStore.setState({ googleAuthStatus: 'signed_out' });
      render(<GeminiApiKeyPanel />);
      expect(screen.getByTestId('key-vault-sync-note')).toHaveTextContent(
        /Đang lưu: chỉ trên máy này/i,
      );
    });

    it('says the synced key is encrypted with the learner\'s own passphrase, never "only on this device"', () => {
      signedIn({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
      render(<SettingsScreen />);

      const note = screen.getByTestId('key-vault-sync-note');
      expect(note).toHaveTextContent(/cụm mật khẩu của bạn/i);
      expect(note).toHaveTextContent(/máy chủ không đọc được/i);
      expect(screen.getByTestId('google-key-sync-badge')).toHaveTextContent(
        /cụm mật khẩu của bạn/i,
      );
      expect(note.textContent).not.toMatch(FORBIDDEN_WHEN_SYNCED);
      expect(document.body.textContent).not.toMatch(/có khả năng giải mã|khóa do máy chủ/i);
    });

    it('offers an opt-in (off by default) instead of syncing the key just because Google is signed in', () => {
      signedIn({ keySyncUnlocked: false });
      useAppStore.setState((s) => ({ settings: { ...s.settings, syncIncludeApiKeys: false } }));
      render(<CloudSyncSettingsPanel />);
      expect(screen.getByTestId('google-key-sync-badge')).toHaveTextContent(
        /đồng bộ api key đang tắt/i,
      );
      expect(screen.getByTestId('key-sync-enable-btn')).toBeEnabled();
    });

    it('asks for the passphrase when key sync is on but locked in this session', () => {
      signedIn({ keySyncUnlocked: false });
      render(<CloudSyncSettingsPanel />);
      expect(screen.getByTestId('google-key-sync-badge')).toHaveTextContent(/cần cụm mật khẩu/i);
      expect(screen.getByTestId('key-sync-unlock-btn')).toBeInTheDocument();
      expect(screen.getByTestId('key-sync-disable-btn')).toBeInTheDocument();
    });

    it('explains that Google sync is web-only on native builds', () => {
      useAppStore.setState({
        googleAuthStatus: 'signed_out',
        adapters: { target: 'capacitor' } as never,
      });
      render(<CloudSyncSettingsPanel />);
      expect(screen.getByText(/Đồng bộ chỉ khả dụng trên bản Web/i)).toBeInTheDocument();
      expect(screen.getByTestId('google-signin-btn')).toBeDisabled();
    });

    it('explains where data goes, with the free-tier caveat and a terms link', () => {
      render(<SettingsScreen />);
      const details = screen.getByText('Dữ liệu của bạn đi đâu?').closest('details');
      expect(details).not.toBeNull();
      const scope = within(details as HTMLElement);
      expect(scope.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
      expect(scope.getByText(/đi thẳng từ máy bạn tới Google/i)).toBeInTheDocument();
      expect(scope.getByText(/gói miễn phí/i)).toBeInTheDocument();
      const link = scope.getByRole('link', { name: /điều khoản/i });
      expect(link).toHaveAttribute('href', expect.stringContaining('ai.google.dev'));
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    });
  });

  describe('last backup stamp (UX-NAV-42)', () => {
    it('shows when no backup was made on this device', () => {
      render(<SettingsScreen />);
      expect(screen.getByText(/Chưa sao lưu lần nào trên máy này/i)).toBeInTheDocument();
    });

    it('shows the stored timestamp and updates it after a successful export', async () => {
      localStorage.setItem('lingo_live_last_backup_at', String(Date.UTC(2026, 10, 30, 8, 0)));
      globalThis.__LINGO_EXPORT_FILE__ = vi.fn();
      useAppStore.setState({
        exportBackup: vi.fn(async () => ({ json: '{}', filename: 'b.json', payload: {} as never })),
      });
      render(<SettingsScreen />);
      expect(screen.getByTestId('last-backup-stamp')).toHaveTextContent(/Sao lưu lần cuối/i);

      const before = localStorage.getItem('lingo_live_last_backup_at');
      fireEvent.click(screen.getByRole('button', { name: /^Xuất bản sao lưu$/i }));
      await waitFor(() => {
        expect(localStorage.getItem('lingo_live_last_backup_at')).not.toBe(before);
      });
      globalThis.__LINGO_EXPORT_FILE__ = undefined;
    });
  });

  describe('discovered models (UX-NAV-43)', () => {
    it('lets the user pick the discovered Evaluator and Translate models', () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({
        apiKeys: [makeKey()],
        activeKeyId: 'key-1',
        settings: {
          ...useAppStore.getState().settings,
          liveModelId: 'test-live-a',
          evaluatorModelId: 'test-eval-a',
          translateModelId: 'test-translate-a',
        },
        updateSettings,
      });
      render(<SettingsScreen />);

      fireEvent.change(screen.getByLabelText(/Model chấm điểm \(Evaluator\)/i), {
        target: { value: 'test-eval-b' },
      });
      expect(updateSettings).toHaveBeenLastCalledWith({ evaluatorModelId: 'test-eval-b' });

      fireEvent.change(screen.getByLabelText(/Model dịch \(Translate\)/i), {
        target: { value: 'test-translate-b' },
      });
      expect(updateSettings).toHaveBeenLastCalledWith({ translateModelId: 'test-translate-b' });

      fireEvent.change(screen.getByLabelText(/Model nói trực tiếp \(Live\)/i), {
        target: { value: 'test-live-b' },
      });
      expect(updateSettings).toHaveBeenLastCalledWith({ liveModelId: 'test-live-b' });
    });

    it('keeps the manual Live Model ID override reachable (BR-01)', () => {
      useAppStore.setState({ apiKeys: [makeKey()], activeKeyId: 'key-1' });
      render(<SettingsScreen />);
      expect(screen.getByLabelText(/Model ID nhập tay/i)).toBeInTheDocument();
    });
  });

  describe('key form errors stay in the form (UX-NAV-13)', () => {
    it('shows the error inline and leaves the global banner untouched', async () => {
      const addAndTestApiKey = vi.fn(async () => {
        throw new Error('401');
      });
      useAppStore.setState({ addAndTestApiKey });
      render(<GeminiApiKeyPanel />);

      fireEvent.change(screen.getByLabelText(/^Gemini API Key$/i), {
        target: { value: 'AIzaSyTEST_MOCK_KEY_FORM_1' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Kiểm tra & Lưu Key/i }));

      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(useAppStore.getState().lastAppError).toBeNull();
    });
  });
});

describe('Settings groups are collapsible (short list instead of one endless page)', () => {
  it('starts with only "Kết nối AI" open, opens a group on tap', async () => {
    useSettingsGroupsStore.setState({ open: {}, initialized: false });
    render(<SettingsScreen />);
    const toggle = (id: string) => screen.getByTestId(`settings-group-toggle-${id}`);
    expect(toggle('connect')).toHaveAttribute('aria-expanded', 'true');
    for (const id of ['speaking', 'a11y', 'appearance', 'data', 'content', 'advanced', 'danger']) {
      expect(toggle(id)).toHaveAttribute('aria-expanded', 'false');
    }
    fireEvent.click(toggle('speaking'));
    expect(toggle('speaking')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle('speaking'));
    expect(toggle('speaking')).toHaveAttribute('aria-expanded', 'false');
  });
});
