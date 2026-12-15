import { useEffect, useRef, useState } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { AccessibilitySection } from '../settings/AccessibilitySection';
import { AdvancedSection } from '../settings/AdvancedSection';
import { AppearanceSection } from '../settings/AppearanceSection';
import { ConnectAiSection } from '../settings/ConnectAiSection';
import { DangerZoneSection } from '../settings/DangerZoneSection';
import { DataSyncSection } from '../settings/DataSyncSection';
import { MyContentSection } from '../settings/MyContentSection';
import { SettingsGroupList } from '../settings/SettingsGroup';
import { useSettingsGroupsStore } from '../settings/groupsStore';
import { SpeakingSection } from '../settings/SpeakingSection';

const GROUP_IDS = [
  'connect',
  'speaking',
  'a11y',
  'appearance',
  'data',
  'content',
  'advanced',
  'danger',
] as const;

/**
 * Settings page body (`UX-NAV-46`), eight groups ordered by importance:
 * Kết nối AI → Luyện nói → Trợ năng → Giao diện → Dữ liệu & Đồng bộ → Nội dung của tôi → Nâng cao →
 * Vùng nguy hiểm. Required setup comes first and the optional Google sync no longer outranks the key.
 *
 * Error recovery CTAs (`EXPORT_BACKUP`, `SELECT_MODEL`, `CONFIGURE_SYNC`) land here via `settingsFocusSection`,
 * which scrolls/focuses the matching control once.
 */
export function LibrarySettingsPanel() {
  const appVersion = useAppStore((s) => s.appVersion);
  const settingsFocusSection = useAppStore((s) => s.settingsFocusSection);
  const clearSettingsFocusSection = useAppStore((s) => s.clearSettingsFocusSection);
  const exportBackupBtnRef = useRef<HTMLButtonElement | null>(null);

  // First visit: show a short list of collapsed groups. Collapsed before the groups first render, so
  // there is no open -> closed flash and a closed group never builds its body (`UX-PERF-16`). Only
  // the groups below subscribe to this store and none is mounted yet, so writing it here is safe.
  useState(() => {
    // A learner who already has a key sees the calm list (everything closed, summaries visible); one
    // without a key lands on the group that gets them speaking.
    const hasKey = useAppStore.getState().apiKeys.some((k) => k.isActive);
    useSettingsGroupsStore.getState().initCollapsed(GROUP_IDS, hasKey ? [] : ['connect']);
    return null;
  });

  const groupsOpen = useSettingsGroupsStore((s) => s.open);
  const focusRetriedRef = useRef(false);
  useEffect(() => {
    if (!settingsFocusSection) {
      return;
    }
    // The control to focus may sit in a collapsed group: open it first.
    useSettingsGroupsStore
      .getState()
      .openGroup(settingsFocusSection === 'model' ? 'connect' : 'data');
    // `sync` lands on the "Dữ liệu & Đồng bộ" heading (sign-in / passphrase live right below it).
    const syncHeading = document.getElementById('settings-group-data-title');
    syncHeading?.setAttribute('tabindex', '-1');
    const target =
      settingsFocusSection === 'backup'
        ? exportBackupBtnRef.current
        : settingsFocusSection === 'sync'
          ? syncHeading
          : document.getElementById('settings-model-override');
    if (!target && !focusRetriedRef.current) {
      // The group's body is built when it opens: this effect runs again once it has rendered.
      focusRetriedRef.current = true;
      return;
    }
    focusRetriedRef.current = false;
    if (target) {
      target.scrollIntoView?.({ block: 'center' });
      target.focus({ preventScroll: true });
    }
    clearSettingsFocusSection();
  }, [settingsFocusSection, clearSettingsFocusSection, groupsOpen]);

  return (
    <div className="flex flex-col gap-4">
      <SettingsGroupList>
        <ConnectAiSection />
        <SpeakingSection />
        <AccessibilitySection />
        <AppearanceSection />
        <DataSyncSection ref={exportBackupBtnRef} />
        <MyContentSection />
        <AdvancedSection />
        <DangerZoneSection />
      </SettingsGroupList>

      <footer className="pb-4 text-center text-xs text-[var(--text-secondary)]">
        {t('app.versionLabel', {
          version: appVersion.startsWith('v') ? appVersion : `v${appVersion}`,
        })}
      </footer>
    </div>
  );
}
