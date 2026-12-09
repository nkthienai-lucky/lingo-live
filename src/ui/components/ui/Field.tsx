import { AlertCircle } from 'lucide-react';
import {
  createContext,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
}
const FieldContext = createContext<FieldContextValue | null>(null);

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Labelled form row: wires `id`, `aria-describedby` (hint + error) and `aria-invalid` (`UX-XC-09`). */
export function Field({ label, hint, error, children, className = '' }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
        <label htmlFor={id} className="text-sm font-medium text-fg">
          {label}
        </label>
        {children}
        {hint && (
          <p id={hintId} className="text-xs text-fg-muted">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="flex items-start gap-1 text-xs text-[var(--state-recording)]">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}

function useControlProps(own: { id?: string; 'aria-describedby'?: string }) {
  const field = useContext(FieldContext);
  const describedBy = [own['aria-describedby'], field?.describedBy].filter(Boolean).join(' ');
  return {
    id: own.id ?? field?.id,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': field?.invalid ? (true as const) : undefined,
  };
}

const CONTROL_CLASS = 'll-input lingo-focusable text-base sm:text-sm';

/** `.ll-input` text input; 16px on mobile so iOS does not zoom on focus (`UX-DS-08`). */
export function Input({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...rest}
      {...useControlProps(rest)}
      className={`${CONTROL_CLASS} ${className}`.trim()}
    />
  );
}

/** `.ll-input` multi-line variant of {@link Input}. */
export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...rest}
      {...useControlProps(rest)}
      className={`${CONTROL_CLASS} ${className}`.trim()}
    />
  );
}
