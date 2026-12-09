import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  EvaluationResult,
  SessionRecord,
  TurnAudioBlob,
  TurnRecord,
} from '../../src/core/storage/types';
import { resetAppStoreForTesting } from '../../src/state/appStore';
import { resetSessionStoreForTesting, useSessionStore } from '../../src/state/sessionStore';
import { DebriefCoachingSection } from '../../src/ui/components/debrief/DebriefCoachingSection';
import { DebriefPlaybackAccordion } from '../../src/ui/components/debrief/playback/DebriefPlaybackAccordion';
import {
  FUZZY_MATCH_THRESHOLD,
  resolveSourceTurn,
  textSimilarity,
} from '../../src/ui/components/debrief/playback/resolveSourceTurn';
import { stopAllPlayback } from '../../src/ui/components/debrief/playback/playbackCoordinator';

const TEXTS = [
  'Where did you go yesterday?',
  'Yesterday I go to the market with my sister.',
  'What did you buy there?',
  'I buy some fresh mangoes and a bag of rice.',
  'Did you enjoy it?',
  'Yes it was a really lovely afternoon for everyone.',
];

function turns(): TurnRecord[] {
  return TEXTS.map((text, i) => ({
    id: `t${i + 1}`,
    speaker: i % 2 === 0 ? 'ai' : 'user',
    text,
    durationSec: 4,
    hasAudioClip: i % 2 === 1,
    timestampMs: 1000 * (i + 1),
  }));
}

function blobRecord(turnId: string): TurnAudioBlob {
  return {
    id: `s1:${turnId}`,
    sessionId: 's1',
    turnId,
    mimeType: 'audio/wav',
    sampleRate: 16000,
    sizeBytes: 4,
    durationSec: 4,
    blob: new Blob([turnId], { type: 'audio/wav' }),
    createdAt: 1,
  };
}

function evaluation(over: Partial<EvaluationResult> = {}): EvaluationResult {
  return {
    overallBand: 'B1',
    cefrEquivalent: 'B1',
    dimensions: [{ key: 'fluency', labelVi: 'Trôi chảy', score: 6, maxScore: 10 }],
    audioPronunciationNotesVi: 'Ổn.',
    upgradeLadder: [],
    extractedMistakes: [
      {
        category: 'grammar_tense',
        patternSummary: 'Quá khứ đơn',
        userUtterance: 'Yesterday I go to the market',
        correctedUtterance: 'Yesterday I went to the market',
        explanationVi: 'Dùng went.',
      },
    ],
    resolvedMistakeIds: [],
    ...over,
  };
}

function session(over: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 's1',
    createdAt: 1,
    updatedAt: 1,
    language: 'en',
    track: 'everyday',
    mode: 'roleplay',
    targetBand: 'B1',
    modelUsed: 'm',
    scenarioId: 'sc',
    topicTitle: 'Market',
    activeSpeakingSec: 30,
    totalWordCount: 40,
    speedMetric: 90,
    speedUnit: 'wpm',
    fillerCount: 0,
    injectedMistakeIds: [],
    turns: turns(),
    evaluation: evaluation(),
    evaluationMode: 'multimodal_audio',
    ...over,
  };
}

/** jsdom has no PointerEvent: a MouseEvent with a pointer type carries `clientX` to React. */
function pointer(el: Element, type: string, clientX: number) {
  fireEvent(el, new MouseEvent(type, { bubbles: true, clientX }));
}

const played: string[] = [];
let audioEls: HTMLAudioElement[] = [];
let spoken: Array<{ text: string; rate: number }> = [];
let voices: Array<{ lang: string }> = [{ lang: 'en-US' }];
const instances: Array<{ onended: (() => void) | null }> = [];

function installMedia() {
  const urlOf = new Map<Blob, string>();
  let n = 0;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    if (!urlOf.has(blob)) {
      n += 1;
      urlOf.set(blob, `blob:clip-${n}`);
    }
    return urlOf.get(blob)!;
  });
  URL.revokeObjectURL = vi.fn();
  class FakeAudio {
    src: string;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(src: string) {
      this.src = src;
      instances.push(this);
    }
    play() {
      played.push(this.src);
      return Promise.resolve();
    }
    pause() {}
  }
  vi.stubGlobal('Audio', FakeAudio);

  const playing = new WeakSet<HTMLMediaElement>();
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
    configurable: true,
    get(this: HTMLMediaElement) {
      return !playing.has(this);
    },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    playing.add(this);
    audioEls.push(this);
    fireEvent.play(this);
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    playing.delete(this);
    fireEvent.pause(this);
  });

  const synth = {
    getVoices: () => voices,
    cancel: vi.fn(),
    speak: vi.fn((u: { text: string; rate: number; onend?: () => void }) => {
      spoken.push({ text: u.text, rate: u.rate });
    }),
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      text: string;
      lang = '';
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
    globalThis.SpeechSynthesisUtterance;
  return urlOf;
}

