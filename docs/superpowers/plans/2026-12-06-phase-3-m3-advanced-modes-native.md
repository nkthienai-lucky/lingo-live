# Phase 3 (`M3`) Implementation Plan — Advanced Speaking Modes, Live Interpret, Canary Ops, Native Mobile (`Capacitor 7`) & Desktop (`Tauri v2`)

> **Spec nguồn:** [SPEC-P3-M3 v1.2 (Approved)](../specs/2026-12-04-phase-3-m3-native-mobile-advanced-design.md) · [SPEC-API-01](../../specs/interface-and-protocol-spec.md) · [SPEC-QA-01](../../specs/qa-and-test-spec.md) · [STATE-01](../../PROJECT_STATE.md)  
> **Baseline đã khóa trên `main`:** Chính sách **Gemini 4 Primary + Older Fallback Policy** (`gemini-4-live`, `gemini-4-live-translate`, `gemini-4-hydrogen` primary; `gemini-3.8`/`3.6`/`3.5`/`2.5` fallback; runtime `runWithEvalModelFallback()` & WS `SetupPending` fallback) đã được cài đặt và kiểm chứng trước `M3`.  
> **Kiến trúc thực thi:** Chia làm 2 Track độc lập — **Track `M3-A` (Tasks 1–5: Web Deployable + Platform Readiness + Canary Ops)** và **Track `M3-B` (Tasks 6–10: Capacitor 7 Native Android/iOS + Tauri v2 Desktop + Release CI + Store Compliance)**.  
> **Ngân sách cứng Web Entry JS:** `< 184,320 B` (`180 KiB` gzip-9) tại mọi commit của `M3-A`.

---

## Track `M3-A`: Web Advanced Modes, Platform Prep & Canary Ops (`Gate M3-Auto`)

### Task 1: Platform Readiness, D1 Tauri CORS, `VITE_TARGET` Build & Audio Interruption Fix
**Mục tiêu:** Vá toàn bộ điểm nghẽn hạ tầng đa nền tảng được phát hiện qua kiểm toán (`C2`, `C3`, `C4`, `I1`, `I2`) trước khi code các tính năng mới.

- **Các tệp sửa / tạo:**
  - `functions/api/sync.ts`: thêm `'http://tauri.localhost'` và `'https://tauri.localhost'` vào `DEFAULT_NATIVE_ORIGINS` + bổ sung test trong `tests/functions/sync.test.ts` (`TC-46`).
  - `vite.config.ts`:
    - Khi `VITE_TARGET === 'capacitor' || VITE_TARGET === 'tauri'`: giữ `VitePWA({ disable: true })`, thêm plugin Rollup resolve `'virtual:pwa-register'` thành stub no-op, và xóa `dist/_headers` ở hook `closeBundle` để `dist/` không rò cấu hình Cloudflare Web.
    - Inject `import.meta.env.VITE_APP_VERSION` đọc trực tiếp từ `package.json` `version`.
  - `scripts/check-bundle.mjs`: phân nhánh theo `VITE_TARGET` (`web | capacitor | tauri`) — target `web` giữ đủ check nghiêm ngặt (`< 184,320 B`, `sw.js`, `manifest.webmanifest`, `_headers`, `0` `pinyin-pro`); target `capacitor` / `tauri` xác nhận **không** có `sw.js`, `manifest.webmanifest`, `registerSW.js`, `_headers` trong `dist/`.
  - `src/adapters/index.ts` & `src/App.tsx`: chuyển `createPlatformAdapters(target?)` thành **`async Promise<PlatformAdapters>`** dùng `import.meta.env.VITE_TARGET` + dynamic `import()` để Web entry JS chứa `0 bytes` code Capacitor/Tauri; đọc `VITE_APP_VERSION` trong `src/state/appStore.ts`.
  - `src/state/appStore.ts` & `src/ui/components/CloudSyncSettingsPanel.tsx`: bỏ qua `isSecureContext` gate khi `adapters.target === 'capacitor'` (tránh `LL-AUD-301` giả trên iOS `capacitor://localhost`); chặn mặc định `/api/sync` tương đối trên non-web targets (`LL-SYNC-802` + hướng dẫn URL `https://<app>.pages.dev/api/sync`).
  - `src/state/sessionStore.ts`: trong listener `onInterruption('began')`, bắt buộc gọi `finalizeActiveUserTurn(deps, rt)` và reset `vadSilenceTimer` / `isPttPressed` trước khi tạm dừng phiên.
  - `src/ui/utils/exportFile.ts`: helper xuất file đa nền tảng (`<a download>` trên Web, delegate adapter export cho Native/Desktop ở `M3-B`) + cập nhật `downloadJsonFile.ts` dùng helper này.
