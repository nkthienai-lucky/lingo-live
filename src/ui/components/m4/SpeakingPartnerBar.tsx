import { Loader2, Play, Volume2, X } from 'lucide-react';
import { InlineAlert } from '../ui/InlineAlert';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiPaceStyle,
  CorrectionIntensity,
  LanguageCode,
  PersonaMood,
} from '../../../core/storage/types';
import '../../../locales/lazy/home';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { formatUiError } from '../../utils/formatUiError';
import { useSessionStore } from '../../../state/sessionStore';
import { startVoicePreview, type VoicePreviewHandle } from '../../../state/voicePreview';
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

const CORRECTION_VALUES: ReadonlyArray<CorrectionIntensity> = ['gentle', 'balanced', 'strict'];
const PACE_VALUES: ReadonlyArray<AiPaceStyle> = ['slow_clear', 'natural', 'fast_challenging'];
const MOOD_VALUES: ReadonlyArray<PersonaMood> = ['friendly', 'busy', 'skeptical'];

function voiceDescriptions(): Record<string, string> {
  return {
    Aoede: t('uxHome.partnerBar.voices.Aoede'),
    Charon: t('uxHome.partnerBar.voices.Charon'),
    Fenrir: t('uxHome.partnerBar.voices.Fenrir'),
    Kore: t('uxHome.partnerBar.voices.Kore'),
    Puck: t('uxHome.partnerBar.voices.Puck'),
    Leda: t('uxHome.partnerBar.voices.Leda'),
    Orus: t('uxHome.partnerBar.voices.Orus'),
    Zephyr: t('uxHome.partnerBar.voices.Zephyr'),
  };
}

