import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppStoreForTesting, useAppStore } from '../../src/state/appStore';
import { vibrateShort } from '../../src/state/haptics';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';

function setHaptics(value: boolean | undefined): void {
  const next = { ...useAppStore.getState().settings };
  if (value === undefined) {
    delete next.hapticsEnabled;
  } else {
    next.hapticsEnabled = value;
  }
  useAppStore.setState({ settings: next });
}

describe('haptic feedback honours the Settings switch (P2-f)', () => {
  let vibrate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('vibrates briefly when enabled (default for legacy records) and never when disabled', () => {
    setHaptics(undefined);
    vibrateShort();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(15);

    vibrate.mockClear();
    setHaptics(false);
    vibrateShort();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('is a no-op where the Vibration API is missing or throws', () => {
    setHaptics(true);
    Reflect.deleteProperty(navigator, 'vibrate');
    expect(() => vibrateShort()).not.toThrow();
    Object.defineProperty(navigator, 'vibrate', {
      value: () => {
        throw new Error('blocked');
      },
      configurable: true,
    });
    expect(() => vibrateShort()).not.toThrow();
  });

  it('buzzes when the mic opens and closes under push-to-talk, once per change', () => {
    setHaptics(true);
    useSessionStore.setState({ isPttPressed: true });
    expect(vibrate).toHaveBeenCalledTimes(1);
    useSessionStore.setState({ tpmTokens: 5 }); // unrelated change
    expect(vibrate).toHaveBeenCalledTimes(1);
    useSessionStore.setState({ isPttPressed: false });
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('stays silent for the mic when haptics are off', () => {
    setHaptics(false);
    useSessionStore.setState({ isPttPressed: true });
    expect(vibrate).not.toHaveBeenCalled();
  });
});
