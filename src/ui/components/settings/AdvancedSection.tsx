import { SlidersHorizontal } from 'lucide-react';
import { t } from '../../../locales';
import { InlineAlert } from '../ui/InlineAlert';
import { useAppStore } from '../../../state/appStore';
import { SelectField } from '../ui/SelectField';
import { SettingsGroup } from './SettingsGroup';
import { usePreferenceUpdate } from './usePreferenceUpdate';

type ModelField = 'liveModelId' | 'evaluatorModelId' | 'translateModelId';

/** Discovered models first; keeps a manually overridden id selectable so the value never vanishes. */
function withCurrent(discovered: ReadonlyArray<string>, current: string): string[] {
  return current && !discovered.includes(current) ? [current, ...discovered] : [...discovered];
}

/** "Nâng cao" (`UX-NAV-43`): pick the discovered Live / Evaluator / Translate models (collapsed). */
export function AdvancedSection() {
  const settings = useAppStore((s) => s.settings);
  const activeKey = useAppStore((s) => s.apiKeys.find((k) => k.isActive) ?? null);
  const { apply, error } = usePreferenceUpdate();

  const rows: Array<{ field: ModelField; label: string; models: ReadonlyArray<string> }> = activeKey
    ? [
        {
          field: 'liveModelId',
          label: t('uxSettings.advanced.live'),
          models: activeKey.discoveredLiveModels,
        },
        {
          field: 'evaluatorModelId',
          label: t('uxSettings.advanced.evaluator'),
          models: activeKey.discoveredEvalModels,
        },
        {
          field: 'translateModelId',
          label: t('uxSettings.advanced.translate'),
          models: activeKey.discoveredTranslateModels ?? [],
        },
      ]
    : [];

  return (
    <SettingsGroup
      id="advanced"
      icon={SlidersHorizontal}
      summary={t(
        settings.liveModelId || settings.evaluatorModelId || settings.translateModelId
          ? 'uxSettings.summary.advancedCustom'
          : 'uxSettings.summary.advancedAuto',
      )}
      title={t('uxSettings.groups.advanced.title')}
      description={t('uxSettings.groups.advanced.desc')}
    >
      <details>
        <summary className="lingo-focusable min-h-11 cursor-pointer rounded-lg py-2 text-sm font-semibold text-[var(--text-primary)]">
          {t('uxSettings.advanced.summary')}
        </summary>
        <div className="mt-3 flex flex-col gap-4">
          <p className="text-xs text-[var(--text-secondary)]">{t('uxSettings.advanced.hint')}</p>
          {error && (
            <InlineAlert tone="danger" className="text-xs">
              {error}
            </InlineAlert>
          )}
          {rows.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              {t('uxSettings.advanced.needKey')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {rows.map(({ field, label, models }) => (
                <label key={field} className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-[var(--text-secondary)]">{label}</span>
                  <SelectField
                    aria-label={label}
                    value={settings[field]}
                    onChange={(e) => {
                      void apply({ [field]: e.target.value });
                    }}
                  >
                    {withCurrent(models, settings[field]).map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </SelectField>
                </label>
              ))}
            </div>
          )}
        </div>
      </details>
    </SettingsGroup>
  );
}
