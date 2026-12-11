import { useId, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { BandSeriesPoint } from '../../../core/scoring/progressSeries';
import '../../../locales/lazy/progress';
import { t } from '../../../locales';
import { formatBand, formatDate } from '../../utils/format';

const W = 420;
const H = 118;
const PAD_L = 40;
const PAD_R = 12;
const TOP = 16;
const BASE = 92;

export interface BandTrendChartProps {
  points: ReadonlyArray<BandSeriesPoint>;
}

const dayLabel = (ms: number) => formatDate(ms, { day: '2-digit', month: '2-digit' });

/**
 * Band trend over the last sessions (`UX-DBF-32`). Only audio-graded sessions get a value; every
 * other session is a hollow point resting on the baseline with a legend, so an estimate is never
 * drawn as a score. The numbers live in the sibling table (`aria-describedby`).
 */
export function BandTrendChart({ points }: BandTrendChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const describedBy = useId();
  const audio = points.filter((p) => p.band !== null);

  const geometry = useMemo(() => {
    const bands = audio.map((p) => p.band as number);
    const lo = Math.floor((Math.min(...bands) - 0.5) * 2) / 2;
    const hi = Math.ceil((Math.max(...bands) + 0.5) * 2) / 2;
    const span = Math.max(1, hi - lo);
    const total = Math.max(1, points.length - 1);
    const plotW = W - PAD_L - PAD_R;
    const placed = points.map((p, idx) => ({
      p,
      x: points.length === 1 ? PAD_L + plotW / 2 : PAD_L + (idx / total) * plotW,
      y: p.band === null ? BASE + 12 : BASE - ((p.band - lo) / span) * (BASE - TOP),
    }));
    return { lo, hi, placed };
  }, [audio, points]);

  if (audio.length === 0) {
    return (
      <p
        data-testid="speaking-band-empty"
        className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
      >
        {t('uxProgress.chart.bandEmpty')}
      </p>
    );
  }

  const line = geometry.placed
    .filter((g) => g.p.band !== null)
    .map((g, i) => `${i === 0 ? 'M' : 'L'} ${g.x.toFixed(1)} ${g.y.toFixed(1)}`)
    .join(' ');
  const activePoint = active !== null ? (geometry.placed[active] ?? null) : null;
  const labelOf = (p: BandSeriesPoint) =>
    p.band !== null
      ? t('uxProgress.chart.bandPoint', { date: dayLabel(p.createdAt), band: formatBand(p.band) })
      : t('uxProgress.chart.bandHollow', { date: dayLabel(p.createdAt) });
  const onKey = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape') {
      setActive(null);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <p
        role="status"
        data-testid="speaking-band-tooltip"
        className="min-h-5 text-xs tabular-nums font-medium text-[var(--text-primary)]"
      >
        {activePoint ? labelOf(activePoint.p) : ''}
      </p>
      <svg
        role="group"
        data-testid="speaking-band-trend-svg"
        aria-label={t('uxProgress.chart.bandAria')}
        aria-describedby={describedBy}
        viewBox={`0 0 ${W} ${H}`}
        onKeyDown={onKey}
        className="h-32 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
      >
        <title>{t('uxProgress.chart.bandTitle')}</title>
        {[0, 0.5, 1].map((r) => (
          <line
            key={r}
            x1={PAD_L}
            x2={W - PAD_R}
            y1={BASE - r * (BASE - TOP)}
            y2={BASE - r * (BASE - TOP)}
            stroke="var(--border-subtle)"
            strokeOpacity={0.6}
            strokeDasharray={r === 0 ? undefined : '2 3'}
          />
        ))}
        <text x={4} y={TOP + 3} fontSize="10" fill="var(--text-secondary)">
          {formatBand(geometry.hi)}
        </text>
        <text x={4} y={BASE + 3} fontSize="10" fill="var(--text-secondary)">
          {formatBand(geometry.lo)}
        </text>
        {audio.length >= 2 && (
          <path
            d={line}
            fill="none"
            stroke="var(--state-ai-speaking)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {geometry.placed.map((g, idx) => {
          const isActive = active === idx;
          return (
            <circle
              key={g.p.sessionId}
              cx={g.x}
              cy={g.y}
              r={isActive ? 5 : 4}
              tabIndex={0}
              role="img"
              aria-label={labelOf(g.p)}
              fill={g.p.band === null ? 'var(--bg-elevated)' : 'var(--state-ai-speaking)'}
              stroke={g.p.band === null ? 'var(--text-secondary)' : 'var(--bg-surface)'}
              strokeWidth={g.p.band === null ? 1.5 : 1}
              strokeDasharray={g.p.band === null ? '2 1.5' : undefined}
              data-audio={g.p.band === null ? 'false' : 'true'}
              onMouseEnter={() => setActive(idx)}
              onMouseLeave={() => setActive((c) => (c === idx ? null : c))}
              onFocus={() => setActive(idx)}
              onBlur={() => setActive((c) => (c === idx ? null : c))}
              onClick={() => setActive(idx)}
              className="cursor-pointer outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring-focus)]"
            />
          );
        })}
      </svg>
      <p
        id={describedBy}
        className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-[var(--text-secondary)]"
      >
        <span>{t('uxProgress.chart.bandLegendAudio')}</span>
        {audio.length < points.length && <span>{t('uxProgress.chart.bandLegendHollow')}</span>}
      </p>
    </div>
  );
}
