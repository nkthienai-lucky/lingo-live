import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AudioCaptureChunk,
  AudioEngineAdapter,
} from '../../src/core/audio/AudioEngineAdapter';
import { pcm16ToBase64 } from '../../src/core/audio/wavEncoder';
import { createTrialRecorder } from '../../src/state/trialRecorder';

function makeChunk(value = 1200, samples = 1600): AudioCaptureChunk {
  const pcm16k = new Int16Array(samples).fill(value);
  return { pcm16k, pcm16kBase64: pcm16ToBase64(pcm16k), rmsEnergy: 0.2 };
}

function makeAudio(calls: string[]) {
  let gate = false;
  let playing = false;
  let onChunk: ((chunk: AudioCaptureChunk) => void) | null = null;
  const audio = {
    initOnUserGesture: vi.fn(async () => {
      calls.push('init');
    }),
    requestPermission: vi.fn(async () => {
      calls.push('permission');
      return true;
    }),
    startCapture: vi.fn(async (cb: (chunk: AudioCaptureChunk) => void) => {
      calls.push('capture');
      onChunk = cb;
    }),
    stopCapture: vi.fn(async () => {
      calls.push('stop');
    }),
    setMicGate: vi.fn((open: boolean) => {
      gate = open;
      calls.push(`gate:${open}`);
    }),
    isMicGateOpen: () => gate,
    isPlaying: () => playing,
    playWavBytes: vi.fn(async () => {
      calls.push('play');
    }),
  };
  return {
    audio: audio as unknown as AudioEngineAdapter,
    mocks: audio,
    push: (chunk: AudioCaptureChunk) => onChunk?.(chunk),
    setPlaying: (value: boolean) => {
      playing = value;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WP-3.1 trialRecorder (OD-04, UX-BM-02)', () => {
  it('unlocks AudioContext synchronously inside start(), before permission or capture', async () => {
    const calls: string[] = [];
    const { audio, mocks } = makeAudio(calls);
    const recorder = createTrialRecorder(audio);

    const pending = recorder.start();
    // Still in the same synchronous turn as the (simulated) click: init already ran, nothing else.
    expect(mocks.initOnUserGesture).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['init']);

    await expect(pending).resolves.toBe('recording');
    expect(calls).toEqual(['init', 'permission', 'gate:true', 'capture']);
  });

  it('records only while the gate is open and nothing is playing (BR-07)', async () => {
    const calls: string[] = [];
    const { audio, mocks, push, setPlaying } = makeAudio(calls);
    const recorder = createTrialRecorder(audio);
    await recorder.start();

    push(makeChunk()); // gate open, not playing: captured
    setPlaying(true);
    push(makeChunk()); // AI/own playback: dropped
    setPlaying(false);
    mocks.setMicGate(false);
    push(makeChunk()); // gate closed: dropped
    mocks.setMicGate(true);
    push(makeChunk()); // captured

    const clip = await recorder.stop();
    expect(clip).not.toBeNull();
    expect(clip?.pcm.length).toBe(1600 * 2);
    expect(clip?.wavBytes.byteLength).toBe(44 + 1600 * 2 * 2);
    expect(calls).toContain('stop');
    expect(mocks.setMicGate).toHaveBeenLastCalledWith(false);
  });

  it('returns null when nothing was captured and reports denied permission', async () => {
    const calls: string[] = [];
    const empty = makeAudio(calls);
    const recorder = createTrialRecorder(empty.audio);
    await recorder.start();
    await expect(recorder.stop()).resolves.toBeNull();

    const denied = makeAudio([]);
    denied.mocks.requestPermission.mockResolvedValueOnce(false);
    await expect(createTrialRecorder(denied.audio).start()).resolves.toBe('denied');
    expect(denied.mocks.startCapture).not.toHaveBeenCalled();
  });

  it('plays back the learner clip through the shared audio engine', async () => {
    const { audio, mocks, push } = makeAudio([]);
    const recorder = createTrialRecorder(audio);
    await recorder.start();
    push(makeChunk());
    const clip = await recorder.stop();
    await recorder.play(clip!);
    expect(mocks.playWavBytes).toHaveBeenCalledWith(clip!.wavBytes);
  });

  it('makes zero network requests (fetch / WebSocket) end to end', async () => {
    const fetchSpy = vi.fn();
    const wsSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('WebSocket', wsSpy);
    const { audio, push } = makeAudio([]);
    const recorder = createTrialRecorder(audio);
    await recorder.start();
    push(makeChunk());
    const clip = await recorder.stop();
    await recorder.play(clip!);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(wsSpy).not.toHaveBeenCalled();
  });

  it('cancel() releases the mic synchronously and drops the clip', async () => {
    const { audio, mocks, push } = makeAudio([]);
    const recorder = createTrialRecorder(audio);
    await recorder.start();
    push(makeChunk());
    recorder.cancel();
    expect(mocks.setMicGate).toHaveBeenLastCalledWith(false);
    expect(mocks.stopCapture).toHaveBeenCalled();
    await expect(recorder.stop()).resolves.toBeNull();
  });

  it('never uses MediaRecorder (ADR-002): neither the recorder nor the trial UI mention it', () => {
    for (const file of [
      'src/state/trialRecorder.ts',
      'src/ui/components/onboarding/TryWithoutKey.tsx',
    ]) {
      const source = readFileSync(resolve(__dirname, '../..', file), 'utf8');
      expect(source).not.toMatch(/MediaRecorder\s*[(.]|new MediaRecorder/);
    }
  });
});
