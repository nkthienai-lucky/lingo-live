import '../../../../locales/lazy/components';
import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { TurnRecord } from '../../../../core/storage/types';
import { t } from '../../../../locales';
import { formatClock } from '../../../utils/formatClock';
import { ACCENT_EDGE } from '../../ui/accentEdge';
import { claimPlayback } from './playbackCoordinator';
import { useTurnBlob } from './turnAudio';
import { WavWaveform } from './WavWaveform';
import { computeWaveformPeaks, FALLBACK_WAVEFORM_BARS } from './wavPeaks';
import '../../../../locales/lazy/uxReview';

export interface TurnPlayerProps {
  sessionId: string;
  turn: TurnRecord;
  turnNumber: number;
  storeBlob: Blob | null;
}

/**
 * Plays one learner clip with a waveform slider and 1.0x/0.85x speed. Starting it stops any other
 * player (`UX-DBF-22`); the clip is never re-uploaded or re-encoded (`ADR-003`).
 */
export function TurnPlayer({ sessionId, turn, turnNumber, storeBlob }: TurnPlayerProps) {
  const blob = useTurnBlob(sessionId, turn.id, turn.hasAudioClip, storeBlob);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [rate, setRate] = useState<1 | 0.85>(1);
  const [bars, setBars] = useState<number[]>(() => [...FALLBACK_WAVEFORM_BARS]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(turn.durationSec);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const releaseRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(turn.durationSec);
    if (!blob || typeof URL.createObjectURL !== 'function') {
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    };
  }, [blob, turn.durationSec]);

  useEffect(() => {
    let cancelled = false;
    if (!blob || typeof blob.arrayBuffer !== 'function') {
      setBars([...FALLBACK_WAVEFORM_BARS]);
      return;
    }
    blob
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) {
          setBars(computeWaveformPeaks(buf));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBars([...FALLBACK_WAVEFORM_BARS]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [blob]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate, audioUrl]);

  useEffect(
    () => () => {
      releaseRef.current?.();
      releaseRef.current = null;
    },
    [],
  );

  const total =
    Number.isFinite(duration) && duration > 0 ? duration : Math.max(1, turn.durationSec);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      const result = audio.play();
      if (result && typeof result.catch === 'function') {
        void result.catch(() => setIsPlaying(false));
      }
    } catch {
      setIsPlaying(false);
    }
  };

  const seek = (ratio: number) => {
    const next = Math.max(0, Math.min(1, ratio)) * total;
    setCurrentTime(next);
    if (audioRef.current) {
      audioRef.current.currentTime = next;
    }
  };

  if (!audioUrl) {
    return turn.hasAudioClip ? (
      <p className="text-xs text-[var(--text-secondary)]">
        {t('components.debriefScoreCard.wavMissing')}
      </p>
    ) : null;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-2">
        <div
          role="group"
          aria-label={t('uxReview.playback.speedGroup', { index: turnNumber })}
          className="inline-flex rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] p-0.5 text-xs"
        >
          {([1, 0.85] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={rate === value}
              onClick={() => setRate(value)}
              className={`lingo-press lingo-focusable min-h-9 max-sm:min-h-11 min-w-9 rounded-md px-2 py-0.5 font-semibold ${
                rate === value
                  ? `bg-accent-solid text-on-accent ${ACCENT_EDGE}`
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {value === 1 ? '1.0x' : '0.85x'}
            </button>
          ))}
        </div>
        <span className="tabular-nums text-xs text-[var(--text-secondary)]">
          {formatClock(turn.durationSec)}
        </span>
      </div>
      <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-surface)] px-2.5 py-2">
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          aria-label={t('components.debriefScoreCard.turnAudioLabel', { index: turnNumber })}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
            }
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onPlay={() => {
            setIsPlaying(true);
            releaseRef.current?.();
            releaseRef.current = claimPlayback(() => audioRef.current?.pause());
          }}
          onPause={() => {
            setIsPlaying(false);
            releaseRef.current?.();
            releaseRef.current = null;
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
            releaseRef.current?.();
            releaseRef.current = null;
          }}
          className="sr-only"
        />
        <button
          type="button"
          onClick={toggle}
          aria-label={t(isPlaying ? 'uxReview.playback.pause' : 'uxReview.playback.play', {
            index: turnNumber,
          })}
          className="lingo-press lingo-focusable flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-solid text-on-accent [box-shadow:var(--shadow-cta)] hover:bg-[var(--accent-solid-hover)]"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 translate-x-[0.5px]" aria-hidden="true" />
          )}
        </button>
        <WavWaveform
          bars={bars}
          currentTime={currentTime}
          duration={total}
          label={t('uxReview.playback.seek', { index: turnNumber })}
          onSeek={seek}
        />
        <span className="shrink-0 tabular-nums text-xs font-medium text-[var(--text-secondary)]">
          {formatClock(isPlaying || currentTime > 0 ? currentTime : total)}
        </span>
      </div>
    </div>
  );
}
