import { KeyRound } from 'lucide-react';
import { t } from '../../../locales';
import { GeminiApiKeyPanel } from '../GeminiApiKeyPanel';
import { PrivacyExplainer } from './PrivacyExplainer';
import { SettingsGroup } from './SettingsGroup';

/** "Kết nối AI": data-flow explainer, Gemini API Key manager and the manual model override. */
export function ConnectAiSection() {
  return (
    <SettingsGroup
      id="connect"
      title={t('uxSettings.groups.connect.title')}
      description={t('uxSettings.groups.connect.desc')}
    >
      <PrivacyExplainer />
      <section
        aria-label={t('screens.library.settingsPanel.keyVaultTitle')}
        className="flex flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 [box-shadow:var(--shadow-card)]"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-brand-bg)] text-[var(--accent-text)]">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {t('screens.library.settingsPanel.keyVaultTitle')}
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {t('uxSettings.key.sectionDesc')}
            </p>
          </div>
        </div>
        <GeminiApiKeyPanel showLocalSecurityBanner={false} />
      </section>
    </SettingsGroup>
  );
}
