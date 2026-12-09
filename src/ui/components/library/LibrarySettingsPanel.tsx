import { useEffect, useRef } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { AccessibilitySection } from '../settings/AccessibilitySection';
import { AdvancedSection } from '../settings/AdvancedSection';
import { AppearanceSection } from '../settings/AppearanceSection';
import { ConnectAiSection } from '../settings/ConnectAiSection';
import { DangerZoneSection } from '../settings/DangerZoneSection';
import { DataSyncSection } from '../settings/DataSyncSection';
import { MyContentSection } from '../settings/MyContentSection';
import { SpeakingSection } from '../settings/SpeakingSection';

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

  useEffect(() => {
    if (!settingsFocusSection) {
      return;
    }
    // `sync` lands on the "Dữ liệu & Đồng bộ" heading (sign-in / passphrase live right below it).
    const syncHeading = document.getElementById('settings-group-data-title');
    syncHeading?.setAttribute('tabindex', '-1');
    const target =
      settingsFocusSection === 'backup'
        ? exportBackupBtnRef.current
        : settingsFocusSection === 'sync'
          ? syncHeading
          : document.getElementById('settings-model-override');
    if (target) {
      target.scrollIntoView?.({ block: 'center' });
      target.focus({ preventScroll: true });
    }
    clearSettingsFocusSection();
  }, [settingsFocusSection, clearSettingsFocusSection]);

  return (
    <div className="flex flex-col gap-8">
      <ConnectAiSection />
      <SpeakingSection />
      <AccessibilitySection />
      <AppearanceSection />
      <DataSyncSection ref={exportBackupBtnRef} />
      <MyContentSection />
      <AdvancedSection />
      <DangerZoneSection />

      <footer className="pb-4 text-center text-xs text-[var(--text-secondary)]">
        {t('app.versionLabel', {
          version: appVersion.startsWith('v') ? appVersion : `v${appVersion}`,
        })}
      </footer>
    </div>
  );
}
