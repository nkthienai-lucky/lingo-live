# Quy ước Mã lỗi, Ngoại lệ & Logging Chuẩn hóa (Error Codes & Logging Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-ERR-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](interface-and-protocol-spec.md) · [functional-spec.md](functional-spec.md) · [sdlc-and-cicd-spec.md](sdlc-and-cicd-spec.md) · [ui-ux-spec.md](ui-ux-spec.md) |

---

## 1. Quy ước Cấu trúc Mã lỗi (`LL-<DOMAIN>-<NNN>`)

Mọi ngoại lệ trong toàn hệ thống (Web, Capacitor Mobile, Desktop) **bắt buộc** được chuẩn hóa thành một mã lỗi định danh duy nhất thay vì ném chuỗi tự do:

- **Định dạng**: `LL-<DOMAIN>-<NNN>`
  - `AUTH` (`100–199`): Xác thực API key, WebCrypto, Keychain/Keystore, mật khẩu sao lưu.
  - `NET` (`200–299`): Mạng, WebSocket, timeout, rate limit `429`, HTTP `4xx/5xx`.
  - `AUD` (`300–399`): Quyền micro, `isSecureContext`, `AudioContext`, `AudioWorklet`, Bluetooth/iOS interruption, WAV capture.
  - `LIVE` (`400–499`): Vòng đời phiên `BidiGenerateContent`, `setupComplete`, `proactive_audio`, `TPM Guard`, `sessionResumption`.
  - `EVAL` (`500–599`): Hybrid Multimodal Evaluator, cắt ngân sách `5.5MB`, JSON Schema parse, fallback `429`.
  - `DB` (`600–699`): `IndexedDB`, `VersionError`, `onblocked`, `QuotaExceededError`, FIFO cleanup, Backup JSON, SQLite (`M3`).
  - `CNT` (`700–799`): Tải/kiểm định `ScenarioPack` / `ExamPack`, ảnh/audio đề thi, `BYO Content`, cú pháp `{kanji|kana}`.

---

## 2. Hợp đồng TypeScript Chuẩn (`AppError`)

