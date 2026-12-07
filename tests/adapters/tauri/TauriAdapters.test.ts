import { render } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createPlatformAdapters } from '../../../src/adapters';
import {
  DEFAULT_TAURI_PTT_SHORTCUT,
  TauriHotkeyAdapter,
  type TauriGlobalShortcutDriver,
} from '../../../src/adapters/tauri/TauriHotkeyAdapter';
import {
  TauriKeyringVault,
  type TauriInvokeFn,
} from '../../../src/adapters/tauri/TauriKeyringVault';
import type { GlobalHotkeyAdapter } from '../../../src/core/storage/ports';
import type { ApiKeyProfile } from '../../../src/core/storage/types';
import { useSessionStore } from '../../../src/state/sessionStore';
import { useStageShortcuts } from '../../../src/ui/hooks/useStageShortcuts';

function createMockTauriInvoke(options?: { failOnSet?: boolean }) {
  const secrets = new Map<string, string>();
  const invokeImpl: TauriInvokeFn = vi.fn(async (cmd: string, args?: Record<string, unknown>) => {
    const key = String(args?.key ?? '');
    if (cmd === 'get_secret') {
      return (secrets.get(key) ?? null) as never;
    }
    if (cmd === 'set_secret') {
      if (options?.failOnSet) {
        throw new Error('keyring locked');
      }
      secrets.set(key, String(args?.value ?? ''));
      return undefined as never;
    }
    if (cmd === 'delete_secret') {
      secrets.delete(key);
      return undefined as never;
    }
    throw new Error(`Unknown command: ${cmd}`);
  });
  return { invokeImpl, secrets };
}

function makeProfile(id: string, apiKey: string, isActive: boolean): ApiKeyProfile {
  return {
    id,
    label: `Desktop ${id}`,
    apiKey,
    isActive,
    discoveredLiveModels: ['gemini-4-live'],
    discoveredEvalModels: ['gemini-4-hydrogen'],
    discoveredTranslateModels: ['gemini-4-live-translate'],
    updatedAt: 500,
  };
}

