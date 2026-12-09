import errCopy from '../../locales/vi/err.json';

export type ErrorSeverity = 'FATAL' | 'RECOVERABLE' | 'DEGRADED' | 'INFO';

export type RecoveryAction =
  | 'SWITCH_KEY'
  | 'SELECT_MODEL'
  | 'RETRY'
  | 'CONFIGURE_SYNC'
  | 'OPEN_HTTPS'
  | 'REQUEST_MIC'
  | 'RELOAD_PWA'
  | 'EXPORT_BACKUP'
  | 'NONE';

export type LingoErrorCode =
  // AUTH (101–105)
  | 'LL-AUTH-101'
  | 'LL-AUTH-102'
  | 'LL-AUTH-103'
  | 'LL-AUTH-104'
  | 'LL-AUTH-105'
  // NET (201–207)
  | 'LL-NET-201'
  | 'LL-NET-202'
  | 'LL-NET-203'
  | 'LL-NET-204'
  | 'LL-NET-205'
  | 'LL-NET-206'
  | 'LL-NET-207'
  // AUD (301–308)
  | 'LL-AUD-301'
  | 'LL-AUD-302'
  | 'LL-AUD-303'
  | 'LL-AUD-304'
  | 'LL-AUD-305'
  | 'LL-AUD-306'
  | 'LL-AUD-307'
  | 'LL-AUD-308'
  // LIVE (401–406)
  | 'LL-LIVE-401'
  | 'LL-LIVE-402'
  | 'LL-LIVE-403'
  | 'LL-LIVE-404'
  | 'LL-LIVE-405'
  | 'LL-LIVE-406'
  // EVAL (501–506)
  | 'LL-EVAL-501'
  | 'LL-EVAL-502'
  | 'LL-EVAL-503'
  | 'LL-EVAL-504'
  | 'LL-EVAL-505'
  | 'LL-EVAL-506'
  // DB (601–607)
  | 'LL-DB-601'
  | 'LL-DB-602'
  | 'LL-DB-603'
  | 'LL-DB-604'
  | 'LL-DB-605'
  | 'LL-DB-606'
  | 'LL-DB-607'
  // CNT (701–707)
  | 'LL-CNT-701'
  | 'LL-CNT-702'
  | 'LL-CNT-703'
  | 'LL-CNT-704'
  | 'LL-CNT-705'
  | 'LL-CNT-706'
  | 'LL-CNT-707'
  // SYNC (801–805)
  | 'LL-SYNC-801'
  | 'LL-SYNC-802'
  | 'LL-SYNC-803'
  | 'LL-SYNC-804'
  | 'LL-SYNC-805';

export type SafeContextValue = string | number | boolean;

export interface AppError {
  code: LingoErrorCode;
  severity: ErrorSeverity;
  retryable: boolean;
  messageKey?: string;
  userMessageVi: string;
  recoveryAction: RecoveryAction;
  httpStatus?: number;
  wsCloseCode?: number;
  /** NEVER include apiKey, raw URL (?key=), transcript, or API response body */
  safeContext?: Record<string, SafeContextValue>;
}

export type ErrorCatalogEntry = Omit<
  AppError,
  'code' | 'httpStatus' | 'wsCloseCode' | 'safeContext'
>;

