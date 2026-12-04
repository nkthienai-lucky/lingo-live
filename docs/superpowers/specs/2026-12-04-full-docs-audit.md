# Báo cáo Kiểm toán Toàn diện 3 Góc độ (`AUDIT-01`)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `AUDIT-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Approved — Đã chốt` |
| **Ngày kiểm toán** | `2026-12-04` |
| **Phạm vi** | Toàn bộ kho tài liệu (`DOC-00..07`, `SPEC-*`, `ADR-001..004`, Governance) |
| **Trạng thái xử lý** | **Đã vá toàn bộ lỗi `CRITICAL`, `HIGH` và phần lớn `MEDIUM` vào các tài liệu chuẩn (`v1.1`)** |

---

## 1. Tổng quan Kiểm toán (3 Subagents Độc lập)

Kho tài liệu của **LingoLive** đã được rà soát chéo đồng thời bởi 3 kiểm toán viên độc lập:
1. **Chief Architect & Audio/Protocol Auditor** (`46c013d7`) — Phát hiện **4 `CRITICAL`**, **4 `HIGH`**, **4 `MEDIUM`**, **2 `LOW`**.
2. **Principal PM, SLA Pedagogy & UX/QA Auditor** (`cb151459`) — Phát hiện **4 `CRITICAL`**, **5 `HIGH`**, **3 `MEDIUM`**, **1 `LOW`**.
3. **Staff DevOps / SRE & PLM Auditor** (`a5b626c9`) — Phát hiện **3 `CRITICAL`**, **4 `HIGH`**, **3 `MEDIUM`**, **1 `LOW`**.

---

## 2. Danh sách Các Lỗi Nghiêm trọng (`CRITICAL` & `HIGH`) Đã Phát hiện & Cách Đã Vá

### Nhóm A — Kiến trúc, Real-Time Audio & Giao thức (`DOC-04`, `DOC-05`, `SPEC-API-01`, `ADR-002/003`)
1. **[CRITICAL] Sai số toán học `<= 6 MB` Base64 vs `2–3 phút` audio**: `32KB/s` PCM sau Base64 là `~42.67KB/s` (`3 phút = 7.68MB > 6MB`). → **Đã sửa**: Chốt thuật toán byte-budget `MAX_AUDIO_BASE64_BYTES = 5_500_000` (`~125s` audio, max 5 clips) và tự trim cửa sổ nếu 1 clip đơn vượt ngưỡng.
2. **[CRITICAL] Lệch `AudioEngineAdapter` ↔ `LingoAudioPlugin` & nơi đóng gói Turn WAV**: Thiếu `onPlaybackStateChanged`, `onInterruption`, `dispose`, `requestPermission` và xung đột nơi gọi `TurnWavRecorder`. → **Đã sửa**: Đưa `TurnWavRecorder` về **Shared Core** dùng chung `onPcmChunk`, bổ sung đầy đủ interface parity giữa Web & Capacitor.
3. **[CRITICAL] Bẫy Giao thức Gemini Live `v1beta`**:
   - Ghi đè `sessionResumption.handle` bằng chuỗi rỗng khi `resumable === false` → **Đã sửa**: Chỉ lưu khi `update.resumable && update.newHandle`; `setup` mới gửi `{}`.
   - Thiếu cổng chờ `setupComplete` (`SetupPending → Ready`) → **Đã sửa**.
   - Chuyển `AiSpeaking → Listening` ngay tại `turnComplete` khi buffer 24kHz còn 2–5s chưa phát hết → **Đã sửa**: Chỉ chuyển khi `serverTurnComplete && !isPlaying()` (`onPlaybackDrained` + 150ms guard).
