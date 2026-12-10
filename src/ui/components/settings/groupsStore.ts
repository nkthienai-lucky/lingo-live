import { create } from 'zustand';

/** Settings groups that are open on first visit: only the one the learner needs to start speaking. */
export const DEFAULT_OPEN_GROUPS: readonly string[] = ['connect'];

interface SettingsGroupsState {
  /**
   * Open state per group id. A group with no entry counts as open, so a section rendered on its own
   * (tests, future screens) shows its content; the Settings page collapses the rest once.
   */
  open: Record<string, boolean>;
  initialized: boolean;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  openGroup: (id: string) => void;
  /** First visit of the Settings page: collapse everything except `DEFAULT_OPEN_GROUPS`. */
  initCollapsed: (ids: readonly string[]) => void;
}

export const useSettingsGroupsStore = create<SettingsGroupsState>()((set, get) => ({
  open: {},
  initialized: false,
  isOpen: (id) => get().open[id] ?? true,
  toggle: (id) => set((s) => ({ open: { ...s.open, [id]: !(s.open[id] ?? true) } })),
  openGroup: (id) => set((s) => (s.open[id] === true ? s : { open: { ...s.open, [id]: true } })),
  initCollapsed: (ids) =>
    set((s) =>
      s.initialized
        ? s
        : {
            initialized: true,
            open: {
              ...s.open,
              ...Object.fromEntries(ids.map((id) => [id, DEFAULT_OPEN_GROUPS.includes(id)])),
            },
          },
    ),
}));

export function resetSettingsGroupsForTesting(): void {
  useSettingsGroupsStore.setState({ open: {}, initialized: false });
}