function seedBlobs(urlOf: Map<Blob, string>) {
  const records: Record<string, TurnAudioBlob> = {};
  for (const id of ['t2', 't4', 't6']) {
    const record = blobRecord(id);
    (record.blob as unknown as { __id: string }).__id = id;
    records[id] = record;
  }
  useSessionStore.setState({ turnAudioBlobsById: records });
  void urlOf;
}

function renderMistakes(s: SessionRecord) {
  return render(
    <DebriefCoachingSection
      session={s}
      mistakes={[]}
      isRubyAst={false}
      part="mistakes"
      onLaunchRetryDrill={vi.fn()}
    />,
  );
}

describe('resolveSourceTurn (UX-DBF-19)', () => {
  const all = turns();
  const hasClip = (t: TurnRecord) => t.hasAudioClip;

  it('trusts a sane turnIndex over text similarity', () => {
    const hit = resolveSourceTurn({
      turns: all,
      turnIndex: 4,
      utterance: 'I buy some fresh mangoes',
      hasClip,
    });
    expect(hit?.turn.id).toBe('t4');
    expect(hit?.userTurnNumber).toBe(2);
    expect(hit?.how).toBe('turnIndex');
    expect(hit?.promptTurn?.id).toBe('t3');
  });

  it('falls back to a confident fuzzy match when turnIndex is missing', () => {
    const hit = resolveSourceTurn({
      turns: all,
      utterance: 'Yesterday I go to the market',
      hasClip,
    });
    expect(hit?.turn.id).toBe('t2');
    expect(hit?.how).toBe('fuzzy');
  });

  it('never falls back to the last turn: weak match, ambiguity and missing clip all return null', () => {
    expect(
      resolveSourceTurn({ turns: all, utterance: 'completely unrelated words', hasClip }),
    ).toBeNull();
    const twins = all.map((t) => (t.id === 't6' ? { ...t, text: TEXTS[1]! } : t));
    expect(resolveSourceTurn({ turns: twins, utterance: TEXTS[1]!, hasClip })).toBeNull();
    expect(
      resolveSourceTurn({ turns: all, turnIndex: 2, utterance: TEXTS[1]!, hasClip: () => false }),
    ).toBeNull();
  });

  it('ignores a turnIndex that points at an AI turn or a different sentence', () => {
    expect(
      resolveSourceTurn({
        turns: all,
        turnIndex: 3,
        utterance: 'I buy some fresh mangoes',
        hasClip,
      })?.turn.id,
    ).toBe('t4');
    expect(
      resolveSourceTurn({ turns: all, turnIndex: 6, utterance: 'zzz qqq xxx', hasClip }),
    ).toBeNull();
  });

  it('compares ruby, punctuation and CJK without spaces', () => {
    expect(textSimilarity('{会議|かいぎ}に行きました。', '会議に行きました')).toBe(1);
    expect(FUZZY_MATCH_THRESHOLD).toBeGreaterThan(0.5);
  });
});

describe('A/B compare in the Debrief coaching section', () => {
  let urlOf: Map<Blob, string>;
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    played.length = 0;
    audioEls = [];
    spoken = [];
    voices = [{ lang: 'en-US' }];
    instances.length = 0;
    urlOf = installMedia();
    seedBlobs(urlOf);
  });
  afterEach(() => {
    stopAllPlayback();
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('plays the clip of the turn named by turnIndex and labels the route', async () => {
    const s = session({
      evaluation: evaluation({
        extractedMistakes: [
          {
            ...evaluation().extractedMistakes[0]!,
            turnIndex: 4,
            userUtterance: 'I buy some fresh mangoes',
          },
        ],
      }),
    });
    renderMistakes(s);
    const ab = screen.getByTestId('ab-mistake-0');
    expect(within(ab).getByText('A: Lượt #2 của bạn → B: Mẫu')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByTestId('ab-mistake-0-a'));
    });
    const clipUrl = urlOf.get(useSessionStore.getState().turnAudioBlobsById.t4!.blob);
    expect(played).toEqual([clipUrl]);
  });

  it('matches by text when turnIndex is absent and plays the earlier turn, not the last one', async () => {
    renderMistakes(session());
    await act(async () => {
      fireEvent.click(screen.getByTestId('ab-mistake-0-a'));
    });
    const t2 = urlOf.get(useSessionStore.getState().turnAudioBlobsById.t2!.blob);
    expect(played).toEqual([t2]);
    expect(screen.getByText('A: Lượt #1 của bạn → B: Mẫu')).toBeInTheDocument();
  });

  it('hides A/B when the turn cannot be identified (no guess of the last turn)', () => {
    renderMistakes(
      session({
        evaluation: evaluation({
          extractedMistakes: [
            {
              ...evaluation().extractedMistakes[0]!,
              userUtterance: 'something the learner never said',
            },
          ],
        }),
      }),
    );
    expect(screen.queryByTestId('ab-mistake-0')).not.toBeInTheDocument();
    expect(played).toEqual([]);
  });

  it('has separate A and B buttons and "A→B" plays the clip, then the model sentence', async () => {
    renderMistakes(session());
    await act(async () => {
      fireEvent.click(screen.getByTestId('ab-mistake-0-b'));
    });
    expect(spoken).toHaveLength(1);
    expect(played).toEqual([]);

    spoken = [];
    await act(async () => {
      fireEvent.click(screen.getByTestId('ab-mistake-0-ab'));
    });
    expect(played).toHaveLength(1);
    expect(spoken).toEqual([]);
    await act(async () => {
      instances[instances.length - 1]!.onended?.();
    });
    expect(spoken).toEqual([{ text: 'Yesterday I went to the market', rate: 1 }]);
  });

  it('says so when the device has no voice for the language (instead of staying silent)', async () => {
    voices = [{ lang: 'vi-VN' }];
    renderMistakes(session());
    expect(screen.getByRole('status')).toHaveTextContent(/Thiết bị chưa có giọng đọc cho/);
    expect(screen.getByTestId('ab-mistake-0-b')).toBeDisabled();
    expect(screen.getByTestId('ab-mistake-0-ab')).toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByTestId('ab-mistake-0-a'));
    });
    expect(played).toHaveLength(1);
    expect(spoken).toEqual([]);
  });
});