- **Lệnh kiểm chứng Task 1:**
  - `npm run typecheck && npm run typecheck:functions`
  - `npx vitest run tests/functions/sync.test.ts tests/adapters/platformAdapters.test.ts tests/state/sessionStore.test.ts --maxWorkers=2`
  - `npm run build && npm run check:bundle`
  - `VITE_TARGET=capacitor npm run build && VITE_TARGET=capacitor node scripts/check-bundle.mjs`
  - `VITE_TARGET=tauri npm run build && VITE_TARGET=tauri node scripts/check-bundle.mjs`

### Task 2: `FR-17` Live Interpret (`Gemini 4 Live Translate` End-to-End, `TC-48`)
**Mục tiêu:** Hoàn thiện phiên dịch đồng thời hai chiều `VI ↔ Target` với `20K TPM` Auto-Rollover sạch và Debrief song ngữ không chấm Band.

- **Các tệp sửa / tạo:**
  - `src/core/gemini/LiveWsClient.ts`: mở rộng `LiveSetupOptions` (`compressionTriggerTokens`, `slidingWindowTargetTokens`); khi là `interpret` **omit `inputAudioTranscription.languageCodes`** và gửi `triggerTokens: '14000'`, `slidingWindow: { targetTokens: '10000' }` (`< 15K`).
  - `src/core/gemini/ModeStrategy.ts`: hỗ trợ `interpretDirection: 'to_target' | 'to_vi'` (`profile.bcp47` ↔ `'vi-VN'`), `echoTargetLanguage: true`, khóa cứng `allowClientContent = false`.
  - `src/state/sessionTypes.ts`, `src/state/sessionStore.ts`, `src/state/liveEventHandler.ts`, `src/state/sessionStateOps.ts`:
    - Thêm `interpretDirection`, `swapInterpretDirection()`, và **`resetTransportCleanly({ reason: 'direction_swap' | 'tpm_rollover' })`**: mở WS mới **không** gửi `resumptionHandle`, **không** đếm vào `MAX_RECONNECT_ATTEMPTS = 3`, reset `tpmTokens = 0`, giữ nguyên `turns[]` & `savedTurnAudioBlobs`.
    - Kích hoạt auto-rollover khi `usageMetadata.totalTokenCount >= 18_200` (sau warning `LL-LIVE-403` ở `15K / 20K`).
    - Tính `avgLatencyMs`, `p95LatencyMs`, `peakTpmTokens` và lưu vào `SessionRecord.interpretMetrics` (optional field).
    - Bỏ qua `armSilenceNudgeTimer()` khi `activeMode === 'interpret'`.
  - `src/state/evaluationRunner.ts`: rẽ nhánh riêng cho `interpret` (không gọi rubric chấm Band/CEFR, không ghi `Mistake Bank`, tạo bản tóm tắt hội thoại song ngữ + giữ fallback local khi offline/`429`).
  - `src/ui/screens/StageScreen.tsx`, `src/ui/hooks/useStageShortcuts.ts`, `src/ui/components/QuickSetupBar.tsx`, `src/ui/components/DebriefScoreCard.tsx`, và lazy chunk `src/ui/components/InterpretControls.tsx` (`React.lazy()`):
    - Ẩn `SilenceNudgeBanner`, `HintRescueSheet`, nút `[H]`, nút `[R]`, khóa phím tắt `H`/`R` trong `interpret`.
    - Hiển thị thanh đổi chiều **`VI → Target` / `Target → VI`** + chỉ báo TPM `15K/20K` và Debrief song ngữ kèm nút ghim vào `Phrasebook`.
