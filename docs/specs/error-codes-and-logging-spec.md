# Quy ước Mã lỗi, Ngoại lệ & Logging Chuẩn hóa (Error Codes & Logging Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-ERR-01` |
| **Phiên bản** | `v1.5` *(UX-2 lượt B + UX-3: §3.9 thêm bề mặt `LL-AUD-301` ở Home (`StartBlockedSheet`), `LL-AUD-302` có *Mở cài đặt ứng dụng* trên Capacitor, `LL-CNT-707`/`LL-NET-207` ở Khám phá, thông báo không-mã (hotkey Tauri, wake lock, Bluetooth); **không đổi mã/severity/retry/`recoveryAction`/`messageKey`**; trước đó `v1.4` — UX-2 lượt A: §3.9 cập nhật bề mặt/CTA của `LL-AUD-302/303/306/307/308` trên Stage và `LL-EVAL-502/503/505/506` ở Debrief (đếm lùi `60s` sau `429`, mã chỉ trong *Chi tiết kỹ thuật*); **không đổi mã/severity/retry/`recoveryAction`/`messageKey`**; trước đó `v1.3` UX-1: `ErrorSurface` theo severity, `err.*` làm nguồn duy nhất, bảng §3.9, `LL-DB-606`; đính chính tổng 51 mã)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](interface-and-protocol-spec.md) · [functional-spec.md](functional-spec.md) · [sdlc-and-cicd-spec.md](sdlc-and-cicd-spec.md) · [ui-ux-spec.md](ui-ux-spec.md) |

---

## 1. Quy ước Cấu trúc Mã lỗi (`LL-<DOMAIN>-<NNN>`)

Mọi ngoại lệ trong toàn hệ thống (Web, Capacitor Mobile, Desktop) **bắt buộc** chuẩn hóa thành một mã lỗi duy nhất:
- **Định dạng**: `LL-<DOMAIN>-<NNN>`
  - `AUTH` (`100–199`): Xác thực API key, WebCrypto, Keychain/Keystore, mật khẩu sao lưu.
  - `NET` (`200–299`): Mạng, WebSocket, timeout, rate limit `429`, HTTP `4xx/5xx`.
  - `AUD` (`300–399`): Quyền micro, `isSecureContext`, `AudioContext`, `AudioWorklet`, Bluetooth/iOS interruption, WAV capture.
  - `LIVE` (`400–499`): Vòng đời phiên `BidiGenerateContent`, `setupComplete`, `proactive_audio`, `TPM Guard`, `sessionResumption`.
  - `EVAL` (`500–599`): Hybrid Multimodal Evaluator, cắt ngân sách `5.5MB`, JSON Schema parse, fallback `429`/`503`/`Timeout 30s`/`Offline`.
  - `DB` (`600–699`): `IndexedDB`, `VersionError`, `onblocked`, `QuotaExceededError`, FIFO cleanup, Backup JSON, SQLite (`M3`).
  - `CNT` (`700–799`): Tải/kiểm định `ScenarioPack`/`ExamPack`, tài nguyên đề thi, `BYO Content`, `{kanji|kana}`, PWA SW registration.
  - `SYNC` (`800–899`): Đồng bộ tùy chọn Cloudflare Pages Functions + D1 (`ADR-005`).

---

## 2. Hợp đồng TypeScript Chuẩn (`AppError`)

```typescript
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

export interface AppError {
  code: LingoErrorCode;         // vd: 'LL-NET-205'
  severity: ErrorSeverity;
  retryable: boolean;
  messageKey?: string;          // Key i18n (vd: 'err.net.rate_limit') — nguồn chân lý của thông điệp, xem §2.1
  userMessageVi: string;        // Câu thông báo tiếng Việt mặc định; ERROR_CATALOG đọc từ src/locales/vi/err.json
  recoveryAction: RecoveryAction;
  httpStatus?: number;
  wsCloseCode?: number;
  /** CẤM TUYỆT ĐỐI chứa apiKey, raw URL (?key=), transcript, hoặc API response body */
  safeContext?: Record<string, string | number | boolean>;
}
```

