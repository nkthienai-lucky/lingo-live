import type { AudioEngineAdapter } from '../core/audio/AudioEngineAdapter';
import { TurnWavRecorder, type CompletedTurnWav } from '../core/audio/TurnWavRecorder';

/** Longest "nói thử" clip; the recorder's own 180s cap is far too long for a try-out. */
export const TRIAL_MAX_SECONDS = 20;

export type TrialStartResult = 'recording' | 'denied' | 'error' | 'cancelled';

export interface TrialRecorder {
  /**
   * Must be called synchronously inside the "Nói thử" click: `initOnUserGesture()` (which creates or
   * resumes `AudioContext`) is the first thing it does, before any `await` (`ADR-002`, iOS Safari).
   */
  start(): Promise<TrialStartResult>;
  /** Closes the mic gate, stops capture and returns the learner's clip (null when nothing was captured). */
  stop(): Promise<CompletedTurnWav | null>;
  /** Drops the clip and releases the mic; safe to call at any time (unmount, "Vào nói"). */
  cancel(): void;
  /** Plays the learner's own clip back through the shared audio engine. */
  play(clip: CompletedTurnWav): Promise<void>;
  isActive(): boolean;
}

/**
 * Local "speak without a key" recorder (`OD-04`, `UX-BM-02`). It reuses the Shared Core
 * `TurnWavRecorder` (never `MediaRecorder`, `ADR-002`) and only appends frames while
 * `isMicGateOpen() && !isPlaying()` (`BR-07`). It makes no network request of any kind (`BR-09`).
 */
export function createTrialRecorder(
  audio: AudioEngineAdapter,
  opts: { maxSeconds?: number; onAutoStop?: () => void } = {},
): TrialRecorder {
  const recorder = new TurnWavRecorder(opts.maxSeconds ?? TRIAL_MAX_SECONDS);
  let runId = 0;
  let active = false;
  let capturedSamples = 0;

  const release = async (): Promise<void> => {
    active = false;
    try {
      audio.setMicGate(false);
    } catch {
      // Optional gate cleanup in stubbed environments.
    }
    await audio.stopCapture().catch(() => undefined);
  };

  return {
    start() {
      // Synchronous part (still inside the click): unlock/resume the AudioContext first.
      const unlock = audio.initOnUserGesture();
      const myRun = ++runId;
      recorder.startTurn(`trial-${myRun}`);
      capturedSamples = 0;
      return (async (): Promise<TrialStartResult> => {
        try {
          await unlock;
        } catch {
          recorder.discardTurn();
          return 'error';
        }
        let granted = false;
        try {
          granted = await audio.requestPermission();
        } catch {
          recorder.discardTurn();
          return 'error';
        }
        if (myRun !== runId) {
          return 'cancelled';
        }
        if (!granted) {
          recorder.discardTurn();
          return 'denied';
        }
        try {
          audio.setMicGate(true);
          active = true;
          await audio.startCapture((chunk) => {
            if (myRun !== runId) {
              return;
            }
            const { activeSamplesAdded, capError } = recorder.pushChunk(chunk, {
              isMicGateOpen: audio.isMicGateOpen(),
              isAiPlaying: audio.isPlaying(),
            });
            capturedSamples += activeSamplesAdded;
            if (capError) {
              opts.onAutoStop?.();
            }
          });
        } catch {
          recorder.discardTurn();
          await release();
          return 'error';
        }
        if (myRun !== runId) {
          await release();
          return 'cancelled';
        }
        return 'recording';
      })();
    },

    async stop() {
      runId += 1;
      await release();
      const clip = recorder.finishTurn();
      return clip && capturedSamples > 0 ? clip : null;
    },

    cancel() {
      runId += 1;
      recorder.discardTurn();
      void release();
    },

    async play(clip) {
      await audio.playWavBytes(clip.wavBytes);
    },

    isActive: () => active,
  };
}
