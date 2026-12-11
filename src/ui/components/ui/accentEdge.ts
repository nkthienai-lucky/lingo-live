/**
 * Selected-state edge for an accent fill (`SegmentedControl` thumb, level tabs, step pills, speed
 * toggles). `--accent-solid-bg` is only ~2.3:1 on the light surfaces, so the fill alone fails WCAG
 * 1.4.11; a 1px inset edge in `--accent-strong` (≥ 3:1) marks the selection without changing
 * geometry. Text on the fill stays `--on-accent`.
 */
export const ACCENT_EDGE = '[box-shadow:inset_0_0_0_1px_var(--accent-strong),var(--shadow-cta)]';