### Ánh xạ Mức độ nghiêm trọng (`ErrorSeverity`) → Hành vi UI
| Severity | Hành vi Giao diện (`SPEC-UX-01`) | Ví dụ |
| :--- | :--- | :--- |
| **`FATAL`** | Khối chặn `ErrorSurface` (`role="alert"`, không nút đóng) + CTA khắc phục | HTTP không an toàn (`LL-AUD-301`), thiếu core store sau rollback (`LL-DB-607`). |
| **`RECOVERABLE`** | Banner đỏ đóng được, có nút hành động 1 chạm | Hết hạn key (`LL-AUTH-102`), rớt WS (`LL-NET-202`), từ chối mic (`LL-AUD-302`). |
| **`DEGRADED`** | Banner vàng không chặn luồng (app chạy chế độ dự phòng) | Evaluator `429` (`LL-EVAL-503`), Evaluator `503/Timeout/Offline` (`LL-EVAL-506`). |
| **`INFO`** | Pill tự ẩn sau 5 giây | Cắt bớt clip WAV vừa `5.5MB` (`LL-EVAL-501`), dọn FIFO audio cũ (`LL-DB-604`). |

Ngoại lệ có chủ đích so với bảng trên: `LL-DB-601` (`DEGRADED`) hiển thị **pill** tự ẩn 5 giây và xóa `lastAppError` (không banner đỏ/vàng, vì mở DB version-less thành công là trạng thái bình thường với người học); `LL-CNT-702` (`FATAL` nhưng `recoveryAction: 'NONE'`) vẫn **đóng được** để UI không bao giờ kẹt.

### 2.1. `ErrorSurface` — bề mặt lỗi toàn cục (`SPEC-UX-01` §5.4)

- **Thông điệp**: lấy từ `src/locales/vi/err.json` theo `messageKey` (`err.<domain>.<name>`), **một nguồn duy nhất** — `ERROR_CATALOG[code].userMessageVi` đọc từ file này, không nhân đôi chuỗi trong bundle. `resolveErrorMessage(err: AppError)` luôn trả câu theo **ngôn ngữ giao diện đang chọn** (`WP-3.9`): dùng `err.*` của `messageKey` (nếu đối tượng `AppError` thuần không mang `messageKey` thì lấy theo `code` trong catalog), nên người dùng `en` không còn thấy `userMessageVi` tiếng Việt. `AppError` có `userMessageVi` ghi đè (khác catalog) **không** kèm `messageKey` riêng giữ nguyên thông điệp ghi đè sau `scrubSecrets`; ghi đè **kèm** `messageKey` riêng (vd. `err.platform.unsupported_target`, `err.oauth.*` cho thông điệp OAuth Google) được dịch qua khóa đó, còn `userMessageVi` (tiếng Việt, lấy từ `vi/err.json`) chỉ là phương án cuối. `ErrorSurface`, `CloudSyncSettingsPanel` và `KeySyncControl` đều đi qua `resolveErrorMessage`. Lỗi **không** phải `AppError` hiển thị `errors.generic` (không lộ `err.message` thô như "Failed to fetch").
- **Định dạng**: thông điệp trước, mã sau (`"<thông điệp> (Mã: LL-…)"`); mã `LL-*` hiển thị nhỏ kèm nút **Sao chép**. `formatUiError()` trả chuỗi này; `formatUiErrorParts()` và `resolveErrorMessage()` trả từng phần.
- **Ngôn ngữ thông điệp** theo UI Glossary (`DOC-00` §4.1): dùng "Sao lưu", "Sổ lỗi", "Tải lại"; **không** dùng `SYNC_TOKEN`, `LWW`, `D1`, `WebSocket`, `TPM`, `SQLite`, `IndexedDB`, `WAV` ở copy chính.
- **CTA**: ánh xạ 1-1 với `recoveryAction` qua `onAction(action)`; do `App.handleErrorAction` xử lý: `SWITCH_KEY`/`SELECT_MODEL` → mở KeyVault; `EXPORT_BACKUP`/`CONFIGURE_SYNC` → màn Cài đặt (chỉ khi không trong phiên); `OPEN_HTTPS` → chuyển sang `https:` khi `Idle`/`Debrief`; `RELOAD_PWA` → `reloadApp()`; còn lại xóa lỗi. `RELOAD_PWA` **ẩn khi phiên đang chạy** (`BR-31`).
- **Phát thanh (`aria-live`)**: `assertive` (`role="alert"`) cho `FATAL` và `RECOVERABLE` ngoài phiên; trong phiên (`Connecting`/`SetupPending`/`Ready`/`Reconnecting`) mọi mức trừ `FATAL` là `polite` (`role="status"`) để không át tiếng AI.
- **Khởi tạo thất bại** (`!bootstrapped && lastAppError`): khối chặn chỉ có CTA *Thử lại* (nạp lại adapter). Sau bootstrap, `FATAL` là thẻ nổi bật phía trên màn (không đóng được) để CTA *Sao lưu ngay* còn tới được Cài đặt; tự biến mất khi `lastAppError` bị xóa.
- **`vite:preloadError`** (chunk lỗi) **không** phát `AppError` mới: xử lý trong `App` theo `BR-31` (xem `SPEC-UX-01` §5.6).

