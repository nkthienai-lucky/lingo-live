import { create } from 'zustand';
import type { SpeakingDomainId } from '../core/storage/types';

export type CatalogStatusFilter = 'all' | 'uncompleted' | 'completed' | 'favorite';
export type ExploreTab = 'catalog' | 'path' | 'exams';

/** Catalog browser view state kept while the learner visits Stage/Debrief and comes back. */
export interface CatalogUiState {
  /** Level the filters belong to; ignored when `levelCtx` (`<language>|<band>`) no longer matches. */
  levelKey: string | null;
  /** `<language>|<preferredBand>` the level was chosen under; a different context resets to the band default. */
  levelCtx: string | null;
  domain: SpeakingDomainId | 'all';
  status: CatalogStatusFilter;
  query: string;
  /** With a query: `all` searches every level, `level` keeps only the selected level. */
  scope: 'all' | 'level';
  page: number;
}

export const INITIAL_CATALOG_UI: CatalogUiState = {
  levelKey: null,
  levelCtx: null,
  domain: 'all',
  status: 'all',
  query: '',
  scope: 'all',
  page: 1,
};

interface UiEphemeralState {
  catalog: CatalogUiState;
  exploreTab: ExploreTab;
  /** `?situation=` deep link: highlight/select only, never start (`ADR-002`). */
  pendingSituationId: string | null;
  /** `window.scrollY` per screen at the moment it was left. */
  scrollY: Partial<Record<'explore' | 'review', number>>;
  /** Which lesson the Home hero shows: today's suggestion, or the lesson picked by hand. */
  heroSource: 'plan' | 'setup';
  /** Lesson selection the hero last saw; a different one on return means "picked elsewhere" (Explore). */
  heroSelectionKey: string | null;
  setHeroSource: (source: 'plan' | 'setup') => void;
  setHeroSelectionKey: (key: string) => void;
  patchCatalog: (patch: Partial<CatalogUiState>) => void;
  setExploreTab: (tab: ExploreTab) => void;
  setPendingSituation: (id: string | null) => void;
  setScrollY: (screen: 'explore' | 'review', y: number) => void;
  reset: () => void;
}

const initial = () => ({
  catalog: { ...INITIAL_CATALOG_UI },
  exploreTab: 'catalog' as ExploreTab,
  pendingSituationId: null as string | null,
  scrollY: {} as UiEphemeralState['scrollY'],
  heroSource: 'plan' as 'plan' | 'setup',
  heroSelectionKey: null as string | null,
});

/**
 * Session-only UI memory (`UX-NAV-07`): never persisted, so no IndexedDB write and nothing to
 * migrate or sync. A reload starts clean.
 */
export const useUiEphemeralStore = create<UiEphemeralState>()((set) => ({
  ...initial(),
  patchCatalog: (patch) => set((s) => ({ catalog: { ...s.catalog, ...patch } })),
  setExploreTab: (exploreTab) => set({ exploreTab }),
  setPendingSituation: (pendingSituationId) => set({ pendingSituationId }),
  setHeroSource: (heroSource) => set({ heroSource }),
  setHeroSelectionKey: (heroSelectionKey) => set({ heroSelectionKey }),
  setScrollY: (screen, y) => set((s) => ({ scrollY: { ...s.scrollY, [screen]: y } })),
  reset: () => set(initial()),
}));

export function resetUiEphemeralStoreForTesting(): void {
  useUiEphemeralStore.getState().reset();
}
