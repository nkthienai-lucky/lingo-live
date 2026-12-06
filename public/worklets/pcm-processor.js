/* global AudioWorkletProcessor, registerProcessor, sampleRate */

const OUTPUT_SAMPLE_RATE = 16000;
const FRAME_SIZE = 1600;
const LPF_CUTOFF_HZ = 7500;
const LPF_BYPASS_THRESHOLD_HZ = 16000;

function createButterworthBiquad(inputRate, cutoffHz) {
  const omega = (2 * Math.PI * cutoffHz) / inputRate;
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

function stepBiquad(x, coeffs, state) {
  const y = coeffs.b0 * x + state.z1;
  state.z1 = coeffs.b1 * x - coeffs.a1 * y + state.z2;
  state.z2 = coeffs.b2 * x - coeffs.a2 * y;
  return y;
}

function computePcmRms(frame) {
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

class PcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.inputSampleRate = sampleRate;
    this.step = this.inputSampleRate / OUTPUT_SAMPLE_RATE;
    this.lpfEnabled =
      this.inputSampleRate > LPF_BYPASS_THRESHOLD_HZ && LPF_CUTOFF_HZ < this.inputSampleRate / 2;
    this.coeffs = this.lpfEnabled
      ? createButterworthBiquad(this.inputSampleRate, LPF_CUTOFF_HZ)
      : null;

    this.stage1 = { z1: 0, z2: 0 };
    this.stage2 = { z1: 0, z2: 0 };
    this.fractionalPhase = 0;
    this.prevSample = 0;
    this.hasPrevSample = false;

    this.pendingFrame = new Int16Array(FRAME_SIZE);
    this.frameOffset = 0;
    this.filterScratch = new Float32Array(128);
    this.micGateOpen = true;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === 'SET_MIC_GATE') {
        const nextOpen = Boolean(data.open);
        if (this.micGateOpen && !nextOpen) {
          this.flushPendingFrame();
          this.resetResamplerState();
        }
        this.micGateOpen = nextOpen;
      }
    };
  }

  emitPendingFrame(isTailFlush) {
    const frame = this.pendingFrame.slice();
    const rmsEnergy = computePcmRms(frame);
    this.frameOffset = 0;
    this.port.postMessage(
      isTailFlush
        ? {
            type: 'PCM_CHUNK',
            pcmBuffer: frame.buffer,
            rmsEnergy,
            isTailFlush: true,
          }
        : {
            type: 'PCM_CHUNK',
            pcmBuffer: frame.buffer,
            rmsEnergy,
          },
      [frame.buffer],
    );
  }

  flushPendingFrame() {
    if (this.frameOffset <= 0) {
      return;
    }
    this.pendingFrame.fill(0, this.frameOffset);
    this.emitPendingFrame(true);
  }

  resetResamplerState() {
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

  applyLowPass(input) {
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

  pushSample(sample) {
    const clamped = sample < -1 ? -1 : sample > 1 ? 1 : sample;
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    this.pendingFrame[this.frameOffset] = int16;
    this.frameOffset += 1;

    if (this.frameOffset === FRAME_SIZE) {
      this.emitPendingFrame(false);
    }
  }

  process(inputs) {
    if (!this.micGateOpen) {
      return true;
    }

    const inputChannel = inputs[0]?.[0];
    if (!inputChannel || inputChannel.length === 0) {
      return true;
    }

    const len = inputChannel.length;
    const filtered = this.applyLowPass(inputChannel);

    while (this.hasPrevSample && this.fractionalPhase < 0) {
      const frac = this.fractionalPhase + 1;
      const sample = this.prevSample + (filtered[0] - this.prevSample) * frac;
      this.pushSample(sample);
      this.fractionalPhase += this.step;
    }

    const lastIdx = len - 1;
    while (this.fractionalPhase < lastIdx) {
      const idx = Math.floor(this.fractionalPhase);
      const frac = this.fractionalPhase - idx;
      const s0 = filtered[idx];
      const s1 = filtered[idx + 1];
      const sample = s0 + (s1 - s0) * frac;
      this.pushSample(sample);
      this.fractionalPhase += this.step;
    }

    this.prevSample = filtered[lastIdx];
    this.hasPrevSample = true;
    this.fractionalPhase -= len;

    return true;
  }
}

registerProcessor('pcm-processor', PcmProcessor);