4. **[CRITICAL] Lỗ hổng bảo mật BYOK (`?key=` URL query, plaintext IndexedDB, plaintext export)**: → **Đã sửa**: Toàn bộ REST dùng header `x-goog-api-key`, Web dùng `WebCrypto AES-GCM`, Native dùng Keychain/Keystore, Export key bắt buộc mã hóa `PBKDF2-AES-GCM`, thêm `CSP` chặn rò rỉ.
5. **[HIGH] Resampling thiếu Anti-Aliasing, sai khái niệm Ring Buffer & Leak `activeSources[]`**: → **Đã sửa**: Yêu cầu Biquad/FIR low-pass `~7.5kHz` + `fractionalPhase` đọc động `ctx.sampleRate`, bỏ ring buffer ghi đè câu dài, dùng `Set<AudioBufferSourceNode>` + `onended` + `try/catch`.
6. **[HIGH] Thiếu interface `EvaluationResult`, `ExamPack`, `enum` cho `MistakeCategory`**: `responseSchema` cũ cứng 4 tiêu chí IELTS làm gãy TOEIC 5 Tasks / HSKK / TOPIK. → **Đã sửa** toàn diện trong `DOC-05` (`dimensions[]` động + `enum`).
7. **[HIGH] Thiếu `translationConfig` (`M3`), endpoint `BidiGenerateContentConstrained` (Ephemeral Token), và quy tắc gửi ảnh đề khi `IDLE`**: → **Đã sửa** trong `SPEC-API-01`.
8. **[HIGH] Vòng đời `AudioContext` iOS Safari (`onstatechange`, Bluetooth HFP 16kHz)**: → **Đã sửa** trong `DOC-04`.

### Nhóm B — DevOps, CI/CD, PWA & PLM (`SPEC-OPS-01`, `DOC-06`, `DOC-07`, Governance)
9. **[CRITICAL] Bẫy `DOMException: VersionError` khi Rollback `IndexedDB`**: Rollback bản Web về `DB_VERSION` cũ hơn DB trên đĩa user sẽ crash toàn app; Pre-upgrade backup cũng cần đọc version-less trước khi mở `TARGET_DB_VERSION`. → **Đã sửa** trong `SPEC-OPS-01` §2.2 & thêm `TC-40`.
10. **[CRITICAL] CSP chặn `AudioWorklet` (`script-src 'self'`), thiếu `media-src blob:` & thiếu `Cache-Control: no-cache` cho `sw.js`**: → **Đã sửa**: Tách worklet thành file tĩnh trên origin (`/worklets/pcm-processor.js`), `injectRegister: 'script'`, bổ sung `media-src 'self' blob:`, `no-cache` cho `sw.js`/`index.html` và cấm `SharedArrayBuffer` (`no COEP`).
11. **[CRITICAL] Rò rỉ API key qua URL `?key=` trong file chẩn đoán `lingo-live-diag-*.json`**: → **Đã sửa**: Không lưu raw URL/stack/body, thêm regex scrubber `[REDACTED]` + self-check assertion & cảnh báo trong `bug_report.md`.
12. **[HIGH] Xung đột Service Worker PWA trong Capacitor + `WKWebView` eviction**: → **Đã sửa**: Build Mobile dùng `VITE_TARGET=capacitor` tắt SW, lưu DB bằng `@capacitor-community/sqlite` ở `M3`.
13. **[HIGH] Trùng `versionCode` khi dùng tag `-rc.N`, thiếu 4 secrets Android & trigger tag fail ở M1/M2**: → **Đã sửa**: Công thức `X*1M + Y*10K + Z*100 + RC`, `scripts/sync-version.mjs`, kiểm tra tồn tại thư mục `android/`/`src-tauri/` trước khi chạy release job, bổ sung Store Compliance M3.
14. **[HIGH] Playwright WebKit Linux không có fake audio flags & Lighthouse 12 bỏ category `pwa`**: → **Đã sửa**: Mock `AudioEngineAdapter` trên WebKit + `isSecureContext` cho `TC-12`; dùng Lighthouse `performance/accessibility` + Playwright SW/manifest assertions.

