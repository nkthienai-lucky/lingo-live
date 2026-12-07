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
      className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-recessed)] p-3"
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--state-ai-speaking)]">
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Bạn đối thoại AI</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Mức sửa lỗi</span>
          <div
            role="group"
            aria-label="Mức sửa lỗi"
            className="inline-flex w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] p-0.5"
          >
            {CORRECTION_OPTIONS.map((opt) => {
              const selected = activeCorrection === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  data-testid={`partner-correction-${opt.value}`}
                  onClick={() => applySetting({ correctionIntensity: opt.value })}
                  className={`min-h-10 flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                    selected
                      ? 'bg-[var(--accent-solid-bg)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Tốc độ AI</span>
          <div
            role="group"
            aria-label="Tốc độ AI"
            className="inline-flex w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] p-0.5"
          >
            {PACE_OPTIONS.map((opt) => {
              const selected = activePace === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  data-testid={`partner-pace-${opt.value}`}
                  onClick={() => applySetting({ aiPaceStyle: opt.value })}
                  className={`min-h-10 flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                    selected
                      ? 'bg-[var(--accent-solid-bg)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Tính cách AI</span>
          <div
            role="group"
            aria-label="Tính cách AI"
            className="inline-flex w-full rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] p-0.5"
          >
            {MOOD_OPTIONS.map((opt) => {
              const selected = activeMood === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  data-testid={`partner-mood-${opt.value}`}
                  onClick={() => applySetting({ personaMood: opt.value })}
                  className={`min-h-10 flex-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-50 ${
                    selected
                      ? 'bg-[var(--accent-solid-bg)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex min-w-0 flex-col gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Giọng đọc ({activeLanguage.toUpperCase()})</span>
          </span>
          <select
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
            className="min-h-11 rounded-lg border border-[var(--border-control)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] disabled:opacity-60"
          >
            {voiceOptions.map((voice) => (
              <option key={voice} value={voice}>
                {voice}
              </option>
            ))}
          </select>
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
