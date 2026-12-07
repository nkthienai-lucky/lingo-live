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

export const ERROR_CATALOG: Record<LingoErrorCode, ErrorCatalogEntry> = {
  // 3.1 AUTH
  'LL-AUTH-101': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.auth.no_active_key',
    userMessageVi: 'Chưa có Gemini API key đang hoạt động. Vui lòng thêm hoặc chọn key.',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-AUTH-102': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.auth.invalid_key',
    userMessageVi: 'API key không hợp lệ hoặc đã bị từ chối. Vui lòng kiểm tra hoặc đổi key.',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-AUTH-103': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.auth.webcrypto_failed',
    userMessageVi: 'Lỗi mã hóa/giải mã khóa bảo mật trên trình duyệt. Hãy xuất bản sao lưu ngay.',
    recoveryAction: 'EXPORT_BACKUP',
  },
  'LL-AUTH-104': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.auth.native_keystore_failed',
    userMessageVi: 'Không thể truy cập Keychain/Keystore trên thiết bị. Vui lòng thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-AUTH-105': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.auth.wrong_backup_passphrase',
    userMessageVi: 'Mật khẩu giải mã bản sao lưu API key không đúng. Vui lòng nhập lại.',
    recoveryAction: 'RETRY',
  },

  // 3.2 NET
  'LL-NET-201': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.offline',
    userMessageVi: 'Thiết bị đang ngoại tuyến. Kiểm tra kết nối mạng và thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-NET-202': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.ws_disconnected',
    userMessageVi: 'Kết nối WebSocket bị gián đoạn sau nhiều lần thử nối lại.',
    recoveryAction: 'RETRY',
  },
  'LL-NET-203': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.goaway_timeout',
    userMessageVi: 'Hết thời gian chuyển tiếp phiên sau tín hiệu goAway từ máy chủ.',
    recoveryAction: 'RETRY',
  },
  'LL-NET-204': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.rest_timeout',
    userMessageVi: 'Yêu cầu tới máy chủ quá thời gian chờ. Vui lòng thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-NET-205': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.net.rate_limit',
    userMessageVi: 'Đã chạm giới hạn tốc độ (429). Hãy đợi một chút hoặc chuyển sang API key khác.',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-NET-206': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.net.server_overloaded',
    userMessageVi: 'Máy chủ Google đang quá tải tạm thời (503). Vui lòng thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-NET-207': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.net.model_not_found',
    userMessageVi: 'Model AI đã chọn không tồn tại hoặc không hỗ trợ. Vui lòng chọn model khác.',
    recoveryAction: 'SELECT_MODEL',
  },

  // 3.3 AUD
  'LL-AUD-301': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.aud.insecure_context',
    userMessageVi: 'Trình duyệt chặn micro trên HTTP thường. Vui lòng mở ứng dụng qua HTTPS.',
    recoveryAction: 'OPEN_HTTPS',
  },
  'LL-AUD-302': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.aud.mic_denied',
    userMessageVi: 'Bạn đã từ chối quyền sử dụng micro. Hãy cấp quyền để bắt đầu luyện nói.',
    recoveryAction: 'REQUEST_MIC',
  },
  'LL-AUD-303': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.aud.mic_not_found',
    userMessageVi: 'Không tìm thấy thiết bị micro khả dụng trên máy của bạn.',
    recoveryAction: 'REQUEST_MIC',
  },
  'LL-AUD-304': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.aud.context_interrupted',
    userMessageVi: 'Hệ thống âm thanh bị trình duyệt tạm ngưng. Bấm thử lại để tiếp tục.',
    recoveryAction: 'RETRY',
  },
  'LL-AUD-305': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.aud.worklet_load_failed',
    userMessageVi: 'Không tải được bộ xử lý âm thanh AudioWorklet. Hãy tải lại ứng dụng.',
    recoveryAction: 'RELOAD_PWA',
  },
  'LL-AUD-306': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.aud.system_interruption',
    userMessageVi: 'Âm thanh bị gián đoạn bởi cuộc gọi hoặc ứng dụng khác. Bấm thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-AUD-307': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.aud.empty_turn',
    userMessageVi: 'Lượt ghi âm vừa rồi quá nhỏ hoặc không có tiếng nói.',
    recoveryAction: 'NONE',
  },
  'LL-AUD-308': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.aud.turn_max_duration',
    userMessageVi: 'Lượt nói đã đạt giới hạn an toàn 180 giây và được tự động chốt.',
    recoveryAction: 'NONE',
  },

  // 3.4 LIVE
  'LL-LIVE-401': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.live.setup_timeout',
    userMessageVi: 'Quá 10 giây nhưng phiên Gemini Live chưa sẵn sàng. Vui lòng thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-LIVE-402': {
    severity: 'INFO',
    retryable: true,
    messageKey: 'err.live.proactive_silence',
    userMessageVi: 'AI chưa phản hồi sau khi bạn ngừng nói. Bạn có thể nói tiếp hoặc thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-LIVE-403': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.live.tpm_warning',
    userMessageVi: 'Phiên nói đã dùng 75% hạn mức token mỗi phút (TPM).',
    recoveryAction: 'NONE',
  },
  'LL-LIVE-404': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.live.tpm_exceeded',
    userMessageVi: 'Đã vượt giới hạn token mỗi phút (TPM). Hãy đổi key hoặc bắt đầu phiên mới.',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-LIVE-405': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.live.resumption_not_resumable',
    userMessageVi: 'Phiên tạm thời không thể cập nhật mã nối lại, giữ nguyên trạng thái hiện tại.',
    recoveryAction: 'NONE',
  },
  'LL-LIVE-406': {
    severity: 'DEGRADED',
    retryable: false,
    messageKey: 'err.live.malformed_server_frame',
    userMessageVi: 'Nhận được gói tin không đúng định dạng từ máy chủ và đã bỏ qua an toàn.',
    recoveryAction: 'NONE',
  },

  // 3.5 EVAL
  'LL-EVAL-501': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.eval.audio_trimmed',
    userMessageVi: 'Các đoạn ghi âm đã được tự động tinh gọn để vừa ngưỡng 5.5 MB khi chấm điểm.',
    recoveryAction: 'NONE',
  },
  'LL-EVAL-502': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.eval.schema_mismatch',
    userMessageVi: 'Kết quả chấm điểm không khớp định dạng; đã chuyển sang chế độ chấm văn bản.',
    recoveryAction: 'RETRY',
  },
  'LL-EVAL-503': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.eval.rate_limited_fallback',
    userMessageVi:
      'Chấm điểm âm thanh bị giới hạn 429; đã chuyển sang chấm văn bản và giữ lại WAV.',
    recoveryAction: 'SWITCH_KEY',
  },
  'LL-EVAL-504': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.eval.audio_unsupported',
    userMessageVi: 'Model chấm điểm hiện tại không nhận âm thanh trực tiếp. Hãy chọn model Flash.',
    recoveryAction: 'SELECT_MODEL',
  },
  'LL-EVAL-505': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.eval.no_valid_turns',
    userMessageVi: 'Phiên chưa có lượt nói hợp lệ nào nên đã bỏ qua bước chấm điểm.',
    recoveryAction: 'NONE',
  },
  'LL-EVAL-506': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.eval.unavailable_fallback',
    userMessageVi: 'Máy chủ chấm điểm tạm bận hoặc ngoại tuyến; đã chấm văn bản và giữ lại WAV.',
    recoveryAction: 'RETRY',
  },

  // 3.6 DB
  'LL-DB-601': {
    severity: 'DEGRADED',
    retryable: false,
    messageKey: 'err.db.versionless_rollback',
    userMessageVi: 'Đang mở cơ sở dữ liệu ở chế độ tương thích sau khi khôi phục phiên bản cũ.',
    recoveryAction: 'NONE',
  },
  'LL-DB-602': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.db.blocked',
    userMessageVi: 'Một tab LingoLive khác đang giữ khóa dữ liệu. Hãy đóng tab đó rồi thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-DB-603': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.db.quota_exceeded',
    userMessageVi: 'Bộ nhớ trình duyệt đã đầy. Hãy xóa bớt bản ghi âm hoặc xuất sao lưu JSON.',
    recoveryAction: 'EXPORT_BACKUP',
  },
  'LL-DB-604': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.db.fifo_cleaned',
    userMessageVi: 'Đã tự động dọn các clip WAV cũ nhất để giữ dung lượng dưới ngưỡng an toàn.',
    recoveryAction: 'NONE',
  },
  'LL-DB-605': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.db.invalid_import_schema',
    userMessageVi: 'Tệp sao lưu JSON không hợp lệ hoặc sai phiên bản schema.',
    recoveryAction: 'EXPORT_BACKUP',
  },
  'LL-DB-606': {
    severity: 'FATAL',
    retryable: true,
    messageKey: 'err.db.sqlite_init_failed',
    userMessageVi: 'Không thể khởi tạo cơ sở dữ liệu SQLite trên thiết bị di động.',
    recoveryAction: 'RETRY',
  },
  'LL-DB-607': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.db.missing_core_stores',
    userMessageVi: 'Thiếu bảng dữ liệu lõi khi mở IndexedDB. Vui lòng xuất bản sao lưu JSON.',
    recoveryAction: 'EXPORT_BACKUP',
  },

  // 3.7 CNT
  'LL-CNT-701': {
    severity: 'RECOVERABLE',
    retryable: true,
    messageKey: 'err.cnt.pack_fetch_failed',
    userMessageVi: 'Không thể tải gói kịch bản hoặc đề thi. Kiểm tra mạng và thử lại.',
    recoveryAction: 'RETRY',
  },
  'LL-CNT-702': {
    severity: 'FATAL',
    retryable: false,
    messageKey: 'err.cnt.pack_schema_invalid',
    userMessageVi: 'Dữ liệu gói kịch bản hoặc đề thi không đúng cấu trúc chuẩn.',
    recoveryAction: 'NONE',
  },
  'LL-CNT-703': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.cnt.asset_missing',
    userMessageVi: 'Thiếu tệp ảnh hoặc âm thanh mẫu của đề thi. Bạn có thể thử tải lại.',
    recoveryAction: 'RETRY',
  },
  'LL-CNT-704': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.cnt.byo_limit_exceeded',
    userMessageVi: 'Nội dung tự nhập (BYO) vượt quá giới hạn 4.000 ký tự.',
    recoveryAction: 'NONE',
  },
  'LL-CNT-705': {
    severity: 'DEGRADED',
    retryable: false,
    messageKey: 'err.cnt.furigana_parse_fallback',
    userMessageVi: 'Chuỗi Furigana không đúng cú pháp nên hiển thị dưới dạng văn bản thường.',
    recoveryAction: 'NONE',
  },
  'LL-CNT-706': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.cnt.pwa_sw_failed',
    userMessageVi: 'Không thể đăng ký hoặc cập nhật Service Worker. Hãy tải lại trang.',
    recoveryAction: 'RELOAD_PWA',
  },
  'LL-CNT-707': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.cnt.ai_generation_schema_mismatch',
    userMessageVi: 'Dữ liệu AI sinh ra không khớp cấu trúc chuẩn. Đã giữ nguyên kho tĩnh an toàn.',
    recoveryAction: 'NONE',
  },

  // 3.8 SYNC
  'LL-SYNC-801': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.sync.unauthorized',
    userMessageVi: 'SYNC_TOKEN không hợp lệ hoặc đã bị thu hồi. Hãy cấu hình lại đồng bộ.',
    recoveryAction: 'CONFIGURE_SYNC',
  },
  'LL-SYNC-802': {
    severity: 'DEGRADED',
    retryable: true,
    messageKey: 'err.sync.unavailable_local_first',
    userMessageVi: 'Không thể đồng bộ đám mây; dữ liệu vẫn được lưu an toàn trên máy.',
    recoveryAction: 'RETRY',
  },
  'LL-SYNC-803': {
    severity: 'INFO',
    retryable: false,
    messageKey: 'err.sync.lww_merged',
    userMessageVi: 'Đã tự động hợp nhất xung đột đồng bộ theo bản cập nhật mới nhất (LWW).',
    recoveryAction: 'NONE',
  },
  'LL-SYNC-804': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.sync.wrong_passphrase',
    userMessageVi: 'Mật khẩu đồng bộ (Sync Passphrase) không đúng khi giải mã khóa từ D1.',
    recoveryAction: 'CONFIGURE_SYNC',
  },
  'LL-SYNC-805': {
    severity: 'RECOVERABLE',
    retryable: false,
    messageKey: 'err.sync.invalid_payload',
    userMessageVi: 'Dữ liệu đồng bộ sai định dạng, chứa thông tin nhạy cảm hoặc vượt giới hạn.',
    recoveryAction: 'NONE',
  },
};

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
