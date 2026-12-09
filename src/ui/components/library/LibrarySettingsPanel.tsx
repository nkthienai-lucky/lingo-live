import { Gauge, KeyRound, Mic, SlidersHorizontal, Subtitles, SunMoon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../../../core/storage/types';
import { t } from '../../../locales';
import { useAppStore, type AppTheme } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';
import { CloudSyncSettingsPanel } from '../CloudSyncSettingsPanel';
import { GeminiApiKeyPanel } from '../GeminiApiKeyPanel';
import { SelectField } from '../ui/SelectField';
import { SettingsBackupPanel } from './SettingsBackupPanel';

/**
 * Clean 3-card Settings panel:
 * 1. Google Account & Cloud Sync
 * 2. Inline Gemini API Key manager
 * 3. Essential speaking & interface preferences
 * 4. Data & backup (export / restore / diagnostics) + app version footer
 *
 * Error recovery CTAs (`EXPORT_BACKUP`, `SELECT_MODEL`) land here via `settingsFocusSection`,
 * which scrolls/focuses the matching control once.
 */
export function LibrarySettingsPanel() {
  const settings = useAppStore((s) => s.settings);
  const theme = useAppStore((s) => s.theme);
  const appVersion = useAppStore((s) => s.appVersion);
  const setTheme = useAppStore((s) => s.setTheme);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const settingsFocusSection = useAppStore((s) => s.settingsFocusSection);
  const clearSettingsFocusSection = useAppStore((s) => s.clearSettingsFocusSection);
  const exportBackupBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!settingsFocusSection) {
      return;
    }
    const target =
      settingsFocusSection === 'backup'
        ? exportBackupBtnRef.current
        : document.getElementById('settings-model-override');
    if (target) {
      target.scrollIntoView?.({ block: 'center' });
      target.focus({ preventScroll: true });
    }
    clearSettingsFocusSection();
  }, [settingsFocusSection, clearSettingsFocusSection]);

  const [preferenceError, setPreferenceError] = useState<string | null>(null);

  const applyPreferenceUpdate = async (patch: Partial<AppSettings>) => {
    setPreferenceError(null);
    try {
      await updateSettings(patch);
    } catch (err) {
      setPreferenceError(formatUiError(err));
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <CloudSyncSettingsPanel />

      <section
        aria-label={t('screens.library.settingsPanel.keyVaultTitle')}
        className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              {t('screens.library.settingsPanel.keyVaultTitle')}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('screens.library.settingsPanel.keyVaultDesc')}
            </p>
          </div>
        </div>

        <GeminiApiKeyPanel showLocalSecurityBanner={false} />
      </section>

      <section
        aria-label={t('screens.library.settingsPanel.preferencesTitle')}
        className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {t('screens.library.settingsPanel.preferencesTitle')}
          </h2>
        </div>

        {preferenceError && (
          <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
            {preferenceError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <Mic className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.micModeLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.micModeLabel')}
              value={settings.micMode}
              optionDescriptions={{
                hands_free: 'Thu âm liên tục và tự động ngắt câu khi bạn ngừng nói',
                push_to_talk: 'Nhấn giữ nút Mic hoặc phím Space trong lúc nói',
              }}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  micMode: e.target.value as 'hands_free' | 'push_to_talk',
                });
              }}
            >
              <option value="hands_free">{t('screens.library.settingsPanel.micHandsFree')}</option>
              <option value="push_to_talk">
                {t('screens.library.settingsPanel.micPushToTalk')}
              </option>
            </SelectField>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <Gauge className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.slowModeLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.slowModeLabel')}
              value={settings.slowModeRate}
              optionDescriptions={{
                '1': 'Tốc độ trò chuyện tự nhiên như người bản xứ',
                '0.85': 'Chậm hơn 15% giúp nghe rõ âm cuối và ngữ điệu',
              }}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  slowModeRate: Number(e.target.value) as 0.85 | 1.0,
                });
              }}
            >
              <option value={1}>{t('screens.library.settingsPanel.slowNormal')}</option>
              <option value={0.85}>{t('screens.library.settingsPanel.slowSlow')}</option>
            </SelectField>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <Subtitles className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.transcriptLevelLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.transcriptLevelLabel')}
              value={settings.transcriptLevel}
              optionDescriptions={{
                '0': 'Ẩn chữ hoàn toàn để tập trung luyện nghe phản xạ',
                '1': 'Chỉ hiện chữ + chạm từ để tra nghĩa',
                '2': 'Hiện chữ + phiên âm (ZH/JA/KO)',
                '3': 'Tách từng từ thành nút lớn dễ chạm',
              }}
              onChange={(e) => {
                void applyPreferenceUpdate({
                  transcriptLevel: Number(e.target.value) as 0 | 1 | 2 | 3,
                });
              }}
            >
              <option value={0}>{t('components.transcriptPane.levelShort0')}</option>
              <option value={1}>{t('components.transcriptPane.levelShort1')}</option>
              <option value={2}>{t('components.transcriptPane.levelShort2')}</option>
              <option value={3}>{t('components.transcriptPane.levelShort3')}</option>
            </SelectField>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <SunMoon className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.themeLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.themeLabel')}
              value={theme}
              optionDescriptions={{
                system: 'Tự động đồng bộ theo giao diện Sáng/Tối của thiết bị',
                dark: 'Nền tối Studio dịu mắt khi luyện tập thiếu sáng',
                light: 'Nền sáng tương phản cao, rõ nét ban ngày',
              }}
              onChange={(e) => setTheme(e.target.value as AppTheme)}
            >
              <option value="system">{t('screens.library.settingsPanel.themeSystem')}</option>
              <option value="dark">{t('screens.library.settingsPanel.themeDark')}</option>
              <option value="light">{t('screens.library.settingsPanel.themeLight')}</option>
            </SelectField>
          </label>
        </div>
      </section>

      <SettingsBackupPanel ref={exportBackupBtnRef} />

      <footer className="pb-4 text-center text-xs text-[var(--text-secondary)]">
        {t('app.versionLabel', {
          version: appVersion.startsWith('v') ? appVersion : `v${appVersion}`,
        })}
      </footer>
    </div>
  );
}