```typescript
export type ErrorSeverity = 'FATAL' | 'RECOVERABLE' | 'DEGRADED' | 'INFO';

export type RecoveryAction =
  | 'SWITCH_KEY'
  | 'SELECT_MODEL'
  | 'RETRY'
  | 'OPEN_HTTPS'
  | 'REQUEST_MIC'
  | 'RELOAD_PWA'
  | 'EXPORT_BACKUP'
  | 'NONE';

export interface AppError {
  code: LingoErrorCode;         // vd: 'LL-NET-205'
  severity: ErrorSeverity;
  retryable: boolean;
  userMessageVi: string;        // Câu thông báo thân thiện, rõ cách xử lý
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
| **`FATAL`** | Modal / Màn hình chặn rõ ràng + CTA khắc phục | HTTP không an toàn (`LL-AUD-301`), `IndexedDB` thiếu store sau rollback (`LL-DB-601`). |
| **`RECOVERABLE`** | Banner/Toast nổi có nút hành động 1 chạm | Hết hạn key (`LL-AUTH-102`), rớt WS (`LL-NET-202`), từ chối quyền mic (`LL-AUD-302`). |
| **`DEGRADED`** | Banner vàng không chặn luồng (app chạy chế độ dự phòng) | Evaluator `429` chuyển Text-only Fallback (`LL-EVAL-503`), `VersionError` mở DB version-less. |
| **`INFO`** | Pill/Thông báo nhẹ tự ẩn hoặc chú thích nhỏ | Cắt bớt clip WAV vừa `5.5MB` (`LL-EVAL-501`), dọn FIFO audio cũ (`LL-DB-604`). |

---

## 3. Danh mục Mã lỗi Chính thức (`LingoErrorCode` Registry)

### 3.1. `AUTH` — Xác thực & Bảo mật Key (`LL-AUTH-1xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-AUTH-101` | `RECOVERABLE` | `false` | Chưa có API key nào đang `isActive` trong Vault | `SWITCH_KEY` |
| `LL-AUTH-102` | `RECOVERABLE` | `false` | Key không hợp lệ / bị từ chối (`401`, `403`, WS `1008`) | `SWITCH_KEY` |
| `LL-AUTH-103` | `FATAL` | `false` | Lỗi mã hóa/giải mã `WebCrypto AES-GCM` trên trình duyệt | `EXPORT_BACKUP` |
| `LL-AUTH-104` | `RECOVERABLE` | `true` | Lỗi đọc/ghi `iOS Keychain` hoặc `Android Keystore` (`M3`) | `RETRY` |
| `LL-AUTH-105` | `RECOVERABLE` | `false` | Sai mật khẩu giải mã `encryptedApiKeys` khi Import Backup | `RETRY` |

### 3.2. `NET` — Mạng, WebSocket & REST API (`LL-NET-2xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-NET-201` | `RECOVERABLE` | `true` | Thiết bị mất kết nối mạng (`navigator.onLine === false`) | `RETRY` |
| `LL-NET-202` | `RECOVERABLE` | `true` | WebSocket đóng bất thường (`1006`) hoặc hết 3 lần reconnect | `RETRY` |
| `LL-NET-203` | `RECOVERABLE` | `true` | Hết thời gian nối lại sau tín hiệu `goAway` | `RETRY` |
| `LL-NET-204` | `RECOVERABLE` | `true` | REST request quá hạn (`8s` discovery / `30s` evaluator) | `RETRY` |
| `LL-NET-205` | `DEGRADED` | `true` | Chạm rate limit `HTTP 429` / `RESOURCE_EXHAUSTED` trên Live/Helper | `SWITCH_KEY` |
| `LL-NET-206` | `RECOVERABLE` | `true` | Máy chủ Google quá tải tạm thời (`HTTP 503`) | `RETRY` |
| `LL-NET-207` | `RECOVERABLE` | `false` | Model ID không tồn tại hoặc không hỗ trợ (`HTTP 404` / `400`) | `SELECT_MODEL` |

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
| `LL-LIVE-405` | `DEGRADED` | `true` | `sessionResumptionUpdate` trả `resumable: false`, dùng handle cũ | `NONE` |
| `LL-LIVE-406` | `DEGRADED` | `false` | Gói tin server không đúng định dạng kỳ vọng (bỏ qua an toàn) | `NONE` |

### 3.5. `EVAL` — Chấm điểm Đa phương thức (`LL-EVAL-5xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-EVAL-501` | `INFO` | `false` | Batch WAV vượt `5.5 MB` Base64, đã tự động lọc/trim giữ trong ngân sách | `NONE` |
| `LL-EVAL-502` | `DEGRADED` | `true` | JSON trả về từ Evaluator sai `Zod` schema → rơi về Text-only Fallback | `RETRY` |
| `LL-EVAL-503` | `DEGRADED` | `true` | Evaluator gặp `429`/`503`/Offline → chấm bằng Text-only, giữ nguyên WAV | `SWITCH_KEY` |
| `LL-EVAL-504` | `RECOVERABLE` | `false` | Evaluator model không nhận audio inline (`400`) → cần đổi sang model Flash | `SELECT_MODEL` |
| `LL-EVAL-505` | `INFO` | `false` | Phiên có `0` lượt user nói hợp lệ, bỏ qua bước chấm điểm | `NONE` |

### 3.6. `DB` — Lưu trữ Cục bộ & Sao lưu (`LL-DB-6xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-DB-601` | `DEGRADED` | `false` | Gặp `VersionError` khi rollback Web → chạy ở chế độ mở DB version-less *(hoặc `FATAL` nếu thiếu store bắt buộc)* | `EXPORT_BACKUP` |
| `LL-DB-602` | `RECOVERABLE` | `true` | `IndexedDB.onblocked` do tab khác đang giữ kết nối phiên bản cũ | `RELOAD_PWA` |
| `LL-DB-603` | `RECOVERABLE` | `false` | Bộ nhớ trình duyệt đầy (`QuotaExceededError`), cần dọn audio hoặc export | `EXPORT_BACKUP` |
| `LL-DB-604` | `INFO` | `false` | Đã tự động xóa clip WAV cũ nhất theo FIFO (`> 50MB / 15 phiên`) | `NONE` |
| `LL-DB-605` | `RECOVERABLE` | `false` | File JSON Import sai `Zod` schema hoặc `schemaVersion` không tương thích | `EXPORT_BACKUP` |
| `LL-DB-606` | `FATAL` | `true` | Lỗi khởi tạo `@capacitor-community/sqlite` trên thiết bị Mobile (`M3`) | `RETRY` |

### 3.7. `CNT` — Gói Nội dung, Tài nguyên & BYO (`LL-CNT-7xx`)
| Mã | Severity | Retry | Nguyên nhân gốc | `recoveryAction` |
| :--- | :--- | :--- | :--- | :--- |
| `LL-CNT-701` | `RECOVERABLE` | `true` | Lỗi `fetch()` tải `ScenarioPack`/`ExamPack` từ `public/packs/` | `RETRY` |
| `LL-CNT-702` | `FATAL` | `false` | JSON pack hỏng cấu trúc `Zod` | `NONE` |
| `LL-CNT-703` | `DEGRADED` | `true` | Thiếu tệp ảnh `.webp` hoặc clip mẫu `.ogg/.opus` đề thi | `RETRY` |
| `LL-CNT-704` | `RECOVERABLE` | `false` | Nội dung `BYO Content` vượt giới hạn `4,000` ký tự | `NONE` |
| `LL-CNT-705` | `DEGRADED` | `false` | Chuỗi tiếng Nhật sai cú pháp `{kanji|kana}` (fallback hiển thị chữ thô an toàn) | `NONE` |

---

## 4. Quy chuẩn Logging & Cắt lọc Bảo mật (`scrubSecrets`)

1. **Mức Log theo Môi trường**:
   - `Development`: Cho phép `ERROR`, `WARN`, `INFO`, `DEBUG`.
   - `Production`: Tắt hoàn toàn `DEBUG`; chỉ ghi `ERROR`, `WARN`, `INFO` vào **Circular Ring Log trong RAM (tối đa 50 sự kiện gần nhất)** phục vụ xuất `lingo-live-diag-*.json`.
2. **Hàm Cắt lọc Bắt buộc (`scrubSecrets`)**:
   - Mọi bản ghi log và file chẩn đoán đều đi qua hàm:
     - Thay thế `([?&](?:key|access_token)=)[^&\s"']+` → `$1[REDACTED]`.
     - Thay thế `AIza[0-9A-Za-z\-_]{20,}` → `[REDACTED_API_KEY]`.
   - **Cấm tuyệt đối** ghi vào `safeContext` hoặc Diagnostic JSON: `apiKey`, raw URL, `stack` chưa scrub, API response body, nội dung `transcript`, `mistakes`, `phrasebook`, hay `audioBlobs`.
