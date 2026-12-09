import { Check, ChevronDown, X } from 'lucide-react';
import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';
import { t } from '../../../locales';

export interface SelectFieldProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'className'
> {
  icon?: ReactNode;
  wrapperClassName?: string;
  selectClassName?: string;
  chevronClassName?: string;
  /** Optional 1-line description shown beneath option labels inside the themed popover listbox. */
  optionDescriptions?: Record<string, string>;
}

interface ParsedOption {
  kind: 'option';
  value: string;
  label: string;
  disabled: boolean;
}

interface ParsedGroupHeader {
  kind: 'group';
  label: string;
}

type ParsedEntry = ParsedOption | ParsedGroupHeader;

function extractNodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function parseSelectChildren(children: ReactNode, out: ParsedEntry[] = []): ParsedEntry[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) {
      return;
    }
    if (child.type === Fragment) {
      parseSelectChildren((child.props as { children?: ReactNode }).children, out);
      return;
    }
    if (child.type === 'option') {
      const props = child.props as {
        value?: string | number | readonly string[];
        disabled?: boolean;
        children?: ReactNode;
      };
      const label = extractNodeText(props.children).trim();
      const rawValue = props.value !== undefined ? String(props.value) : label;
      out.push({
        kind: 'option',
        value: rawValue,
        label: label || rawValue,
        disabled: Boolean(props.disabled),
      });
      return;
    }
    if (child.type === 'optgroup') {
      const props = child.props as { label?: string; disabled?: boolean; children?: ReactNode };
      if (props.label) {
        out.push({ kind: 'group', label: props.label });
      }
      const groupStart = out.length;
      parseSelectChildren(props.children, out);
      if (props.disabled) {
        for (let i = groupStart; i < out.length; i += 1) {
          const entry = out[i];
          if (entry.kind === 'option') {
            entry.disabled = true;
          }
        }
      }
    }
  });
  return out;
}