---

## 3. Danh mục Mã lỗi Chính thức (`LingoErrorCode` Registry)

### 3.1. `AUTH` — Xác thực & Bảo mật Key (`LL-AUTH-1xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-AUTH-101` | `RECOVERABLE` | `false` | Chưa có API key nào đang `isActive` trong Vault | `SWITCH_KEY` |
| `LL-AUTH-102` | `RECOVERABLE` | `false` | Key không hợp lệ / bị từ chối (`HTTP 401/403` hoặc `WS 1008` lỗi auth/quyền) | `SWITCH_KEY` |
| `LL-AUTH-103` | `FATAL` | `false` | Lỗi mã hóa/giải mã `WebCrypto AES-GCM` trên trình duyệt | `EXPORT_BACKUP` |
| `LL-AUTH-104` | `RECOVERABLE` | `true` | Lỗi đọc/ghi `iOS Keychain`, `Android Keystore`, hoặc `Tauri OS Keyring` (`M3`) | `RETRY` |
| `LL-AUTH-105` | `RECOVERABLE` | `false` | Sai mật khẩu giải mã `encryptedApiKeys` khi Import Backup | `RETRY` |

### 3.2. `NET` — Mạng, WebSocket & REST chung (`LL-NET-2xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-NET-201` | `RECOVERABLE` | `true` | Thiết bị mất kết nối mạng ngoài pha Evaluator (`navigator.onLine === false`) | `RETRY` |
| `LL-NET-202` | `RECOVERABLE` | `true` | WebSocket đóng bất thường (`1006`) hoặc hết 3 lần reconnect | `RETRY` |
| `LL-NET-203` | `RECOVERABLE` | `true` | Hết thời gian nối lại sau tín hiệu `goAway` | `RETRY` |
| `LL-NET-204` | `RECOVERABLE` | `true` | REST request quá hạn cho Discovery (`8s`) hoặc Helper (`BYO`/`Hint`) | `RETRY` |
| `LL-NET-205` | `DEGRADED` | `true` | Chạm rate limit `HTTP 429` / `RESOURCE_EXHAUSTED` trên Live hoặc Helper | `SWITCH_KEY` |
| `LL-NET-206` | `RECOVERABLE` | `true` | Máy chủ Google quá tải tạm thời (`HTTP 503`) ngoài pha Evaluator | `RETRY` |
| `LL-NET-207` | `RECOVERABLE` | `false` | Model ID không tồn tại/sai cấu hình (`HTTP 404/400` hoặc `WS 1007/1008` reason: model not found/unsupported) | `SELECT_MODEL` |

