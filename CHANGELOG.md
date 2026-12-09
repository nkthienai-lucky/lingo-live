# Changelog

Tất cả thay đổi đáng chú ý của **LingoLive** được ghi nhận tại đây theo chuẩn [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) và quy ước [Semantic Versioning](https://semver.org/).

## [Unreleased]
### `UX-0` Hotfix — niềm tin điểm số, ngõ cụt khôi phục & trạng thái mic (`SPEC-UX-V2`, `HF-01..08`)
- `fix:` **Debrief không báo điểm giả (`HF-01`)**: khi chấm dự phòng bằng văn bản (`text_fallback`) hoặc phiên chưa chấm, Debrief, Lịch sử và biểu đồ tiến độ không còn dùng band mục tiêu như điểm đạt được; hiển thị nhãn "Ước lượng"/"Chưa chấm", ẩn vòng điểm xanh và thanh tiêu chí giả, thay "Không ghi nhận lỗi mới" bằng thông điệp trung tính, thêm banner khi phiên cũ không còn WAV (`BR-25`). Không đổi schema lưu trữ.
- `fix:` **Khôi phục Sao lưu/Khôi phục/Xuất chẩn đoán trong Cài đặt (`HF-02`, `FR-14`)**: nhóm "Dữ liệu & sao lưu" mới; xuất mặc định bỏ khóa API thô (`BR-22`), khôi phục có xác nhận ghi đè; CTA lỗi `EXPORT_BACKUP` dẫn tới nút thật.
- `fix:` **Ô nhập tay Model ID (`HF-03`, `BR-01`)**: override thủ công + "Xóa ghi đè"; CTA `SELECT_MODEL` dẫn tới đúng ô; không hardcode model ID.
- `fix:` **Trạng thái mic trung thực (`HF-04`)**: `selectMicUiState` dùng chung `shouldMicGateBeOpen` cho nút mic và phím tắt; AI đang nói ở Hands-Free hiển thị "micro tạm đóng"; thi tự ghi hiển thị "Đang ghi bài thi"; sửa Retell Q&A Hands-Free không mở được lượt nói. Ở Diary/4-3-2 với `push_to_talk`, phím Space nay bật/tắt tạm dừng như gate và bị bỏ qua giữa các vòng drill.
- `fix:` **Mobile Stage (`HF-05`, `HF-06`)**: dock mic không cuộn, luôn ở hàng cuối màn hình (có `safe-area`), khôi phục Chậm (R) và Phụ đề (T), `HintRescueSheet` neo theo dock; Exam đặt đồng hồ/đề lên trước Transcript (giới hạn `28vh`).
- `fix:` **Retell không lộ truyện (`HF-07`)**: che truyện ở các pha nghe, kể lại và hỏi-đáp; hiện lại ở Debrief.
- `fix:` **Contrast nút KeyVault (`HF-08`)**: thêm `--state-success-solid`, `--state-success-solid-hover`, `--on-success` (≥ `4,5:1` ở cả hai theme) kèm test đọc thẳng `tokens.css`.
- `fix:` Sau review độc lập: Diary/4-3-2 với `push_to_talk` nay thật sự tạm dừng mic khi bấm nút/Space (trước đó hiển thị "Tạm dừng" nhưng không có tác dụng); Retell lưu `storyTurnCount` để không che nhầm câu hỏi Q&A; banner dự phòng `429/503` không hiện sai ở phiên chấm text-only thành công; ẩn "Xóa ghi đè" khi chưa có danh sách model; chỉ focus mục Cài đặt khi đi từ CTA khôi phục lỗi.
- `perf:` Entry JS `147.682 B` gzip (trước `145.730 B`), dưới ngân sách `180 KiB`.

### Phase 3 (`M3` = `GATE_REVIEW`: `M3-A` Web Live + `M3-B` Native Mobile Capacitor 7, Tauri v2 Desktop & Release CI)
- **Track `M3-B` — Native Mobile (`Capacitor 7`), Desktop (`Tauri v2`) & Release CI (`FR-18`, `FR-19`, `TC-43..46`)**:
  - Triển khai project `Capacitor 7` (`android/`, `ios/`, `capacitor.config.ts`), plugin âm thanh gốc `LingoAudioPlugin.kt` (Android API 29–35 HFP/SCO vs `setCommunicationDevice`, `BLUETOOTH_CONNECT` denial fallback, `AudioFocus`, null-safe AEC, `PlaybackParams` `0.85x`, `MediaExtractor`+`MediaCodec` cho `.m4a`) & `LingoAudioPlugin.swift` (iOS `AVAudioSession.voiceChat`, VPIO, `AVAudioConverter`, `AVAudioUnitTimePitch`, hardware `.dataPlayedBack`), cùng `NativeCapacitorAudioEngine` giữ JS shadow state (`flushPlayback() < 100ms`).
  - Triển khai `LingoSecureStoragePlugin` (`AndroidKeyStore` AES-GCM + `android:allowBackup="false"`, `iOS Keychain` `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`), `CapacitorKeyVault` & `TauriKeyringVault` dùng chung `KvSecretVault`, và `CapacitorSqliteAdapter` (SQLite + `@capacitor/filesystem` WAV sanitize & FIFO physical cleanup, tái sử dụng `WebCloudSyncAdapter` qua bảng `sync_meta` và `settingsSync.ts`).
  - Triển khai tùy chọn Desktop `Tauri v2` (`src-tauri/`, `useHttpsScheme: true`, CSP riêng, Rust `keyring` commands, `TauriHotkeyAdapter` với `CommandOrControl+Shift+Space` + Wayland degrade êm, native save dialog/share `exportFile.ts`).
  - Triển khai `scripts/sync-version.mjs`, Store Compliance (`PrivacyInfo.xcprivacy`, `ITSAppUsesNonExemptEncryption = false`, `NSAllowsArbitraryLoads = false`, `proguard-rules.pro`, ABI-split `arm64-v8a < 12MB`), `.github/workflows/release-mobile.yml` và `.github/workflows/release-desktop.yml`.
- **Track `M3-A` — Web Advanced Modes, `Live Interpret` & Canary Ops (`FR-16`, `FR-17`, `TC-47..50`)**:
  - Triển khai `Daily Voice Diary` 120s (cấm Auto-VAD/AI audio + offline WAV fallback), `4-3-2 Fluency Drill` (`180s → 120s → 90s`, tip 5s skip 429), `Debate Mode`, `Live Interpret` (`Gemini 4 Live Translate`, `VI ↔ Target` swap, `18.2K` TPM rollover), `Study Path` (60 bài/4 ngôn ngữ, set-union sync), `Weakness Radar` SVG thuần, `AnkiCsvExporter` chống CSV injection OWASP, `scripts/canary-models.mjs` và `.github/workflows/maintenance.yml`.

## [0.3.0-m2] - 2026-12-06
### Phase 2 (`M2`) Full 4-Language, Beginner `A0→A1`, Exam Suite (`IELTS`/`HSKK`/`TOPIK`/`BJT`), `BYO Content` & `Shadowing Drill` (`M2 = COMPLETED`)
- **4 Ngôn ngữ & Ngữ âm CJK siêu nhẹ (`FR-08`, `TC-24`, `TC-25`)**:
  - Triển khai `JaRubyParser` + pure-React `<RubyText>` (`{kanji|kana}` an toàn XSS, zero `dangerouslySetInnerHTML`, `<rt className="text-[0.7em]">`), `KoRomanizer` (Revised Romanization JS thuần `<= 2KB` hỗ trợ `연음`/`비음화`/`유음화`/`거센소리되기`), `PhoneticsProvider`, `LanguageRegistry` hỗ trợ đăng ký/xóa Custom `LanguageProfile` JSON (`LL-CNT-702` chặn ghi đè `en`/`zh`/`ja`/`ko`), cùng tốc độ `CPM` (`ja`) / `SPM` (`zh`/`ko`) / `WPM` (`en`).
- **Track Mất gốc `A0→A1` & Quick Placement (`FR-11`, `TC-30`, `TC-37`)**:
  - Triển khai `PlacementEvaluator` + `placementRunner` + lazy `QuickPlacementModal` (4 nấc `20s/30s/45s/60s` thu âm PCM thật, `[Bỏ qua — Xếp A0]` và `< 2s` `LL-AUD-307` xếp `A0` với `0` REST calls) và `GuidedTemplatesBar` (mẫu câu tiếng Việt cho người mới `A0→A1` + anti-accent-bleed).
- **Bộ 5 Kỳ thi Chuẩn (`FR-09`, `FR-10`, `TC-29`)**:
  - Bổ sung `IeltsScaler`, `HskkScaler` (`60/100`), `TopikScaler` (`0–200`, Cấp 1–6, trừ tối thiểu `-15%` khi dùng `반말` trong ngữ cảnh trang trọng), `BjtScaler` (`0–800`, `J5–J1+`), ngân sách stratified `<= 5.5MB` Base64 trong `selectAndTrimEvaluatorClips()`, `IELTS` `flexible_ptt` + `cueCardBullets` + `60s` prep, và `HSKK` `static_audio` `.m4a` (`<= 40KB`, `WebAudioEngine.playStaticAudioUrl`).
- **BYO Content & Shadowing Drill (`FR-13`, `FR-15`, `TC-32`, `TC-35`, `TC-39`)**:
  - Triển khai `ByoGenerator` + lazy `ByoContentModal` (chặn `> 4,000` ký tự UTF-16 `LL-CNT-704`, bọc `<untrusted_user_content>`, fallback cục bộ khi `429` `LL-EVAL-503`).
  - Triển khai `ShadowingStage` + `shadowingRunner` + `AiTurnAudioCache` `10MB` (`ShadowingModel -> ShadowingUser (PTT) -> ShadowingCompare` đối chiếu A/B tuần tự, tốc độ `0.85x`/`1.0x`).
- **Starter Packs & Gate `M2` Verification**:
  - Hoàn thiện 12 Scenario Packs (4 ngôn ngữ × `beginner`/`everyday`/`workplace`), 7 Exam Packs, 3 clip `.m4a` (`<= 40KB`) + ảnh `.webp` (`<= 50KB`), `src/core/storage/packValidation.ts` (`validate:packs`), và bộ E2E Playwright `tests/e2e/m2-full-flows.spec.ts` (`Gate M2` PASS).

## [0.2.0-m1] - 2026-12-06
### Phase 1 (`M1`) Closeout Audit & Production Hardening (`M1 = COMPLETED` tại `https://lingo-live-ea1.pages.dev`)
- **Batch C — UI/UX, A11y, i18n, Mobile Thumb-Zone & Spike Cleanup**:
  - Sửa trùng lặp `KeyVaultModal` trong `HomeScreen` + `App.tsx`, bổ sung `inert` và `aria-hidden` cho nền khi mở dialog (`App.tsx`, `HomeScreen`, `WarmupScreen`, `StageScreen`, `LibraryScreen`).
  - Ghim thanh điều khiển di động (`fixed inset-x-0 bottom-0 ... thumb-zone-safe`, `pb-32 lg:pb-6`, `TranscriptPane` `order-first lg:order-last`) và bottom-sheet cho `HintRescueSheet` trên màn hình nhỏ.
  - Ràng buộc phải có API key trước khi bắt đầu (`QuickSetupBar`, `WarmupCard`), phân nhánh khôi phục lỗi theo `error.recoveryAction` trong `WaveformStage` (`SWITCH_KEY`/`SELECT_MODEL` mở Key Vault thay vì báo sai mất WebSocket), hiển thị lỗi non-fatal nội tuyến trong `StageScreen` và ánh xạ `Escape` ở `ErrorFallback` về trang chủ.
  - Khép các mạch nối Batch B: giữ nguyên `debrief` khi `retryAudioEvaluation()` chạy (`evaluatingOrigin === 'debrief'`), khóa nút điều hướng khi đang chấm lại (`DebriefScreen`), chỉ hiện banner fallback 429 khi thực sự rơi vào fallback có audio (`evaluationNotice`), khóa nhãn `TOEIC Speaking` theo `examType === 'toeic_speaking'`, gắn badge `"Ước lượng theo Part — mẫu nhỏ"`, Việt hóa `mistake.category` qua `src/ui/utils/mistakeLabels.ts`, và giữ `Scratchpad` dùng chung `sharedPrepGroupId` (`q8-q10`) ở chế độ chỉ đọc trên Q9–Q10.
  - Hoàn thiện phím tắt `Space` không chặn nút bấm ngoài mic (`useStageShortcuts`), `useDialogFocus` hỗ trợ `Escape` thống nhất & loại trừ `[inert]`/`[aria-hidden="true"]`, sửa nút `Bỏ qua` ở `WarmupCard` sang vào nói luôn và thêm `Về trang chủ`, bọc `<Suspense>` trong `AppErrorBoundary`, thêm `theme: 'system' | 'dark' | 'light'` lưu bền vững vào `AppSettings`, điều hướng tab bàn phím WAI-ARIA trong `LibraryScreen`, gắn `lang` đích và lớp RTL-safe (`ms-*`/`ps-*`/`pe-*`/`text-start`/`text-end`), sửa nhãn `R: Nói lại chậm hơn` và dọn sạch harness tạm `SpikeApp`.
- **Batch B — Audio, Live Protocol & Session State Machine**:
  - Chuẩn hóa `AudioWorklet` + resampler, `LiveWsClient` queue/drain/reconnect, `ExamRunner` (`ReadingPrompt` watchdog, `sharedPrepGroupId`), `runEvaluatorAndPersist` (`evaluationNotice`, `evaluatingOrigin`).
- **Batch A — Security, Storage, D1 Sync, Zod v4 & CI**:
  - Vá Zod v4 CSP `jitless`, kiểm tra endpoint & prototype key guard, D1 `/api/sync` fail-closed & redaction, nâng cấp `zod@^4.6.7`, tối ưu `registerSW` bất đồng bộ (`injectRegister: false` qua `virtual:pwa-register` + Workbox `runtimeCaching`) và lazy-load màn hình phụ.
- **Phase 1B / `M1-B` Session State Machine, 5-Screen Minimalist UI, PWA & CI/CD (`Gate M1` Automated = PASSED)**:
  - Triển khai tầng State & Orchestration (`src/state/`): `appStore` (Key Vault, Backup/Restore, Diagnostics Redaction, PackLoader, Cloud Sync D1), `sessionStore` (`Idle → Warmup → Connecting → SetupPending → Ready → Reconnecting → Evaluating → Debrief → ErrorFallback`, Push-to-Talk & Hands-Free `audioStreamEnd`, Barge-in, `4.5s` `SilenceNudge`, `goAway`/`resumable` guard, TOEIC Q1–Q11 Exam Sim runner, `429` text-fallback + Audio retry, `0`-turn guard).
  - Triển khai 5 màn hình tối giản WCAG AA (`Tailwind v4` tokens, `src/locales/vi.json`, `React.lazy()` cho `DebriefScreen` & `LibraryScreen`): `HomeScreen`, `WarmupScreen`, `StageScreen` (kèm `useStageShortcuts` `Space`/`H`/`R`/`T`/`Esc`, `ExamControlHeader`, `Scratchpad`, `TranscriptPane` 4 mức + lazy Pinyin `zh`, `WordLookupModal`, `HintRescueSheet`, `SilenceNudgeBanner`, `TpmGuardMeter`, `MicPttControl`), `DebriefScreen`, `LibraryScreen` (Mistake Bank, Phrasebook, History, Cloud Sync, Backup & Diagnostics).
  - Triển khai PWA an toàn (`vite-plugin-pwa` với `injectRegister: false` qua `virtual:pwa-register`, `registerType: 'prompt'`, Workbox `runtimeCaching`, `PwaUpdateBanner` tuân thủ `BR-31` không ép reload khi đang nói, `public/icons/icon-{192,512}.png`).
  - Bổ sung Playwright E2E (`tests/e2e/m1-core-flows.spec.ts`), `scripts/check-bundle.mjs` (xác minh strict CSP zero inline `<script>`, entry JS `< 180 KiB` gzip-9, `0` `pinyin-pro` trong entry chunk), `.gitleaks.toml` (chỉ allowlist `AIzaSyTEST_MOCK_KEY_*`), và GitHub Actions workflows (`.github/workflows/ci.yml` + `.github/workflows/deploy-web.yml`).
- **Phase 1A / `M1-A` Core Data, D1 Sync, Scoring & Packs**:
  - Triển khai tầng lưu trữ & bảo mật: `IndexedDbAdapter` 8 stores (`VersionError` fallback + FIFO quota cleanup), `WebCryptoKeyVault` (non-extractable AES-GCM wrapping key), `BackupCrypto` (PBKDF2 600k + Zod `ApiKeyProfileSchema`), `functions/api/sync.ts` D1 delta sync + `WebCloudSyncAdapter` (multi-endpoint watermarks, self-echo vault skip).
  - Triển khai tầng sư phạm & ngôn ngữ: `ExamScorerRegistry` (TOEIC/IELTS/HSKK/TOPIK/BJT + `Active Speaking` / `WPM/SPM/CPM`), `LanguageRegistry` (lazy dynamic `pinyin-pro` cho `zh`), `ModeStrategy`, `PromptBuilder` (5-block Live instruction + strict Multimodal Evaluator schema), `WordLookup`, `MistakeBankManager`, cùng starter packs `EN`/`ZH`/`TOEIC` (`public/packs/`) và `validate-packs`.
- Bổ sung kiểm chứng thật `Gate M0-Live`: `discoverModels()` hỗ trợ key định dạng `AQ.` (`scrubSecrets` + `UNSCRUBBED_SECRET_RE`), xếp hạng chuẩn `gemini-4-live` (`1,063ms`) / `gemini-3.8-live` (`890ms`) / `gemini-4-live-translate`, và Evaluator `gemini-3.6-flash` (`3,221ms`) / `gemini-3.5-flash` (`3,349ms`) / `gemini-3.5-flash-lite` (`1,230ms`).
- **Phase 0 / `M0` Foundational Scaffold & Production Core (`Gate M0-Auto = PASSED`, `Gate M0-Live = PASSED`)**:
  - Khởi tạo dự án `Vite 6 + React 19 + TypeScript (strict) + Vitest + ESLint + Prettier` cùng `public/_headers` (CSP `script-src 'self'` & `no-cache` cho `index.html`/`sw.js`).
  - Triển khai tầng lõi phi-DOM (`src/core/`): `AppError` (50 mã `LL-*`), `DiagnosticsScrubber` + `RingLogger`, `AudioEngineAdapter`, `wavEncoder` (`bytesToBase64`, 44-byte RIFF), `TurnWavRecorder` (180s cap `LL-AUD-308`, chống echo AI), `AiTurnAudioCache`, `LowPassResampler` (~7.5kHz LPF + `fractionalPhase`), `parseProtoDurationMs`, `selectAndTrimEvaluatorClips` (5.5MB / 3 cửa sổ), `GeminiRestClient` (`x-goog-api-key`, `503` retry), và `LiveWsClient` (`arraybuffer`/`Blob` FIFO queue, `setupComplete` gate, `resumable` handle, `interrupted -> turnComplete` guard, WS `1007 -> LL-NET-207`).
  - Triển khai `WebAudioEngine` (`src/adapters/web/WebAudioEngine.ts`) + static `public/worklets/pcm-processor.js` và màn hình kiểm chứng tạm `SpikeApp.tsx` (72/72 unit/contract tests pass, 93.12% coverage trên `src/core/*`, bundle ~84.1 KB `gzip -9`).
- Bổ sung thiết kế **Optional Cloud Sync (Cloudflare Pages Functions + D1 SQLite Edge)** (`ADR-005`, `FR-19`, `UC-09`, `BR-35`, `LL-SYNC-801..805`, `TC-41..42`) để chạy hoàn toàn trên Cloud và đồng bộ PC ↔ Điện thoại không cần bật máy tính.
- Chia tách đặc tả Superpowers tổng hợp (`2026-12-04-lingo-live-design.md` `v2.1`) thành **4 Phase Specs độc lập** (`SPEC-P0-M0` → `SPEC-P3-M3`) sẵn sàng cho `superpowers:writing-plans` và vá toàn bộ phản biện 3 auditor (`1047222`).

## [0.1.0-docs] - 2026-12-04
### Added
- Khởi tạo kho tài liệu chuẩn hóa 4 tầng cho LingoLive (`Docs-Only`):
  - **Tài liệu Tổng quan (`DOC-00` → `DOC-07`)**: Thuật ngữ & Ma trận truy vết, Product PRD (`FR-01..FR-18`), Sư phạm & Chuẩn thi (EN/ZH/JA/KO, TOEIC 5 phần, IELTS, HSKK, TOPIK, BJT và JLPT N5–N1 Topic Speaking), UX & Wireframes, Kiến trúc Shared Core + Audio Engine, Data Models & Prompts, Tech Stack & Deployment, Roadmap & Risk Register.
  - **Bộ Đặc tả Chính thức (`SPEC-*`)**:
    - `SPEC-FUNC-01`: 34 Quy tắc nghiệp vụ (`BR-01..34`) và 8 Ca sử dụng (`UC-01..08`).
    - `SPEC-SCORE-01`: Công thức chấm điểm IELTS/TOEIC/HSKK/TOPIK/BJT, `Active Speaking`, `WPM/SPM/CPM`, đếm từ đệm ngữ cảnh và chuẩn nội dung JSON/Audio/WebP.
    - `SPEC-UX-01`: Design tokens WCAG AA (`>= 4.5:1`), Typography đa ngôn ngữ (zero webfont bloat), Responsive rules, ma trận trạng thái 17 components & Accessibility.
    - `SPEC-API-01`: Hợp đồng Wire WebSocket `BidiGenerateContent`, REST `v1beta` (`x-goog-api-key`), ma trận xử lý lỗi mạng và `LingoAudioPlugin` (Capacitor).
    - `SPEC-QA-01`: 40 Test Cases chính thức (`TC-01..40`), Real-Device Audio Matrix và Release Gates (`M0..M3`).
    - `SPEC-OPS-01`: Quản lý vòng đời sản phẩm (PLM 7 giai đoạn), Git/SemVer/Migration (`VersionError` guard), 5 GitHub Actions CI/CD blueprints, cập nhật PWA an toàn (`BR-31`), Rollback & Redacted Diagnostics.
  - **Kiểm toán 3 góc độ (`AUDIT-01`)**: Rà soát và vá toàn bộ lỗi `CRITICAL` và `HIGH` về toán học payload `<= 5.5MB` Base64, giao thức `sessionResumption` / `setupComplete` / `turnComplete` drain, `AudioWorklet` anti-aliasing + CSP `'self'`, `IndexedDB VersionError` rollback, `ReadingPrompt` Exam Sim, công thức `CPM` tiếng Nhật, và WCAG AA tokens.
  - **Quyết định Kiến trúc (`ADR-001` → `ADR-004`)**: Stack đa nền tảng (`Vite + React + TS + Capacitor + Cloudflare Pages`), bỏ `MediaRecorder` song song sang Turn WAV 16kHz, Hybrid Multimodal Evaluator, và chiến lược CJK siêu nhẹ.
  - **Trạng thái, Quy trình & Quy tắc Repo**:
    - `STATE-01` (`docs/PROJECT_STATE.md`): Single Source of Truth theo dõi tiến độ `M0..M3`, `FR-01..18` & quyết định mở.
    - `SPEC-ERR-01`: Hệ thống mã lỗi chuẩn `LL-<DOMAIN>-<NNN>`, `AppError` contract & quy chuẩn `scrubSecrets()`.
    - `SPEC-FLOW-01`: Quy trình toàn trình 8 giai đoạn (`Research → Spec → Plan → Dev → Review → QA → Deploy → Ops`).
    - `AGENTS.md` & `.agents/rules/01..03`: Bộ quy tắc bắt buộc cho AI agent & lập trình viên trong repo.
  - **Quản trị Repository**: `.gitignore`, `CONTRIBUTING.md`, `CHANGELOG.md`, PR Template & Issue Templates.
