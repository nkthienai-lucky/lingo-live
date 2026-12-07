import type { GlobalHotkeyAdapter } from '../../core/storage/ports';

export const DEFAULT_TAURI_PTT_SHORTCUT = 'CommandOrControl+Shift+Space';

export interface TauriGlobalShortcutDriver {
  register(
    shortcut: string,
    handler: (event: { state?: 'Pressed' | 'Released' }) => void,
  ): Promise<void>;
  unregister(shortcut: string): Promise<void>;
  unregisterAll(): Promise<void>;
}

export interface TauriHotkeyAdapterOptions {
  driver?: TauriGlobalShortcutDriver;
  logger?: Pick<Console, 'info'>;
}

function createDefaultDriver(): TauriGlobalShortcutDriver {
  return {
    async register(shortcut, handler) {
      const { register } = await import('@tauri-apps/plugin-global-shortcut');
      await register(shortcut, (event) => {
        handler({ state: event.state });
      });
    },
    async unregister(shortcut) {
      const { unregister } = await import('@tauri-apps/plugin-global-shortcut');
      await unregister(shortcut);
    },
    async unregisterAll() {
      const { unregisterAll } = await import('@tauri-apps/plugin-global-shortcut');
      await unregisterAll();
    },
  };
}

/**
 * Desktop `GlobalHotkeyAdapter` (`SPEC-P3-M3` §1.3, `TC-46`) using `CommandOrControl+Shift+Space`
 * for PTT / Hands-Free Pause without stealing bare `Space`, and degrading quietly to in-app
 * `Space` with an `INFO` log if Linux Wayland or the desktop environment rejects registration.
 */
export class TauriHotkeyAdapter implements GlobalHotkeyAdapter {
  private readonly driver: TauriGlobalShortcutDriver;
  private readonly logger: Pick<Console, 'info'>;

  constructor(options: TauriHotkeyAdapterOptions = {}) {
    this.driver = options.driver ?? createDefaultDriver();
    this.logger = options.logger ?? console;
  }

  async registerPttToggle(
    shortcut: string,
    onToggle: () => void,
  ): Promise<() => Promise<void> | void> {
    const resolvedShortcut = shortcut.trim() || DEFAULT_TAURI_PTT_SHORTCUT;
    try {
      await this.driver.register(resolvedShortcut, (event) => {
        if (!event?.state || event.state === 'Pressed') {
          onToggle();
        }
      });
      return async () => {
        try {
          await this.driver.unregister(resolvedShortcut);
        } catch {
          // Ignore teardown race when shortcut was already unregistered.
        }
      };
    } catch {
      this.logger.info(
        `[LingoLive][INFO] Global shortcut (${resolvedShortcut}) unavailable on current compositor; falling back to in-app Space shortcut.`,
      );
      return () => undefined;
    }
  }

  async unregisterAll(): Promise<void> {
    try {
      await this.driver.unregisterAll();
    } catch {
      // Ignore cleanup errors when compositor forbids global shortcuts.
    }
  }
}