- **Lệnh kiểm chứng Task 2:**
  - `npx vitest run tests/core/gemini/LiveWsClient.test.ts tests/core/gemini/ModeStrategy.test.ts tests/state/sessionStore.test.ts --maxWorkers=2`
  - `npm run build && npm run check:bundle` (kiểm tra `< 184,320 B`).

### Task 3: `FR-16` Speaking Nâng cao — `Daily Voice Diary` (`120s`), `4-3-2 Fluency Drill` & `Debate Mode` (`TC-47`)
**Mục tiêu:** Triển khai đầy đủ 3 chế độ luyện Speaking nâng cao tuân thủ VAD, timer 180s/120s/90s, phân tầng clip `5.5 MB` và ngân sách bundle.

- **Các tệp sửa / tạo:**
  - `src/core/storage/types.ts` & `src/core/storage/schemas.ts`: bổ sung optional fields tương thích ngược cho `SessionRecord` / `TurnRecord` (`roundIndex?: 1 | 2 | 3`, `drill432Rounds`, `diaryNaturalRewrite`, `diaryPlusOneRewrite`, `debateMotion`, `debateStance`). Không đổi `DB_VERSION`.
  - `src/core/gemini/ModeStrategy.ts` & `src/core/gemini/PromptBuilder.ts`:
    - Đặt **`drill_432.disableAutoVadDefault = true`**.
    - Viết prompt chuẩn cho `diary` (im lặng lắng nghe 120s, không hỏi chen; schema Evaluator thêm `diaryNaturalRewrite` & `diaryPlusOneRewrite`), `drill_432` (phản xạ tốc độ, prompt inter-round tip `<= 2` bullets), và `debate` (giữ phe đối lập theo `debateStance`).
  - `src/core/audio/TurnWavRecorder.ts` & `src/core/gemini/RestClient.ts`:
    - Hỗ trợ ngưỡng an toàn `181s` cho vòng 1 `4-3-2` (hoặc chốt êm ở `180.0s` không phát banner lỗi `LL-AUD-308`).
    - Bổ sung `roundIndex` vào `TurnAudioInput`; cập nhật `selectAndTrimEvaluatorClips()` phân tầng theo `roundIndex` (`partId: "round-${roundIndex}"`) để mỗi vòng của `4-3-2` được chia đều tối thiểu `~1.83 MB` trong `5.5 MB`.
  - `src/state/runners/drill432Runner.ts`, `src/state/runners/diaryRunner.ts` (dynamic `import()` từ `sessionStore`):
    - **Diary (`120s`)**: vào `Ready` tự gửi `activityStart` (kể cả `hands_free`), chặn phát `audio_24k` trong lúc đang ghi 120s, khi kết thúc gửi `activityEnd` + chờ `600ms` nhận nốt `inputTranscription` → Debrief (kèm fallback ghi WAV local 120s nếu offline).
    - **4-3-2 (`180s → 120s → 90s`)**: quản lý 3 vòng, tính `WPM/SPM/CPM` từng vòng & delta tăng trưởng, gọi REST text-only inter-round tip timeout `5,000ms` (silent skip nếu `429`/`503`/timeout).
  - Lazy UI: `src/ui/components/DiaryTimerBar.tsx`, `src/ui/components/Drill432Panel.tsx`, `src/ui/components/DebateSetupSheet.tsx` (`React.lazy()`); cập nhật `QuickSetupBar.tsx`, `DebriefScoreCard.tsx`, `src/locales/vi.json` (`+ vi-m3.json` nếu gần ngưỡng `181 KiB`).
- **Lệnh kiểm chứng Task 3:**
  - `npx vitest run tests/core/audio/TurnWavRecorder.test.ts tests/core/gemini/RestClient.test.ts tests/core/gemini/PromptBuilder.test.ts tests/state/sessionStore.test.ts --maxWorkers=2`
  - `npm run build && npm run check:bundle`

