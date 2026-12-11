import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { buildBackupPayload } from '../../src/core/storage/BackupCrypto';
import type { ApiKeyProfile } from '../../src/core/storage/types';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { KeyVaultModal } from '../../src/ui/components/KeyVaultModal';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';
import { useSettingsGroupsStore } from '../../src/ui/components/settings/groupsStore';

// These tests drive controls inside several groups: start with every group open (the page itself collapses all but one).
beforeEach(() => {
  useSettingsGroupsStore.setState({ open: {}, initialized: true });
});

// Test-only model IDs: deliberately fake names, never real Gemini IDs (BR-01).
const AUTO_LIVE = 'test-auto-live-model';
const CUSTOM_LIVE = 'test-custom-live-model';

function makeKey(overrides: Partial<ApiKeyProfile> = {}): ApiKeyProfile {
  return {
    id: 'key-1',
    label: 'Key Cá Nhân',
    apiKey: '',
    isActive: true,
    discoveredLiveModels: [AUTO_LIVE],
    discoveredEvalModels: ['test-eval-model'],
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

async function makeBackupJson(): Promise<string> {
  const payload = await buildBackupPayload({
    settings: useAppStore.getState().settings,
    sessions: [],
    mistakes: [],
    phrasebook: [],
    customScenarios: [],
    includeApiKeys: false,
  });
  return JSON.stringify(payload);
}

function selectBackupFile(content: string, name = 'lingo-live-backup.json') {
  const input = screen.getByLabelText(/Chọn tệp sao lưu/i);
  const file = new File([content], name, { type: 'application/json' });
  fireEvent.change(input, { target: { files: [file] } });
}

describe('HF-02/HF-03 Settings recovery entry points', () => {
  const exportHandler = vi.fn();

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    exportHandler.mockReset();
    globalThis.__LINGO_EXPORT_FILE__ = exportHandler;
  });

  afterEach(() => {
    cleanup();
    globalThis.__LINGO_EXPORT_FILE__ = undefined;
    vi.restoreAllMocks();
  });

  describe('Backup & restore panel (HF-02, BR-22, TC-34, TC-40)', () => {
    it('exports a JSON backup without raw API keys by default and announces success', async () => {
      const exportBackup = vi.fn(async () => ({
        json: '{"schemaVersion":1}',
        filename: 'lingo-live-backup-test.json',
        payload: {} as never,
      }));
      useAppStore.setState({ exportBackup });

      render(<SettingsScreen />);

      const region = screen.getByRole('region', { name: /Dữ liệu & sao lưu/i });
      fireEvent.click(within(region).getByRole('button', { name: /^Xuất bản sao lưu$/i }));

      await waitFor(() => {
        expect(exportBackup).toHaveBeenCalledWith({ includeApiKeys: false });
      });
      await waitFor(() => {
        expect(exportHandler).toHaveBeenCalledWith(
          '{"schemaVersion":1}',
          'lingo-live-backup-test.json',
          'application/json',
        );
      });
      expect(await within(region).findByRole('status')).toHaveTextContent(
        /lingo-live-backup-test\.json/,
      );
    });

    it('requires a passphrase before exporting encrypted API keys', async () => {
      const exportBackup = vi.fn(async () => ({
        json: '{}',
        filename: 'b.json',
        payload: {} as never,
      }));
      useAppStore.setState({ exportBackup });
      render(<SettingsScreen />);

      fireEvent.click(screen.getByLabelText(/Bao gồm API Keys/i));
      fireEvent.click(screen.getByRole('button', { name: /^Xuất bản sao lưu$/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/nhập mật khẩu/i);
      expect(exportBackup).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(/Mật khẩu mã hóa API Keys/i), {
        target: { value: 'secret-pass' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Xuất bản sao lưu$/i }));
      await waitFor(() => {
        expect(exportBackup).toHaveBeenCalledWith({
          includeApiKeys: true,
          passphrase: 'secret-pass',
        });
      });
    });

    it('rejects an invalid backup file with an LL-DB error and never overwrites data', async () => {
      const importBackup = vi.fn();
      useAppStore.setState({ importBackup });
      render(<SettingsScreen />);

      selectBackupFile('{ not json');

      expect(await screen.findByRole('alert')).toHaveTextContent(/LL-DB-605/);
      expect(importBackup).not.toHaveBeenCalled();
    });

    it('asks for explicit overwrite confirmation before restoring a valid backup', async () => {
      const importBackup = vi.fn(async () => undefined);
      useAppStore.setState({ importBackup });
      render(<SettingsScreen />);
      const rawJson = await makeBackupJson();

      selectBackupFile(rawJson, 'my-backup.json');

      const confirmBtn = await screen.findByRole('button', { name: /Ghi đè & khôi phục/i });
      expect(screen.getByText(/my-backup\.json/)).toBeInTheDocument();
      expect(importBackup).not.toHaveBeenCalled();

      fireEvent.click(confirmBtn);
      await waitFor(() => {
        expect(importBackup).toHaveBeenCalledWith(rawJson, undefined);
      });
      expect(await screen.findByText(/Khôi phục thành công/i)).toBeInTheDocument();
    });

    it('cancels a pending restore without calling importBackup', async () => {
      const importBackup = vi.fn();
      useAppStore.setState({ importBackup });
      render(<SettingsScreen />);

      selectBackupFile(await makeBackupJson());
      await screen.findByRole('button', { name: /Ghi đè & khôi phục/i });
      fireEvent.click(screen.getByRole('button', { name: /^Hủy$/i }));

      expect(screen.queryByRole('button', { name: /Ghi đè & khôi phục/i })).not.toBeInTheDocument();
      expect(importBackup).not.toHaveBeenCalled();
    });

    it('exports scrubbed diagnostics from session diagnostic events', async () => {
      const events = [
        {
          timestamp: 1,
          fromState: 'Ready',
          toState: 'ErrorFallback',
          errorCode: 'LL-DB-603' as const,
        },
      ];
      useSessionStore.setState({ diagnosticEvents: events });
      const exportDiagnostics = vi.fn(() => ({ json: '{"diag":true}', filename: 'diag.json' }));
      useAppStore.setState({ exportDiagnostics });
      render(<SettingsScreen />);

      fireEvent.click(screen.getByRole('button', { name: /Xuất gói chẩn đoán/i }));

      await waitFor(() => {
        expect(exportDiagnostics).toHaveBeenCalledWith(events);
      });
      expect(exportHandler).toHaveBeenCalledWith('{"diag":true}', 'diag.json', 'application/json');
      expect(await screen.findByText(/Đã xuất gói chẩn đoán diag\.json/)).toBeInTheDocument();
    });

    it('focuses the export button when Settings is opened from an EXPORT_BACKUP stage error CTA', async () => {
      // Real flow: user navigated to the stage before the session error appeared.
      useAppStore.getState().setActiveScreen('stage');
      await new Promise((resolve) => setTimeout(resolve, 0));
      useSessionStore.setState({
        sessionState: 'ErrorFallback',
        error: createAppError('LL-DB-603'),
      });

      // Mirrors WaveformStage EXPORT_BACKUP CTA: resetToIdle() then setActiveScreen('settings').
      useSessionStore.getState().resetToIdle();
      useAppStore.getState().setActiveScreen('settings');

      render(<SettingsScreen />);

      const exportBtn = screen.getByRole('button', { name: /^Xuất bản sao lưu$/i });
      await waitFor(() => {
        expect(exportBtn).toHaveFocus();
      });
      expect(useAppStore.getState().settingsFocusSection).toBeNull();
    });

    it('sets settingsFocusSection to model when Settings is opened from a SELECT_MODEL CTA (error cleared first)', async () => {
      useAppStore.getState().setActiveScreen('stage');
      await new Promise((resolve) => setTimeout(resolve, 0));
      useSessionStore.setState({
        sessionState: 'ErrorFallback',
        error: createAppError('LL-EVAL-504'),
      });

      useSessionStore.getState().resetToIdle();
      useAppStore.getState().setActiveScreen('settings');

      expect(useAppStore.getState().settingsFocusSection).toBe('model');
    });

    it('focuses the Data & Sync group when Settings is opened from a CONFIGURE_SYNC CTA (UX-XC-34)', async () => {
      useAppStore.setState({ settingsFocusSection: 'sync', activeScreen: 'settings' });
      render(<SettingsScreen />);
      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 2, name: /^Dữ liệu & Đồng bộ/ })).toHaveFocus();
      });
      expect(useAppStore.getState().settingsFocusSection).toBeNull();
    });

    it('does not focus the model section when Settings is opened via normal nav while a SELECT_MODEL error persists', async () => {
      useAppStore.getState().setActiveScreen('stage');
      await new Promise((resolve) => setTimeout(resolve, 0));
      useSessionStore.setState({
        sessionState: 'Debrief',
        error: createAppError('LL-EVAL-504'),
      });

      useAppStore.getState().setActiveScreen('settings');

      expect(useAppStore.getState().settingsFocusSection).toBeNull();
    });

    it('does not focus a section from a stale lastAppError without an explicit recovery CTA', () => {
      useAppStore.setState({ lastAppError: createAppError('LL-EVAL-504') });

      useAppStore.getState().setActiveScreen('settings');

      expect(useAppStore.getState().settingsFocusSection).toBeNull();
    });

    it('drops an unconsumed recovery intent once the error is cleared and the tick passes', async () => {
      useAppStore.getState().setActiveScreen('stage');
      await new Promise((resolve) => setTimeout(resolve, 0));
      useSessionStore.setState({
        sessionState: 'ErrorFallback',
        error: createAppError('LL-EVAL-504'),
      });
      useSessionStore.getState().resetToIdle();
      await new Promise((resolve) => setTimeout(resolve, 5));

      useAppStore.getState().setActiveScreen('settings');

      expect(useAppStore.getState().settingsFocusSection).toBeNull();
    });

    it('does not steal focus to backup when Settings is opened normally', () => {
      useAppStore.getState().setActiveScreen('settings');
      render(<SettingsScreen />);
      expect(screen.getByRole('button', { name: /^Xuất bản sao lưu$/i })).not.toHaveFocus();
    });
  });

  describe('Manual Live Model ID override (HF-03, BR-01)', () => {
    beforeEach(() => {
      useAppStore.setState({
        apiKeys: [makeKey()],
        activeKeyId: 'key-1',
        settings: { ...useAppStore.getState().settings, liveModelId: AUTO_LIVE },
      });
    });

    it('saves a trimmed manual Model ID into settings.liveModelId', async () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({ updateSettings });
      render(<SettingsScreen />);

      fireEvent.change(screen.getByLabelText(/Model ID nhập tay/i), {
        target: { value: `  models/${CUSTOM_LIVE}  ` },
      });
      fireEvent.click(screen.getByRole('button', { name: /Lưu Model ID/i }));

      await waitFor(() => {
        expect(updateSettings).toHaveBeenCalledWith({ liveModelId: CUSTOM_LIVE });
      });
    });

    it('rejects empty or whitespace-only Model IDs without touching settings', async () => {
      const updateSettings = vi.fn(async () => undefined);
      useAppStore.setState({ updateSettings });
      render(<SettingsScreen />);

      fireEvent.change(screen.getByLabelText(/Model ID nhập tay/i), {
        target: { value: '   ' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Lưu Model ID/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/Model ID/);
      expect(updateSettings).not.toHaveBeenCalled();
    });

    it('clears the override and returns to discovered models via switchActiveKey', async () => {
      const switchActiveKey = vi.fn(async () => {
        useAppStore.setState((prev) => ({
          settings: { ...prev.settings, liveModelId: AUTO_LIVE },
        }));
      });
      useAppStore.setState((prev) => ({
        switchActiveKey,
        settings: { ...prev.settings, liveModelId: CUSTOM_LIVE },
      }));
      render(<SettingsScreen />);

      expect(screen.getByText(/Đang ghi đè/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Xóa ghi đè/i }));

      await waitFor(() => {
        expect(switchActiveKey).toHaveBeenCalledWith('key-1');
      });
      await waitFor(() => {
        expect(screen.queryByText(/Đang ghi đè/i)).not.toBeInTheDocument();
      });
    });

    it('hides the clear-override button and the override badge when discovery returned no models (BR-01)', () => {
      const switchActiveKey = vi.fn(async () => undefined);
      useAppStore.setState((prev) => ({
        switchActiveKey,
        apiKeys: [makeKey({ discoveredLiveModels: [] })],
        settings: { ...prev.settings, liveModelId: CUSTOM_LIVE },
      }));
      render(<SettingsScreen />);

      expect(screen.queryByRole('button', { name: /Xóa ghi đè/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/Đang ghi đè/i)).not.toBeInTheDocument();
      expect(switchActiveKey).not.toHaveBeenCalled();
    });

    it('exposes the manual Model ID field inside KeyVaultModal (SELECT_MODEL recovery target)', () => {
      render(<KeyVaultModal isOpen onClose={() => undefined} />);
      expect(screen.getByLabelText(/Model ID nhập tay/i)).toBeInTheDocument();
    });
  });
});