### 3.3. `AUD` — Phần cứng Âm thanh, Trình duyệt & Worklet (`LL-AUD-3xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-AUD-301` | `FATAL` | `false` | Trang chạy qua HTTP thường (`!window.isSecureContext`) | `OPEN_HTTPS` |
| `LL-AUD-302` | `RECOVERABLE` | `false` | Người dùng từ chối quyền Micro (`NotAllowedError`) | `REQUEST_MIC` |
| `LL-AUD-303` | `RECOVERABLE` | `false` | Không tìm thấy thiết bị thu âm (`NotFoundError`) | `REQUEST_MIC` |
| `LL-AUD-304` | `RECOVERABLE` | `true` | iOS Safari chặn/tạm ngưng `AudioContext` (`suspended`/`interrupted`) | `RETRY` |
| `LL-AUD-305` | `FATAL` | `false` | Không tải được `AudioWorklet` (lỗi CSP hoặc đường dẫn tĩnh) | `RELOAD_PWA` |
| `LL-AUD-306` | `RECOVERABLE` | `true` | Gián đoạn âm thanh hệ thống / cuộc gọi đến (`onAudioInterruption`) | `RETRY` |
| `LL-AUD-307` | `INFO` | `false` | Lượt ghi WAV thu được rỗng hoặc im lặng hoàn toàn (`rms <= floor`) | `NONE` |
| `LL-AUD-308` | `INFO` | `false` | Một lượt nói vượt ngưỡng an toàn RAM `180 giây`, tự động chốt lượt | `NONE` |

### 3.4. `LIVE` — Giao thức & Vòng đời Phiên Live (`LL-LIVE-4xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-LIVE-401` | `RECOVERABLE` | `true` | Quá `10s` chưa nhận được `setupComplete` từ server | `RETRY` |
| `LL-LIVE-402` | `INFO` | `true` | `proactive_audio` im lặng `> 4.5s` sau khi user dừng nói | `RETRY` |
| `LL-LIVE-403` | `INFO` | `false` | Phiên chạm ngưỡng cảnh báo `75% TPM` (`48.75K/65K` hoặc `15K/20K`) | `NONE` |
| `LL-LIVE-404` | `RECOVERABLE` | `false` | Vượt trần `TPM`, server ngắt hoặc từ chối xử lý thêm audio | `SWITCH_KEY` |
| `LL-LIVE-405` | `DEGRADED` | `true` | `sessionResumptionUpdate` trả `resumable: false`, giữ handle cũ | `NONE` |
| `LL-LIVE-406` | `DEGRADED` | `false` | Gói tin server không đúng định dạng kỳ vọng (bỏ qua an toàn) | `NONE` |

### 3.5. `EVAL` — Chấm điểm Đa phương thức (`LL-EVAL-5xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-EVAL-501` | `INFO` | `false` | Batch WAV vượt `5.5 MB` Base64, đã tự động lọc/trim giữ trong ngân sách | `NONE` |
| `LL-EVAL-502` | `DEGRADED` | `true` | JSON trả về từ Evaluator sai `Zod` schema → rơi về Text-only Fallback | `RETRY` |
| `LL-EVAL-503` | `DEGRADED` | `true` | Evaluator gặp `HTTP 429` → chấm bằng Text-only Fallback, giữ nguyên WAV | `SWITCH_KEY` |
| `LL-EVAL-504` | `RECOVERABLE` | `false` | Evaluator model không nhận audio inline (`400`) → cần đổi sang model Flash | `SELECT_MODEL` |
| `LL-EVAL-505` | `INFO` | `false` | Phiên có `0` lượt user nói hợp lệ, bỏ qua bước chấm điểm | `NONE` |
| `LL-EVAL-506` | `DEGRADED` | `true` | Evaluator gặp `HTTP 503` / `Timeout 30s` (sau 1 lần retry `1.5s`) hoặc `Offline` → Text-only Fallback, giữ WAV | `RETRY` |

