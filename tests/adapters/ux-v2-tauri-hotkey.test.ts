import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TAURI_PTT_SHORTCUT,
  TauriHotkeyAdapter,
} from '../../src/adapters/tauri/TauriHotkeyAdapter';
import { useToastStore } from '../../src/state/toastStore';

function failingDriver() {
  return {
    register: vi.fn(async () => {
      throw new Error('already registered');
    }),
    unregister: vi.fn(async () => undefined),
    unregisterAll: vi.fn(async () => undefined),
  };
}

describe('Tauri global hotkey failure (UX-XC-46)', () => {
  beforeEach(() => {
    useToastStore.getState().clear();
  });

  it('shows a toast naming the shortcut instead of failing silently', async () => {
    const adapter = new TauriHotkeyAdapter({ driver: failingDriver(), logger: { info: vi.fn() } });
    const unsub = await adapter.registerPttToggle(DEFAULT_TAURI_PTT_SHORTCUT, vi.fn());
    await unsub();
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0]?.tone).toBe('warning');
    expect(toasts[0]?.message).toContain(DEFAULT_TAURI_PTT_SHORTCUT);
  });

  it('calls onUnavailable with the shortcut and shows no toast when injected', async () => {
    const onUnavailable = vi.fn();
    const adapter = new TauriHotkeyAdapter({
      driver: failingDriver(),
      logger: { info: vi.fn() },
      onUnavailable,
    });
    await adapter.registerPttToggle('CommandOrControl+Alt+K', vi.fn());
    expect(onUnavailable).toHaveBeenCalledWith('CommandOrControl+Alt+K');
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it('stays quiet when registration succeeds', async () => {
    const driver = { ...failingDriver(), register: vi.fn(async () => undefined) };
    const adapter = new TauriHotkeyAdapter({ driver, logger: { info: vi.fn() } });
    await adapter.registerPttToggle(DEFAULT_TAURI_PTT_SHORTCUT, vi.fn());
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
