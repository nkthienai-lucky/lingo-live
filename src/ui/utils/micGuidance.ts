import { useEffect, useState } from 'react';

export type MicGuidancePlatform = 'ios' | 'android' | 'safari' | 'chrome';
export type MicPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

/** Picks which "how to re-enable the microphone" steps apply (`UX-XC-28`). Pure; takes a user agent. */
export function detectMicGuidancePlatform(userAgent: string): MicGuidancePlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return 'ios';
  }
  if (/Android/i.test(userAgent)) {
    return 'android';
  }
  if (
    /Safari/i.test(userAgent) &&
    !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/i.test(userAgent)
  ) {
    return 'safari';
  }
  return 'chrome';
}

/**
 * Reads the microphone permission through the Permissions API (when available). Browsers do not
 * prompt again once it is `denied`, so the UI must show manual steps instead of a futile "grant" CTA.
 */
export function useMicPermissionState(enabled: boolean): MicPermissionState {
  const [state, setState] = useState<MicPermissionState>('unknown');

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let cancelled = false;
    let status: PermissionStatus | null = null;
    try {
      const query = navigator.permissions?.query?.({ name: 'microphone' as PermissionName });
      void query
        ?.then((result) => {
          if (cancelled) {
            return;
          }
          status = result;
          setState(result.state);
          result.onchange = () => {
            if (!cancelled) {
              setState(result.state);
            }
          };
        })
        .catch(() => undefined);
    } catch {
      // Unsupported (Safari < 16, Firefox for `microphone`): stay `unknown` and keep the generic CTA.
    }
    return () => {
      cancelled = true;
      if (status) {
        status.onchange = null;
      }
    };
  }, [enabled]);

  return state;
}