### Task 4: `FR-16` Công cụ Tăng trưởng — `Study Path` (`15–30` bài), `Weakness Radar` (SVG) & `Anki CSV Export` (`TC-49`)
**Mục tiêu:** Đưa lộ trình học theo bài, biểu đồ điểm yếu thuần SVG, và xuất Anki CSV an toàn công thức OWASP lên `LibraryScreen` & `HomeScreen` mà không phình bundle.

- **Các tệp sửa / tạo:**
  - `public/packs/study-paths/{en,zh,ja,ko}.json` (mỗi ngôn ngữ `15` bài có metadata band/track/mode/scenarioId/objectivesVi) & `public/packs/manifest.json` (`studyPaths[]`).
  - `src/core/storage/types.ts`, `src/core/storage/schemas.ts`, `src/core/storage/packValidation.ts`, `src/core/packs/PackLoader.ts`, `scripts/validate-packs.mjs`:
    - Thêm `StudyPathPackSchema`, validate IDs & tham chiếu scenario/exam, chạy qua `npm run validate:packs`.
  - `src/adapters/web/IndexedDbAdapter.ts` (và contract chuẩn cho `CapacitorSqliteAdapter`): khi `applySyncBatch` hợp nhất `settings`, thực thi **set-union `completedLessonIds` theo từng `languageCode`** trong `settings.studyPathProgress` kèm `max(updatedAt)`.
  - `src/core/scoring/WeaknessRadarCalc.ts`: chuẩn hóa 4 trục cố định `0..100%` (`Fluency`, `Lexical`, `Grammar / Register`, `Pronunciation / Tone`) từ mọi rubric (`TOEIC 5 task` / `IELTS` / `HSKK` / `TOPIK` / `BJT` / chung), lọc `>= 3` phiên hợp lệ theo ngôn ngữ (loại `interpret`, `deletedAt != null`, `0` turns).
  - `src/core/storage/AnkiCsvExporter.ts` (< 1.5 KiB, dynamic `import()`): UTF-8 BOM `\uFEFF`, directives `#separator:comma` & `#html:false`, JA `{kanji|kana}` → `kanji[kana]`, OWASP neutralization regex `^[\s\u0009\u000D]*[=+\-@\t\r]` thêm `'` **trước** quote RFC 4180; xuất được `Mistake Bank` & `Phrasebook`.
  - Lazy UI (`React.lazy()`): `src/ui/components/StudyPathPanel.tsx`, `src/ui/components/WeaknessRadarSvg.tsx` (`role="img"`, `aria-label` + bảng tóm tắt SR); gắn nút Export Anki CSV trên `LibraryScreen.tsx`.
- **Lệnh kiểm chứng Task 4:**
  - `npm run validate:packs`
  - `npx vitest run tests/core/storage/packValidation.test.ts tests/adapters/web/IndexedDbAdapter.test.ts --maxWorkers=2` + unit tests mới cho `WeaknessRadarCalc` & `AnkiCsvExporter` (`TC-49`).
  - `npm run build && npm run check:bundle`

### Task 5: Canary Ops (`maintenance.yml`, `TC-50`), E2E Web `M3-A` (`TC-47..49`) & Xác nhận `Gate M3-Auto`
**Mục tiêu:** Tự động hóa giám sát thay đổi model Gemini 4 hàng tuần, phủ E2E Chromium cho toàn bộ tính năng `M3-A`, và khóa chốt Web Bundle `< 184,320 B` trước khi bước sang `M3-B`.

- **Các tệp sửa / tạo:**
  - `scripts/canary-models.mjs`: gọi `GET /v1beta/models` (header `x-goog-api-key`), dùng lại `DiagnosticsScrubber` làm sạch mọi bí mật, kiểm tra bộ preset Gemini 4 primary (`gemini-4-live`, `gemini-4-live-translate`, `gemini-4-hydrogen`) + fallback (`gemini-3.8-live`, `gemini-3.6-flash`), và quản lý idempotency tạo tối đa 1 GitHub Issue nhãn `canary-model-drift`.
  - `.github/workflows/maintenance.yml`: lịch `cron` hàng tuần với 2 job tách biệt (`dependency-audit` + `gemini-model-canary` không bị fail do dev advisory `npm audit`).
  - `tests/scripts/canaryModels.test.ts` (`TC-50`: mock `GET /v1beta/models` lệch preset + đang có sẵn 1 Issue mở → không tạo trùng).
  - `tests/e2e/m3-advanced-modes.spec.ts`: Playwright Chromium E2E test cho `Diary 120s`, `4-3-2 Drill`, `Debate`, `Live Interpret` Direction Swap + TPM Rollover, `Study Path` + `Weakness Radar` (`>= 3` phiên) + `Anki CSV` OWASP payload (`TC-47..49`).
  - Cập nhật `docs/specs/ui-ux-spec.md` & `docs/specs/qa-and-test-spec.md` đồng bộ component state matrix `M3-A`.
