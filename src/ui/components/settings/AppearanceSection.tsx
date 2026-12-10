import { Languages, Palette, SunMoon } from 'lucide-react';
import { useState } from 'react';
import { getLocale, t } from '../../../locales';
import { useAppStore, type AppTheme } from '../../../state/appStore';
import type { UiLanguage } from '../../../core/storage/types';
import { InlineAlert } from '../ui/InlineAlert';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SelectField } from '../ui/SelectField';
import { SettingsGroup } from './SettingsGroup';

/** "Giao diện": interface language (`WP-3.9`) and light / dark / system theme. */
export function AppearanceSection() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const setUiLanguage = useAppStore((s) => s.setUiLanguage);
  const [switching, setSwitching] = useState(false);
  const [languageFailed, setLanguageFailed] = useState(false);
  // The active locale (not the saved setting) drives the control, so it never shows a language the
  // UI has not switched to yet.
  const language: UiLanguage = getLocale() === 'en' ? 'en' : 'vi';

  const changeLanguage = async (next: UiLanguage) => {
    if (next === language || switching) {
      return;
    }
    setSwitching(true);
    setLanguageFailed(false);
    const ok = await setUiLanguage(next).catch(() => false);
    setSwitching(false);
    setLanguageFailed(!ok);
    // The screen remounts when the language changes; put keyboard focus back on the control.
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>('[data-testid="ui-language-control"] [aria-checked="true"]')
        ?.focus(),
    );
  };

  return (
    <SettingsGroup
      id="appearance"
      icon={Palette}
      summary={t('uxSettings.summary.appearance', {
        theme: t(
          theme === 'dark'
            ? 'uxSettings.summary.themeDark'
            : theme === 'light'
              ? 'uxSettings.summary.themeLight'
              : 'uxSettings.summary.themeSystem',
        ),
        language: t(
          language === 'en'
            ? 'uxSettings.appearance.languageEn'
            : 'uxSettings.appearance.languageVi',
        ),
      })}
      title={t('uxSettings.groups.appearance.title')}
      description={t('uxSettings.groups.appearance.desc')}
    >
      <div className="flex flex-col gap-5">
        <div className="flex max-w-sm flex-col gap-1.5 text-sm">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
            <Languages className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('uxSettings.appearance.languageLabel')}</span>
          </span>
          <SegmentedControl
            semantics="radio"
            fullWidth
            testId="ui-language-control"
            ariaLabel={t('uxSettings.appearance.languageLabel')}
            value={language}
            onChange={(value) => void changeLanguage(value)}
            options={[
              { value: 'vi', label: t('uxSettings.appearance.languageVi'), disabled: switching },
              { value: 'en', label: t('uxSettings.appearance.languageEn'), disabled: switching },
            ]}
          />
          <span className="text-xs text-[var(--text-secondary)]" role="status">
            {switching
              ? t('uxSettings.appearance.languageLoading')
              : t('uxSettings.appearance.languageHint')}
          </span>
          {languageFailed && (
            <InlineAlert tone="danger" className="text-xs">
              {t('uxSettings.appearance.languageLoadFailed')}
            </InlineAlert>
          )}
        </div>
        <label className="flex max-w-sm flex-col gap-1.5 text-sm">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
            <SunMoon className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>{t('screens.library.settingsPanel.themeLabel')}</span>
          </span>
          <SelectField
            aria-label={t('screens.library.settingsPanel.themeLabel')}
            value={theme}
            optionDescriptions={{
              system: t('uxSettings.appearance.systemDesc'),
              dark: t('uxSettings.appearance.darkDesc'),
              light: t('uxSettings.appearance.lightDesc'),
            }}
            onChange={(e) => setTheme(e.target.value as AppTheme)}
          >
            <option value="system">{t('screens.library.settingsPanel.themeSystem')}</option>
            <option value="dark">{t('screens.library.settingsPanel.themeDark')}</option>
            <option value="light">{t('screens.library.settingsPanel.themeLight')}</option>
          </SelectField>
        </label>
      </div>
    </SettingsGroup>
  );
}
