import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../../../../locales';
import { WAVEFORM_BAR_COUNT } from './wavPeaks';
import '../../../../locales/lazy/uxReview';

/** `m:ss` duration for the slider's `aria-valuetext` ("0:03 / 0:12"). */
export function formatSliderTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export interface WavWaveformProps {
  bars: ReadonlyArray<number>;
  currentTime: number;
  duration: number;
  label: string;
  onSeek: (ratio: number) => void;
}

/**
 * Seekable waveform slider (`UX-DBF-22`): reads out "0:03 / 0:12", seeks by click, pointer drag
 * (touch included) and arrow/Home/End keys.
 */
export function WavWaveform({ bars, currentTime, duration, label, onSeek }: WavWaveformProps) {
  const draggingRef = useRef(false);
  const total = Math.max(0.001, duration);
  const progress = Math.max(0, Math.min(1, currentTime / total));

  const seekFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && Number.isFinite(event.clientX)) {
      onSeek(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = Math.min(0.25, 2 / Math.max(1, total));
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? progress + step
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? progress - step
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 1
              : null;
    if (next !== null) {
      event.preventDefault();
      onSeek(Math.max(0, Math.min(1, next)));
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(currentTime)}
      aria-valuetext={t('uxReview.playback.seekValue', {
        current: formatSliderTime(currentTime),
        total: formatSliderTime(total),
      })}
      onPointerDown={(event) => {
        draggingRef.current = true;
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId);
        } catch {
          // Capture is a nicety; seeking still works without it.
        }
        seekFromPointer(event);
      }}
      onPointerMove={(event) => {
        if (draggingRef.current) {
          seekFromPointer(event);
        }
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onKeyDown={onKeyDown}
      className="lingo-focusable relative flex h-9 min-w-0 flex-1 cursor-pointer touch-none items-center rounded-md px-0.5"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 160 28"
        preserveAspectRatio="none"
        className="h-7 w-full"
      >
        {bars.map((amp, idx) => {
          const played = progress > 0 && (idx + 0.5) / WAVEFORM_BAR_COUNT <= progress;
          const h = Math.max(4, amp * 24);
          return (
            <rect
              key={idx}
              x={idx * 5 + 1}
              y={(28 - h) / 2}
              width={3}
              height={h}
              rx={1.5}
              fill={played ? 'var(--state-ai-speaking)' : 'var(--border-control)'}
              fillOpacity={played ? 1 : 0.72}
            />
          );
        })}
      </svg>
    </div>
  );
}
