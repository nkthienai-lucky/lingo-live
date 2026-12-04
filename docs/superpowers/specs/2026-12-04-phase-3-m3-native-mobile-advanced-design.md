# Phase 3 / M3 — Native Mobile Apps, Optional Desktop & Advanced Modes Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P3-M3` |
| **Phiên bản** | `v1.1` *(Bổ sung Mobile D1 Sync Parity, Tauri v2 Adapter Parity, `LingoAudioPlugin` Hardware/BT Edge Cases, `Live Interpret` Safeguards & `TC-43..50`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) · [05-data-models-and-prompts.md](../../05-data-models-and-prompts.md) · [06-tech-stack-and-deployment.md](../../06-tech-stack-and-deployment.md) · [functional-spec.md](../../specs/functional-spec.md) · [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) · [qa-and-test-spec.md](../../specs/qa-and-test-spec.md) · [sdlc-and-cicd-spec.md](../../specs/sdlc-and-cicd-spec.md) · [ADR-005](../../adr/ADR-005-optional-cloud-sync-d1.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

Đưa ứng dụng web đã ổn định ở `M1–M2` lên **Mobile App gốc (Android & iOS qua Capacitor)** giải quyết triệt để Bluetooth HFP, Hardware AEC, lưu trữ SQLite + đồng bộ Cloudflare D1 đa thiết bị (`FR-19`), kết hợp tùy chọn **Desktop (`Tauri v2`)**, các chế độ luyện Speaking nâng cao (`FR-16`, `FR-17`) và pipeline phát hành tự động hoàn chỉnh (`TC-43..50`).

### In-Scope
1. **Capacitor Mobile Apps — Android & iOS (`FR-18`, `FR-19`)**:
   - Build cờ `VITE_TARGET=capacitor`: **tắt hoàn toàn Service Worker PWA** và loại bỏ `sw.js`/`_headers` khỏi `cap sync`.
   - **`LingoAudioPlugin` (`NativeCapacitorAudioEngine`)**: Swift `AVAudioSession.voiceChat` + Kotlin `AudioRecord`/`AcousticEchoCanceler`/`AudioTrack`, thực thi đầy đủ `AudioEngineAdapter` (`onPcmChunk`, `setPlaybackRate`, `getSampleRate`, `onPlaybackStateChanged` chỉ báo `false` khi buffer phần cứng đã phát cạn thực sự kèm `>= 40ms` jitter pre-roll, `onAudioRouteChanged`, `onAudioInterruption`, `onAudioError` → `AppError`). Hỗ trợ `requestAudioPermissions()` gồm quyền runtime **`BLUETOOTH_CONNECT`** trên Android 12+ (API 31+) và phục hồi `onAudioInterruption` `began`/`ended` (chốt gọn Turn WAV khi có cuộc gọi đến, kích hoạt lại `AVAudioSession.setActive(true)` + restart engine khi kết thúc cuộc gọi, `LL-AUD-306`).
   - **Storage, Key Vault & Mobile D1 Sync (`FR-19`, `ADR-005`)**:
     - `SecureKeyStorageAdapter` dùng **iOS Keychain / Android Keystore** (cất `apiKeys`, `SYNC_TOKEN`, và giải mã E2EE D1 `encryptedKeyVault` vào Keychain/Keystore — cấm lưu key/token thô vào SQLite/IndexedDB, `LL-AUTH-104`).
     - `LocalDbAdapter` dùng **`@capacitor-community/sqlite`** (bảng có `updated_at`, `deleted_at`, `sync_meta`, khớp `getChangesSince()`/`applySyncBatch()`, `LL-DB-606`), còn file `.wav` lưu qua **`@capacitor/filesystem`** (`Directory.Data/audio/`) và chỉ lưu metadata + `filePath` trong SQLite `audio_blobs` (FIFO `50MB / 15 phiên`) để tránh OOM JS↔Native bridge.
     - Kết nối tới `AppSettings.syncEndpointUrl` (vd `https://<app>.pages.dev/api/sync`) qua `CORS` allowlist trên `functions/api/sync.ts` (`capacitor://localhost`, `https://localhost`, `LL-SYNC-801..805`).
   - **Versioning & Store Compliance**: Đồng bộ SemVer & `versionCode` (`X*1M + Y*10K + Z*100 + RC`, GA `RC = 99`, `v1.0.0 → 1000099`) qua `scripts/sync-version.mjs`; chạy `release-mobile.yml` xuất `.apk` sideload + `.aab` + `SHA256SUMS.txt` và TestFlight/Simulator `.app`. Đáp ứng `PrivacyInfo.xcprivacy` (`NSPrivacyTracking = false` + API reason codes), ATS `NSAllowsArbitraryLoads = false`, Play Data Safety, Android `R8/ProGuard` keep rules cho `@CapacitorPlugin`, kích thước APK **`< 12MB`**.
2. **Desktop App (Tùy chọn — `Tauri v2`)**:
   - Build cờ `VITE_TARGET=tauri` (tắt PWA SW), bọc `dist/` (`~6–10MB`), chạy `release-desktop.yml`.
   - **Tauri v2 Adapter Parity**: Tái sử dụng `WebAudioEngine` (`AudioWorklet`) + `IndexedDbAdapter` (D1 Sync qua `syncEndpointUrl` với `CORS` `tauri://localhost`), `SecureKeyStorageAdapter` bọc `tauri-plugin-keyring`, `GlobalHotkeyAdapter` qua `@tauri-apps/plugin-global-shortcut` mặc định dùng **Tap-to-Toggle PTT (`BR-33`)** để ổn định trên macOS/Wayland, cấu hình `NSMicrophoneUsageDescription` + entitlement `audio-input` trên macOS và CSP trong `tauri.conf.json`.
3. **Các Chế độ Luyện Nâng cao (`FR-16`, `FR-17`, `UC-10`, `UC-11`)**:
   - **Daily Voice Diary**: Khóa `automaticActivityDetection.disabled = true`, tắt giọng AI trong 120s độc thoại (chỉ ghi âm/input transcription) → Debrief bản viết lại tự nhiên + bản nâng `+1` band.
   - **4-3-2 Fluency Drill (`BR-29`, `LL-AUD-308`)**: 3 vòng `180s → 120s → 90s` cùng 1 chủ đề (`TurnRecord.roundIndex`), nhận xét giữa vòng tối đa 2 gạch đầu dòng qua REST text-only (nếu `429` tự skip để không đứt nhịp), đo tăng trưởng `WPM/SPM/CPM` qua 3 vòng và phân tầng chọn clip trên cả 3 vòng cho Debrief cuối.
   - **Debate Mode**: AI đứng phe đối lập hỏi vặn liên tục cho band cao (`7.0+`).
   - **Live Interpret (`BR-13`, `BR-30`)**: Dùng `translateModelId` với `setup.generationConfig.translationConfig`, đổi chiều `VI ↔ Target` bằng reconnect WS sạch; `ModeStrategy` khóa cứng `allowClientContent = false` và ẩn nút Silence Nudge / Hint / `R`; `TPM Guard` theo dõi trần **`15K / 20K TPM`** (`LL-LIVE-403/404`), cấu hình `slidingWindow` thấp hơn `15K` + auto-rollover trước `18.5K`; fallback `LL-NET-207` + `customModelId` nếu key thiếu quyền model dịch; Debrief xuất tóm tắt hội thoại & độ trễ.
   - **Study Path (15–30 bài), Weakness Radar & Anki CSV Export (`UC-11`)**: Tiến độ `Study Path` lưu trong `settings.studyPathProgress` (tự sync qua D1); `Weakness Radar` vẽ bằng **inline SVG thuần** (không thêm thư viện chart giữ bundle `< 180KB`, hiển thị khi `>= 3` phiên); `Anki CSV` xuất UTF-8 BOM (`\uFEFF`) và **trung hòa formula injection** (prefix `'` trước chuỗi bắt đầu bằng `=`, `+`, `-`, `@`).
4. **Canary Ops (`maintenance.yml`)**: Quét dependency CVE + canary `GET /v1beta/models` hàng tuần mở tối đa 1 Issue cảnh báo nếu model Live thay đổi (`R-01`).

---

## 2. Ranh giới Kỹ thuật Chống phá vỡ Code Lõi
- Không sửa logic State Machine hay `TurnWavRecorder` khi đóng gói Mobile/Desktop — hoán đổi sạch 3 Adapter (`AudioEngineAdapter`, `SecureKeyStorageAdapter`, `LocalDbAdapter`) + `GlobalHotkeyAdapter` qua factory `createPlatformAdapters(VITE_TARGET)` tại điểm khởi tạo và dùng `ModeStrategy` cho `Diary`/`4-3-2`/`Debate`/`Live Interpret`.

---

## 3. Tiêu chí Nghiệm thu (`Gate M3` Exit Criteria)

- [ ] Pass toàn bộ Test Cases M3 **`TC-43..TC-50`** (`FR-16..18`, Web↔Mobile D1 Sync `TC-41..42`, Anki CSV formula safety, Canary workflow).
- [ ] Build Android `.apk` ký số dung lượng **`< 12MB`** và kiểm chứng `sync-version.mjs` (`v1.0.0 → 1000099`); chạy pass kiểm thử trên thiết bị Android & iOS thật với **tai nghe Bluetooth HFP (`BLUETOOTH_CONNECT`)**, **Slow Mode `0.85x`**, và **gián đoạn cuộc gọi đến (`onAudioInterruption`)**.
- [ ] Xác nhận API key & `SYNC_TOKEN` nằm trong Keychain/Keystore (hoặc Tauri Keyring), dữ liệu lưu bền trong SQLite + WAV trong `@capacitor/filesystem`, và đồng bộ 2 chiều Web ↔ Mobile qua Cloudflare D1 thành công.
- [ ] Pass Store Compliance checklist (`PrivacyInfo.xcprivacy`, ATS, Data Safety, R8/ProGuard) + cập nhật `docs/PROJECT_STATE.md` (`M3 = COMPLETED`, `FR-16..18 = DONE`) và `CHANGELOG.md` tag `v1.0.0`.
