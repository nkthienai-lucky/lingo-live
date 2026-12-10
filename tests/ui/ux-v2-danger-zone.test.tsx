import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { CloudSyncSettingsPanel } from '../../src/ui/components/CloudSyncSettingsPanel';
import { SettingsScreen } from '../../src/ui/screens/SettingsScreen';
import { useSettingsGroupsStore } from '../../src/ui/components/settings/groupsStore';

// These tests drive controls inside several groups: start with every group open (the page itself collapses all but one).
beforeEach(() => {
  useSettingsGroupsStore.setState({ open: {}, initialized: true });
});

describe('WP-2.4 Danger Zone (UX-NAV-47, BR-31)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('asks for confirmation, spells out the consequences and nudges to export a backup first', async () => {
    const eraseAllLocalData = vi.fn(async () => true);
    useAppStore.setState({ eraseAllLocalData });
    render(<SettingsScreen />);
    const zone = screen.getByRole('region', { name: 'Vùng nguy hiểm' });

    fireEvent.click(
      within(zone).getByRole('button', { name: /Xóa toàn bộ dữ liệu trên máy này/i }),
    );

    const dialog = await screen.findByRole('alertdialog');
    expect(eraseAllLocalData).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(/API key/i);
    expect(dialog).toHaveTextContent(/không thể hoàn tác/i);
    expect(dialog).toHaveTextContent(/bản sao lưu/i);
    expect(dialog).toHaveTextContent(/máy chủ.*không bị xóa/i);
    expect(within(dialog).getByRole('button', { name: /Xuất bản sao lưu trước/i })).toBeVisible();
    // Safe default: focus lands on Cancel, not on the destructive button.
    expect(within(dialog).getByRole('button', { name: /^Giữ lại dữ liệu$/i })).toHaveFocus();

    fireEvent.click(within(dialog).getByRole('button', { name: /^Xóa tất cả$/i }));
    await waitFor(() => expect(eraseAllLocalData).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Đã xóa toàn bộ dữ liệu trên máy này/i)).toBeInTheDocument();
  });

  it('cancelling the confirmation deletes nothing', async () => {
    const eraseAllLocalData = vi.fn(async () => true);
    useAppStore.setState({ eraseAllLocalData });
    render(<SettingsScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Xóa toàn bộ dữ liệu trên máy này/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Giữ lại dữ liệu$/i }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(eraseAllLocalData).not.toHaveBeenCalled();
  });

  it.each([
    'Warmup',
    'Connecting',
    'Ready',
    'Reconnecting',
    'Evaluating',
    'ErrorFallback',
  ] as const)('blocks deletion while SessionState is %s and says why', (state) => {
    const eraseAllLocalData = vi.fn(async () => true);
    useAppStore.setState({ eraseAllLocalData });
    useSessionStore.setState({ sessionState: state });
    render(<SettingsScreen />);

    const button = screen.getByRole('button', { name: /Xóa toàn bộ dữ liệu trên máy này/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/kết thúc phiên/i);
    fireEvent.click(button);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(eraseAllLocalData).not.toHaveBeenCalled();
  });

  it.each(['Idle', 'Debrief'] as const)('allows deletion when SessionState is %s', (state) => {
    useSessionStore.setState({ sessionState: state });
    render(<SettingsScreen />);
    expect(screen.getByRole('button', { name: /Xóa toàn bộ dữ liệu trên máy này/i })).toBeEnabled();
  });

  it('shows an error and keeps the dialog result honest when the store refuses (race with a new session)', async () => {
    useAppStore.setState({ eraseAllLocalData: vi.fn(async () => false) });
    render(<SettingsScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Xóa toàn bộ dữ liệu trên máy này/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^Xóa tất cả$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/kết thúc phiên/i);
    expect(screen.queryByText(/Đã xóa toàn bộ dữ liệu/i)).not.toBeInTheDocument();
  });
});

describe('WP-2.4 Google sign-out confirmation (UX-NAV-47)', () => {
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    useAppStore.setState({
      googleAuthStatus: 'signed_in',
      googleDbReady: true,
      googleKeySyncActive: true,
      googleUser: { id: 'g:1', email: 'lan@example.com', name: 'Lan Pham' },
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not sign out on the first click; the dialog says what happens to keys and data', async () => {
    const signOutGoogle = vi.fn(async () => undefined);
    useAppStore.setState({ signOutGoogle });
    render(<CloudSyncSettingsPanel />);

    fireEvent.click(screen.getByTestId('google-signout-btn'));

    const dialog = await screen.findByRole('alertdialog');
    expect(signOutGoogle).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(/key và dữ liệu trên máy này vẫn được giữ/i);
    expect(dialog).toHaveTextContent(/máy chủ.*không bị xóa/i);

    fireEvent.click(screen.getByTestId('google-signout-confirm-btn'));
    await waitFor(() => expect(signOutGoogle).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('keeps the session when the user cancels', async () => {
    const signOutGoogle = vi.fn(async () => undefined);
    useAppStore.setState({ signOutGoogle });
    render(<CloudSyncSettingsPanel />);
    fireEvent.click(screen.getByTestId('google-signout-btn'));
    fireEvent.click(await screen.findByRole('button', { name: /^Ở lại$/i }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(signOutGoogle).not.toHaveBeenCalled();
  });
});