- **Lệnh kiểm chứng `Gate M3-Auto`:**
  - `npm run validate:docs && npm run validate:packs && npm run typecheck && npm run typecheck:functions && npm run lint && npm run format:check`
  - `npx vitest run --coverage --maxWorkers=2` (`>= 80%` core coverage)
  - `npm run build && npm run check:bundle` (`< 184,320 B` gzip-9)
  - `LD_LIBRARY_PATH=/snap/gnome-core26/40/usr/lib/x86_64-linux-gnu npx playwright test`

---

## Track `M3-B`: Native Mobile (`Capacitor 7`), Desktop (`Tauri v2`) & Release CI (`Gate M3-CI` / `Gate M3-Device`)

*(Chạy khi triển khai trên môi trường có `JDK 21` / Android SDK / Rust / Xcode hoặc trên GitHub Actions runners tương ứng)*

### Task 6: Capacitor 7 Project Scaffold & `LingoAudioPlugin` + `NativeCapacitorAudioEngine` (`TC-43`, `TC-45`)
**Mục tiêu:** Đóng gói âm thanh phần cứng Android (`API 29–35`) & iOS (`AVAudioSession.voiceChat`) tương thích 100% `AudioEngineAdapter` (`M2` parity).

- **Các tệp sửa / tạo:**
  - `capacitor.config.ts`, `package.json` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/ios` `^7.x`), `.gitignore`, `eslint.config.js` (ignore build artifacts native).
  - `src/adapters/capacitor/LingoAudioPlugin.ts` & `src/adapters/capacitor/NativeCapacitorAudioEngine.ts`:
    - Thực thi **đầy đủ 100%** `AudioEngineAdapter` gồm `playStaticAudioUrl`, `playWavBytes`, `playPcm24kChunks`, `onPlaybackDrained`, `onInterruption`, `onRouteChange`, `onError(LingoAppError)`.
    - Duy trì **JS shadow state** (`cachedSampleRate`, `micGateOpen`, `playbackRate`, `playing`, `playbackGeneration`, abort resolvers) để xử lý `flushPlayback()` `< 100ms` và đồng bộ `isPlaying()`.
    - Gọi `requestAudioPermissions()` trước khi mở WebSocket để tránh timeout `setupComplete`.
  - **Native Kotlin (`android/.../LingoAudioPlugin.kt` & `AndroidManifest.xml`)**:
    - `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `BLUETOOTH` (`android:maxSdkVersion="30"`), `BLUETOOTH_CONNECT` (API 31+); từ chối `BLUETOOTH_CONNECT` vẫn trả `micGranted: true` fallback mic máy.
    - API 29–30 `startBluetoothSco()` vs API 31+ `AudioManager.setCommunicationDevice()`; `AudioFocus` (`AUDIOFOCUS_LOSS*` / `GAIN`); null-safe `AcousticEchoCanceler.isAvailable()`; `PlaybackParams.setSpeed(0.85f)`; `AudioManager.MODE_NORMAL` + dừng SCO khi `stopCapture()`/`dispose()`; `playAudioAsset` qua `MediaExtractor`+`MediaCodec`→`AudioTrack`.
  - **Native Swift (`ios/App/App/LingoAudioPlugin.swift`)**:
    - `AVAudioSession.voiceChat`, `inputNode.setVoiceProcessingEnabled(true)`, `AVAudioEngineConfigurationChange` + `AVAudioConverter` resample mượt mọi tần số (`48kHz ↔ 16kHz`), `AVAudioUnitTimePitch` cho `0.85x`, `scheduleBuffer(..., completionCallbackType: .dataPlayedBack)` cho `onPlaybackDrained`, và `playAudioAsset` trong cùng native session.
