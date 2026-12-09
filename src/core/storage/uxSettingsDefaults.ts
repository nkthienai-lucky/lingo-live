import type { AppSettings } from './types';

// Dependency-free on purpose: `appStore` (entry chunk) imports this file, so it must never pull in
// zod schemas or the sync/backup modules (`ADR-001` bundle budget).

/** Defaults of the optional UX v2 preferences (`WP-1.0`); absent fields on stored records mean these. */
export const UX_V2_SETTINGS_DEFAULTS = {
  singleKeyShortcuts: true,
  transcriptFontScale: 'md',
  hapticsEnabled: true,
  motionPreference: 'system',
  drillTimeExtension: 1,
  srAnnouncements: 'short',
  confirmEndSession: true,
  examStrictnessDefault: 'practice',
  correctionLevel: 'light',
  celebrationsEnabled: true,
} as const satisfies Partial<AppSettings>;

export type ResolvedUxSettings = AppSettings & {
  [K in keyof typeof UX_V2_SETTINGS_DEFAULTS]-?: NonNullable<AppSettings[K]>;
};

/** Returns `settings` with every UX v2 preference resolved (legacy records fall back to defaults). */
export function resolveUxSettings(settings: AppSettings): ResolvedUxSettings {
  const resolved: Record<string, unknown> = { ...settings };
  for (const [key, fallback] of Object.entries(UX_V2_SETTINGS_DEFAULTS)) {
    resolved[key] = resolved[key] ?? fallback;
  }
  return resolved as unknown as ResolvedUxSettings;
}
