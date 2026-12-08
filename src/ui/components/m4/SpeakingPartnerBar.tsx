import { SlidersHorizontal, Volume2 } from 'lucide-react';
import { useState } from 'react';
import type {
  AiPaceStyle,
  CorrectionIntensity,
  LanguageCode,
  PersonaMood,
} from '../../../core/storage/types';
import { useAppStore } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';
import { SegmentedControl } from '../ui/SegmentedControl';
import { SelectField } from '../ui/SelectField';

const LIVE_VOICES = [
  'Aoede',
  'Charon',
  'Fenrir',
  'Kore',
  'Puck',
  'Leda',
  'Orus',
  'Zephyr',
] as const;

const CORRECTION_OPTIONS: ReadonlyArray<{ value: CorrectionIntensity; label: string }> = [
  { value: 'gentle', label: 'Nhẹ' },
  { value: 'balanced', label: 'Cân bằng' },
  { value: 'strict', label: 'Gắt' },
];

const PACE_OPTIONS: ReadonlyArray<{ value: AiPaceStyle; label: string }> = [
  { value: 'slow_clear', label: 'Chậm rõ' },
  { value: 'natural', label: 'Tự nhiên' },
  { value: 'fast_challenging', label: 'Nhanh' },
];

const MOOD_OPTIONS: ReadonlyArray<{ value: PersonaMood; label: string }> = [
  { value: 'friendly', label: 'Thân thiện' },
  { value: 'busy', label: 'Bận rộn' },
  { value: 'skeptical', label: 'Khó tính' },
];

export interface SpeakingPartnerBarProps {
  activeLanguage: LanguageCode;
  defaultVoiceName?: string;
  disabled?: boolean;
}

/**
 * Lazy-loaded Speaking Partner Controls (`SPEC-P4-M4` §4.2):
 * lets learners adjust `correctionIntensity`, `aiPaceStyle`, `personaMood`,
 * and per-language Live `voiceByLanguage` directly from the Speaking setup bar.
 */
export function SpeakingPartnerBar({
  activeLanguage,
  defaultVoiceName = 'Aoede',
  disabled = false,
}: SpeakingPartnerBarProps) {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [saveError, setSaveError] = useState<string | null>(null);

  const activeCorrection = settings.correctionIntensity ?? 'balanced';
  const activePace = settings.aiPaceStyle ?? 'natural';
  const activeMood = settings.personaMood ?? 'friendly';
  const currentVoice = settings.voiceByLanguage?.[activeLanguage] || defaultVoiceName || 'Aoede';
  const voiceOptions = LIVE_VOICES.includes(currentVoice as (typeof LIVE_VOICES)[number])
    ? [...LIVE_VOICES]
    : [currentVoice, ...LIVE_VOICES];

  const applySetting = (patch: Parameters<typeof updateSettings>[0]) => {
    if (disabled) {
      return;
    }
    setSaveError(null);
    void updateSettings(patch).catch((err) => {
      setSaveError(formatUiError(err));
    });
  };

  return (
    <section
      aria-label="Tùy chỉnh bạn đối thoại AI"
      data-testid="speaking-partner-bar"
      className="flex flex-col gap-3 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-3"
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--state-ai-speaking)]">
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Bạn đối thoại AI</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Mức sửa lỗi</span>
          <SegmentedControl
            ariaLabel="Mức sửa lỗi"
            size="sm"
            fullWidth
            value={activeCorrection}
            onChange={(value) => applySetting({ correctionIntensity: value })}
            options={CORRECTION_OPTIONS.map((opt) => ({
              value: opt.value,
              label: opt.label,
              testId: `partner-correction-${opt.value}`,
              disabled,
            }))}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Tốc độ AI</span>
          <SegmentedControl
            ariaLabel="Tốc độ AI"
            size="sm"
            fullWidth
            value={activePace}
            onChange={(value) => applySetting({ aiPaceStyle: value })}
            options={PACE_OPTIONS.map((opt) => ({
              value: opt.value,
              label: opt.label,
              testId: `partner-pace-${opt.value}`,
              disabled,
            }))}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Tính cách AI</span>
          <SegmentedControl
            ariaLabel="Tính cách AI"
            size="sm"
            fullWidth
            value={activeMood}
            onChange={(value) => applySetting({ personaMood: value })}
            options={MOOD_OPTIONS.map((opt) => ({
              value: opt.value,
              label: opt.label,
              testId: `partner-mood-${opt.value}`,
              disabled,
            }))}
          />
        </div>

        <label className="flex min-w-0 flex-col gap-1.5 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            Giọng đọc ({activeLanguage.toUpperCase()})
          </span>
          <SelectField
            icon={<Volume2 className="h-3.5 w-3.5" />}
            selectClassName="h-11 text-xs"
            aria-label={`Giọng đọc (${activeLanguage.toUpperCase()})`}
            data-testid="partner-voice-select"
            value={currentVoice}
            disabled={disabled}
            onChange={(e) => {
              const nextVoice = e.target.value;
              applySetting({
                voiceByLanguage: {
                  ...settings.voiceByLanguage,
                  [activeLanguage]: nextVoice,
                },
              });
            }}
          >
            {voiceOptions.map((voice) => (
              <option key={voice} value={voice}>
                {voice}
              </option>
            ))}
          </SelectField>
        </label>
      </div>

      {saveError && (
        <p role="alert" className="text-xs font-medium text-[var(--state-recording)]">
          {saveError}
        </p>
      )}
    </section>
  );
}

export default SpeakingPartnerBar;