### 3.6. `DB` — Lưu trữ Cục bộ & Sao lưu (`LL-DB-6xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-DB-601` | `DEGRADED` | `false` | Gặp `VersionError` khi rollback Web nhưng đủ core stores → mở thành công ở chế độ version-less | `NONE` |
| `LL-DB-602` | `RECOVERABLE` | `true` | `IndexedDB.onblocked` do tab khác đang giữ lock DB (nhắc user đóng tab LingoLive khác rồi thử lại) | `RETRY` |
| `LL-DB-603` | `RECOVERABLE` | `false` | Bộ nhớ trình duyệt đầy (`QuotaExceededError`), cần dọn audio hoặc export | `EXPORT_BACKUP` |
| `LL-DB-604` | `INFO` | `false` | Đã tự động xóa clip WAV cũ nhất theo FIFO (`> 50MB / 15 phiên`) | `NONE` |
| `LL-DB-605` | `RECOVERABLE` | `false` | File JSON Import sai `Zod` schema hoặc `schemaVersion` không tương thích | `EXPORT_BACKUP` |
| `LL-DB-606` | `FATAL` | `true` | Lỗi khởi tạo hoặc mở kho lưu trữ cục bộ: `@capacitor-community/sqlite` / Filesystem trên Mobile (`M3`) **và** là mã fallback khi khởi tạo adapter lỗi trên mọi target (kể cả Web; thông điệp trung tính, không nhắc "SQLite di động") | `RETRY` |
| `LL-DB-607` | `FATAL` | `false` | Gặp `VersionError` khi rollback nhưng **thiếu core store bắt buộc** → chặn chạy và yêu cầu Export JSON | `EXPORT_BACKUP` |

### 3.7. `CNT` — Gói Nội dung, Tài nguyên, BYO & PWA (`LL-CNT-7xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-CNT-701` | `RECOVERABLE` | `true` | Lỗi `fetch()` tải `ScenarioPack`/`ExamPack` từ `public/packs/` | `RETRY` |
| `LL-CNT-702` | `FATAL` | `false` | JSON pack hỏng cấu trúc `Zod` | `NONE` |
| `LL-CNT-703` | `DEGRADED` | `true` | Thiếu tệp ảnh `.webp` hoặc clip mẫu `.m4a` đề thi | `RETRY` |
| `LL-CNT-704` | `RECOVERABLE` | `false` | Nội dung `BYO Content` vượt giới hạn `4,000` ký tự | `NONE` |
| `LL-CNT-705` | `DEGRADED` | `false` | Chuỗi tiếng Nhật sai cú pháp `{kanji|kana}` (fallback hiển thị chữ thô an toàn) | `NONE` |
| `LL-CNT-706` | `DEGRADED` | `true` | Lỗi đăng ký hoặc cập nhật PWA Service Worker | `RELOAD_PWA` |
| `LL-CNT-707` | `RECOVERABLE` | `false` | AI trả về JSON sai schema khi sinh tình huống catalog hoặc đề thi mới (fallback an toàn sang kho tĩnh) | `NONE` |

*(Ghi chú về `BR-31`: Việc hoãn thông báo cập nhật PWA khi `SessionState !== 'Idle'` là cơ chế state guard bình thường của `PwaUpdateBanner`, không phải lỗi nên không phát sinh `AppError`.)*

### 3.8. `SYNC` — Đồng bộ Đám mây Tùy chọn (`LL-SYNC-8xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-SYNC-801` | `RECOVERABLE` | `false` | `SYNC_TOKEN` sai hoặc bị thu hồi (`POST /api/sync` trả `401`) | `CONFIGURE_SYNC` |
| `LL-SYNC-802` | `DEGRADED` | `true` | Mất mạng / timeout `10s` / `503 SYNC_NOT_CONFIGURED` / lỗi D1 `500` → giữ hoạt động 100% Local-First | `RETRY` |
| `LL-SYNC-803` | `INFO` | `false` | Phát hiện xung đột timestamp giữa 2 thiết bị, đã tự hợp nhất theo `LWW` | `NONE` |
| `LL-SYNC-804` | `RECOVERABLE` | `false` | Sai Sync Passphrase khi giải mã `encryptedKeyVault` từ D1 (hộp thoại *Nhập cụm mật khẩu* trả lời tại chỗ, không bật banner lỗi toàn cục; cũng dùng làm sàn phòng thủ khi passphrase mới ngắn hơn `10` ký tự) | `CONFIGURE_SYNC` |
| `LL-SYNC-805` | `RECOVERABLE` | `false` | Payload sync sai schema, chứa audio/key thô hoặc vượt giới hạn (`400` / `413`) | `NONE` |

