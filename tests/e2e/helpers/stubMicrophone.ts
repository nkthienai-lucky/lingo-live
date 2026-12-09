import type { Page } from '@playwright/test';

/**
 * WebKit (desktop and the iPhone emulation) cannot be granted the microphone permission by
 * Playwright, so `getUserMedia` rejects and the Stage lands in `ErrorFallback` (`LL-AUD-302`)
 * before a test can look at a Ready session. Chromium projects keep their fake device
 * (`--use-fake-device-for-media-stream`); on WebKit this hands the app a silent stream instead.
 */
export async function stubMicrophoneOnWebkit(page: Page): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'webkit') {
    return;
  }
  await page.addInitScript(() => {
    const silentStream = (): MediaStream => {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      return new Ctx().createMediaStreamDestination().stream;
    };
    const devices = navigator.mediaDevices ?? ({} as MediaDevices);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: Object.assign(devices, {
        getUserMedia: () => Promise.resolve(silentStream()),
      }),
    });
  });
}
