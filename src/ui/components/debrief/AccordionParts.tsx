import { ChevronDown } from 'lucide-react';

export const ACCORDION_CLASS =
  'group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1 [box-shadow:var(--shadow-card)]';

/** `<summary>` row shared by the collapsed Debrief accordions (44px target, chevron turns when open). */
export function AccordionSummary({ title }: { title: string }) {
  return (
    <summary className="lingo-focusable flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
      <span>{title}</span>
      <ChevronDown
        aria-hidden="true"
        className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
      />
    </summary>
  );
}