### 3.9. Ánh xạ Mã → Bề mặt & CTA toàn cục (UX-1)

Bảng chỉ mô tả **cách `App` hiển thị** (banner toàn cục); không thay đổi mã, severity, `retryable` hay `recoveryAction` ở §3.1–3.8. **Chặn** = khối `FATAL`; **Banner** = banner đỏ/vàng có CTA; **Pill** = tự ẩn 5 giây; **Inline** = gắn field/panel do màn sở hữu dùng `InlineAlert`/`ErrorSurface`. Nhãn CTA: `SWITCH_KEY` *Đổi API key*, `SELECT_MODEL` *Chọn model khác*, `RETRY` *Thử lại*, `CONFIGURE_SYNC` *Mở cài đặt đồng bộ*, `OPEN_HTTPS` *Mở bản HTTPS*, `REQUEST_MIC` *Tôi đã cấp quyền, thử lại*, `RELOAD_PWA` *Tải lại ứng dụng*, `EXPORT_BACKUP` *Sao lưu ngay*.

| Mã | Sev | Bề mặt (toàn cục) | CTA toàn cục | Ghi chú |
| :--- | :-: | :--- | :--- | :--- |
| `LL-AUTH-101` / `102` | REC | Banner | Đổi API key | Mở KeyVault |
| `LL-AUTH-103` | FATAL | Chặn | Sao lưu ngay | Sang Cài đặt; UI khôi phục đầy đủ thuộc gói khác |
| `LL-AUTH-104` | REC | Banner | Thử lại | |
| `LL-AUTH-105` | REC | Banner (Inline ở màn nhập mật khẩu) | Thử lại | |
| `LL-NET-201` | REC | Banner + pill *Ngoại tuyến* ở header | Thử lại | |
| `LL-NET-202` / `203` | REC | Banner (Stage: bề mặt riêng ở đợt 2) | Thử lại | |
| `LL-NET-204` / `206` | REC | Banner / Inline | Thử lại | |
| `LL-NET-205` | DEG | Banner vàng (`polite`) | Đổi API key | |
| `LL-NET-207` | REC | Banner | Chọn model khác | Mở KeyVault |
| `LL-AUD-301` | FATAL | Chặn | Mở bản HTTPS | CTA chỉ khi `Idle`/`Debrief` |
| `LL-AUD-302` / `303` | REC | Banner; **trên Stage**: khối cạnh nút mic (không banner trùng) | Tôi đã cấp quyền, thử lại | `302` + `navigator.permissions.query` = `denied` → hướng dẫn theo nền tảng (iOS / Android / Safari / Chrome) vì trình duyệt không hỏi lại; chưa `denied` giữ CTA cũ. Phần *Mở cài đặt* native chưa làm |
| `LL-AUD-304` | REC | Banner | Thử lại | |
| `LL-AUD-306` | REC | Banner; **trên Stage**: khối cạnh nút mic | **Bật lại micro** (Stage) / Thử lại | Gọi `restartMicCapture()` **đồng bộ trong click** (giữ user-gesture); xóa lỗi khi xong, lỗi mới thì giữ lỗi mới; không mở cổng khi AI đang giữ khóa (`BR-07`) |
| `LL-AUD-305` | FATAL | Chặn | Tải lại ứng dụng | CTA ẩn khi phiên chạy (`BR-31`) |
| `LL-AUD-307` / `308` | INFO | Pill (**trên Stage**: pill tự ẩn sau **4s**, `position: absolute`, `role="status"`) | — | Mã khác trên Stage giữ banner có nút đóng |
| `LL-LIVE-401` | REC | Banner | Thử lại | |
| `LL-LIVE-402` / `403` | INFO | Pill | — | Stage có bề mặt riêng ở đợt 2 |
| `LL-LIVE-404` | REC | Banner | Đổi API key | |
| `LL-LIVE-405` / `406` | DEG | **Không hiện** (chỉ ring log) | — | `ErrorSurface` vẫn render nếu bị đẩy vào `lastAppError`; hiện chưa có đường nào làm vậy |
| `LL-EVAL-501` | INFO | Pill | — | |
| `LL-EVAL-505` | INFO | **Debrief**: thẻ thân thiện *"kiểm tra micro"* + nói lại | Thử lại với biến cố mới | Mã chỉ nằm trong *Chi tiết kỹ thuật* |
| `LL-EVAL-502` / `506` | DEG | Banner vàng; **Debrief**: thông điệp thân thiện | Thử lại (`506`: *Chấm lại bằng Audio* là CTA chính) | Mã chỉ trong *Chi tiết kỹ thuật*. `506` với `reason: 'aborted'` là **hành động của người dùng** (*Xem bản nhanh từ chữ*), không phải lỗi hiển thị; WAV được giữ (`BR-17`) |
| `LL-EVAL-503` | DEG | Banner vàng; **Debrief**: thông điệp thân thiện | Đổi API key | Debrief: CTA chính *Đổi API key* (mở Key Vault) + *Chấm lại bằng Audio* khóa `60s` (`REGRADE_BACKOFF_SECONDS`, đếm theo mốc đồng hồ thật); mã chỉ trong *Chi tiết kỹ thuật* |
| `LL-EVAL-504` | REC | Banner | Chọn model khác | |
| `LL-DB-601` | DEG | **Pill** (không banner đỏ) | — | Tự ẩn 5s, xóa `lastAppError` |
| `LL-DB-602` | REC | Banner | Thử lại | |
| `LL-DB-603` | REC | Banner | Sao lưu ngay | |
| `LL-DB-604` | INFO | Pill | — | |
| `LL-DB-605` | REC | Banner (Inline ở màn Import) | Sao lưu ngay | |
| `LL-DB-606` | FATAL | Chặn khi `!bootstrapped` (chỉ *Thử lại*) | Thử lại | Fallback khởi tạo adapter trên mọi target |
| `LL-DB-607` | FATAL | Chặn | Sao lưu ngay | |
| `LL-CNT-701` | REC | Banner | Thử lại | |
| `LL-CNT-702` | FATAL (`NONE`) | Banner **đóng được** (Inline tại thẻ bài) | — | `FATAL` + `NONE` không chặn |
| `LL-CNT-703` | DEG | Inline vàng | Thử lại | |
| `LL-CNT-704` | REC | Inline gắn field | — | |
| `LL-CNT-705` | DEG | **Không hiện** | — | Fallback chữ thô an toàn |
| `LL-CNT-706` | DEG | Banner vàng (chỉ `Idle`/`Debrief`) | Tải lại ứng dụng | `BR-31` |
| `LL-CNT-707` | REC | Inline | — | |
| `LL-SYNC-801` / `804` | REC | Banner (Cài đặt) | Mở cài đặt đồng bộ | |
| `LL-SYNC-802` | DEG | Banner vàng | Thử lại | Local-First: học bình thường |
| `LL-SYNC-803` | INFO | Pill | — | |
| `LL-SYNC-805` | REC | Banner | — | |