- **Lệnh kiểm chứng Task 6:**
  - `npx vitest run tests/adapters/capacitor/NativeCapacitorAudioEngine.test.ts --maxWorkers=2` (mocked Capacitor plugin, test `M2` playback, generation abort, interruption, permission fallback).

### Task 7: `LingoSecureStoragePlugin`, `CapacitorSqliteAdapter` & Native D1 Sync Parity (`TC-44`)
**Mục tiêu:** Lưu khóa bí mật trong iOS Keychain / Android Keystore, dữ liệu trong SQLite + WAV trong `@capacitor/filesystem`, tái sử dụng `WebCloudSyncAdapter` an toàn.

- **Các tệp sửa / tạo:**
  - `src/adapters/capacitor/LingoSecureStoragePlugin.ts` + Kotlin (`Android KeyStore` `AES/GCM/NoPadding` + `SharedPreferences` + **`android:allowBackup="false"`**) + Swift (`SecItem*` `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`) + `CapacitorKeyVault.ts` (đủ `getVaultRevision()`).
  - `src/adapters/capacitor/CapacitorSqliteAdapter.ts` (`@capacitor-community/sqlite` + `@capacitor/filesystem`):
    - Thực thi đầy đủ `LocalDbAdapter` gồm `importBackupSnapshot`, `getChangesSince`, `applySyncBatch` (chứa **`stripLocalSyncFieldsFromSettings` / `mergeLocalSyncFields` / set-union `studyPathProgress`** khớp `IndexedDbAdapter`).
    - Lưu `.wav` tại `Directory.Data/audio/` với tên file sanitize an toàn từ `${sessionId}:${turnId}`; `getAudioBlob()` hydrate `Blob('audio/wav')`; `enforceAudioFifo()` (`50MB / 15 phiên`) xóa đồng thời row SQLite lẫn file `.wav` vật lý + dọn orphan.
  - `src/adapters/capacitor/createCapacitorAdapters.ts`: kết hợp `WebCloudSyncAdapter` với `sync_meta` SQLite storage, `@capacitor/share` trong `exportFile.ts`, và nối vào `src/adapters/index.ts`.
  - Cập nhật `docs/specs/error-codes-and-logging-spec.md` (`LL-AUTH-104`, `LL-DB-606`).
- **Lệnh kiểm chứng Task 7:**
  - `npx vitest run tests/adapters/capacitor/CapacitorSqliteAdapter.test.ts tests/adapters/capacitor/CapacitorKeyVault.test.ts --maxWorkers=2` (test FIFO xóa file `.wav`, `syncEndpointUrl` không bị Web đè, set-union `studyPathProgress`, D1 sync mock).

### Task 8: Optional Desktop (`Tauri v2`, `TC-46`)
**Mục tiêu:** Đóng gói Desktop Windows/macOS/Linux nhẹ `~6–10MB` tái sử dụng `WebAudioEngine` & `IndexedDbAdapter`, với OS Keyring + Global Hotkey an toàn.

- **Các tệp sửa / tạo:**
  - `src-tauri/tauri.conf.json` (`useHttpsScheme: true` cho Windows `https://tauri.localhost`, macOS `NSMicrophoneUsageDescription` + entitlement `audio-input`, CSP riêng cho `ipc: http://ipc.localhost` + Gemini HTTPS/WSS + `https:` sync endpoints).
  - `src-tauri/capabilities/default.json`: cấp quyền `core:default`, `global-shortcut`, `dialog:allow-save`, `fs:allow-write-text-file`, custom keyring commands.
  - `src-tauri/Cargo.toml` & `src-tauri/src/lib.rs`: lệnh Rust bọc `keyring` crate (`get_secret`, `set_secret`, `delete_secret`) tránh lỗi tương thích `tauri-plugin-keyring`.
  - `src/adapters/tauri/TauriKeyringVault.ts` (đủ `getVaultRevision()`), `src/adapters/tauri/TauriHotkeyAdapter.ts` (`CommandOrControl+Shift+Space`, hỗ trợ cả PTT lẫn Hands-Free Pause, degrade êm về phím `Space` trong app với log `INFO` nếu Wayland từ chối), và nối vào `SessionStage` / `useStageShortcuts.ts` + `@tauri-apps/plugin-dialog`/`fs` trong `exportFile.ts`.
