import { KeyRound } from 'lucide-react';
import {
  AUDIO_TOKENS_PER_SECOND,
  speakingMinutesToTokens,
} from '../../../core/config/speakingCost';
import { t } from '../../../locales';
import { formatNumber } from '../../utils/format';
import { GeminiApiKeyPanel } from '../GeminiApiKeyPanel';
import { PrivacyExplainer } from './PrivacyExplainer';
import { SettingsGroup } from './SettingsGroup';

const COST_EXAMPLE_MINUTES = [5, 10, 20] as const;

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
        <div data-testid="settings-token-table" className="flex flex-col gap-1.5">
          <table className="w-full max-w-sm border-collapse text-xs">
            <caption className="pb-1.5 text-left text-xs font-semibold text-[var(--text-primary)]">
              {t('uxSettings.cost.title')}
            </caption>
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-left text-[var(--text-secondary)]">
                <th scope="col" className="py-1.5 font-medium">
                  {t('uxSettings.cost.minutes')}
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  {t('uxSettings.cost.tokens')}
                </th>
              </tr>
            </thead>
            <tbody>
              {COST_EXAMPLE_MINUTES.map((minutes) => (
                <tr key={minutes} className="border-b border-[var(--border-subtle)] last:border-0">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    {t('uxSettings.cost.row', { minutes })}
                  </th>
                  <td className="py-1.5 text-right tabular-nums">
                    {t('uxSettings.cost.approx', {
                      tokens: formatNumber(speakingMinutesToTokens(minutes)),
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-[var(--text-secondary)]">
            {t('uxSettings.cost.note', { rate: AUDIO_TOKENS_PER_SECOND })}
          </p>
        </div>
      </section>
    </SettingsGroup>
  );
}
