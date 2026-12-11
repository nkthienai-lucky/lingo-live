import { Check } from 'lucide-react';

export interface StageTrackItem {
  id: string;
  /** Short visible label (e.g. "A1"). */
  shortLabel: string;
  /** Screen-reader text naming the stage and its state (e.g. "Làm quen, đang ở đây"). */
  srLabel: string;
  state: 'done' | 'current' | 'upcoming';
}

export interface StageTrackProps {
  items: StageTrackItem[];
  ariaLabel: string;
  className?: string;
}

const DOT_BASE =
  'flex h-7 w-7 items-center justify-center rounded-full border-[length:var(--border-sticker)]';

const DOT_BY_STATE: Record<StageTrackItem['state'], string> = {
  done: `${DOT_BASE} border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--bg-surface)]`,
  current: `${DOT_BASE} border-[var(--sticker-border-color)] bg-[var(--highlight)]`,
  upcoming: `${DOT_BASE} border-dashed border-[var(--text-secondary)] bg-[var(--bg-recessed)]`,
};

/**
 * Stage journey track: done / current / upcoming. State is never colour-only: done stages carry
 * a check glyph, the current stage has an ink border, bold label and `aria-current="step"`, and
 * every stage has caller-supplied screen-reader text. Carries no own strings.
 */
export function StageTrack({ items, ariaLabel, className = '' }: StageTrackProps) {
  return (
    <ol aria-label={ariaLabel} className={`flex items-start gap-1 ${className}`.trim()}>
      {items.map((item) => (
        <li
          key={item.id}
          data-state={item.state}
          aria-current={item.state === 'current' ? 'step' : undefined}
          className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center"
        >
          <span aria-hidden="true" className={DOT_BY_STATE[item.state]}>
            {item.state === 'done' ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
          </span>
          <span
            className={
              item.state === 'current'
                ? 'text-xs font-extrabold text-[var(--text-primary)]'
                : 'text-xs text-[var(--text-secondary)]'
            }
          >
            {item.shortLabel}
          </span>
          <span className="sr-only">{item.srLabel}</span>
        </li>
      ))}
    </ol>
  );
}
