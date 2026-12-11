import { Accessibility } from 'lucide-react';
import type { ReactNode } from 'react';
import { InlineAlert } from '../ui/InlineAlert';
import {
  resolveUxSettings,
  UX_V2_SETTINGS_DEFAULTS,
} from '../../../core/storage/uxSettingsDefaults';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SettingsGroup } from './SettingsGroup';
import { SwitchRow } from './SwitchRow';
import { usePreferenceUpdate } from './usePreferenceUpdate';

/** The accessibility preferences that have a default; a row counts as "changed" when it differs. */
const A11Y_KEYS = [
  'singleKeyShortcuts',
  'transcriptFontScale',
  'hapticsEnabled',
  'motionPreference',
  'drillTimeExtension',
  'srAnnouncements',
  'confirmEndSession',
  'celebrationsEnabled',
] as const;

function ChoiceRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-[var(--text-primary)]">{label}</span>
      {children}
      {hint && <span className="text-xs text-[var(--text-secondary)]">{hint}</span>}
    </div>
  );
}

/**
 * "Trợ năng" (`UX-XC-47`): Tap-to-Toggle PTT, single-key shortcuts (WCAG 2.1.4), motion, transcript
 * size, haptics, SR announcements, practice time extension and end-session confirmation.
 */
export function AccessibilitySection() {
  const settings = useAppStore((s) => s.settings);
  const ux = resolveUxSettings(settings);
  const { apply, error } = usePreferenceUpdate();
  const changed =
    (settings.a11yTapToTogglePtt ? 1 : 0) +
    A11Y_KEYS.filter((key) => ux[key] !== UX_V2_SETTINGS_DEFAULTS[key]).length;

  return (
    <SettingsGroup
      id="a11y"
      icon={Accessibility}
      summary={
        changed === 0
          ? t('uxSettings.summary.a11yDefault')
          : t('uxSettings.summary.a11yChanged', { count: changed })
      }
      title={t('uxSettings.groups.a11y.title')}
      description={t('uxSettings.groups.a11y.desc')}
    >
      <div className="flex flex-col gap-4">
        {error && (
          <InlineAlert tone="danger" className="text-xs">
            {error}
          </InlineAlert>
        )}

        <SwitchRow
          label={t('uxSettings.a11y.tapToggle')}
          hint={t('uxSettings.a11y.tapToggleHint')}
          checked={settings.a11yTapToTogglePtt}
          onChange={(next) => void apply({ a11yTapToTogglePtt: next })}
        />
        <SwitchRow
          label={t('uxSettings.a11y.singleKey')}
          hint={t('uxSettings.a11y.singleKeyHint')}
          checked={ux.singleKeyShortcuts}
          onChange={(next) => void apply({ singleKeyShortcuts: next })}
        />
        <SwitchRow
          label={t('uxSettings.a11y.haptics')}
          hint={t('uxSettings.a11y.hapticsHint')}
          checked={ux.hapticsEnabled}
          onChange={(next) => void apply({ hapticsEnabled: next })}
        />
        <SwitchRow
          label={t('uxSettings.a11y.celebrations')}
          hint={t('uxSettings.a11y.celebrationsHint')}
          checked={ux.celebrationsEnabled}
          onChange={(next) => void apply({ celebrationsEnabled: next })}
        />
        <SwitchRow
          label={t('uxSettings.a11y.confirmEnd')}
          hint={t('uxSettings.a11y.confirmEndHint')}
          checked={ux.confirmEndSession}
          onChange={(next) => void apply({ confirmEndSession: next })}
        />

        <ChoiceRow label={t('uxSettings.a11y.motion')}>
          <SegmentedControl
            semantics="radio"
            fullWidth
            ariaLabel={t('uxSettings.a11y.motion')}
            value={ux.motionPreference}
            onChange={(value) => void apply({ motionPreference: value })}
            options={[
              { value: 'system', label: t('uxSettings.a11y.motionSystem') },
              { value: 'reduce', label: t('uxSettings.a11y.motionReduce') },
            ]}
          />
        </ChoiceRow>

        <ChoiceRow label={t('uxSettings.a11y.fontScale')}>
          <SegmentedControl
            semantics="radio"
            fullWidth
            ariaLabel={t('uxSettings.a11y.fontScale')}
            value={ux.transcriptFontScale}
            onChange={(value) => void apply({ transcriptFontScale: value })}
            options={[
              { value: 'sm', label: t('uxSettings.a11y.fontSm') },
              { value: 'md', label: t('uxSettings.a11y.fontMd') },
              { value: 'lg', label: t('uxSettings.a11y.fontLg') },
            ]}
          />
        </ChoiceRow>

        <ChoiceRow label={t('uxSettings.a11y.srLevel')}>
          <SegmentedControl
            semantics="radio"
            fullWidth
            ariaLabel={t('uxSettings.a11y.srLevel')}
            value={ux.srAnnouncements}
            onChange={(value) => void apply({ srAnnouncements: value })}
            options={[
              { value: 'off', label: t('uxSettings.a11y.srOff') },
              { value: 'short', label: t('uxSettings.a11y.srShort') },
              { value: 'full', label: t('uxSettings.a11y.srFull') },
            ]}
          />
        </ChoiceRow>

        <ChoiceRow
          label={t('uxSettings.a11y.timeExtension')}
          hint={t('uxSettings.a11y.timeExtensionHint')}
        >
          <SegmentedControl
            semantics="radio"
            fullWidth
            ariaLabel={t('uxSettings.a11y.timeExtension')}
            value={ux.drillTimeExtension}
            onChange={(value) => void apply({ drillTimeExtension: value })}
            options={[
              { value: 1, label: t('uxSettings.a11y.timeNormal') },
              { value: 1.5, label: t('uxSettings.a11y.timeX15') },
              { value: 2, label: t('uxSettings.a11y.timeX2') },
            ]}
          />
        </ChoiceRow>
      </div>
    </SettingsGroup>
  );
}
