import { ChevronDown } from 'lucide-react';
import type { ReactNode, SelectHTMLAttributes } from 'react';

export interface SelectFieldProps extends Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'className'
> {
  icon?: ReactNode;
  wrapperClassName?: string;
  selectClassName?: string;
  chevronClassName?: string;
}

/**
 * Studio-styled semantic `<select>` field with custom ChevronDown and reserved right padding (`pr-9`)
 * so native OS dropdown chrome is replaced consistently without breaking native mobile pickers or tests.
 */
export function SelectField({
  icon,
  wrapperClassName = '',
  selectClassName = '',
  chevronClassName = '',
  children,
  ...selectProps
}: SelectFieldProps) {
  const paddingClass = icon ? 'pl-9 pr-9' : 'pl-3 pr-9';
  return (
    <div className={`group relative flex w-full min-w-0 items-center ${wrapperClassName}`.trim()}>
      {icon && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] transition-colors group-hover:text-[var(--text-primary)]"
        >
          {icon}
        </span>
      )}
      <select
        {...selectProps}
        className={`lingo-field h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] py-2 text-sm font-medium text-[var(--text-primary)] [box-shadow:var(--shadow-control)] disabled:cursor-not-allowed disabled:opacity-55 ${paddingClass} ${selectClassName}`.trim()}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)] transition-transform duration-150 group-hover:text-[var(--text-primary)] ${chevronClassName}`.trim()}
      />
    </div>
  );
}

export default SelectField;
