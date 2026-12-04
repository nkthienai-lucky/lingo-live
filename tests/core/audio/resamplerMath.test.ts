import { describe, it, expect } from 'vitest';
import { LowPassResampler } from '../../../src/core/audio/resamplerMath';

/** Computes DFT magnitude at targetHz for an Int16Array sampled at sampleRate. */
function magnitudeAtFreq(samples: Int16Array, sampleRate: number, targetHz: number): number {
  let real = 0;
  let imag = 0;
  const omega = (2 * Math.PI * targetHz) / sampleRate;
  for (let n = 0; n < samples.length; n += 1) {
    const x = samples[n] / 32768;
    real += x * Math.cos(omega * n);
    imag -= x * Math.sin(omega * n);
  }
  return Math.hypot(real, imag) / samples.length;
}

/** Generates a mono sine wave in 128-sample Float32Array quanta. */
function generateSineQuanta(
  sampleRate: number,
  freqHz: number,
  totalSamples: number,
  amplitude = 0.8,
  quantumSize = 128,
): Float32Array[] {
  const quanta: Float32Array[] = [];
  for (let offset = 0; offset < totalSamples; offset += quantumSize) {
    const len = Math.min(quantumSize, totalSamples - offset);
    const chunk = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      chunk[i] = amplitude * Math.sin((2 * Math.PI * freqHz * (offset + i)) / sampleRate);
    }
    quanta.push(chunk);
  }
  return quanta;
}

function concatFrames(frames: Int16Array[]): Int16Array {
  const total = frames.reduce((acc, f) => acc + f.length, 0);
  const out = new Int16Array(total);
  let offset = 0;
  for (const frame of frames) {
    out.set(frame, offset);
    offset += frame.length;
  }
  return out;
}

describe('LowPassResampler', () => {
  it.each([44100, 48000])(
    'resamples continuous 128-sample 440Hz sine quanta at %i Hz with zero drift and accurate fundamental',
    (inputRate) => {
      const resampler = new LowPassResampler(inputRate, 16000, 1600);
      // 2 seconds of input audio fed in 128-sample quanta
      const totalInput = inputRate * 2;
      const quanta = generateSineQuanta(inputRate, 440, totalInput, 0.8, 128);

      const frames: Int16Array[] = [];
      for (const quantum of quanta) {
        frames.push(...resampler.process(quantum));
      }

      const expectedFrames = Math.floor((totalInput * 16000) / inputRate / 1600);
      expect(Math.abs(frames.length - expectedFrames)).toBeLessThanOrEqual(1);
      for (const frame of frames) {
        expect(frame.length).toBe(1600);
      }

      // Verify 440Hz fundamental dominates neighboring off-bin frequencies
      const joined = concatFrames(frames.slice(1)); // skip first transient frame
      const mag440 = magnitudeAtFreq(joined, 16000, 440);
      const mag300 = magnitudeAtFreq(joined, 16000, 300);
      const mag600 = magnitudeAtFreq(joined, 16000, 600);

      expect(mag440).toBeGreaterThan(0.3);
      expect(mag440).toBeGreaterThan(mag300 * 10);
      expect(mag440).toBeGreaterThan(mag600 * 10);
    },
  );

  it('attenuates a 14000Hz tone at 48000Hz by > 18dB relative to a 1000Hz tone (anti-aliasing)', () => {
    const totalInput = 48000; // 1 second

    const resamplerLow = new LowPassResampler(48000, 16000, 1600);
    const framesLow: Int16Array[] = [];
    for (const q of generateSineQuanta(48000, 1000, totalInput, 0.8, 128)) {
      framesLow.push(...resamplerLow.process(q));
    }

    const resamplerHigh = new LowPassResampler(48000, 16000, 1600);
    const framesHigh: Int16Array[] = [];
    for (const q of generateSineQuanta(48000, 14000, totalInput, 0.8, 128)) {
      framesHigh.push(...resamplerHigh.process(q));
    }

    // Measure steady-state frames (after initial filter settling)
    const rmsLow = resamplerLow.computeRms(concatFrames(framesLow.slice(1)));
    const rmsHigh = resamplerHigh.computeRms(concatFrames(framesHigh.slice(1)));

    const attenuationDb = 20 * Math.log10(rmsLow / Math.max(rmsHigh, 1e-9));
    expect(attenuationDb).toBeGreaterThan(18);
  });

  it('clamps out-of-range Float32 values (> 1.0 and < -1.0) safely to [-32768, 32767]', () => {
    // At <= 16000 Hz, LPF is bypassed so direct amplitude clamping is exact
    const resampler16k = new LowPassResampler(16000, 16000, 8);
    const extremeInput = new Float32Array([2.5, -2.5, 1.5, -1.5, 1.0, -1.0, 0, 0.5, 0]);
    const frames = resampler16k.process(extremeInput);

    expect(frames.length).toBe(1);
    expect(frames[0][0]).toBe(32767);
    expect(frames[0][1]).toBe(-32768);
    expect(frames[0][2]).toBe(32767);
    expect(frames[0][3]).toBe(-32768);
    expect(frames[0][4]).toBe(32767);
    expect(frames[0][5]).toBe(-32768);
    expect(frames[0][6]).toBe(0);

    // At 48000 Hz with LPF enabled, values still remain bounded in Int16 range
    const resampler48k = new LowPassResampler(48000, 16000, 16);
    const hot48k = new Float32Array(256);
    hot48k.fill(5.0);
    const hotFrames = resampler48k.process(hot48k);
    expect(hotFrames.length).toBeGreaterThan(0);
    for (const frame of hotFrames) {
      for (let i = 0; i < frame.length; i += 1) {
        expect(frame[i]).toBeLessThanOrEqual(32767);
        expect(frame[i]).toBeGreaterThanOrEqual(-32768);
      }
    }
  });

  it('bypasses LPF when inputSampleRate <= 16000, computes RMS accurately, and resets state', () => {
    const resampler = new LowPassResampler(16000, 16000, 1600);
    expect(resampler.computeRms(new Int16Array(0))).toBe(0);
    expect(resampler.computeRms(new Int16Array([0, 0, 0, 0]))).toBe(0);
    expect(resampler.computeRms(new Int16Array([-32768, -32768]))).toBeCloseTo(1, 5);

    // Feed partial chunk, then reset, then feed silence -> no leftover samples from pre-reset
    const partial = new Float32Array(800).fill(0.5);
    expect(resampler.process(partial)).toHaveLength(0);
    resampler.reset();

    const silence = new Float32Array(1601).fill(0);
    const afterReset = resampler.process(silence);
    expect(afterReset).toHaveLength(1);
    expect(resampler.computeRms(afterReset[0])).toBe(0);
  });
});
