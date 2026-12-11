import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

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
  /**
   * `group` (default) keeps the legacy `role="group"` + `aria-pressed` toggle buttons.
   * `radio` is for mutually exclusive choices: `radiogroup`/`radio`, roving tabindex, arrow keys.
   */
  semantics?: 'group' | 'radio';
}

interface ThumbRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The accent thumb is the selected-state indicator, and `--accent-solid-bg` is only ~2.3:1 on the
 * light track. A 1px inset edge in `--accent-strong` (≥ 3:1, WCAG 1.4.11) marks it without changing
 * geometry; text on the fill stays `--on-accent`.
 */
const ACCENT_EDGE = '[box-shadow:inset_0_0_0_1px_var(--accent-strong),var(--shadow-cta)]';

/**
 * Accessible pill segmented selector (`role="group"` + `aria-pressed`, or `semantics="radio"` for
 * a roving-tabindex radiogroup) with GPU-composited sliding active thumb
 * (`transform: translate3d`) and graceful fallback when layout metrics are 0.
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
  semantics = 'group',
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumbRect, setThumbRect] = useState<ThumbRect | null>(null);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const activeIndex = options.findIndex((option) => option.value === value);

  const updateScrollFade = useCallback(() => {
    const el = containerRef.current;
    if (!scrollable || !el) {
      setCanScrollRight(false);
      return;
    }
    const hasOverflow =
      el.scrollWidth > el.clientWidth + 2 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setCanScrollRight((prev) => (prev === hasOverflow ? prev : hasOverflow));
  }, [scrollable]);

  const measureThumb = useCallback(() => {
    updateScrollFade();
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
  }, [activeIndex, updateScrollFade]);

  useLayoutEffect(() => {
    measureThumb();
    const rafId =
      typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => measureThumb()) : 0;
    const observer =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => measureThumb())
        : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      observer?.disconnect();
    };
  }, [measureThumb, options.length, value]);

  const isRadio = semantics === 'radio';
  // Roving tabindex: the checked radio is the single tab stop (first enabled one if none checked).
  const firstEnabledIndex = options.findIndex((option) => !option.disabled);
  const tabStopIndex =
    activeIndex >= 0 && !options[activeIndex]?.disabled ? activeIndex : firstEnabledIndex;

  const handleRadioKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let direction: 1 | -1 | null = null;
    let target = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      direction = 1;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      direction = -1;
    } else if (event.key === 'Home') {
      target = firstEnabledIndex;
    } else if (event.key === 'End') {
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          target = i;
          break;
        }
      }
    } else {
      return;
    }
    event.preventDefault();
    if (direction !== null) {
      for (let step = 1; step <= options.length; step += 1) {
        const candidate =
          (((index + direction * step) % options.length) + options.length) % options.length;
        if (!options[candidate].disabled) {
          target = candidate;
          break;
        }
      }
    }
    if (target >= 0 && target !== index) {
      buttonRefs.current[target]?.focus();
      onChange(options[target].value);
    }
  };

  const isEqualGrid = fullWidth && !scrollable;
  const layoutClasses = isEqualGrid
    ? 'grid w-full grid-flow-col auto-cols-fr'
    : scrollable
      ? `inline-flex flex-nowrap max-w-full overflow-x-auto no-scrollbar ${canScrollRight ? 'scroll-fade-x' : ''} ${fullWidth ? 'w-full' : ''}`
      : `inline-flex flex-nowrap ${fullWidth ? 'w-full' : ''}`;
  const sizeClasses =
    size === 'sm'
      ? 'min-h-9 max-sm:min-h-11 px-2 sm:px-2.5 py-1 text-xs'
      : 'min-h-10 max-sm:min-h-11 px-2.5 sm:px-3 py-1.5 text-xs';

  const thumbClasses =
    variant === 'accent'
      ? `bg-[var(--accent-solid-bg)] ${ACCENT_EDGE}`
      : 'bg-[var(--bg-surface)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]';

  const hasThumb = thumbRect !== null;

  return (
    <div
      ref={containerRef}
      role={isRadio ? 'radiogroup' : 'group'}
      aria-label={ariaLabel}
      data-testid={testId}
      onScroll={scrollable ? updateScrollFade : undefined}
      className={`relative items-center gap-0.5 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-1 ${layoutClasses} ${className}`.trim()}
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
            ? `bg-[var(--accent-solid-bg)] text-[var(--on-accent)] ${ACCENT_EDGE}`
            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] [box-shadow:var(--shadow-pill-active)] ring-1 ring-[var(--border-subtle)]'
          : variant === 'accent'
            ? 'text-[var(--on-accent)]'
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
            {...(isRadio
              ? {
                  role: 'radio' as const,
                  'aria-checked': active,
                  tabIndex: idx === tabStopIndex ? 0 : -1,
                  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) =>
                    handleRadioKeyDown(event, idx),
                }
              : { 'aria-pressed': active })}
            onClick={() => onChange(option.value)}
            className={`lingo-press lingo-focusable relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium disabled:cursor-not-allowed disabled:opacity-45 ${isEqualGrid ? 'min-w-0 overflow-hidden text-ellipsis' : fullWidth ? 'min-w-0 flex-1' : 'shrink-0'} ${sizeClasses} ${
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