**Bổ sung UX-2 lượt B & UX-3 (không đổi mã):**
- **`LL-AUD-301`** còn có bề mặt giải thích ở Home: `StartBlockedSheet` (*Mở bản HTTPS* chỉ khi `canReloadNow()`, `BR-31`) khi bấm *Nói ngay* trên `http:` ngoài `localhost`; nút bắt đầu **không** bị `disabled`. Offline (`navigator.onLine === false`) dùng sheet *Cần có mạng để nói với AI* (không có mã `LL-*` mới; `LL-NET-201` vẫn là mã của lỗi mạng khi gọi API).
- **`LL-AUD-302`** trên build `capacitor`: luôn coi là bị từ chối (Permissions API của WebView không đáng tin) và `MicPttControl` thêm CTA *Mở cài đặt ứng dụng* (`LingoAudioPlugin.openAppSettings()`); iOS có hộp thoại quyền tiếng Việt (`InfoPlist.strings`).
- **`LL-CNT-707`** (AI sinh sai schema) và **`LL-NET-207`** ở *Khám phá*: lỗi tải Kho/`+10` hiện `role="alert"` + *Thử lại*, **không** lộ chuỗi thô hay mã trong thân thông báo (`UX-NAV-29`); xóa tình huống AI có *Hoàn tác* `5s`.
- **Thông báo không mang mã `LL-*`** (toast `info`/`warning`, không qua `ErrorSurface`): `uxPlatform.hotkey.failed` (phím toàn cục Tauri bị chiếm), `uxPlatform.wakeLock.denied` (wake lock bị từ chối — tối đa một lần/phiên), `uxMic.deviceChanged` (đổi thiết bị âm thanh), banner Bluetooth (`bluetooth-input-warning`, heuristic). Không log nhãn thiết bị.
- **Mã fallback khi khởi tạo adapter thất bại**: `LL-DB-606` trên mọi target (đã ghi ở bảng trên); `AppErrorBoundary` trong phiên có *Kết thúc phiên* (`resetToIdle()`, không chấm) và không reload (`BR-31`).
- **Redaction**: không log `apiKey`, transcript, nhãn thiết bị audio, nội dung chia sẻ tóm tắt hay bản ghi *Nói thử*.


