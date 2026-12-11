import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  /** Optional illustration (e.g. a lazily loaded mascot), rendered above `icon`. Never import art statically here. */
  illustration?: ReactNode;
  /** At most one call to action. */
  action?: ReactNode;
  className?: string;
}

/** Centered "nothing here yet" block with an optional single CTA. */
export function EmptyState({
  title,
  description,
  icon,
  illustration,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center gap-2 px-4 py-8 text-center ${className}`.trim()}>
      {illustration && <div>{illustration}</div>}
      {icon && <div className="text-fg-muted">{icon}</div>}
      <p className="text-base font-semibold text-fg">{title}</p>
      {description && <p className="max-w-sm text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
