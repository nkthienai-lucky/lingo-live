import { useId } from 'react';

export interface XpBarProps {
  value: number;
  max: number;
  /** Visible text label, also the progressbar's name and `aria-valuetext` (e.g. "120 / 300 XP"). */
  label: string;
  /** XP beyond `max`; shown via `overflowLabel` instead of drawing a fill above 100%. */
  overflow?: number;
  overflowLabel?: string;
  className?: string;
}

/**
 * Linear XP progress (`role="progressbar"`). Fill uses `--accent-strong` (non-text ≥ 3:1) on a
 * recessed track with a sticker ink border. The fill is clamped to 0–100%; surplus XP is
 * shown as text ("Đầy · +N XP dư", supplied by the caller) that also describes the progressbar
 * (`aria-describedby`). Width animates on `--dur-slow`,
 * which is zeroed under reduced motion. Carries no own strings.
 */
export function XpBar({ value, max, label, overflow, overflowLabel, className = '' }: XpBarProps) {
  const labelId = useId();
  const overflowId = useId();
  const safeMax = Number.isFinite(max) && max > 0 ? max : 0;
  const now = safeMax > 0 ? Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), safeMax) : 0;
  const pct = safeMax > 0 ? Math.round((now / safeMax) * 1000) / 10 : 0;
  const showOverflow = overflowLabel !== undefined && overflowLabel !== '' && (overflow ?? 0) > 0;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-describedby={showOverflow ? overflowId : undefined}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={now}
        aria-valuetext={label}
        className="h-3 w-full overflow-hidden rounded-full border-[length:var(--border-sticker)] border-[var(--sticker-border-color)] bg-[var(--bg-recessed)]"
      >
        <div
          data-fill=""
          aria-hidden="true"
          className="h-full rounded-full bg-[var(--accent-strong)] transition-[width] duration-[var(--dur-slow)] ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span id={labelId} className="font-semibold text-[var(--text-primary)] tabular-nums">
          {label}
        </span>
        {showOverflow ? (
          <span id={overflowId} className="text-[var(--text-secondary)] tabular-nums">
            {overflowLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}