### Nhóm C — Sư phạm, Toán học Chấm điểm, UX & Truy vết (`DOC-00`, `DOC-02`, `DOC-03`, `SPEC-FUNC/SCORE/UX/QA`)
15. **[CRITICAL] `SPM` tiếng Nhật đếm Kanji như 1 âm tiết (lệch 35–50%)**: → **Đã sửa**: Đổi nhãn & công thức `ja` thành **`CPM` (`ký tự/phút`)**.
16. **[CRITICAL] Thiếu pha `ReadingPrompt` trong `Exam Sim`**: Mở `activityStart` lúc AI chưa đọc xong câu hỏi sẽ bị `!isPlaying()` khóa mất audio thí sinh. → **Đã sửa**: Bổ sung state `ReadingPrompt` trong `DOC-03` & `UC-05`.
17. **[CRITICAL] Thiếu chuẩn đề/quy đổi `HSKK` (Sơ/Trung/Cao), `TOPIK` & nhầm `JLPT` có Speaking**: → **Đã sửa**: Loại `JLPT` khỏi Exam Speaking (giữ `BJT` J5–J1+), bổ sung bảng chi tiết `HSKK 3 cấp` (kèm quy chuẩn `.ogg/.opus` `<= 40KB` lazy-load) & `TOPIK Speaking` `0–200 → Cấp 1–6`.
18. **[CRITICAL] Lỗ hổng Truy vết (`BR-31` mồ côi, `Gate M1` thiếu `TC-31/33/34`, thiếu TC cho `UC-02`/`Coach`/`BYO`)**: → **Đã sửa**: Cập nhật đầy đủ `BR-01..34`, `TC-01..40` xếp tăng dần và đồng bộ `Gate M1` / `Gate M2`.
19. **[HIGH] Lỗi toán học `SPEC-SCORE-01` & chuẩn ETS TOEIC Q3–Q7**: Sửa mẫu số nhỏ `< 6s → speedMetric = null`, reset `hangover`, adaptive noise floor, IELTS sub-scores số nguyên, công thức TOEIC partial-part `Math.round`, đồng bộ `TOEIC Q3–Q4` `45s/30s`, `Q5–Q7` `3s` prep, và `Scratchpad` thống nhất với `Prep >= 30s`.
20. **[HIGH/MEDIUM] WCAG AA Contrast, A11y & State Matrix `SPEC-UX-01`**: Chỉnh toàn bộ token Light/Dark đạt `>= 4.5:1`, chuyển `aria-live="assertive"` khỏi bộ đếm từng giây, thêm `Tap-to-Toggle PTT`, chặn phím tắt khi đang gõ text, nâng `<rt>` lên `0.6875em`, bổ sung 8 component còn thiếu vào Matrix, và thiết kế A/B replay cho `Shadowing` + `{kanji|kana}` bắt buộc ở `Debrief`.

---

## 3. Kết luận Mức độ Sẵn sàng (Readiness Verdict)

Sau khi khắc phục đồng bộ **11 lỗi `CRITICAL`** và **13 lỗi `HIGH`** trên, bộ tài liệu thiết kế, đặc tả chính thức (`SPEC-*`), quyết định kiến trúc (`ADR-001..004`) và quy trình vòng đời/CI-CD (`SPEC-OPS-01`) đã đạt độ nhất quán kỹ thuật & sư phạm rất cao — **sẵn sàng để bắt đầu Cột mốc `M0 Technical Verification Spike` hoặc lập kế hoạch triển khai chi tiết `M1`**.

---

## 4. Kiểm toán Lớp Quản trị, State Tracking, Mã lỗi & Playbook (Governance Pass — Subagent `2ef6bbcc`)

- **Kết quả**: **0 `CRITICAL`**, **4 `HIGH`**, **5 `MEDIUM`**, **3 `LOW`** — toàn bộ **12 điểm** đã được vá ngay trong cùng đợt chuẩn hóa:
  - Phân tách rõ `LL-EVAL-503` (`429`, `SWITCH_KEY`) vs `LL-EVAL-506` (`503/Timeout 30s/Offline`, `RETRY` Text-only Fallback), `LL-DB-601` (`DEGRADED`, rollback version-less thành công) vs `LL-DB-607` (`FATAL`, thiếu core store), `LL-AUTH-102` (auth) vs `LL-NET-207` (`WS 1007/1008` model not found), `LL-DB-602` (`RETRY`), và `LL-CNT-706` (PWA SW error) + `messageKey?` i18n trên `AppError`.
  - Đồng bộ đường dẫn `src/core/{audio,gemini,scoring,storage}` + `src/adapters/` xuyên suốt `SPEC-OPS-01`, `SPEC-FLOW-01` và `.agents/rules/01`.
  - Đồng bộ phiên bản bảng `PROJECT_STATE.md` §3 khớp thực tế header các file, bỏ `?key=` khỏi `DOC-07`, sửa regex `access_token=` trong `SPEC-OPS-01`, và làm rõ `interactionStatus === 'IDLE'` + `'self'` CSP trong `.agents/rules/02..03`.
  - Xác nhận tổng dung lượng `AGENTS.md` + `.agents/rules/*.md` chỉ `~12KB` (dưới xa ngưỡng `24KB/file` và `20K tokens`).
