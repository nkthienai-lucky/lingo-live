import type { TrainingMode } from '../storage/types';
import type { LiveSetupOptions, TranslationConfig } from './LiveWsClient';

export type { TranslationConfig };

/** Setup options patch produced by a mode strategy for `LiveWsClient`. */
export type ModeSetupPatch = Partial<LiveSetupOptions> & {
  translationConfig?: TranslationConfig;
};

export type InterpretDirection = 'to_target' | 'to_vi';

/** Strategy contract defining protocol caps, VAD defaults, and setup overrides per `TrainingMode`. */
export interface ModeStrategy {
  readonly mode: TrainingMode;
  readonly tpmLimit: number;
  readonly allowClientContent: boolean;
  readonly disableAutoVadDefault: boolean;
  buildSetupPatch(opts?: {
    targetBcp47?: string;
    interpretDirection?: InterpretDirection;
  }): ModeSetupPatch;
  onTurnComplete?: () => void;
}

interface ModeRule {
  tpmLimit: number;
  allowClientContent: boolean;
  disableAutoVadDefault: boolean;
  includeTranslationConfig?: boolean;
}

const DEFAULT_TPM_LIMIT = 65_000;
const INTERPRET_TPM_LIMIT = 20_000;
const DEFAULT_TRANSLATE_TARGET_BCP47 = 'en-US';

const MODE_RULES: Record<TrainingMode, ModeRule> = {
  roleplay: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: false,
  },
  coach: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: false,
  },
  exam_sim: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: true,
  },
  shadowing: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: true,
  },
  interpret: {
    tpmLimit: INTERPRET_TPM_LIMIT,
    allowClientContent: false,
    disableAutoVadDefault: false,
    includeTranslationConfig: true,
  },
  placement: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: false,
  },
  diary: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: true,
  },
  drill_432: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: true,
  },
  debate: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: false,
  },
  reflex: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: false,
  },
  pronunciation: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: true,
  },
  retell: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: true,
  },
};

/** Creates a `ModeStrategy` enforcing TPM limits, clientContent gates, and VAD defaults for `mode`. */
export function createModeStrategy(mode: TrainingMode): ModeStrategy {
  const rule = MODE_RULES[mode];

  return {
    mode,
    tpmLimit: rule.tpmLimit,
    allowClientContent: rule.allowClientContent,
    disableAutoVadDefault: rule.disableAutoVadDefault,
    buildSetupPatch(opts?: {
      targetBcp47?: string;
      interpretDirection?: InterpretDirection;
    }): ModeSetupPatch {
      const patch: ModeSetupPatch = {
        tpmLimit: rule.tpmLimit,
        allowClientContent: rule.allowClientContent,
        disableAutoVad: rule.disableAutoVadDefault,
      };

      if (rule.includeTranslationConfig) {
        const direction = opts?.interpretDirection ?? 'to_target';
        const targetLanguageCode =
          direction === 'to_vi'
            ? 'vi-VN'
            : opts?.targetBcp47?.trim() || DEFAULT_TRANSLATE_TARGET_BCP47;
        patch.translationConfig = {
          targetLanguageCode,
          echoTargetLanguage: true,
        };
        patch.omitInputLanguageCodes = true;
        patch.compressionTriggerTokens = '14000';
        patch.slidingWindowTargetTokens = '10000';
      }

      return patch;
    },
  };
}
