import type { AppScreen } from '../../state/appStore';

/** The four top-level tabs (`OD-05`): Nói · Khám phá · Ôn tập · Cài đặt. */
export const NAV_TABS = ['home', 'explore', 'review', 'settings'] as const;
export type NavTab = (typeof NAV_TABS)[number];

export function isNavTab(screen: unknown): screen is NavTab {
  return (NAV_TABS as readonly unknown[]).includes(screen);
}

/** `library` is the pre-v2 name of the review tab; every consumer routes through this map. */
export function canonicalScreen(screen: AppScreen): AppScreen {
  return screen === 'library' ? 'review' : screen;
}
