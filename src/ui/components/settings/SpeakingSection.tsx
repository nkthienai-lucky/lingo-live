import '../../../locales/lazy/components';
import { Gauge, Mic, Subtitles } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { resolveUxSettings } from '../../../core/storage/uxSettingsDefaults';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SelectField } from '../ui/SelectField';
import { SettingsGroup } from './SettingsGroup';
import { usePreferenceUpdate } from './usePreferenceUpdate';

const GOAL_MINUTES = [5, 10, 15, 20, 30] as const;

const LABEL_CLASS = 'inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]';
const ICON_CLASS = 'h-3.5 w-3.5 text-[var(--accent-text)]';

/** "Luyện nói": daily goal, mic mode, silence threshold, AI pace and transcript level. */
export function SpeakingSection() {
  const settings = useAppStore((s) => s.settings);
  const setDailySpeakingGoal = useAppStore((s) => s.setDailySpeakingGoal);
  const { apply, error } = usePreferenceUpdate();
  const ux = resolveUxSettings(settings);
  const goal = settings.dailySpeakingGoalMinutes ?? 10;
  const vadValue = settings.vadSilenceMs === 2500 ? 2500 : 1200;

  return (
    <SettingsGroup
      id="speaking"
      icon={Mic}
      summary={t('uxSettings.summary.speaking', {
        mic: t(
          settings.micMode === 'push_to_talk'
            ? 'uxSettings.summary.micPushToTalk'
            : 'uxSettings.summary.micHandsFree',
        ),
        minutes: goal,
      })}
      title={t('uxSettings.groups.speaking.title')}
      description={t('uxSettings.groups.speaking.desc')}
    >
      <div className="flex flex-col gap-4">
        {error && (
          <InlineAlert tone="danger" className="text-xs">
            {error}
          </InlineAlert>
        )}

        <div className="flex flex-col gap-1.5 text-sm">
          <span className={LABEL_CLASS}>{t('uxSettings.speaking.goalLabel')}</span>
          <SegmentedControl
            semantics="radio"
            fullWidth
            ariaLabel={t('uxSettings.speaking.goalLabel')}
            value={goal}
            onChange={(minutes) => {
              void setDailySpeakingGoal(minutes);
            }}
            options={GOAL_MINUTES.map((minutes) => ({
              value: minutes,
              label: t('uxSettings.speaking.goalOption', { minutes }),
            }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className={LABEL_CLASS}>
              <Mic className={ICON_CLASS} aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.micModeLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.micModeLabel')}
              value={settings.micMode}
              optionDescriptions={{
                hands_free: t('uxSettings.speaking.micHandsFreeDesc'),
                push_to_talk: t('uxSettings.speaking.micPushToTalkDesc'),
              }}
              onChange={(e) => {
                void apply({ micMode: e.target.value as 'hands_free' | 'push_to_talk' });
              }}
            >
              <option value="hands_free">{t('screens.library.settingsPanel.micHandsFree')}</option>
              <option value="push_to_talk">
                {t('screens.library.settingsPanel.micPushToTalk')}
              </option>
            </SelectField>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className={LABEL_CLASS}>
              <Gauge className={ICON_CLASS} aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.slowModeLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.slowModeLabel')}
              value={settings.slowModeRate}
              optionDescriptions={{
                '1': t('uxSettings.speaking.slowNormalDesc'),
                '0.85': t('uxSettings.speaking.slowSlowDesc'),
              }}
              onChange={(e) => {
                void apply({ slowModeRate: Number(e.target.value) as 0.85 | 1.0 });
              }}
            >
              <option value={1}>{t('screens.library.settingsPanel.slowNormal')}</option>
              <option value={0.85}>{t('screens.library.settingsPanel.slowSlow')}</option>
            </SelectField>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className={LABEL_CLASS}>
              <Subtitles className={ICON_CLASS} aria-hidden="true" />
              <span>{t('screens.library.settingsPanel.transcriptLevelLabel')}</span>
            </span>
            <SelectField
              aria-label={t('screens.library.settingsPanel.transcriptLevelLabel')}
              value={settings.transcriptLevel}
              optionDescriptions={{
                '0': t('uxSettings.speaking.level0Desc'),
                '1': t('uxSettings.speaking.level1Desc'),
                '2': t('uxSettings.speaking.level2Desc'),
                '3': t('uxSettings.speaking.level3Desc'),
              }}
              onChange={(e) => {
                void apply({ transcriptLevel: Number(e.target.value) as 0 | 1 | 2 | 3 });
              }}
            >
              <option value={0}>{t('components.transcriptPane.levelShort0')}</option>
              <option value={1}>{t('components.transcriptPane.levelShort1')}</option>
              <option value={2}>{t('components.transcriptPane.levelShort2')}</option>
              <option value={3}>{t('components.transcriptPane.levelShort3')}</option>
            </SelectField>
          </label>

          <div className="flex flex-col gap-1.5 text-sm">
            <span className={LABEL_CLASS}>{t('uxSettings.speaking.correctionLabel')}</span>
            <SegmentedControl
              semantics="radio"
              fullWidth
              ariaLabel={t('uxSettings.speaking.correctionLabel')}
              value={ux.correctionLevel}
              onChange={(level) => {
                void apply({ correctionLevel: level });
              }}
              options={[
                { value: 'none', label: t('uxSettings.speaking.correctionNone') },
                { value: 'light', label: t('uxSettings.speaking.correctionLight') },
                { value: 'thorough', label: t('uxSettings.speaking.correctionThorough') },
              ]}
            />
            <span className="text-xs text-[var(--text-secondary)]">
              {t('uxSettings.speaking.correctionHint')}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 text-sm">
            <span className={LABEL_CLASS}>{t('uxSettings.speaking.vadLabel')}</span>
            <SegmentedControl
              semantics="radio"
              fullWidth
              ariaLabel={t('uxSettings.speaking.vadLabel')}
              value={vadValue}
              onChange={(ms) => {
                void apply({ vadSilenceMs: ms });
              }}
              options={[
                { value: 1200, label: t('uxSettings.speaking.vadFast') },
                { value: 2500, label: t('uxSettings.speaking.vadRelaxed') },
              ]}
            />
            <span className="text-xs text-[var(--text-secondary)]">
              {t('uxSettings.speaking.vadHint')}
            </span>
          </div>
        </div>
      </div>
    </SettingsGroup>
  );
}
