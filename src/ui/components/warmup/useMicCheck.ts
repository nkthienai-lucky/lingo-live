import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioEngineAdapter } from '../../../core/audio/AudioEngineAdapter';
import { t } from '../../../locales';

export type MicCheckStatus = 'idle' | 'checking' | 'ready' | 'quiet' | 'denied' | 'error';

const MIC_CHECK_MS = 3000;
const QUIET_RMS = 0.008;

export interface MicCheck {
  status: MicCheckStatus;
  rms: number;
  message: string | null;
  /** Starts a 3s check, or ends the running one early. */
  toggle: () => Promise<void>;
  /**
   * Ends a running check synchronously (gate closed, capture stop requested, no state to wait for)
   * so "Vào nói" can hand the mic to the live session in the same click (`UX-STG-31`).
   */
  cancelNow: () => void;
}

/**
 * Warm-up mic check (`UX-STG-32`): 3s of capture to show the input level. Uses only the audio
 * engine (no `MediaRecorder`, no network). Copy lives in `uxOnboarding.warmup.micCheck`.
 */
export function useMicCheck(audio: AudioEngineAdapter | undefined): MicCheck {
  const [status, setStatus] = useState<MicCheckStatus>('idle');
  const [rms, setRms] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runIdRef = useRef(0);
  const activeRef = useRef(false);
  const peakRef = useRef(0);
  const chunkCountRef = useRef(0);

  const releaseCapture = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!activeRef.current) {
      return;
    }
    activeRef.current = false;
    try {
      audio?.setMicGate?.(false);
    } catch {
      // Optional gate cleanup in stubbed environments.
    }
    void audio?.stopCapture?.().catch(() => undefined);
  }, [audio]);

  const finish = useCallback(
    (runId: number) => {
      if (runIdRef.current !== runId) {
        return;
      }
      releaseCapture();
      if (chunkCountRef.current > 0 && peakRef.current < QUIET_RMS) {
        setStatus('quiet');
        setMessage(t('uxOnboarding.warmup.micCheck.quiet'));
      } else {
        setStatus('ready');
        setMessage(t('uxOnboarding.warmup.micCheck.ready'));
      }
    },
    [releaseCapture],
  );

  useEffect(
    () => () => {
      runIdRef.current += 1;
      releaseCapture();
    },
    [releaseCapture],
  );

  const cancelNow = useCallback(() => {
    runIdRef.current += 1;
    releaseCapture();
    setStatus((prev) => (prev === 'checking' ? 'idle' : prev));
  }, [releaseCapture]);

  const toggle = useCallback(async () => {
    if (status === 'checking') {
      finish(runIdRef.current);
      return;
    }
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    peakRef.current = 0;
    chunkCountRef.current = 0;
    setRms(0);
    setStatus('checking');
    setMessage(t('uxOnboarding.warmup.micCheck.checking'));

    if (!audio?.requestPermission) {
      setStatus('ready');
      setMessage(t('uxOnboarding.warmup.micCheck.noCapture'));
      return;
    }

    let granted = false;
    try {
      granted = await audio.requestPermission();
    } catch {
      if (runIdRef.current === runId) {
        setStatus('error');
        setMessage(t('uxOnboarding.warmup.micCheck.permissionError'));
      }
      return;
    }
    if (runIdRef.current !== runId) {
      return;
    }
    if (!granted) {
      setStatus('denied');
      setMessage(t('uxOnboarding.warmup.micCheck.denied'));
      return;
    }
    if (typeof audio.startCapture !== 'function') {
      setStatus('ready');
      setMessage(t('uxOnboarding.warmup.micCheck.granted'));
      return;
    }

    try {
      await audio.initOnUserGesture?.();
    } catch {
      // AudioContext init can fail in non-gesture stubs; capture below reports real errors.
    }
    if (runIdRef.current !== runId) {
      return;
    }

    try {
      audio.setMicGate?.(true);
      activeRef.current = true;
      await audio.startCapture((chunk) => {
        if (runIdRef.current !== runId) {
          return;
        }
        chunkCountRef.current += 1;
        const energy = Number.isFinite(chunk.rmsEnergy) ? Math.max(0, chunk.rmsEnergy) : 0;
        if (energy > peakRef.current) {
          peakRef.current = energy;
        }
        setRms(energy);
      });
    } catch {
      activeRef.current = false;
      if (runIdRef.current === runId) {
        setStatus('ready');
        setMessage(t('uxOnboarding.warmup.micCheck.noMeter'));
      }
      return;
    }

    if (runIdRef.current !== runId) {
      releaseCapture();
      return;
    }
    timerRef.current = setTimeout(() => finish(runId), MIC_CHECK_MS);
  }, [audio, finish, releaseCapture, status]);

  return { status, rms, message, toggle, cancelNow };
}
