import type { LibraryTabId } from '../../core/storage/types';
import type { AppScreen } from '../../state/appStore';
import { useUiEphemeralStore } from '../../state/uiEphemeralStore';

export interface DeepLink {
  screen: AppScreen | null;
  libraryTab: LibraryTabId | null;
  /** Catalog level key (`B1`, `N3`, ...) to pre-select; never starts a session (`ADR-002`). */
  level: string | null;
  query: string | null;
  situationId: string | null;
}

/** Query params owned by deep links; stripped from the URL once applied. */
export const DEEP_LINK_PARAMS = ['screen', 'tab', 'level', 'q', 'situation'] as const;

const LIBRARY_TABS: readonly string[] = ['mistakes', 'phrasebook', 'progress', 'history'];
const SCREEN_ALIASES: Record<string, AppScreen> = {
  speak: 'home',
  home: 'home',
  explore: 'explore',
  review: 'review',
  settings: 'settings',
  library: 'library',
};

/**
 * Parses `?screen=`, `?tab=`, `?level=`, `?q=`, `?situation=`. Unknown values are ignored. A link
 * only ever pre-selects state: starting a session needs a tap (`ADR-002`).
 */
export function parseDeepLink(search: string): DeepLink {
  const params = new URLSearchParams(search);
  const screenParam = params.get('screen');
  const tabParam = params.get('tab');
  const level = params.get('level')?.trim().slice(0, 12) || null;
  const query = params.get('q')?.trim().slice(0, 120) || null;
  const situationId = params.get('situation')?.trim().slice(0, 80) || null;

  const libraryTab =
    tabParam && LIBRARY_TABS.includes(tabParam) ? (tabParam as LibraryTabId) : null;
  const alias = (value: string | null): AppScreen | null =>
    value && Object.hasOwn(SCREEN_ALIASES, value) ? SCREEN_ALIASES[value] : null;
  let screen: AppScreen | null = alias(screenParam) ?? alias(tabParam);
  if (!screen && libraryTab) {
    screen = 'review';
  }
  if (!screen && (level || query || situationId)) {
    screen = 'explore';
  }
  return { screen, libraryTab, level, query, situationId };
}

/**
 * Pre-selects catalog filters and the situation from a parsed link (session-only UI memory).
 * `levelCtx` is `<language>|<band>`, so a stale level never survives a language/band change.
 */
export function applyDeepLinkToCatalogUi(link: DeepLink, levelCtx: string): void {
  const ui = useUiEphemeralStore.getState();
  if (link.level || link.query) {
    ui.patchCatalog({
      levelKey: link.level,
      levelCtx,
      query: link.query ?? '',
      scope: 'all',
      page: 1,
    });
  }
  if (link.situationId) {
    ui.setPendingSituation(link.situationId);
  }
}
