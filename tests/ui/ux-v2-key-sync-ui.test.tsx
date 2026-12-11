import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppError } from '../../src/core/errors/AppError';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { CloudSyncSettingsPanel } from '../../src/ui/components/CloudSyncSettingsPanel';

function signedIn(opts: { enabled: boolean; unlocked: boolean }) {
  useAppStore.setState((s) => ({
    googleAuthStatus: 'signed_in',
    googleDbReady: true,
    googleUser: { id: 'g:1', email: 'a@b.c', name: 'A' },
    keySyncUnlocked: opts.unlocked,
    settings: { ...s.settings, syncIncludeApiKeys: opts.enabled },
  }));
}

describe("Key sync controls (opt-in, E2EE with the learner's passphrase)", () => {
  beforeEach(() => {
    resetAppStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('create: needs a long-enough, matching passphrase and never claims the server can read it', async () => {
    signedIn({ enabled: false, unlocked: false });
    const enableKeySync = vi.fn(async () => undefined);
    useAppStore.setState({
      startKeySync: vi.fn(async () => ({ mode: 'create' as const })),
      enableKeySync,
    });
    render(<CloudSyncSettingsPanel />);

    fireEvent.click(screen.getByTestId('key-sync-enable-btn'));
    const dialog = await screen.findByTestId('key-sync-dialog');
    expect(dialog).toHaveTextContent(/không đọc được/i);
    expect(dialog).toHaveTextContent(/không thể khôi phục/i);

    const submit = screen.getByTestId('key-sync-submit');
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('key-sync-passphrase'), { target: { value: 'short' } });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('key-sync-passphrase'), {
      target: { value: 'a long enough passphrase' },
    });
    fireEvent.change(screen.getByTestId('key-sync-passphrase-confirm'), {
      target: { value: 'a different passphrase!' },
    });
    expect(screen.getByText(/chưa khớp/i)).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('key-sync-passphrase-confirm'), {
      target: { value: 'a long enough passphrase' },
    });
    expect(submit).toBeEnabled();

    fireEvent.click(submit);
    await waitFor(() =>
      expect(enableKeySync).toHaveBeenCalledWith('a long enough passphrase', 'create'),
    );
    await waitFor(() => expect(screen.queryByTestId('key-sync-dialog')).toBeNull());
  });

  it('migrate: explains the old server-issued key and asks for a new passphrase', async () => {
    signedIn({ enabled: false, unlocked: false });
    useAppStore.setState({
      startKeySync: vi.fn(async () => ({
        mode: 'migrate' as const,
        legacyPreview: [{ id: 'k1', label: 'Old main key' }],
      })),
    });
    render(<CloudSyncSettingsPanel />);
    fireEvent.click(screen.getByTestId('key-sync-enable-btn'));
    const dialog = await screen.findByTestId('key-sync-dialog');
    expect(dialog).toHaveTextContent(/khóa do máy chủ cấp/i);
    // Nothing is imported until confirmed: the dialog lists what the old vault holds.
    expect(screen.getByTestId('key-sync-legacy-preview')).toHaveTextContent('Old main key');
    expect(screen.getByTestId('key-sync-legacy-preview')).toHaveTextContent(/không nhận ra/i);
    expect(screen.getByTestId('key-sync-passphrase-confirm')).toBeInTheDocument();
  });

  it('enter: a wrong passphrase is answered inside the dialog and the dialog stays open', async () => {
    signedIn({ enabled: true, unlocked: false });
    const enableKeySync = vi.fn(async () => {
      throw createAppError('LL-SYNC-804');
    });
    useAppStore.setState({ enableKeySync });
    render(<CloudSyncSettingsPanel />);

    fireEvent.click(screen.getByTestId('key-sync-unlock-btn'));
    await screen.findByTestId('key-sync-dialog');
    expect(screen.queryByTestId('key-sync-passphrase-confirm')).toBeNull();
    fireEvent.change(screen.getByTestId('key-sync-passphrase'), { target: { value: 'whatever' } });
    fireEvent.click(screen.getByTestId('key-sync-submit'));

    expect(await screen.findByTestId('key-sync-error')).toHaveTextContent(/không đúng/i);
    expect(screen.getByTestId('key-sync-dialog')).toBeInTheDocument();
  });

  it('disable: offers to remove the encrypted copy from the server (default on)', async () => {
    signedIn({ enabled: true, unlocked: true });
    const disableKeySync = vi.fn(async () => undefined);
    useAppStore.setState({ disableKeySync });
    render(<CloudSyncSettingsPanel />);

    fireEvent.click(screen.getByTestId('key-sync-disable-btn'));
    await screen.findByTestId('key-sync-disable-dialog');
    expect(screen.getByTestId('key-sync-disable-remove')).toBeChecked();
    fireEvent.click(screen.getByTestId('key-sync-disable-confirm'));
    await waitFor(() => expect(disableKeySync).toHaveBeenCalledWith({ removeFromServer: true }));
  });

  it('shows nothing key-sync related when signed out', () => {
    useAppStore.setState({ googleAuthStatus: 'signed_out' });
    render(<CloudSyncSettingsPanel />);
    expect(screen.queryByTestId('key-sync-enable-btn')).toBeNull();
  });
});