- **Lệnh kiểm chứng Task 8:**
  - `npx vitest run tests/adapters/tauri/TauriAdapters.test.ts --maxWorkers=2`
  - `VITE_TARGET=tauri npm run build && VITE_TARGET=tauri node scripts/check-bundle.mjs`

### Task 9: Versioning (`sync-version.mjs`), Release CI Workflows & Store Compliance (`TC-43..46`)
**Mục tiêu:** Tự động hóa đồng bộ version code đa nền tảng, build `.apk` `< 12MB` + `.aab` + iOS Simulator `.app` + Tauri packages, và đáp ứng Store Compliance.

- **Các tệp sửa / tạo:**
  - `scripts/sync-version.mjs` + `tests/scripts/syncVersion.test.ts`: parse `-rc.N`, `-mobile.N`, `-m3`, GA (`RC=99`), assert `Y, Z, RC < 100` (`v1.0.0 → 1000099`), cập nhật `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`, `src-tauri/tauri.conf.json` & `Cargo.toml`.
  - Store Compliance assets: `ios/App/App/PrivacyInfo.xcprivacy` (`NSPrivacyTracking = false`, `CA92.1`, `C617.1`, `E174.1`/`85F4.1`), `Info.plist` (`ITSAppUsesNonExemptEncryption = false`, ATS `NSAllowsArbitraryLoads = false`, `NSMicrophoneUsageDescription`), `android/app/proguard-rules.pro` (`@CapacitorPlugin` keep rules), `android/app/build.gradle` (ABI-split `arm64-v8a` APK **`< 12MB`** + Play Store `.aab`).
  - `.github/workflows/release-mobile.yml` (`JDK 21`, Capacitor 7, `SHA256SUMS.txt`, APK size assertion `< 12582912` bytes, iOS `.app` / optional TestFlight) & `.github/workflows/release-desktop.yml` (guarded `ENABLE_DESKTOP_RELEASE == 'true'`, cài `libsecret-1-dev` trên Linux).
- **Lệnh kiểm chứng Task 9:**
  - `npx vitest run tests/scripts/syncVersion.test.ts --maxWorkers=2`
  - `npm run lint && npm run format:check`

### Task 10: `Gate M3-CI`, `Gate M3-Device` & Chốt Phát hành `v1.0.0`
**Mục tiêu:** Hoàn tất nghiệm thu CI Release + Thiết bị vật lý Android/iOS/Desktop và cập nhật tài liệu đóng Phase 3 (`v1.0.0`).

- **Các bước nghiệm thu cuối:**
  1. Kích hoạt `release-mobile.yml` (và `release-desktop.yml` nếu bật cờ) kiểm tra pass `Gate M3-CI` và kích thước APK `arm64-v8a < 12MB`.
  2. Test trên thiết bị Android (`API 29–30` & `API 31+`) và iOS thật (`Gate M3-Device`):
     - Tai nghe Bluetooth HFP (`BLUETOOTH_CONNECT` / SCO), Slow Mode `0.85x` giữ cao độ, HSKK `.m4a` qua `playAudioAsset`, cuộc gọi đến (`LL-AUD-306`) chốt gọn WAV và phục hồi mic sau cuộc gọi (`TC-43`, `TC-45`).
     - Keychain / Keystore / Keyring + SQLite & WAV FIFO + D1 Sync 2 chiều Web ↔ Mobile ↔ Desktop (`TC-44`, `TC-46`).
  3. Cập nhật `docs/PROJECT_STATE.md` (`M3 = COMPLETED`, **`FR-16..19 = DONE`**, tag `v1.0.0`) và `CHANGELOG.md`.