describe('Tauri v2 Desktop Adapters (TC-46)', () => {
  it('stores API keys and sync_token in OS Keyring via TauriKeyringVault and maps failures to LL-AUTH-104', async () => {
    const { invokeImpl, secrets } = createMockTauriInvoke();
    const vault = new TauriKeyringVault({ invokeImpl });

    await vault.saveKey(makeProfile('desk-1', 'AIzaSyTEST_MOCK_KEY_DESKTOP', true));
    expect(await vault.getVaultRevision()).toBeGreaterThan(0);
    expect((await vault.getActiveKey())?.rawApiKey).toBe('AIzaSyTEST_MOCK_KEY_DESKTOP');
    expect(secrets.has('lingo_live:key_secret:desk-1')).toBe(true);

    await vault.saveLocalSecret('sync_token', 'desktop-sync-token');
    expect(await vault.getLocalSecret('sync_token')).toBe('desktop-sync-token');

    await vault.deleteKey('desk-1');
    expect(await vault.getActiveKey()).toBeNull();

    const failing = new TauriKeyringVault({
      invokeImpl: createMockTauriInvoke({ failOnSet: true }).invokeImpl,
    });
    await expect(failing.saveLocalSecret('sync_token', 'x')).rejects.toMatchObject({
      code: 'LL-AUTH-104',
    });
  });

  it('registers CommandOrControl+Shift+Space hotkey on Pressed events and degrades quietly on Wayland rejection', async () => {
    const state = {
      capturedHandler: undefined as
        ((event: { state?: 'Pressed' | 'Released' }) => void) | undefined,
    };
    const driver: TauriGlobalShortcutDriver = {
      register: vi.fn(async (_shortcut, handler) => {
        state.capturedHandler = handler;
      }),
      unregister: vi.fn(async () => undefined),
      unregisterAll: vi.fn(async () => undefined),
    };

    const onToggle = vi.fn();
    const adapter = new TauriHotkeyAdapter({ driver });
    const unsub = await adapter.registerPttToggle(DEFAULT_TAURI_PTT_SHORTCUT, onToggle);

    expect(driver.register).toHaveBeenCalledWith(
      'CommandOrControl+Shift+Space',
      expect.any(Function),
    );
    state.capturedHandler?.({ state: 'Released' });
    expect(onToggle).not.toHaveBeenCalled();
    state.capturedHandler?.({ state: 'Pressed' });
    expect(onToggle).toHaveBeenCalledTimes(1);

    await unsub();
    expect(driver.unregister).toHaveBeenCalledWith('CommandOrControl+Shift+Space');
    await adapter.unregisterAll();
    expect(driver.unregisterAll).toHaveBeenCalledTimes(1);

    // Wayland or restricted compositor rejection logs INFO and degrades cleanly
    const infoSpy = vi.fn();
    const waylandAdapter = new TauriHotkeyAdapter({
      driver: {
        register: vi.fn(async () => {
          throw new Error('Wayland forbids global shortcuts');
        }),
        unregister: vi.fn(async () => undefined),
        unregisterAll: vi.fn(async () => undefined),
      },
      logger: { info: infoSpy },
    });

    const noopUnsub = await waylandAdapter.registerPttToggle(DEFAULT_TAURI_PTT_SHORTCUT, onToggle);
    expect(infoSpy).toHaveBeenCalledTimes(1);
    await expect(Promise.resolve(noopUnsub())).resolves.toBeUndefined();
  });

  it('composes WebAudio + IndexedDB + Keyring + Hotkey for target=tauri and Capacitor adapters for target=capacitor', async () => {
    const tauriAdapters = await createPlatformAdapters('tauri');
    expect(tauriAdapters.target).toBe('tauri');
    expect(tauriAdapters.hotkey).toBeDefined();

    const capAdapters = await createPlatformAdapters('capacitor');
    expect(capAdapters.target).toBe('capacitor');
    expect(capAdapters.hotkey).toBeUndefined();
  });

  it('wires CommandOrControl+Shift+Space hotkey in useStageShortcuts for Hands-Free Pause & PTT', async () => {
    let hotkeyCallback: (() => void) | undefined;
    const unsubSpy = vi.fn();
    const hotkeyAdapter: GlobalHotkeyAdapter = {
      registerPttToggle: vi.fn(async (_shortcut, cb) => {
        hotkeyCallback = cb;
        return unsubSpy;
      }),
      unregisterAll: vi.fn(async () => undefined),
    };

    const toggleHandsFreePause = vi.fn();
    const setPttPressed = vi.fn();
    const prev = useSessionStore.getState();
    useSessionStore.setState({
      sessionState: 'Ready',
      activeMode: 'roleplay',
      micMode: 'hands_free',
      isPttPressed: false,
      examState: null,
      readySubState: 'UserSpeaking',
      toggleHandsFreePause,
      setPttPressed,
    });

    function Harness() {
      useStageShortcuts({
        enabled: true,
        hasBlockingDialog: false,
        isHintOpen: false,
        hotkeyAdapter,
        onToggleHint: vi.fn(),
        onCloseActiveModal: vi.fn(),
        onRequestEndSession: vi.fn(),
      });
      return null;
    }

    const { unmount } = render(createElement(Harness));
    await vi.waitFor(() => {
      expect(hotkeyAdapter.registerPttToggle).toHaveBeenCalledWith(
        'CommandOrControl+Shift+Space',
        expect.any(Function),
      );
    });

    hotkeyCallback?.();
    expect(toggleHandsFreePause).toHaveBeenCalledTimes(1);

    useSessionStore.setState({ micMode: 'push_to_talk', isPttPressed: false });
    hotkeyCallback?.();
    expect(setPttPressed).toHaveBeenCalledWith(true);

    unmount();
    expect(unsubSpy).toHaveBeenCalledTimes(1);
    useSessionStore.setState(prev);
  });
});
