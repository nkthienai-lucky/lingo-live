import { describe, it, expect } from 'vitest';
import { TurnWavRecorder, MAX_TURN_SECONDS } from '../../../src/core/audio/TurnWavRecorder';
import { pcm16ToBase64 } from '../../../src/core/audio/wavEncoder';
import { LingoAppError } from '../../../src/core/errors/AppError';

describe('TurnWavRecorder', () => {
  it('ignores chunks when isAiPlaying is true or isMicGateOpen is false (zero echo)', () => {
    const recorder = new TurnWavRecorder();
    recorder.startTurn('turn-1');

    const aiEchoChunk = new Int16Array([1000, 2000, 3000]);
    const gatedChunk = new Int16Array([4000, 5000, 6000]);

    const res1 = recorder.pushChunk(
      { pcm16kBase64: pcm16ToBase64(aiEchoChunk), pcm16k: aiEchoChunk, rmsEnergy: 0.5 },
      { isMicGateOpen: true, isAiPlaying: true },
    );
    expect(res1.activeSamplesAdded).toBe(0);
    expect(res1.capError).toBeUndefined();

    const res2 = recorder.pushChunk(
      { pcm16kBase64: pcm16ToBase64(gatedChunk), pcm16k: gatedChunk, rmsEnergy: 0.4 },
      { isMicGateOpen: false, isAiPlaying: false },
    );
    expect(res2.activeSamplesAdded).toBe(0);
    expect(res2.capError).toBeUndefined();

    const res3 = recorder.pushChunk(
      { pcm16kBase64: pcm16ToBase64(gatedChunk), pcm16k: gatedChunk, rmsEnergy: 0.4 },
      { isMicGateOpen: false, isAiPlaying: true },
    );
    expect(res3.activeSamplesAdded).toBe(0);

    // No active samples recorded => finishTurn returns null
    expect(recorder.finishTurn()).toBeNull();
  });

  it('captures active chunks using pcm16k directly or base64 fallback and produces valid WAV output', () => {
    const recorder = new TurnWavRecorder();
    recorder.startTurn('turn-active');

    const directSamples = new Int16Array([10, -20, 30, -40]);
    const r1 = recorder.pushChunk(
      { pcm16kBase64: 'IGNORED_WHEN_PCM16K_PRESENT', pcm16k: directSamples, rmsEnergy: 0.1 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(r1.activeSamplesAdded).toBe(4);

    // Mutate caller buffer to ensure recorder copied samples safely
    directSamples.fill(9999);

    // Push AI echo chunk in the middle (must be ignored)
    recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: new Int16Array([7777, 8888]), rmsEnergy: 0.8 },
      { isMicGateOpen: true, isAiPlaying: true },
    );

    // Push chunk without pcm16k to verify base64ToPcm16 fallback
    const fallbackSamples = new Int16Array([50, -60, 70, -80]);
    const r2 = recorder.pushChunk(
      { pcm16kBase64: pcm16ToBase64(fallbackSamples), rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(r2.activeSamplesAdded).toBe(4);

    const result = recorder.finishTurn();
    expect(result).not.toBeNull();
    expect(result!.turnId).toBe('turn-active');
    expect(result!.pcm).toEqual(new Int16Array([10, -20, 30, -40, 50, -60, 70, -80]));
    expect(result!.wavBytes.byteLength).toBe(44 + result!.pcm.length * 2);
    expect(result!.blob.type).toBe('audio/wav');
    expect(result!.blob.size).toBe(result!.wavBytes.byteLength);
    expect(result!.durationSec).toBeCloseTo(8 / 16000, 6);
    expect(result!.truncatedByCap).toBe(false);

    // Subsequent finishTurn without startTurn returns null
    expect(recorder.finishTurn()).toBeNull();
  });

  it('truncates at 180s (2,880,000 samples), emits LL-AUD-308, and stops growing RAM', () => {
    expect(MAX_TURN_SECONDS).toBe(180);
    expect(TurnWavRecorder.MAX_TURN_SECONDS).toBe(180);

    const maxSamples = 180 * 16000;
    const recorder = new TurnWavRecorder();
    recorder.startTurn('turn-long');

    // Fill 179.5 seconds first
    const chunk179_5s = new Int16Array(179.5 * 16000);
    chunk179_5s.fill(123);
    const res1 = recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: chunk179_5s, rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(res1.activeSamplesAdded).toBe(179.5 * 16000);
    expect(res1.capError).toBeUndefined();

    // Push 1 second (16000 samples) -> crosses 180s cap by 0.5s
    const chunk1s = new Int16Array(16000);
    chunk1s.fill(456);
    const res2 = recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: chunk1s, rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(res2.activeSamplesAdded).toBe(8000);
    expect(res2.capError).toBeInstanceOf(LingoAppError);
    expect(res2.capError?.code).toBe('LL-AUD-308');

    // Push another chunk after cap -> 0 samples added, RAM does not grow
    const res3 = recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: chunk1s, rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(res3.activeSamplesAdded).toBe(0);

    const completed = recorder.finishTurn();
    expect(completed).not.toBeNull();
    expect(completed!.pcm.length).toBe(maxSamples);
    expect(completed!.wavBytes.byteLength).toBe(44 + maxSamples * 2);
    expect(completed!.durationSec).toBe(180);
    expect(completed!.truncatedByCap).toBe(true);
    expect(completed!.pcm[maxSamples - 1]).toBe(456);
  });

  it('supports discardTurn() and ignores pushChunk() when no turn is active', () => {
    const recorder = new TurnWavRecorder();
    const resIdle = recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: new Int16Array([1, 2, 3]), rmsEnergy: 0.1 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(resIdle.activeSamplesAdded).toBe(0);

    recorder.startTurn('turn-discarded');
    recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: new Int16Array([1, 2, 3]), rmsEnergy: 0.1 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    recorder.discardTurn();
    expect(recorder.finishTurn()).toBeNull();
  });

  it('supports configurable maxTurnSeconds (181s for 4-3-2 Round 1 180s without false LL-AUD-308)', () => {
    const recorder = new TurnWavRecorder(181);
    recorder.startTurn('drill-r1');

    const chunk180s = new Int16Array(180 * 16000);
    chunk180s.fill(222);
    const res180 = recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: chunk180s, rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(res180.activeSamplesAdded).toBe(180 * 16000);
    expect(res180.capError).toBeUndefined();

    const completed = recorder.finishTurn();
    expect(completed).not.toBeNull();
    expect(completed!.durationSec).toBe(180);
    expect(completed!.truncatedByCap).toBe(false);

    // Pushing 2s more on a 181s-capped recorder still triggers LL-AUD-308 cleanly
    recorder.startTurn('drill-r1-over');
    recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: chunk180s, rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    const overChunk = new Int16Array(2 * 16000).fill(333);
    const overRes = recorder.pushChunk(
      { pcm16kBase64: '', pcm16k: overChunk, rmsEnergy: 0.2 },
      { isMicGateOpen: true, isAiPlaying: false },
    );
    expect(overRes.capError?.code).toBe('LL-AUD-308');
  });
});
