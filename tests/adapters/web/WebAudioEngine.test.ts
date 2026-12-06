import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import workletSource from '../../../public/worklets/pcm-processor.js?raw';
import { WebAudioEngine } from '../../../src/adapters/web/WebAudioEngine';
import { LowPassResampler } from '../../../src/core/audio/resamplerMath';
import { LingoAppError } from '../../../src/core/errors/AppError';
import { pcm16ToBase64 } from '../../../src/core/audio/wavEncoder';

interface MockSourceNode {
  buffer: AudioBuffer | null;
  playbackRate: { value: number };
  onended: (() => void) | null;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface MockAudioContext {
  state: AudioContextState | 'interrupted';
  sampleRate: number;
  currentTime: number;
  destination: object;
  onstatechange: (() => void) | null;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  audioWorklet: {
    addModule: ReturnType<typeof vi.fn>;
  };
  createMediaStreamSource: ReturnType<typeof vi.fn>;
  createGain: ReturnType<typeof vi.fn>;
  createBuffer: ReturnType<typeof vi.fn>;
  createBufferSource: ReturnType<typeof vi.fn>;
}

function createMockAudioHarness(initialRate = 48000) {
  const createdSources: MockSourceNode[] = [];
  const createdWorklets: Array<{
    processorName: string;
    port: {
      onmessage: ((event: { data: unknown }) => void) | null;
      postMessage: ReturnType<typeof vi.fn>;
    };
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const mockCtx: MockAudioContext = {
    state: 'suspended',
    sampleRate: initialRate,
    currentTime: 10.0,
    destination: {},
    onstatechange: null,
    resume: vi.fn().mockImplementation(async () => {
      mockCtx.state = 'running';
    }),
    close: vi.fn().mockImplementation(async () => {
      mockCtx.state = 'closed';
    }),
    audioWorklet: {
      addModule: vi.fn().mockResolvedValue(undefined),
    },
    createMediaStreamSource: vi.fn().mockReturnValue({
      connect: vi.fn(),
      disconnect: vi.fn(),
    }),
    createGain: vi.fn().mockReturnValue({
      gain: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    }),
    createBuffer: vi
      .fn()
      .mockImplementation((_channels: number, length: number, sampleRate: number) => {
        const channelData = new Float32Array(length);
        return {
          length,
          sampleRate,
          duration: length / sampleRate,
          getChannelData: () => channelData,
        };
      }),
    createBufferSource: vi.fn().mockImplementation(() => {
      const src: MockSourceNode = {
        buffer: null,
        playbackRate: { value: 1.0 },
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      createdSources.push(src);
      return src;
    }),
  };

  const AudioContextMock = vi.fn().mockImplementation(() => mockCtx);

  const AudioWorkletNodeMock = vi
    .fn()
    .mockImplementation((_ctx: unknown, processorName: string) => {
      const node = {
        processorName,
        port: {
          onmessage: null as ((event: { data: unknown }) => void) | null,
          postMessage: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdWorklets.push(node);
      return node;
    });

  const mockTrack = {
    stop: vi.fn(),
    onended: null as (() => void) | null,
  };
  const mockStream = {
    getTracks: () => [mockTrack],
    getAudioTracks: () => [mockTrack],
  };
  const getUserMediaMock = vi.fn().mockResolvedValue(mockStream);

  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    writable: true,
    value: true,
  });
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: AudioContextMock,
  });
  Object.defineProperty(window, 'AudioWorkletNode', {
    configurable: true,
    writable: true,
    value: AudioWorkletNodeMock,
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    writable: true,
    value: { getUserMedia: getUserMediaMock },
  });

  return {
    mockCtx,
    AudioContextMock,
    AudioWorkletNodeMock,
    getUserMediaMock,
    mockTrack,
    createdSources,
    createdWorklets,
  };
}

describe('WebAudioEngine', () => {
  let harness: ReturnType<typeof createMockAudioHarness>;

  beforeEach(() => {
    harness = createMockAudioHarness(48000);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fails with LL-AUD-301 in initOnUserGesture() when window.isSecureContext is false', async () => {
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      writable: true,
      value: false,
    });

    const engine = new WebAudioEngine();
    const onError = vi.fn();
    engine.onError(onError);

    let caught: unknown;
    try {
      await engine.initOnUserGesture();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(LingoAppError);
    expect((caught as LingoAppError).code).toBe('LL-AUD-301');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'LL-AUD-301' }));
    expect(harness.AudioContextMock).not.toHaveBeenCalled();
  });

  it('calls ctx.resume() synchronously inside initOnUserGesture() and reuses AudioContext', async () => {
    const engine = new WebAudioEngine();

    // Invoke without awaiting yet to verify synchronous resume() before microtask yield
    const initPromise = engine.initOnUserGesture();
    expect(harness.AudioContextMock).toHaveBeenCalledTimes(1);
    expect(harness.mockCtx.resume).toHaveBeenCalledTimes(1);
    await initPromise;

    expect(engine.getSampleRate()).toBe(48000);

    // Second call reuses existing AudioContext
    await engine.initOnUserGesture();
    expect(harness.AudioContextMock).toHaveBeenCalledTimes(1);
  });

  it('loads static /worklets/pcm-processor.js (never blob:/data:), gates mic, and emits chunks', async () => {
    const engine = new WebAudioEngine();
    await engine.initOnUserGesture();

    const chunks: Array<{ pcm16kBase64: string; pcm16k?: Int16Array; rmsEnergy: number }> = [];
    await engine.startCapture((chunk) => chunks.push(chunk));

    expect(harness.mockCtx.audioWorklet.addModule).toHaveBeenCalledTimes(1);
    const modulePath = harness.mockCtx.audioWorklet.addModule.mock.calls[0][0] as string;
    expect(modulePath).toBe('/worklets/pcm-processor.js');
    expect(modulePath).not.toMatch(/^(blob|data):/);

    const worklet = harness.createdWorklets[0];
    expect(worklet).toBeDefined();
    expect(worklet.processorName).toBe('pcm-processor');

    // Simulate transferable Int16Array(1600) emitted from worklet
    const frame = new Int16Array(1600);
    frame[0] = 1000;
    frame[1599] = -1000;
    worklet.port.onmessage?.({
      data: { type: 'PCM_CHUNK', pcmBuffer: frame.buffer, rmsEnergy: 0.12 },
    });

    expect(chunks).toHaveLength(1);
    expect(chunks[0].pcm16k).toEqual(frame);
    expect(chunks[0].pcm16kBase64).toBe(pcm16ToBase64(frame));
    expect(chunks[0].rmsEnergy).toBe(0.12);

    // Close mic gate -> forwards SET_MIC_GATE and blocks emissions
    engine.setMicGate(false);
    expect(engine.isMicGateOpen()).toBe(false);
    expect(worklet.port.postMessage).toHaveBeenCalledWith({
      type: 'SET_MIC_GATE',
      open: false,
    });

    const gatedFrame = new Int16Array(1600).fill(500);
    worklet.port.onmessage?.({
      data: { type: 'PCM_CHUNK', pcmBuffer: gatedFrame.buffer, rmsEnergy: 0.25 },
    });
    expect(chunks).toHaveLength(1);

    await engine.dispose();
  });

  it('tracks 24kHz playback Set, applies 0.85x playbackRate, and fires onPlaybackDrained only when empty', async () => {
    const engine = new WebAudioEngine();
    await engine.initOnUserGesture();

    const drainedSpy = vi.fn();
    engine.onPlaybackDrained(drainedSpy);

    engine.setPlaybackRate(0.85);

    const pcm1 = new Int16Array(2400).fill(1000); // 100ms at 24kHz
    const pcm2 = new Int16Array(2400).fill(-1000);
    engine.enqueuePlaybackPcm24k(pcm16ToBase64(pcm1));
    engine.enqueuePlaybackPcm24k(pcm16ToBase64(pcm2));

    expect(engine.isPlaying()).toBe(true);
    expect(harness.createdSources).toHaveLength(2);

    const [src1, src2] = harness.createdSources;
    expect(src1.playbackRate.value).toBe(0.85);
    expect(src2.playbackRate.value).toBe(0.85);

    // First node starts with +0.02s pre-roll jitter
    expect(src1.start).toHaveBeenCalledWith(10.02);
    // Second node schedules sequentially after first effective duration (0.1 / 0.85)
    const expectedSecondStart = 10.02 + 0.1 / 0.85;
    expect(src2.start.mock.calls[0][0]).toBeCloseTo(expectedSecondStart, 5);

    // First source finishes -> still playing, drained must NOT fire yet
    src1.onended?.();
    expect(engine.isPlaying()).toBe(true);
    expect(drainedSpy).not.toHaveBeenCalled();

    // Second source finishes -> set is now empty -> drained fires once
    src2.onended?.();
    expect(engine.isPlaying()).toBe(false);
    expect(drainedSpy).toHaveBeenCalledTimes(1);

    await engine.dispose();
  });

  it('flushPlayback() stops & disconnects all active nodes and drains in < 50ms', async () => {
    const engine = new WebAudioEngine();
    await engine.initOnUserGesture();

    const drainedSpy = vi.fn();
    engine.onPlaybackDrained(drainedSpy);

    const pcm = new Int16Array(4800).fill(500);
    engine.enqueuePlaybackPcm24k(pcm16ToBase64(pcm));
    engine.enqueuePlaybackPcm24k(pcm16ToBase64(pcm));

    const [src1, src2] = harness.createdSources;
    // Simulate a source throwing on stop() (e.g. already stopped on Safari)
    src1.stop.mockImplementation(() => {
      throw new Error('InvalidStateError');
    });

    const t0 = performance.now();
    engine.flushPlayback();
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(50);
    expect(engine.isPlaying()).toBe(false);
    expect(src1.stop).toHaveBeenCalledTimes(1);
    expect(src1.disconnect).toHaveBeenCalledTimes(1);
    expect(src2.stop).toHaveBeenCalledTimes(1);
    expect(src2.disconnect).toHaveBeenCalledTimes(1);
    expect(drainedSpy).not.toHaveBeenCalled();

    // Subsequent enqueue starts fresh with +0.02s pre-roll from currentTime
    engine.enqueuePlaybackPcm24k(pcm16ToBase64(pcm));
    expect(harness.createdSources[2].start).toHaveBeenCalledWith(10.02);

    await engine.dispose();
  });

  it('maps mic permission and worklet load failures to LL-AUD-302, LL-AUD-303, and LL-AUD-305', async () => {
    const engine = new WebAudioEngine();
    const errors: LingoAppError[] = [];
    engine.onError((err) => errors.push(err));

    harness.getUserMediaMock.mockRejectedValueOnce(
      Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
    );
    expect(await engine.requestPermission()).toBe(false);
    expect(errors.at(-1)?.code).toBe('LL-AUD-302');

    harness.getUserMediaMock.mockRejectedValueOnce(
      Object.assign(new Error('No mic'), { name: 'NotFoundError' }),
    );
    expect(await engine.requestPermission()).toBe(false);
    expect(errors.at(-1)?.code).toBe('LL-AUD-303');

    await engine.initOnUserGesture();
    harness.mockCtx.audioWorklet.addModule.mockRejectedValueOnce(new Error('CSP blocked'));
    await expect(engine.startCapture(vi.fn())).rejects.toMatchObject({ code: 'LL-AUD-305' });

    await engine.dispose();
  });

  it('handles requestPermission() grant, ctx.onstatechange interruption, visibilitychange resume, and unsubscribe', async () => {
    const engine = new WebAudioEngine();
    expect(await engine.requestPermission()).toBe(true);
    expect(harness.mockTrack.stop).toHaveBeenCalledTimes(1);

    await engine.initOnUserGesture();
    await engine.startCapture(vi.fn());

    const interruptions: string[] = [];
    const errors: LingoAppError[] = [];
    const unsubInt = engine.onInterruption((type) => interruptions.push(type));
    const unsubErr = engine.onError((err) => errors.push(err));
    const unsubRoute = engine.onRouteChange(vi.fn());
    unsubRoute();

    harness.mockCtx.state = 'interrupted';
    harness.mockCtx.onstatechange?.();
    expect(interruptions).toEqual(['began']);
    expect(errors.at(-1)?.code).toBe('LL-AUD-304');

    // Simulate document becoming visible while AudioContext is suspended/interrupted
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    harness.mockCtx.resume.mockClear();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(harness.mockCtx.resume).toHaveBeenCalledTimes(1);

    harness.mockCtx.state = 'running';
    harness.mockCtx.onstatechange?.();
    expect(interruptions).toEqual(['began', 'ended']);

    unsubInt();
    unsubErr();
    await engine.dispose();
  });

  it('executes standalone public/worklets/pcm-processor.js matching LowPassResampler and SET_MIC_GATE', () => {
    const source = workletSource;

    // Must have zero module imports/exports to run as static 'self' AudioWorklet script
    expect(source).not.toMatch(/^\s*(import|export)\b/m);

    const posted: Array<{
      data: { type: string; pcmBuffer: ArrayBuffer; rmsEnergy: number };
      transfer: Transferable[];
    }> = [];
    class FakeAudioWorkletProcessor {
      port = {
        onmessage: null as ((event: { data: unknown }) => void) | null,
        postMessage: (
          data: { type: string; pcmBuffer: ArrayBuffer; rmsEnergy: number },
          transfer: Transferable[],
        ) => {
          posted.push({ data, transfer });
        },
      };
    }

    let registeredName = '';
    let RegisteredClass:
      | (new () => FakeAudioWorkletProcessor & { process(inputs: Float32Array[][]): boolean })
      | null = null;
    const registerProcessor = (name: string, ctor: typeof RegisteredClass) => {
      registeredName = name;
      RegisteredClass = ctor;
    };

    const runWorklet = new Function(
      'AudioWorkletProcessor',
      'registerProcessor',
      'sampleRate',
      source,
    );
    runWorklet(FakeAudioWorkletProcessor, registerProcessor, 48000);

    expect(registeredName).toBe('pcm-processor');
    expect(RegisteredClass).not.toBeNull();

    const processor = new RegisteredClass!();
    const reference = new LowPassResampler(48000, 16000, 1600);
    const refFrames: Int16Array[] = [];

    // Feed 150 quanta of 128 samples (19,200 samples at 48kHz = 400ms = 4 frames of 1600)
    for (let q = 0; q < 150; q += 1) {
      const quantum = new Float32Array(128);
      for (let i = 0; i < 128; i += 1) {
        quantum[i] = 0.6 * Math.sin((2 * Math.PI * 440 * (q * 128 + i)) / 48000);
      }
      expect(processor.process([[quantum]])).toBe(true);
      refFrames.push(...reference.process(quantum));
    }

    expect(posted).toHaveLength(refFrames.length);
    expect(posted.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < posted.length; i += 1) {
      expect(posted[i].data.type).toBe('PCM_CHUNK');
      expect(posted[i].transfer).toEqual([posted[i].data.pcmBuffer]);
      const actual = new Int16Array(posted[i].data.pcmBuffer);
      expect(actual).toEqual(refFrames[i]);
      expect(posted[i].data.rmsEnergy).toBeCloseTo(reference.computeRms(refFrames[i]), 6);
    }

    // At exact 1600-sample frame boundary (frameOffset === 0), closing gate does not emit empty silence
    const countAtBoundary = posted.length;
    processor.port.onmessage?.({ data: { type: 'SET_MIC_GATE', open: false } });
    expect(posted).toHaveLength(countAtBoundary);

    // Re-open gate, feed a partial quantum (< 1600 output samples), then close gate -> flushes zero-padded tail frame
    processor.port.onmessage?.({ data: { type: 'SET_MIC_GATE', open: true } });
    expect(processor.process([[new Float32Array(128).fill(0.5)]])).toBe(true);
    expect(posted).toHaveLength(countAtBoundary);

    processor.port.onmessage?.({ data: { type: 'SET_MIC_GATE', open: false } });
    expect(posted).toHaveLength(countAtBoundary + 1);
    const tailFrame = new Int16Array(posted[posted.length - 1].data.pcmBuffer);
    expect(tailFrame).toHaveLength(1600);
    expect(tailFrame[0]).toBeGreaterThan(0);
    expect(tailFrame[1599]).toBe(0);

    for (let q = 0; q < 50; q += 1) {
      expect(processor.process([[new Float32Array(128).fill(0.5)]])).toBe(true);
    }
    expect(posted).toHaveLength(countAtBoundary + 1);
  });

  it('C5: handles source.start() failure without leaking activeSources, resumes suspended AudioContext after getUserMedia, cleans up on track.onended, and passes channelCountMode explicit', async () => {
    const engine = new WebAudioEngine();
    const errors: LingoAppError[] = [];
    const interruptions: string[] = [];
    engine.onError((err) => errors.push(err));
    engine.onInterruption((type) => interruptions.push(type));

    // Simulate getUserMedia suspending AudioContext on iOS Safari
    const trackResume = { stop: vi.fn(), onended: null as (() => void) | null };
    const streamResume = { getTracks: () => [trackResume], getAudioTracks: () => [trackResume] };
    harness.getUserMediaMock.mockImplementationOnce(async () => {
      harness.mockCtx.state = 'suspended';
      return streamResume;
    });

    const chunks: Array<{ pcm16kBase64: string; pcm16k?: Int16Array; rmsEnergy: number }> = [];
    await engine.startCapture((c) => chunks.push(c));
    // resume called once in initOnUserGesture + once after getUserMedia resolved while suspended
    expect(harness.mockCtx.resume).toHaveBeenCalledTimes(2);
    expect(harness.AudioWorkletNodeMock).toHaveBeenCalledWith(
      harness.mockCtx,
      'pcm-processor',
      expect.objectContaining({
        channelCount: 1,
        channelCountMode: 'explicit',
      }),
    );

    // Tail flush frame is forwarded even after setMicGate(false) while still capturing
    const worklet = harness.createdWorklets[0];
    engine.setMicGate(false);
    const tailPcm = new Int16Array(1600).fill(321);
    worklet.port.onmessage?.({
      data: { type: 'PCM_CHUNK', pcmBuffer: tailPcm.buffer, rmsEnergy: 0.05, isTailFlush: true },
    });
    expect(chunks).toHaveLength(1);

    // source.start() throwing must not leak activeSources and must emit LL-AUD-304
    const nextSrc = {
      buffer: null,
      playbackRate: { value: 1.0 },
      onended: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(() => {
        throw new Error('InvalidStateError');
      }),
      stop: vi.fn(),
    };
    harness.mockCtx.createBufferSource.mockReturnValueOnce(nextSrc);
    engine.enqueuePlaybackPcm24k(pcm16ToBase64(new Int16Array(2400).fill(100)));
    expect(engine.isPlaying()).toBe(false);
    expect(nextSrc.disconnect).toHaveBeenCalledTimes(1);
    expect(errors.some((e) => e.code === 'LL-AUD-304')).toBe(true);

    // track.onended must tear down capture cleanly and emit LL-AUD-306 once
    trackResume.onended?.();
    expect(interruptions).toEqual(['began']);
    expect(errors.at(-1)?.code).toBe('LL-AUD-306');
    expect(trackResume.stop).toHaveBeenCalledTimes(1);

    await engine.dispose();
  });

  it('stops MediaStream tracks if createMediaStreamSource or AudioWorkletNode throws', async () => {
    const engine = new WebAudioEngine();
    await engine.initOnUserGesture();

    // Case A: createMediaStreamSource throws
    const trackA = { stop: vi.fn(), onended: null as (() => void) | null };
    const streamA = { getTracks: () => [trackA], getAudioTracks: () => [trackA] };
    harness.getUserMediaMock.mockResolvedValueOnce(streamA);
    harness.mockCtx.createMediaStreamSource.mockImplementationOnce(() => {
      throw new Error('source failed');
    });

    await expect(engine.startCapture(vi.fn())).rejects.toMatchObject({ code: 'LL-AUD-305' });
    expect(trackA.stop).toHaveBeenCalledTimes(1);

    // Case B: AudioWorkletNode constructor throws after createMediaStreamSource succeeds
    const trackB = { stop: vi.fn(), onended: null as (() => void) | null };
    const streamB = { getTracks: () => [trackB], getAudioTracks: () => [trackB] };
    harness.getUserMediaMock.mockResolvedValueOnce(streamB);
    harness.AudioWorkletNodeMock.mockImplementationOnce(() => {
      throw new Error('worklet node failed');
    });

    await expect(engine.startCapture(vi.fn())).rejects.toMatchObject({ code: 'LL-AUD-305' });
    expect(trackB.stop).toHaveBeenCalledTimes(1);

    await engine.dispose();
  });

  it('guards concurrent startCapture() calls and stopCapture() during in-flight getUserMedia/addModule without leaking MediaStream', async () => {
    const engine = new WebAudioEngine();
    await engine.initOnUserGesture();

    const track1 = { stop: vi.fn(), onended: null as (() => void) | null };
    const stream1 = { getTracks: () => [track1], getAudioTracks: () => [track1] };
    const track2 = { stop: vi.fn(), onended: null as (() => void) | null };
    const stream2 = { getTracks: () => [track2], getAudioTracks: () => [track2] };

    let resolveGum1!: (s: unknown) => void;
    let resolveGum2!: (s: unknown) => void;
    harness.getUserMediaMock
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveGum1 = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveGum2 = resolve;
          }),
      );

    const p1 = engine.startCapture(vi.fn());
    await vi.waitFor(() => {
      expect(harness.getUserMediaMock).toHaveBeenCalledTimes(1);
    });

    const p2 = engine.startCapture(vi.fn());
    await vi.waitFor(() => {
      expect(harness.getUserMediaMock).toHaveBeenCalledTimes(2);
    });

    // Stale stream1 resolves AFTER p2 has already superseded p1
    resolveGum1(stream1);
    await p1;
    expect(track1.stop).toHaveBeenCalledTimes(1);

    // Active stream2 resolves and succeeds
    resolveGum2(stream2);
    await p2;
    expect(track2.stop).not.toHaveBeenCalled();

    // Subsequent stopCapture stops active stream2
    await engine.stopCapture();
    expect(track2.stop).toHaveBeenCalledTimes(1);

    // Also verify stopCapture() while addModule() is awaiting stops stream3 cleanly
    const track3 = { stop: vi.fn(), onended: null as (() => void) | null };
    const stream3 = { getTracks: () => [track3], getAudioTracks: () => [track3] };
    harness.getUserMediaMock.mockResolvedValueOnce(stream3);
    let resolveAddModule!: () => void;
    harness.mockCtx.audioWorklet.addModule.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveAddModule = resolve;
        }),
    );

    const engine2 = new WebAudioEngine();
    await engine2.initOnUserGesture();
    const p3 = engine2.startCapture(vi.fn());
    await vi.waitFor(() => {
      expect(harness.mockCtx.audioWorklet.addModule).toHaveBeenCalledTimes(2);
    });
    await engine2.stopCapture();
    expect(track3.stop).toHaveBeenCalledTimes(1);

    resolveAddModule();
    await p3;
    expect(harness.createdWorklets).toHaveLength(1); // No orphaned worklet node created for aborted p3

    await engine.dispose();
    await engine2.dispose();
  });

  it('ignores malformed worklet messages lacking type=PCM_CHUNK or ArrayBuffer pcmBuffer', async () => {
    const engine = new WebAudioEngine();
    await engine.initOnUserGesture();

    const chunks: unknown[] = [];
    await engine.startCapture((chunk) => chunks.push(chunk));
    const worklet = harness.createdWorklets[0];

    worklet.port.onmessage?.({ data: null });
    worklet.port.onmessage?.({
      data: { type: 'OTHER_EVENT', pcmBuffer: new ArrayBuffer(3200), rmsEnergy: 0.1 },
    });
    worklet.port.onmessage?.({
      data: { type: 'PCM_CHUNK', pcmBuffer: [1, 2, 3], rmsEnergy: 0.1 },
    });
    expect(chunks).toHaveLength(0);

    const validPcm = new Int16Array(1600).fill(10);
    worklet.port.onmessage?.({
      data: { type: 'PCM_CHUNK', pcmBuffer: validPcm.buffer, rmsEnergy: 0.2 },
    });
    expect(chunks).toHaveLength(1);

    await engine.dispose();
  });
});
