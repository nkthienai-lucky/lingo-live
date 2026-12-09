import { SunMoon } from 'lucide-react';
import { t } from '../../../locales';
import { useAppStore, type AppTheme } from '../../../state/appStore';
import { SelectField } from '../ui/SelectField';
import { SettingsGroup } from './SettingsGroup';

/** "Giao diện": light / dark / system theme. */
export function AppearanceSection() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  return (
    <SettingsGroup
      id="appearance"
      title={t('uxSettings.groups.appearance.title')}
      description={t('uxSettings.groups.appearance.desc')}
    >
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]">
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