const COACH_PRESETS: ReadonlyArray<{
  id: 'gentle_tutor' | 'natural_native' | 'strict_interviewer';
  correction: CorrectionIntensity;
  pace: AiPaceStyle;
  mood: PersonaMood;
  voice: string;
}> = [
  {
    id: 'gentle_tutor',
    correction: 'gentle',
    pace: 'slow_clear',
    mood: 'friendly',
    voice: 'Aoede',
  },
  {
    id: 'natural_native',
    correction: 'balanced',
    pace: 'natural',
    mood: 'friendly',
    voice: 'Puck',
  },
  {
    id: 'strict_interviewer',
    correction: 'strict',
    pace: 'fast_challenging',
    mood: 'skeptical',
    voice: 'Charon',
  },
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
  const hasActiveKey = useAppStore((st) =>
    st.apiKeys.some((k) => k.id === st.activeKeyId || k.isActive),
  );
  const isSessionIdle = useSessionStore((st) => st.sessionState === 'Idle');
  const canPreview = hasActiveKey && isSessionIdle;
  const [previewState, setPreviewState] = useState<'idle' | 'loading'>('idle');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewRef = useRef<VoicePreviewHandle | null>(null);

  const cancelPreview = useCallback(() => {
    previewRef.current?.cancel();
    previewRef.current = null;
    setPreviewState('idle');
  }, []);

  // Closing the sheet (unmount), changing voice/language or a session starting releases the socket + audio.
  useEffect(() => {
    return () => {
      previewRef.current?.cancel();
      previewRef.current = null;
    };
  }, []);
  useEffect(() => {
    if (!canPreview) {
      cancelPreview();
    }
  }, [canPreview, cancelPreview]);

  const handlePreview = () => {
    // Synchronous part of the click: `startVoicePreview` unlocks the AudioContext before any await.
    cancelPreview();
    setPreviewError(null);
    const handle = startVoicePreview({ voice: currentVoice, language: activeLanguage });
    previewRef.current = handle;
    setPreviewState('loading');
    handle.done
      .catch((err) => {
        if (previewRef.current === handle) {
          setPreviewError(formatUiError(err));
        }
      })
      .finally(() => {
        if (previewRef.current === handle) {
          previewRef.current = null;
          setPreviewState('idle');
        }
      });
  };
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
      aria-label={t('uxHome.partnerBar.sectionLabel')}
      data-testid="speaking-partner-bar"
      className="flex flex-col gap-3 rounded-xl border border-[var(--border-chip)] bg-[var(--bg-recessed)] p-3"
    >
      <div
        role="group"
        aria-label={t('uxHome.partnerBar.presetsLabel')}
        className="flex flex-col gap-1.5 sm:flex-row sm:items-center"
      >
        <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[var(--text-secondary)] sm:mr-1">
          {t('uxHome.partnerBar.presetsTitle')}
        </span>
        <div className="grid w-full grid-cols-1 gap-1.5 sm:flex-1 sm:grid-cols-3">
          {COACH_PRESETS.map((preset) => {
            const isActive =
              activeCorrection === preset.correction &&
              activePace === preset.pace &&
              activeMood === preset.mood;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`partner-preset-${preset.id}`}
                aria-pressed={isActive}
                disabled={disabled}
                title={t(`uxHome.partnerBar.presets.${preset.id}.hint`)}
                onClick={() =>
                  applySetting({
                    correctionIntensity: preset.correction,
                    aiPaceStyle: preset.pace,
                    personaMood: preset.mood,
                    voiceByLanguage: {
                      ...settings.voiceByLanguage,
                      [activeLanguage]: preset.voice,
                    },
                  })
                }
                className={`lingo-press lingo-focusable flex min-h-11 w-full items-center justify-center rounded-xl border px-2.5 py-1.5 text-center text-xs font-medium disabled:opacity-50 sm:px-3 sm:text-xs ${
                  isActive
                    ? 'border-[var(--accent-text)] bg-[var(--tint-brand-bg)] font-semibold text-[var(--accent-text)]'
                    : 'border-[var(--border-chip)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-control-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t(`uxHome.partnerBar.presets.${preset.id}.label`)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('uxHome.partnerBar.correction')}
          </span>
          <SegmentedControl
            ariaLabel={t('uxHome.partnerBar.correction')}
            size="sm"
            fullWidth
            value={activeCorrection}
            onChange={(value) => applySetting({ correctionIntensity: value })}
            options={CORRECTION_VALUES.map((value) => ({
              value,
              label: t(`uxHome.setup.partner.correction.${value}`),
              testId: `partner-correction-${value}`,
              disabled,
            }))}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('uxHome.partnerBar.pace')}
          </span>
          <SegmentedControl
            ariaLabel={t('uxHome.partnerBar.pace')}
            size="sm"
            fullWidth
            value={activePace}
            onChange={(value) => applySetting({ aiPaceStyle: value })}
            options={PACE_VALUES.map((value) => ({
              value,
              label: t(`uxHome.setup.partner.pace.${value}`),
              testId: `partner-pace-${value}`,
              disabled,
            }))}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {t('uxHome.partnerBar.mood')}
          </span>
          <SegmentedControl
            ariaLabel={t('uxHome.partnerBar.mood')}
            size="sm"
            fullWidth
            value={activeMood}
            onChange={(value) => applySetting({ personaMood: value })}
            options={MOOD_VALUES.map((value) => ({
              value,
              label: t(`uxHome.setup.partner.mood.${value}`),
              testId: `partner-mood-${value}`,
              disabled,
            }))}
          />
        </div>

        <label className="flex min-w-0 flex-col gap-1.5 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            {t('uxHome.partnerBar.voice', { language: activeLanguage.toUpperCase() })}
          </span>
          <SelectField
            icon={<Volume2 className="h-3.5 w-3.5" />}
            selectClassName="h-11 text-xs"
            aria-label={t('uxHome.partnerBar.voice', { language: activeLanguage.toUpperCase() })}
            data-testid="partner-voice-select"
            value={currentVoice}
            disabled={disabled}
            optionDescriptions={voiceDescriptions()}
            onChange={(e) => {
              const nextVoice = e.target.value;
              cancelPreview();
              setPreviewError(null);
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
          {canPreview && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="partner-voice-preview-btn"
                  aria-busy={previewState === 'loading'}
                  onClick={previewState === 'loading' ? cancelPreview : handlePreview}
                  className="lingo-press lingo-focusable inline-flex min-h-11 items-center gap-1.5 self-start rounded-xl border border-[var(--border-control)] bg-[var(--surface-control)] px-3 text-xs font-semibold text-[var(--text-primary)]"
                >
                  {previewState === 'loading' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      {t('uxHome.setup.partner.previewLoading')}
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{t('uxHome.setup.partner.previewCancel')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('uxHome.setup.partner.preview', { voice: currentVoice })}
                    </>
                  )}
                </button>
              </div>
              {previewError && (
                <InlineAlert
                  tone="danger"
                  className="text-xs"
                  data-testid="partner-voice-preview-error"
                >
                  {previewError}
                </InlineAlert>
              )}
            </div>
          )}
        </label>
      </div>

      {saveError && (
        <InlineAlert tone="danger" className="text-xs">
          {saveError}
        </InlineAlert>
      )}
    </section>
  );
}

export default SpeakingPartnerBar;