const CATALOG_META: Record<LingoErrorCode, Omit<ErrorCatalogEntry, 'userMessageVi'>> = {
  // 3.1 AUTH
  'LL-AUTH-101': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.auth.no_active_key',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-AUTH-102': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.auth.invalid_key',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-AUTH-103': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.auth.webcrypto_failed',
    recoveryAction: 'EXPORT_BACKUP',
  },
  'LL-AUTH-104': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.auth.native_keystore_failed',
    recoveryAction: 'RETRY',
  },
  'LL-AUTH-105': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.auth.wrong_backup_passphrase',
    recoveryAction: 'RETRY',
  },

  // 3.2 NET
  'LL-NET-201': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.offline',
    recoveryAction: 'RETRY',
  },
  'LL-NET-202': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.ws_disconnected',
    recoveryAction: 'RETRY',
  },
  'LL-NET-203': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.goaway_timeout',
    recoveryAction: 'RETRY',
  },
  'LL-NET-204': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.rest_timeout',
    recoveryAction: 'RETRY',
  },
  'LL-NET-205': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.net.rate_limit',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-NET-206': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.server_overloaded',
    recoveryAction: 'RETRY',
  },
  'LL-NET-207': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.net.model_not_found',
    recoveryAction: 'SELECT_MODEL',
  },

  // 3.3 AUD
  'LL-AUD-301': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.aud.insecure_context',
    recoveryAction: 'OPEN_HTTPS',
  },
  'LL-AUD-302': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.aud.mic_denied',
    recoveryAction: 'REQUEST_MIC',
  },
  'LL-AUD-303': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.aud.mic_not_found',
    recoveryAction: 'REQUEST_MIC',
  },
  'LL-AUD-304': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.aud.context_interrupted',
    recoveryAction: 'RETRY',
  },
  'LL-AUD-305': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.aud.worklet_load_failed',
    recoveryAction: 'RELOAD_PWA',
  },
  'LL-AUD-306': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.aud.system_interruption',
    recoveryAction: 'RETRY',
  },
  'LL-AUD-307': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.aud.empty_turn',
    recoveryAction: 'NONE',
  },
  'LL-AUD-308': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.aud.turn_max_duration',
    recoveryAction: 'NONE',
  },

  // 3.4 LIVE
  'LL-LIVE-401': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.live.setup_timeout',
    recoveryAction: 'RETRY',
  },
  'LL-LIVE-402': {
    severity: 'INFO',
    retryable: true,
    messageKey: 'err.live.proactive_silence',
    recoveryAction: 'RETRY',
  },
  'LL-LIVE-403': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.live.tpm_warning',
    recoveryAction: 'NONE',
  },
  'LL-LIVE-404': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.live.tpm_exceeded',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-LIVE-405': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.live.resumption_not_resumable',
    recoveryAction: 'NONE',
  },
  'LL-LIVE-406': {
    severity: 'DEGRADED',
    retryable: false,
    messageKey: 'err.live.malformed_server_frame',
    recoveryAction: 'NONE',
  },

  // 3.5 EVAL
  'LL-EVAL-501': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.eval.audio_trimmed',
    recoveryAction: 'NONE',
  },
  'LL-EVAL-502': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.eval.schema_mismatch',
    recoveryAction: 'RETRY',
  },
  'LL-EVAL-503': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.eval.rate_limited_fallback',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-EVAL-504': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.eval.audio_unsupported',
    recoveryAction: 'SELECT_MODEL',
  },
  'LL-EVAL-505': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.eval.no_valid_turns',
    recoveryAction: 'NONE',
  },
  'LL-EVAL-506': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.eval.unavailable_fallback',
    recoveryAction: 'RETRY',
  },

  // 3.6 DB
  'LL-DB-601': {
    severity: 'DEGRADED',
    retryable: false,
    messageKey: 'err.db.versionless_rollback',
    recoveryAction: 'NONE',
  },
  'LL-DB-602': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.db.blocked',
    recoveryAction: 'RETRY',
  },
  'LL-DB-603': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.db.quota_exceeded',
    recoveryAction: 'EXPORT_BACKUP',
  },
  'LL-DB-604': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.db.fifo_cleaned',
    recoveryAction: 'NONE',
  },
  'LL-DB-605': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.db.invalid_import_schema',
    recoveryAction: 'EXPORT_BACKUP',
  },
  'LL-DB-606': {
    severity: 'FATAL',
    retryable: true,
    messageKey: 'err.db.sqlite_init_failed',
    recoveryAction: 'RETRY',
  },
  'LL-DB-607': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.db.missing_core_stores',
    recoveryAction: 'EXPORT_BACKUP',
  },

  // 3.7 CNT
  'LL-CNT-701': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.cnt.pack_fetch_failed',
    recoveryAction: 'RETRY',
  },
  'LL-CNT-702': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.cnt.pack_schema_invalid',
    recoveryAction: 'NONE',
  },
  'LL-CNT-703': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.cnt.asset_missing',
    recoveryAction: 'RETRY',
  },
  'LL-CNT-704': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.cnt.byo_limit_exceeded',
    recoveryAction: 'NONE',
  },
  'LL-CNT-705': {
    severity: 'DEGRADED',
    retryable: false,
    messageKey: 'err.cnt.furigana_parse_fallback',
    recoveryAction: 'NONE',
  },
  'LL-CNT-706': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.cnt.pwa_sw_failed',
    recoveryAction: 'RELOAD_PWA',
  },
  'LL-CNT-707': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.cnt.ai_generation_schema_mismatch',
    recoveryAction: 'NONE',
  },

  // 3.8 SYNC
  'LL-SYNC-801': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.sync.unauthorized',
    recoveryAction: 'CONFIGURE_SYNC',
  },
  'LL-SYNC-802': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.sync.unavailable_local_first',
    recoveryAction: 'RETRY',
  },
  'LL-SYNC-803': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.sync.lww_merged',
    recoveryAction: 'NONE',
  },
  'LL-SYNC-804': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.sync.wrong_passphrase',
    recoveryAction: 'CONFIGURE_SYNC',
  },
  'LL-SYNC-805': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.sync.invalid_payload',
    recoveryAction: 'NONE',
  },
};

