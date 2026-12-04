export const DEFAULT_OUTPUT_SAMPLE_RATE = 16000;
export const DEFAULT_FRAME_SIZE = 1600;
export const LPF_CUTOFF_HZ = 7500;
const LPF_BYPASS_THRESHOLD_HZ = 16000;

interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

interface BiquadState {
  z1: number;
  z2: number;
}

function createButterworthBiquad(sampleRate: number, cutoffHz: number): BiquadCoefficients {
  const omega = (2 * Math.PI * cutoffHz) / sampleRate;
  const sinOmega = Math.sin(omega);
  const cosOmega = Math.cos(omega);
  const alpha = sinOmega / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;

  return {
    b0: (1 - cosOmega) / 2 / a0,
    b1: (1 - cosOmega) / a0,
    b2: (1 - cosOmega) / 2 / a0,
    a1: (-2 * cosOmega) / a0,
    a2: (1 - alpha) / a0,
  };
}

function stepBiquad(x: number, coeffs: BiquadCoefficients, state: BiquadState): number {
  const y = coeffs.b0 * x + state.z1;
  state.z1 = coeffs.b1 * x - coeffs.a1 * y + state.z2;
  state.z2 = coeffs.b2 * x - coeffs.a2 * y;
  return y;
}

/** Computes normalized [0, 1] RMS energy for a 16-bit signed PCM frame. */
export function computePcmRms(frame: Int16Array): number {
  if (frame.length === 0) {
    return 0;
  }

  let sumSquares = 0;
  for (let i = 0; i < frame.length; i += 1) {
    const normalized = frame[i] / 32768;
    sumSquares += normalized * normalized;
  }

  return Math.sqrt(sumSquares / frame.length);
}

/**
 * Anti-aliasing 7.5kHz cascaded biquad low-pass resampler with continuous
 * fractional-phase linear interpolation, emitting fixed 16kHz Int16 frames.
 */
export class LowPassResampler {
  readonly inputSampleRate: number;
  readonly outputSampleRate: number;
  readonly frameSize: number;

  private readonly step: number;
  private readonly lpfEnabled: boolean;
  private readonly coeffs: BiquadCoefficients | null;
  private readonly stage1: BiquadState = { z1: 0, z2: 0 };
  private readonly stage2: BiquadState = { z1: 0, z2: 0 };

  private fractionalPhase = 0;
  private prevSample = 0;
  private hasPrevSample = false;
  private pendingFrame: Int16Array;
  private frameOffset = 0;
  private filterScratch = new Float32Array(0);

  constructor(
    inputSampleRate: number,
    outputSampleRate = DEFAULT_OUTPUT_SAMPLE_RATE,
    frameSize = DEFAULT_FRAME_SIZE,
  ) {
    if (!Number.isFinite(inputSampleRate) || inputSampleRate <= 0) {
      throw new RangeError(`Invalid inputSampleRate: ${inputSampleRate}`);
    }
    if (!Number.isFinite(outputSampleRate) || outputSampleRate <= 0) {
      throw new RangeError(`Invalid outputSampleRate: ${outputSampleRate}`);
    }
    if (!Number.isInteger(frameSize) || frameSize <= 0) {
      throw new RangeError(`Invalid frameSize: ${frameSize}`);
    }

    this.inputSampleRate = inputSampleRate;
    this.outputSampleRate = outputSampleRate;
    this.frameSize = frameSize;
    this.step = inputSampleRate / outputSampleRate;
    this.pendingFrame = new Int16Array(frameSize);

    // Bypass LPF cleanly when sample rate <= 16kHz (already at or below Nyquist target)
    this.lpfEnabled =
      inputSampleRate > LPF_BYPASS_THRESHOLD_HZ && LPF_CUTOFF_HZ < inputSampleRate / 2;
    this.coeffs = this.lpfEnabled ? createButterworthBiquad(inputSampleRate, LPF_CUTOFF_HZ) : null;
  }

  /** Filters and resamples an arbitrary Float32 quantum, returning completed Int16 frames. */
  process(input: Float32Array): Int16Array[] {
    const len = input.length;
    if (len === 0) {
      return [];
    }

    const filtered = this.applyLowPass(input);
    const outFrames: Int16Array[] = [];

    // Phase in [-1, 0) interpolates across the previous quantum boundary
    while (this.hasPrevSample && this.fractionalPhase < 0) {
      const frac = this.fractionalPhase + 1;
      const sample = this.prevSample + (filtered[0] - this.prevSample) * frac;
      this.pushSample(sample, outFrames);
      this.fractionalPhase += this.step;
    }

    const lastIdx = len - 1;
    while (this.fractionalPhase < lastIdx) {
      const idx = Math.floor(this.fractionalPhase);
      const frac = this.fractionalPhase - idx;
      const s0 = filtered[idx];
      const s1 = filtered[idx + 1];
      const sample = s0 + (s1 - s0) * frac;
      this.pushSample(sample, outFrames);
      this.fractionalPhase += this.step;
    }

    this.prevSample = filtered[lastIdx];
    this.hasPrevSample = true;
    this.fractionalPhase -= len;

    return outFrames;
  }

  /** Computes normalized [0, 1] RMS energy for a resampled PCM frame. */
  computeRms(frame: Int16Array): number {
    return computePcmRms(frame);
  }

  /** Clears filter delay lines, fractional phase, and partial frame buffer. */
  reset(): void {
    this.stage1.z1 = 0;
    this.stage1.z2 = 0;
    this.stage2.z1 = 0;
    this.stage2.z2 = 0;
    this.fractionalPhase = 0;
    this.prevSample = 0;
    this.hasPrevSample = false;
    this.frameOffset = 0;
    this.pendingFrame.fill(0);
  }

  private applyLowPass(input: Float32Array): Float32Array {
    if (!this.lpfEnabled || this.coeffs === null) {
      return input;
    }

    if (this.filterScratch.length < input.length) {
      this.filterScratch = new Float32Array(input.length);
    }

    const out = this.filterScratch;
    const coeffs = this.coeffs;
    const s1 = this.stage1;
    const s2 = this.stage2;

    for (let i = 0; i < input.length; i += 1) {
      const y1 = stepBiquad(input[i], coeffs, s1);
      out[i] = stepBiquad(y1, coeffs, s2);
    }

    return out;
  }

  private pushSample(sample: number, outFrames: Int16Array[]): void {
    const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample;
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    this.pendingFrame[this.frameOffset] = int16;
    this.frameOffset += 1;

    if (this.frameOffset === this.frameSize) {
      outFrames.push(this.pendingFrame.slice());
      this.frameOffset = 0;
    }
  }
}