function setNativeSelectValue(selectEl: HTMLSelectElement, nextValue: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  if (descriptor?.set) {
    descriptor.set.call(selectEl, nextValue);
  } else {
    selectEl.value = nextValue;
  }
  selectEl.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Themed Dark/Light ARIA PopoverSelect backed by a real semantic `<select>` overlay.
 * - Eliminates OS `<select>` popup clashes & native double-arrow glitches on webviews.
 * - Preserves Playwright `selectOption()`, Vitest `fireEvent.change()`, labels, and `data-testid`.
 */
export function SelectField({
  icon,
  wrapperClassName = '',
  selectClassName = '',
  chevronClassName = '',
  optionDescriptions,
  children,
  value,
  defaultValue,
  disabled,
  onMouseDown,
  onKeyDown,
  onBlur,
  onFocus,
  ...selectProps
}: SelectFieldProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const listboxId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const typeaheadRef = useRef({ text: '', at: 0 });
  const [focusVisible, setFocusVisible] = useState(false);
  const lastInputWasKeyboardRef = useRef(false);

  const entries = useMemo(() => parseSelectChildren(children), [children]);
  const options = useMemo(
    () => entries.filter((entry): entry is ParsedOption => entry.kind === 'option'),
    [entries],
  );

  const resolvedValue =
    value !== undefined
      ? String(value)
      : defaultValue !== undefined
        ? String(defaultValue)
        : (options.find((opt) => !opt.disabled)?.value ?? options[0]?.value ?? '');

  const selectedOption =
    options.find((opt) => opt.value === resolvedValue) ??
    options.find((opt) => !opt.disabled) ??
    options[0];
  const displayLabel = selectedOption?.label ?? resolvedValue;

  const optionId = (optionIndex: number) => `${listboxId}-opt-${optionIndex}`;

  const openPopover = () => {
    if (disabled || options.length === 0) {
      return;
    }
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (rect && typeof window !== 'undefined') {
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 240 && rect.top > spaceBelow);
      setAlignRight(rect.left + Math.max(rect.width, 220) > window.innerWidth - 12);
    } else {
      setOpenUpward(false);
      setAlignRight(false);
    }
    const activeIdx = options.findIndex((opt) => opt.value === resolvedValue && !opt.disabled);
    const firstEnabled = options.findIndex((opt) => !opt.disabled);
    setHighlightedIndex(activeIdx >= 0 ? activeIdx : firstEnabled);
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Esc dismisses only the popover; an enclosing ModalShell / Stage must not also react.
        event.stopPropagation();
        event.preventDefault();
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    window.addEventListener('keydown', handleGlobalKey, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      window.removeEventListener('keydown', handleGlobalKey, true);
    };
  }, [isOpen]);

  const moveHighlight = (delta: 1 | -1) => {
    if (options.length === 0) {
      return;
    }
    let idx = highlightedIndex;
    for (let step = 0; step < options.length; step += 1) {
      idx = (idx + delta + options.length) % options.length;
      if (!options[idx].disabled) {
        setHighlightedIndex(idx);
        return;
      }
    }
  };

  const commitValue = (nextValue: string) => {
    const selectEl = selectRef.current;
    if (selectEl) {
      if (selectEl.value !== nextValue) {
        setNativeSelectValue(selectEl, nextValue);
      }
      selectEl.focus();
    }
    setIsOpen(false);
  };

  const handleSelectFocus = (event: ReactFocusEvent<HTMLSelectElement>) => {
    onFocus?.(event);
    let visible = lastInputWasKeyboardRef.current;
    try {
      visible = event.currentTarget.matches(':focus-visible') || visible;
    } catch {
      // Older WebViews without `:focus-visible`: fall back to the keyboard heuristic.
    }
    setFocusVisible(visible);
  };

  const handleSelectMouseDown = (event: ReactMouseEvent<HTMLSelectElement>) => {
    lastInputWasKeyboardRef.current = false;
    onMouseDown?.(event);
    if (event.defaultPrevented || disabled || event.button !== 0) {
      return;
    }
    event.preventDefault();
    selectRef.current?.focus();
    if (isOpen) {
      setIsOpen(false);
    } else {
      openPopover();
    }
  };

  const handleSelectKeyDown = (event: ReactKeyboardEvent<HTMLSelectElement>) => {
    lastInputWasKeyboardRef.current = true;
    onKeyDown?.(event);
    if (event.defaultPrevented || disabled) {
      return;
    }
    if (!isOpen) {
      if (
        event.key === 'Enter' ||
        event.key === ' ' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp'
      ) {
        event.preventDefault();
        openPopover();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveHighlight(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveHighlight(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) setHighlightedIndex(first);
    } else if (event.key === 'End') {
      event.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) {
          setHighlightedIndex(i);
          break;
        }
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const chosen = options[highlightedIndex];
      if (chosen && !chosen.disabled) {
        commitValue(chosen.value);
      } else {
        setIsOpen(false);
      }
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Typeahead: stop the real <select> from changing its own value behind the popover, buffer
      // keystrokes for ~500ms and move the highlight to the first enabled label that starts with them.
      event.preventDefault();
      const now = Date.now();
      const buffer = typeaheadRef.current;
      buffer.text = now - buffer.at > 500 ? event.key : buffer.text + event.key;
      buffer.at = now;
      const needle = buffer.text.toLowerCase();
      const start = needle.length === 1 ? highlightedIndex + 1 : Math.max(highlightedIndex, 0);
      for (let step = 0; step < options.length; step += 1) {
        const idx = (start + step + options.length) % options.length;
        if (!options[idx].disabled && options[idx].label.toLowerCase().startsWith(needle)) {
          setHighlightedIndex(idx);
          break;
        }
      }
    }
  };

  const paddingClass = icon ? 'pl-9 pr-8 sm:pr-9' : 'pl-2.5 pr-8 sm:pl-3 sm:pr-9';
  let optionCursor = -1;

  return (
    <div
      ref={wrapperRef}
      data-focus-visible={focusVisible ? 'true' : undefined}
      className={`group relative flex w-full min-w-0 items-center ${isOpen ? 'z-50' : ''} ${wrapperClassName}`.trim()}
    >
      {/* Visual themed control face (no native OS triangle) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none flex h-11 w-full min-w-0 items-center rounded-xl border bg-[var(--surface-control)] py-2 text-sm font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] transition-colors duration-150 ${
          isOpen
            ? 'border-[var(--accent-text)] bg-[var(--surface-control-hover)] ring-2 ring-[var(--ring-soft)]'
            : 'border-[var(--border-control)] group-hover:border-[var(--border-control-hover)] group-hover:bg-[var(--surface-control-hover)]'
        } group-data-[focus-visible=true]:border-[var(--accent-text)] group-data-[focus-visible=true]:ring-2 group-data-[focus-visible=true]:ring-[var(--ring-focus,var(--ring-soft))] ${disabled ? 'opacity-55' : ''} ${paddingClass} ${selectClassName}`.trim()}
      >
        {icon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] transition-colors group-hover:text-[var(--text-primary)]">
            {icon}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">{displayLabel}</span>
        <ChevronDown
          className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)] transition-transform duration-150 group-hover:text-[var(--text-primary)] ${
            isOpen ? 'rotate-180 text-[var(--accent-text)]' : ''
          } ${chevronClassName}`.trim()}
        />
      </div>

      {/* Real semantic <select> preserved at opacity 0.01 for Playwright, Screen Readers, and Vitest */}
      <select
        ref={selectRef}
        {...selectProps}
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={
          isOpen && highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined
        }
        onMouseDown={handleSelectMouseDown}
        onKeyDown={handleSelectKeyDown}
        onFocus={handleSelectFocus}
        onBlur={(event) => {
          onBlur?.(event);
          setFocusVisible(false);
          const nextTarget = event.relatedTarget as Node | null;
          if (!nextTarget || !wrapperRef.current?.contains(nextTarget)) {
            setIsOpen(false);
          }
        }}
        className="lingo-focusable absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none select-none rounded-xl bg-transparent text-transparent opacity-[0.01] disabled:cursor-not-allowed"
      >
        {children}
      </select>

      {/* Mobile Backdrop + Custom Dark/Light Popover Listbox */}
      {isOpen && (
        <>
          <div
            aria-hidden="true"
            onPointerDown={(event) => {
              event.preventDefault();
              setIsOpen(false);
            }}
            className="hidden max-sm:fixed max-sm:inset-0 max-sm:z-[55] max-sm:block max-sm:bg-[var(--scrim,rgb(2_6_23/0.55))]"
          />
          <div
            className={`lingo-popover-in z-50 overflow-y-auto rounded-xl border border-[var(--border-control)] bg-[var(--bg-surface)] p-1.5 [box-shadow:var(--shadow-popover)] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[max(4.75rem,env(safe-area-inset-bottom))] max-sm:top-auto max-sm:z-[60] max-sm:max-h-[54dvh] max-sm:min-w-0 max-sm:rounded-2xl max-sm:p-2 sm:absolute sm:max-h-64 sm:min-w-[220px] ${
              alignRight ? 'sm:left-auto sm:right-0' : 'sm:left-0 sm:right-0'
            } ${openUpward ? 'sm:bottom-[calc(100%+6px)]' : 'sm:top-[calc(100%+6px)]'}`}
          >
            {selectProps['aria-label'] && (
              <div className="mb-1 flex items-center justify-between border-b border-[var(--border-subtle)] px-2 pb-1.5 pt-0.5 sm:hidden">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  {selectProps['aria-label']}
                </span>
                <button
                  type="button"
                  aria-label={t('uxOverlay.select.closeList')}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setIsOpen(false)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
            <div
              id={listboxId}
              role="listbox"
              aria-label={selectProps['aria-label'] ?? t('uxOverlay.select.options')}
            >
              {entries.map((entry, idx) => {
                if (entry.kind === 'group') {
                  return (
                    <div
                      key={`grp-${idx}-${entry.label}`}
                      role="presentation"
                      className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                    >
                      {entry.label}
                    </div>
                  );
                }
                optionCursor += 1;
                const currentOptionIndex = optionCursor;
                const isSelected = entry.value === resolvedValue;
                const isHighlighted = currentOptionIndex === highlightedIndex;
                const hint = optionDescriptions?.[entry.value];
                return (
                  <button
                    key={`opt-${entry.value}-${idx}`}
                    id={optionId(currentOptionIndex)}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={entry.disabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => {
                      if (!entry.disabled) {
                        setHighlightedIndex(currentOptionIndex);
                      }
                    }}
                    onClick={() => {
                      if (!entry.disabled) {
                        commitValue(entry.value);
                      }
                    }}
                    className={`flex w-full items-start justify-between gap-2 min-h-11 rounded-lg px-2.5 py-2 text-left text-sm transition-colors sm:min-h-0 disabled:cursor-not-allowed disabled:opacity-45 ${
                      isSelected
                        ? 'bg-[var(--tint-brand-bg)] text-[var(--text-primary)] font-semibold'
                        : isHighlighted
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words leading-snug">{entry.label}</span>
                      {hint && (
                        <span className="mt-0.5 block text-xs font-normal leading-snug text-[var(--text-secondary)]">
                          {hint}
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default SelectField;
