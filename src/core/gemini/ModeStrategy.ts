import type { TrainingMode } from '../storage/types';
import type { LiveSetupOptions } from './LiveWsClient';

/** Translation configuration extension used by `Live Interpret` (`BR-30`). */
export interface TranslationConfig {
  targetLanguageCode: string;
  echoTargetLanguage: boolean;
}

/** Setup options patch produced by a mode strategy for `LiveWsClient`. */
export type ModeSetupPatch = Partial<LiveSetupOptions> & {
  translationConfig?: TranslationConfig;
};

/** Strategy contract defining protocol caps, VAD defaults, and setup overrides per `TrainingMode`. */
export interface ModeStrategy {
  readonly mode: TrainingMode;
  readonly tpmLimit: number;
  readonly allowClientContent: boolean;
  readonly disableAutoVadDefault: boolean;
  buildSetupPatch(opts?: { targetBcp47?: string }): ModeSetupPatch;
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
    disableAutoVadDefault: false,
  },
  debate: {
    tpmLimit: DEFAULT_TPM_LIMIT,
    allowClientContent: true,
    disableAutoVadDefault: false,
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
    buildSetupPatch(opts?: { targetBcp47?: string }): ModeSetupPatch {
      const patch: ModeSetupPatch = {
        tpmLimit: rule.tpmLimit,
        allowClientContent: rule.allowClientContent,
        disableAutoVad: rule.disableAutoVadDefault,
      };

      if (rule.includeTranslationConfig) {
        const targetLanguageCode = opts?.targetBcp47?.trim() || DEFAULT_TRANSLATE_TARGET_BCP47;
        patch.translationConfig = {
          targetLanguageCode,
          echoTargetLanguage: true,
        };
      }

      return patch;
    },
  };
}
