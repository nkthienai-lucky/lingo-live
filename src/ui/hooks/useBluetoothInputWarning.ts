import { useEffect, useState } from 'react';

/** Names that usually mean a Bluetooth headset mic (HFP, narrowband). A heuristic, not a fact. */
const BLUETOOTH_LABEL_PATTERN =
  /bluetooth|airpods|\bhfp\b|hands-?free|\bbeats\b|buds|wh-1000|wf-1000/i;

/** Pure matcher over the labels of the audio inputs (`UX-BM-11`). */
export function isLikelyBluetoothInput(label: string | null | undefined): boolean {
  return Boolean(label) && BLUETOOTH_LABEL_PATTERN.test(label as string);
}

/**
 * Warns that the active microphone may be a Bluetooth headset, which degrades pronunciation scoring.
 * Browsers only expose device labels after mic permission, and the "default" input is not always the
 * one in use, so `likely` is a guess: the UI must say so. Re-checks on `devicechange`. Labels are
 * read in memory only and never logged or stored.
 */
export function useBluetoothInputWarning(enabled: boolean): { likely: boolean } {
  const [likely, setLikely] = useState(false);

  useEffect(() => {
    const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!enabled || !devices?.enumerateDevices) {
      setLikely(false);
      return;
    }
    let cancelled = false;
    const check = () => {
      void devices
        .enumerateDevices()
        .then((list) => {
          if (cancelled) {
            return;
          }
          const inputs = list.filter((device) => device.kind === 'audioinput');
          const preferred = inputs.find((device) => device.deviceId === 'default') ?? inputs[0];
          setLikely(isLikelyBluetoothInput(preferred?.label));
        })
        .catch(() => {
          if (!cancelled) {
            setLikely(false);
          }
        });
    };
    check();
    devices.addEventListener?.('devicechange', check);
    return () => {
      cancelled = true;
      devices.removeEventListener?.('devicechange', check);
    };
  }, [enabled]);

  return { likely };
}