describe('Single active player and seek slider (UX-DBF-22)', () => {
  let urlOf: Map<Blob, string>;
  beforeEach(() => {
    resetAppStoreForTesting();
    resetSessionStoreForTesting();
    played.length = 0;
    audioEls = [];
    spoken = [];
    voices = [{ lang: 'en-US' }];
    urlOf = installMedia();
    seedBlobs(urlOf);
  });
  afterEach(() => {
    stopAllPlayback();
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function renderPlayback() {
    const s = session();
    useSessionStore.setState({ turns: s.turns });
    return render(
      <DebriefPlaybackAccordion
        session={s}
        userTurns={s.turns.filter((t) => t.speaker === 'user')}
        turnAudioBlobsById={useSessionStore.getState().turnAudioBlobsById}
        isRubyAst={false}
      />,
    );
  }

  it('pauses the other player when a new one starts', async () => {
    renderPlayback();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Phát lượt nói #1' }));
    });
    expect(screen.getByRole('button', { name: 'Tạm dừng lượt nói #1' })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Phát lượt nói #2' }));
    });
    expect(screen.getByRole('button', { name: 'Phát lượt nói #1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạm dừng lượt nói #2' })).toBeInTheDocument();
  });

  it('stops a playing recording when system TTS (model sentence) starts', async () => {
    renderPlayback();
    renderMistakes(session());
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Phát lượt nói #1' }));
    });
    expect(screen.getByRole('button', { name: 'Tạm dừng lượt nói #1' })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Nghe mẫu' }));
    });
    expect(spoken).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Phát lượt nói #1' })).toBeInTheDocument();
  });

  it('reads the position as "0:03 / 0:12" and seeks on pointer down and drag', async () => {
    renderPlayback();
    const audio = screen.getByLabelText('Nghe lại lượt nói #1') as HTMLAudioElement;
    Object.defineProperty(audio, 'duration', { configurable: true, value: 12 });
    fireEvent.loadedMetadata(audio);
    audio.currentTime = 3;
    fireEvent.timeUpdate(audio);

    const slider = screen.getByRole('slider', { name: 'Thanh tua sóng âm lượt nói #1' });
    expect(slider).toHaveAttribute('aria-valuetext', '0:03 / 0:12');
    expect(slider).toHaveAttribute('aria-valuemax', '12');

    slider.getBoundingClientRect = () => ({
      left: 0,
      width: 120,
      right: 120,
      top: 0,
      bottom: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    pointer(slider, 'pointerdown', 60);
    expect(audio.currentTime).toBeCloseTo(6, 1);
    pointer(slider, 'pointermove', 90);
    expect(audio.currentTime).toBeCloseTo(9, 1);
    pointer(slider, 'pointerup', 90);
    pointer(slider, 'pointermove', 10);
    expect(audio.currentTime).toBeCloseTo(9, 1);
    expect(slider).toHaveAttribute('aria-valuetext', '0:09 / 0:12');
  });

  it('shows "AI asked -> you answered", chips on the matching turn and the feedback filter', () => {
    const { container } = renderPlayback();
    const first = within(screen.getByTestId('playback-turn-1'));
    expect(first.getByText('Where did you go yesterday?')).toBeInTheDocument();
    expect(first.getByText('AI hỏi:')).toBeInTheDocument();
    expect(first.getByText('Lỗi: Ngữ pháp / Thì')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('playback-turn-2')).queryAllByTestId('playback-feedback-chip'),
    ).toHaveLength(0);
    expect(
      container.querySelector('[data-testid="debrief-playback-accordion"]'),
    ).not.toHaveAttribute('open');

    fireEvent.click(screen.getByTestId('playback-feedback-filter'));
    expect(screen.queryByTestId('playback-turn-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('playback-turn-1')).toBeInTheDocument();
  });
});
