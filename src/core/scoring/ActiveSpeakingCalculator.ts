export const DEFAULT_FRAME_DURATION_MS = 100;
export const INITIAL_NOISE_FLOOR = 0.004;
export const NOISE_FLOOR_ALPHA = 0.05;
export const NOISE_FLOOR_MAX_INPUT_RMS = 0.05;
export const MIN_NOISE_FLOOR = 0.002;
export const MAX_NOISE_FLOOR = 0.04;
export const MIN_SPEECH_THRESHOLD = 0.01;
export const SPEECH_THRESHOLD_MULTIPLIER = 2.5;
export const HANGOVER_DURATION_MS = 300;

/** Input frame metadata consumed by `ActiveSpeakingCalculator.pushFrame`. */
export interface SpeechActivityFrame {
  rmsEnergy: number;
  isMicGateOpen: boolean;
  isAiPlaying: boolean;
  durationMs?: number;
}

/**
 * Tracks true user active speaking duration using an adaptive EMA noise floor
 * clamped to `[0.002, 0.04]` and a `300ms` hangover window that resets immediately
 * whenever the microphone gate closes or AI audio playback starts (`SPEC-SCORE-01` §2.1).
 */
export class ActiveSpeakingCalculator {
  private noiseFloorValue = INITIAL_NOISE_FLOOR;
  private hangoverMsValue = 0;
  private activeMsValue = 0;

  /** Current adaptive background noise floor estimate (`[0.002, 0.04]`). */
  get noiseFloor(): number {
    return this.noiseFloorValue;
  }

  /** Current dynamic speech detection threshold (`Math.max(0.010, noiseFloor * 2.5)`). */
  get speechThreshold(): number {
    return Math.max(MIN_SPEECH_THRESHOLD, this.noiseFloorValue * SPEECH_THRESHOLD_MULTIPLIER);
  }

  /** Remaining hangover debounce window in milliseconds (`0..300`). */
  get hangoverMs(): number {
    return this.hangoverMsValue;
  }

  /** Total accumulated active user speaking time in seconds. */
  get activeSpeakingSec(): number {
    return this.activeMsValue / 1000;
  }

  /** Total accumulated active user speaking time in minutes. */
  get activeSpeakingMinutes(): number {
    return this.activeSpeakingSec / 60;
  }

  /**
   * Processes one audio frame (default `100ms`) and returns whether it counted as active speech.
   * Immediately resets hangover to `0` when `!isMicGateOpen || isAiPlaying`.
   */
  pushFrame(frame: SpeechActivityFrame): boolean {
    if (!frame.isMicGateOpen || frame.isAiPlaying) {
      this.hangoverMsValue = 0;
      return false;
    }

    const rms = Number.isFinite(frame.rmsEnergy) && frame.rmsEnergy >= 0 ? frame.rmsEnergy : 0;
    const stepMs =
      frame.durationMs !== undefined && Number.isFinite(frame.durationMs) && frame.durationMs > 0
        ? frame.durationMs
        : DEFAULT_FRAME_DURATION_MS;

    const threshold = this.speechThreshold;

    // Only adapt noiseFloor on low-energy frames (< 0.05) so loud PTT-down speech cannot inflate it.
    if (rms < NOISE_FLOOR_MAX_INPUT_RMS) {
      const nextFloor = this.noiseFloorValue * (1 - NOISE_FLOOR_ALPHA) + rms * NOISE_FLOOR_ALPHA;
      this.noiseFloorValue = Math.min(MAX_NOISE_FLOOR, Math.max(MIN_NOISE_FLOOR, nextFloor));
    }

    if (rms > threshold) {
      this.activeMsValue += stepMs;
      this.hangoverMsValue = HANGOVER_DURATION_MS;
      return true;
    }

    if (this.hangoverMsValue > 0) {
      this.activeMsValue += stepMs;
      this.hangoverMsValue = Math.max(0, this.hangoverMsValue - stepMs);
      return true;
    }

    return false;
  }

  /** Resets accumulated active speaking time, hangover state, and noise floor to defaults. */
  reset(): void {
    this.noiseFloorValue = INITIAL_NOISE_FLOOR;
    this.hangoverMsValue = 0;
    this.activeMsValue = 0;
  }
}
