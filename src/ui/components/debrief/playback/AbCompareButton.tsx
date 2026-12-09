import { ArrowLeftRight, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../../../locales';
import { useAppStore } from '../../../../state/appStore';
import { claimPlayback } from './playbackCoordinator';
import type { SourceTurn } from './resolveSourceTurn';
import { hasSystemVoice, speakSample } from './tts';
import { loadTurnBlob } from './turnAudio';
import '../../../../locales/lazy/uxReview';

type AbMode = 'a' | 'b' | 'ab';

export interface AbCompareButtonProps {
  sessionId: string;
  /** The learner turn the item came from; the component is not rendered when it is unknown. */
  source: SourceTurn;
  /** In-session copy of the clip, when still in memory. */
  storeBlob: Blob | null;
  sampleText: string;
  bcp47: string;
  languageName: string;
  stripRuby: boolean;
  testId: string;
  compact?: boolean;
}

/**
 * A/B compare for one mistake or upgrade (`UX-DBF-19/20`): A = the learner's own clip of the exact
 * turn, B = the system-voice model. Separate A and B buttons plus "A→B"; says so when the device has
 * no voice for the language instead of staying silent.
 */
export function AbCompareButton({
  sessionId,
  source,
  storeBlob,
  sampleText,
  bcp47,
  languageName,
  stripRuby,
  testId,
  compact = false,
}: AbCompareButtonProps) {
  const adapters = useAppStore((s) => s.adapters);
  const [mode, setMode] = useState<AbMode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const seqRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);

  const disposeAudio = () => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (urlRef.current && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(urlRef.current);
    }
    urlRef.current = null;
  };

  const halt = () => {
    seqRef.current += 1;
    disposeAudio();
    releaseRef.current?.();
    releaseRef.current = null;
    if (mountedRef.current) {
      setMode(null);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      halt();
    };
  }, []);

  const voiceKnownMissing = hasSystemVoice(bcp47) === false;
  const noVoiceMessage = t('uxReview.ab.noVoice', { language: languageName });

  const playB = (nextMode: AbMode) => {
    const status = speakSample({
      text: sampleText,
      bcp47,
      stripRuby,
      onEnd: () => {
        if (mountedRef.current) {
          setMode(null);
        }
      },
    });
    if (status === 'no_voice') {
      setNotice(noVoiceMessage);
      setMode(null);
    } else if (status === 'started') {
      setMode(nextMode);
    } else {
      setMode(null);
    }
  };

  const playA = async (thenB: boolean) => {
    halt();
    const seq = seqRef.current;
    setNotice(null);
    const blob = storeBlob ?? (await loadTurnBlob(adapters?.localDb, sessionId, source.turn.id));
    if (!mountedRef.current || seq !== seqRef.current) {
      return;
    }
    if (!blob || typeof URL.createObjectURL !== 'function' || typeof Audio !== 'function') {
      setNotice(t('uxReview.ab.clipMissing'));
      return;
    }
    const url = URL.createObjectURL(blob);
    urlRef.current = url;
    const audio = new Audio(url);
    audioRef.current = audio;
    releaseRef.current = claimPlayback(halt);
    setMode(thenB ? 'ab' : 'a');
    const finish = () => {
      if (audioRef.current !== audio || seq !== seqRef.current) {
        return;
      }
      disposeAudio();
      releaseRef.current?.();
      releaseRef.current = null;
      if (thenB) {
        playB('ab');
      } else {
        setMode(null);
      }
    };
    audio.onended = finish;
    audio.onerror = finish;
    try {
      await audio.play();
    } catch {
      finish();
    }
  };

  const btn =
    'lingo-press lingo-focusable inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border border-[var(--border-chip)] px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9';
  const active = 'bg-[var(--tint-ai-bg)] text-[var(--state-ai-speaking)]';
  const idle = 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]';

  return (
    <div data-testid={testId} className={`flex flex-col gap-1.5 ${compact ? '' : 'min-w-0'}`}>
      <p className="text-xs font-medium text-[var(--text-secondary)]">
        {t('uxReview.ab.route', { turn: source.userTurnNumber })}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`${testId}-a`}
          aria-pressed={mode === 'a'}
          onClick={() => (mode === 'a' ? halt() : void playA(false))}
          className={`${btn} ${mode === 'a' ? active : idle}`}
        >
          {t('uxReview.ab.playA')}
        </button>
        <button
          type="button"
          data-testid={`${testId}-b`}
          aria-pressed={mode === 'b'}
          disabled={voiceKnownMissing}
          onClick={() => {
            if (mode === 'b') {
              halt();
              return;
            }
            halt();
            setNotice(null);
            playB('b');
          }}
          className={`${btn} ${mode === 'b' ? active : idle}`}
        >
          {t('uxReview.ab.playB')}
        </button>
        <button
          type="button"
          data-testid={`${testId}-ab`}
          aria-pressed={mode === 'ab'}
          disabled={voiceKnownMissing}
          onClick={() => (mode === 'ab' ? halt() : void playA(true))}
          className={`${btn} ${mode === 'ab' ? active : idle}`}
        >
          <ArrowLeftRight
            className={`h-3.5 w-3.5 ${mode === 'ab' ? 'animate-pulse motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          {t(mode === 'ab' ? 'uxReview.ab.comparing' : 'uxReview.ab.playBoth')}
        </button>
        {mode !== null && (
          <button
            type="button"
            onClick={halt}
            aria-label={t('uxReview.ab.stop')}
            className={`${btn} ${idle}`}
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      {(notice || voiceKnownMissing) && (
        <p role="status" className="text-xs text-[var(--state-waiting)]">
          {notice ?? noVoiceMessage}
        </p>
      )}
    </div>
  );
}
