import type { LanguageCode, LanguageProfile, TrackId } from '../../../core/storage/types';
import { t } from '../../../locales';
import type { M1PracticeMode } from '../../../state/appStore';
import { formatLanguageName, formatTrainingModeLabel } from '../../utils/languageHelpers';
import { SelectField } from '../ui/SelectField';
import { SETUP_MODES, type DraftOptions, type SetupDraft } from './useSetupAxes';

const TRACK_LABELS = {
  beginner: 'components.quickSetupBar.tracks.beginner',
  everyday: 'components.quickSetupBar.tracks.everyday',
  workplace: 'components.quickSetupBar.tracks.workplace',
  exam: 'components.quickSetupBar.tracks.exam',
  byo: 'components.quickSetupBar.tracks.byo',
} as const satisfies Record<TrackId, string>;

function modeDescriptions(): Record<string, string> {
  return {
    roleplay: t('uxHome.setup.modeDescription.roleplay'),
    coach: t('uxHome.setup.modeDescription.coach'),
    shadowing: t('uxHome.setup.modeDescription.shadowing'),
    diary: t('uxHome.setup.modeDescription.diary'),
    drill_432: t('uxHome.setup.modeDescription.drill_432'),
    debate: t('uxHome.setup.modeDescription.debate'),
    interpret: t('uxHome.setup.modeDescription.interpret'),
    reflex: t('uxHome.setup.modeDescription.reflex'),
    pronunciation: t('uxHome.setup.modeDescription.pronunciation'),
    retell: t('uxHome.setup.modeDescription.retell'),
  };
}

export interface LanguageTrackBandPickerProps {
  draft: SetupDraft;
  options: DraftOptions;
  profiles: ReadonlyArray<LanguageProfile>;
  onChange: (patch: Partial<SetupDraft>) => void;
}

/** The four setup axes (language, topic track, target band, mode) as controlled selects. */
export function LanguageTrackBandPicker({
  draft,
  options,
  profiles,
  onChange,
}: LanguageTrackBandPickerProps) {
  const isExamTrack = draft.track === 'exam';
  const bands = options.bands.includes(draft.band) ? options.bands : [draft.band, ...options.bands];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {t('components.quickSetupBar.languageLabel')}
        </span>
        <SelectField
          aria-label={t('components.quickSetupBar.languageLabel')}
          value={draft.language}
          onChange={(e) => onChange({ language: e.target.value as LanguageCode })}
        >
          {profiles.map((profile) => (
            <option key={profile.code} value={profile.code}>
              {profile.code.toUpperCase()} — {formatLanguageName(profile)}
            </option>
          ))}
        </SelectField>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {t('components.quickSetupBar.trackLabel')}
        </span>
        <SelectField
          aria-label={t('components.quickSetupBar.trackLabel')}
          value={draft.track}
          onChange={(e) => onChange({ track: e.target.value as TrackId })}
        >
          {options.tracks.map((track) => (
            <option
              key={track}
              value={track}
              disabled={track === 'exam' && options.exams.length === 0}
            >
              {t(TRACK_LABELS[track])}
            </option>
          ))}
        </SelectField>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {t('components.quickSetupBar.bandLabel')}
        </span>
        <SelectField
          aria-label={t('components.quickSetupBar.bandLabel')}
          value={draft.band}
          onChange={(e) => onChange({ band: e.target.value })}
        >
          {bands.map((band) => (
            <option key={band} value={band} disabled={!options.bands.includes(band)}>
              {band}
            </option>
          ))}
        </SelectField>
      </label>

      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {t('components.quickSetupBar.modeLabel')}
        </span>
        <SelectField
          aria-label={t('components.quickSetupBar.modeLabel')}
          value={isExamTrack ? 'exam_sim' : draft.mode}
          disabled={isExamTrack}
          optionDescriptions={isExamTrack ? undefined : modeDescriptions()}
          onChange={(e) => onChange({ mode: e.target.value as M1PracticeMode })}
        >
          {isExamTrack ? (
            <option value="exam_sim">{t('components.quickSetupBar.modes.exam_sim')}</option>
          ) : (
            SETUP_MODES.map((modeId) => (
              <option key={modeId} value={modeId}>
                {formatTrainingModeLabel(modeId)}
              </option>
            ))
          )}
        </SelectField>
      </label>
    </div>
  );
}
