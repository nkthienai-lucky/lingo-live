import type { ReactNode } from 'react';

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: ReactNode;
  ariaLabel?: string;
  testId?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string | number> {
  ariaLabel: string;
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  variant?: 'surface' | 'accent';
  size?: 'sm' | 'md';
  scrollable?: boolean;
  fullWidth?: boolean;
  testId?: string;
  className?: string;
}

/**
 * Accessible pill segmented selector (`role="group"` + `aria-pressed`) with spring press
 * feedback and elevated active surface.
 */
export function SegmentedControl<T extends string | number>({
  ariaLabel,
  options,
  value,
  onChange,
  variant = 'surface',
  size = 'md',
  scrollable = false,
  fullWidth = false,
  testId,
  className = '',
}: SegmentedControlProps<T>) {
  const trackClasses = scrollable
    ? 'max-w-full overflow-x-auto no-scrollbar scroll-fade-x flex-nowrap'
    : 'flex-wrap';
  const sizeClasses =
    size === 'sm' ? 'min-h-9 px-2.5 py-1 text-xs' : 'min-h-10 max-sm:min-h-11 px-3 py-1.5 text-xs';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-testid={testId}
      className={`inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-1 ${fullWidth ? 'w-full' : ''} ${trackClasses} ${className}`.trim()}
    >
      {options.map((option) => {
        const active = option.value === value;
        const activeClasses =
          variant === 'accent'
            ? 'bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)]'
            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]';
        return (
          <button
            key={String(option.value)}
            type="button"
            data-testid={option.testId}
            disabled={option.disabled}
            aria-label={option.ariaLabel}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`lingo-press lingo-focusable inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-45 ${fullWidth ? 'flex-1' : ''} ${sizeClasses} ${
              active
                ? activeClasses
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/45 hover:text-[var(--text-primary)]'
            }`.trim()}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default SegmentedControl;