Lỗi phát sinh **trong form Key Vault** (`addAndTestApiKey`, `switchActiveKey`, `deleteApiKey`) **không** ghi `lastAppError` (không lên banner toàn cục); chỉ hiện trong form (`UX-NAV-13`). Mã và `recoveryAction` không đổi.

Đã làm ở UX-2 lượt A: đếm lùi `60s` sau `429` (Debrief), hướng dẫn micro theo nền tảng (web: iOS/Android/Safari/Chrome), *Bật lại micro* tại nút mic. Còn lại (đợt sau): "Gửi chẩn đoán", phần *Mở cài đặt* native của hướng dẫn micro, UI khôi phục/sao lưu đầy đủ cho `LL-AUTH-103`/`LL-DB-607`, điều hướng `#backup`/`#sync` (app chưa có router theo hash/URL; CTA chỉ mở màn Cài đặt).

---

## 4. Quy chuẩn Logging & Cắt lọc Bảo mật (`scrubSecrets`)

1. **Mức Log theo Môi trường**:
   - `Development`: Cho phép `ERROR`, `WARN`, `INFO`, `DEBUG`.
   - `Production`: Tắt hoàn toàn `DEBUG`; chỉ ghi `ERROR`, `WARN`, `INFO` vào **Circular Ring Log trong RAM (tối đa 50 sự kiện gần nhất)** phục vụ xuất `lingo-live-diag-*.json`.
2. **Hàm Cắt lọc Bắt buộc (`scrubSecrets`)**:
   - Thay thế `([?&](?:key|access_token)=)[^&\s"']+` → `$1[REDACTED]`.
   - Thay thế `(Bearer\s+)[A-Za-z0-9\-._~+/]+=*` → `$1[REDACTED_TOKEN]`.
   - Thay thế `AIza[0-9A-Za-z\-_]{20,}` và `AQ\.[0-9A-Za-z\-_.]{20,}` → `[REDACTED_API_KEY]`.
   - **Cấm tuyệt đối** ghi vào `safeContext` hoặc Diagnostic JSON: `apiKey`, `SYNC_TOKEN`, `Sync Passphrase`, raw URL, `stack` chưa scrub, API response body, nội dung `transcript`, `mistakes`, `phrasebook`, hay `audioBlobs`.
