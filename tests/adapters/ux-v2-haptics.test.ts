import { afterEach, describe, expect, it, vi } from 'vitest';
import { lightImpact } from '../../src/adapters/shared/haptics';

const impact = vi.fn(async () => undefined);
vi.mock('@capacitor/haptics', () => ({
  Haptics: { impact: (...args: unknown[]) => impact(...(args as [])) },
  ImpactStyle: { Light: 'LIGHT' },
}));

function setVibrate(value: unknown): void {
  Object.defineProperty(navigator, 'vibrate', { value, configurable: true });
}

describe('lightImpact (UX-XC-44, UX-BM-10)', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'vibrate');
    vi.unstubAllEnvs();
    impact.mockClear();
    delete document.documentElement.dataset.motion;
  });

  it('does nothing at all when haptics are disabled', () => {
    const vibrate = vi.fn(() => true);
    setVibrate(vibrate);
    const target = document.createElement('button');
    target.animate = vi.fn() as unknown as typeof target.animate;
    expect(lightImpact(false, target)).toBe('none');
    expect(vibrate).not.toHaveBeenCalled();
    expect(target.animate).not.toHaveBeenCalled();
  });

  it('uses navigator.vibrate on the web when available', () => {
    const vibrate = vi.fn(() => true);
    setVibrate(vibrate);
    expect(lightImpact(true)).toBe('vibrate');
    expect(vibrate).toHaveBeenCalledWith(15);
  });

  it('falls back to a visual press-in where vibrate is missing (iOS web)', () => {
    const target = document.createElement('button');
    const animate = vi.fn();
    target.animate = animate as unknown as typeof target.animate;
    expect(lightImpact(true, target)).toBe('visual');
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('skips the visual cue when the user asked for reduced motion', () => {
    document.documentElement.dataset.motion = 'reduce';
    const target = document.createElement('button');
    const animate = vi.fn();
    target.animate = animate as unknown as typeof target.animate;
    expect(lightImpact(true, target)).toBe('none');
    expect(animate).not.toHaveBeenCalled();
  });

  it('uses the native plugin on Capacitor, never vibrate', async () => {
    vi.stubEnv('VITE_TARGET', 'capacitor');
    const vibrate = vi.fn(() => true);
    setVibrate(vibrate);
    expect(lightImpact(true)).toBe('native');
    await vi.waitFor(() => expect(impact).toHaveBeenCalledWith({ style: 'LIGHT' }));
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('plays no sound: nothing can leak into the Turn WAV', () => {
    const audioContext = vi.fn();
    vi.stubGlobal('AudioContext', audioContext);
    lightImpact(true, document.createElement('button'));
    expect(audioContext).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
