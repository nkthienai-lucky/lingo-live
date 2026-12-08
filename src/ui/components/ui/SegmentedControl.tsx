import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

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

interface ThumbRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Accessible pill segmented selector (`role="group"` + `aria-pressed`) with GPU-composited
 * sliding active thumb (`transform: translate3d`) and graceful fallback when layout metrics are 0.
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumbRect, setThumbRect] = useState<ThumbRect | null>(null);

  const activeIndex = options.findIndex((option) => option.value === value);

  const measureThumb = useCallback(() => {
    const activeButton = activeIndex >= 0 ? buttonRefs.current[activeIndex] : null;
    if (!activeButton || activeButton.offsetWidth === 0 || activeButton.offsetHeight === 0) {
      setThumbRect(null);
      return;
    }
    const next: ThumbRect = {
      left: activeButton.offsetLeft,
      top: activeButton.offsetTop,
      width: activeButton.offsetWidth,
      height: activeButton.offsetHeight,
    };
    setThumbRect((prev) =>
      prev &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.width === next.width &&
      prev.height === next.height
        ? prev
        : next,
    );
  }, [activeIndex]);

  useLayoutEffect(() => {
    measureThumb();
    if (typeof ResizeObserver === 'undefined' || !containerRef.current) {
      return;
    }
    const observer = new ResizeObserver(() => measureThumb());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [measureThumb, options.length]);

  const trackClasses = scrollable
    ? 'max-w-full overflow-x-auto no-scrollbar scroll-fade-x flex-nowrap'
    : 'flex-wrap';
  const sizeClasses =
    size === 'sm' ? 'min-h-9 px-2.5 py-1 text-xs' : 'min-h-10 max-sm:min-h-11 px-3 py-1.5 text-xs';

  const thumbClasses =
    variant === 'accent'
      ? 'bg-[var(--accent-solid-bg)] [box-shadow:var(--shadow-cta)]'
      : 'bg-[var(--bg-surface)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]';

  const hasThumb = thumbRect !== null;

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={ariaLabel}
      data-testid={testId}
      className={`relative inline-flex items-center gap-0.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-1 ${fullWidth ? 'w-full' : ''} ${trackClasses} ${className}`.trim()}
    >
      {hasThumb && (
        <span
          aria-hidden="true"
          style={{
            width: `${thumbRect.width}px`,
            height: `${thumbRect.height}px`,
            transform: `translate3d(${thumbRect.left}px, ${thumbRect.top}px, 0)`,
          }}
          className={`pointer-events-none absolute left-0 top-0 z-0 rounded-lg transition-[transform,width,height] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none ${thumbClasses}`}
        />
      )}

      {options.map((option, idx) => {
        const active = option.value === value;
        const fallbackActiveClasses = !hasThumb
          ? variant === 'accent'
            ? 'bg-[var(--accent-solid-bg)] text-white [box-shadow:var(--shadow-cta)]'
            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
          : variant === 'accent'
            ? 'text-white'
            : 'text-[var(--text-primary)]';

        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            data-testid={option.testId}
            disabled={option.disabled}
            aria-label={option.ariaLabel}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`lingo-press lingo-focusable relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-45 ${fullWidth ? 'flex-1' : ''} ${sizeClasses} ${
              active
                ? fallbackActiveClasses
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