/** Walks `err.<domain>.<name>` through the `vi` copy so the Vietnamese sentence lives in one place. */
function copyFor(messageKey: string | undefined): string {
  let node: unknown = errCopy;
  for (const part of (messageKey ?? '').split('.').slice(1)) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  return typeof node === 'string' ? node : (messageKey ?? '');
}

/**
 * Canonical catalog (`SPEC-ERR-01` §3). `userMessageVi` is read from `src/locales/vi/err.json`
 * (`messageKey`), so UI copy has a single source and is not duplicated in the entry bundle.
 */
export const ERROR_CATALOG = Object.fromEntries(
  Object.entries(CATALOG_META).map(([code, meta]) => [
    code,
    { ...meta, userMessageVi: copyFor(meta.messageKey) },
  ]),
) as Record<LingoErrorCode, ErrorCatalogEntry>;

export type AppErrorOverrides = Partial<Omit<AppError, 'code'>>;

/** Standardized domain error implementing the SPEC-ERR-01 AppError contract. */
export class LingoAppError extends Error implements AppError {
  readonly code: LingoErrorCode;
  readonly severity: ErrorSeverity;
  readonly retryable: boolean;
  readonly messageKey?: string;
  readonly userMessageVi: string;
  readonly recoveryAction: RecoveryAction;
  readonly httpStatus?: number;
  readonly wsCloseCode?: number;
  readonly safeContext?: Record<string, SafeContextValue>;

  constructor(code: LingoErrorCode, overrides: AppErrorOverrides = {}) {
    const base = ERROR_CATALOG[code];
    const userMessageVi = overrides.userMessageVi ?? base.userMessageVi;
    super(userMessageVi);
    this.name = 'LingoAppError';
    this.code = code;
    this.severity = overrides.severity ?? base.severity;
    this.retryable = overrides.retryable ?? base.retryable;
    this.messageKey = overrides.messageKey ?? base.messageKey;
    this.userMessageVi = userMessageVi;
    this.recoveryAction = overrides.recoveryAction ?? base.recoveryAction;
    if (overrides.httpStatus !== undefined) {
      this.httpStatus = overrides.httpStatus;
    }
    if (overrides.wsCloseCode !== undefined) {
      this.wsCloseCode = overrides.wsCloseCode;
    }
    if (overrides.safeContext !== undefined) {
      this.safeContext = overrides.safeContext;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Factory for creating standardized LingoAppError instances from canonical LL-* codes. */
export function createAppError(code: LingoErrorCode, overrides?: AppErrorOverrides): LingoAppError {
  return new LingoAppError(code, overrides);
}
