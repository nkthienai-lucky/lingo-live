# Phase 3 / M3 — Native Mobile Apps, Optional Desktop & Advanced Modes Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P3-M3` |
| **Phiên bản** | `v1.2` *(Audit-aligned `M3-A` / `M3-B` split, Chính sách Gemini 4 Primary + Older Fallback, Audio/Storage Adapter Parity `M2`, Web Bundle `< 180 KiB` Guardrails, `FR-16`/`FR-17` Contracts, Store Compliance & 3-Tier Exit Gate)* |
| **Trạng thái** | `Approved — Đã chốt` |
| **Cập nhật lần cuối** | `2026-12-06` |
| **Tài liệu liên quan** | [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md) · [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) · [04-architecture-and-audio-engine.md](../../04-architecture-and-audio-engine.md) · [05-data-models-and-prompts.md](../../05-data-models-and-prompts.md) · [06-tech-stack-and-deployment.md](../../06-tech-stack-and-deployment.md) · [functional-spec.md](../../specs/functional-spec.md) · [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) · [ui-ux-spec.md](../../specs/ui-ux-spec.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) · [qa-and-test-spec.md](../../specs/qa-and-test-spec.md) · [sdlc-and-cicd-spec.md](../../specs/sdlc-and-cicd-spec.md) · [ADR-005](../../adr/ADR-005-optional-cloud-sync-d1.md) |

---

## 1. Mục tiêu & Kiến trúc Phân tách (`M3-A` vs `M3-B`)

Đưa các chế độ luyện Speaking nâng cao (`FR-16`), phiên dịch đồng thời (`FR-17`), hệ thống Canary Ops (`TC-50`) và hạ tầng đa nền tảng (`VITE_TARGET`, `D1 CORS`, Adapter async) lên Web/PWA trước ở **`M3-A`**, rồi đóng gói **Mobile App gốc (Android & iOS qua Capacitor 7, `FR-18`, `FR-19`)** và **Desktop (`Tauri v2`)** cùng Store Compliance & Release Workflows ở **`M3-B`** mà không khóa tiến độ triển khai Web bởi phần cứng vật lý hay Xcode/Rust.

### 1.1. Chính sách Model Bắt buộc: Gemini 4 Primary + Older Fallback Policy
*(Đã kích hoạt ngay từ `main` trước `M3-A` và khóa thành chuẩn chính thức của toàn hệ thống)*:

1. **Xếp hạng Discovery (`src/core/gemini/RestClient.ts`)**:
   - **Live (`bidiGenerateContent`, loại `translate`/`robotics`/`transcribe`)**: Ưu tiên tuyệt đối `4.x` (`gemini-4-live` → `gemini-4*live*` non-thinking → `gemini-4*live*` thinking → `gemini-4*`), sau đó mới fallback theo thứ tự giảm dần `gemini-3.8-live` → `gemini-3.8*` → `gemini-3.5*` → `flash-live` / `native-audio`.
   - **Translate (`bidiGenerateContent` + `/translate/i`)**: Ưu tiên `gemini-4*translate*` (`gemini-4-live-translate`), fallback `gemini-3.8*translate*` → `gemini-3.5-live-translate-preview` → bản cũ hơn. Trả về `DiscoveredModels.recommendedTranslateModel`, lưu `ApiKeyProfile.discoveredTranslateModels`, và hiển thị `<select>` chọn/override `translateModelId` trong `KeyVaultModal`.
   - **Evaluator / BYO / WordLookup / Placement / 4-3-2 Tip (`generateContent`)**: Loại trừ `^genie-|-embedding\b|-decision\b`; ưu tiên tuyệt đối `4.x` (`gemini-4-hydrogen` / `gemini-4-flash*` / `gemini-4-neon` / `gemini-4-carbon`; riêng `gemini-4-argon` đã deprecated trên key mới bị hạ xuống hạng `28` dưới nhánh `3.6/3.5/2.5`), sau đó mới fallback `gemini-3.6-flash` → `gemini-3.5-flash` → `gemini-3-flash-preview` → `gemini-3.5-flash-lite` → `gemini-2.5-flash`. Xóa hoàn toàn hardcode fallback `'gemini-3.5-flash-lite'` khỏi `evaluationRunner` và `placementRunner`; mặc định fallback eval là `gemini-4-hydrogen`.
2. **Runtime Fallback Chain & Key-Switch Reconciliation**:
   - **REST**: `resolveModelFallbackCandidates()` + `runWithEvalModelFallback()` thử tối đa 3 model (model đang cấu hình trước, rồi `discoveredEvalModels` ưu tiên `4.x` khác → `3.6/3.5/2.5`). Chỉ fallback khi lỗi thuộc nhóm model/quota (`LL-NET-207`, `LL-EVAL-503`, `LL-EVAL-506`, HTTP `404`/`429`/`503`). Lỗi xác thực (`401`/`403`, `LL-AUTH-101/102`) hoặc timeout/dữ liệu hỏng ném lỗi ngay không thử mù.
   - **WebSocket (`Live` & `Live Interpret`)**: Chỉ tự động fallback ở pha **`Connecting | SetupPending`** (chưa có audio/turn thực) khi nhận `LL-NET-207` / `429` / `503` (trước `setupComplete`); bảo đảm `LiveWsClient` không phát sự kiện `closed` trễ từ socket cũ sau khi đã chuyển sang socket fallback. Chế độ **`interpret`** chỉ lấy ứng viên từ `discoveredTranslateModels` + `translateModelId` (**cấm tuyệt đối** fallback sang model hội thoại `liveModelId` không hỗ trợ `translationConfig`).
   - **`switchActiveKey()` Reconciliation**: Tự động đối chiếu `liveModelId`, `evaluatorModelId`, `translateModelId` theo key mới (chuyển sang top model của key mới nếu model cũ không có trong danh sách key mới, hoặc tự nâng cấp từ model `3.x`/`2.5` lên `gemini-4-*` nếu key mới hỗ trợ Gemini 4).

---

### 1.2. Track `M3-A` — Web Advanced Modes, Platform Readiness & Canary Ops

#### (A) `FR-16`: Speaking Nâng cao & Công cụ Tăng trưởng (`UC-10`, `UC-11`, `TC-47`, `TC-49`)
1. **Daily Voice Diary (`diary`)**:
   - `ModeStrategy`: khóa `automaticActivityDetection.disabled = true`, `disableSilenceNudge = true`, ẩn nút/phím tắt `Hint` (`H`) & `Repeat` (`R`).
   - Khi WS vào `Ready`, tự động gửi `realtimeInput.activityStart` (kể cả khi `micMode === 'hands_free'`) và chạy đồng hồ đếm ngược **`120s`** (hỗ trợ Tạm dừng/Tiếp tục qua `setMicGate` và Kết thúc sớm).
   - **Tắt giọng AI trong 120s**: `PromptBuilder` chỉ thị Gemini Live im lặng lắng nghe & chỉ ghi nhận `inputTranscription`; lớp client chặn không đẩy `audio_24k` ra loa trong lúc ghi 120s. Khi chạm `120s` hoặc bấm Kết thúc, gửi `activityEnd`, chờ tối đa **`600ms`** nhận nốt `inputTranscription` cuối, ngắt WS sạch và gọi Multimodal Evaluator xuất Debrief kèm **`diaryNaturalRewrite`** (bản viết lại tự nhiên cùng Band) và **`diaryPlusOneRewrite`** (bản nâng `+1` Band). Nếu mất mạng/WS hỏng, cho phép ghi WAV local `120s` (`<= 5.12 MB < 5.5 MB` Base64) gửi Evaluator ngay khi có mạng.
2. **4-3-2 Fluency Drill (`drill_432`, `BR-29`, `LL-AUD-308`)**:
   - Đổi `ModeStrategy.drill_432.disableAutoVadDefault = true` để AI không cắt ngang khi học viên lấy hơi giữa vòng.
   - Chạy 3 vòng nối tiếp trên cùng 1 chủ đề: Vòng 1 **`180s`**, Vòng 2 **`120s`**, Vòng 3 **`90s`**, theo dõi qua `drill432State` (`roundIndex: 1 | 2 | 3`, phase `speaking | inter_round_tip`).
   - **Xử lý biên `180s` & Phân tầng Clip `5.5 MB`**: Auto-stop Vòng 1 chuẩn xác khi chạm `remainingSec === 0` (`180s`), bỏ qua/không hiện banner lỗi `LL-AUD-308` tại giây chốt vòng (giữ buffer cap nội bộ `TurnWavRecorder` `+1s` cho `4-3-2`). Mọi `TurnRecord` trong mỗi vòng bắt buộc gán `roundIndex` và truyền `partId: "round-${roundIndex}"` vào `TurnAudioInput` để `selectAndTrimEvaluatorClips()` tự phân tầng lấy đều clip cả 3 vòng (`~1.83 MB/vòng`, không để Vòng 1 nuốt hết `5.5 MB`).
   - **Nhận xét giữa vòng (`5s` timeout + Silent Skip)**: Giữa Vòng `1→2` và `2→3`, gọi REST text-only (`timeout <= 5,000ms`) trả tối đa **2 gạch đầu dòng** góp ý dựa trên transcript vòng vừa nói; nếu gặp `429`/`503`/timeout thì **skip âm thầm** sang vòng kế tiếp để không đứt nhịp phản xạ. Lưu `drill432Rounds` (tốc độ `WPM/SPM/CPM` R1→R2→R3 và delta tăng trưởng) dưới dạng field optional trong `SessionRecord` (không tăng `DB_VERSION`).
3. **Debate Mode (`debate`)**:
   - Hỗ trợ chọn chủ đề từ pack hoặc nhập motion 1 dòng + chọn phe (**Ủng hộ / Phản đối**); gợi ý khóa/cảnh báo nhẹ khi Band mục tiêu thấp hơn ngưỡng `B2 / IELTS 7.0 / HSK 5 / JLPT N2 / TOPIK 4`. Prompt buộc AI đứng phe đối lập, phản biện súc tích 1–2 ý và hỏi vặn liên tục.
4. **Study Path (`15–30` bài/ngôn ngữ)**:
   - Đặt dữ liệu JSON tại `public/packs/study-paths/{en,zh,ja,ko}.json` và khai báo `manifest.studyPaths[]`; mở rộng `StudyPathPackSchema`, `PackManifestSchema` và `scripts/validate-packs.mjs` (gỡ giới hạn cứng chỉ `12` scenarios + `7` exams).
   - Chuẩn hóa key `settings.studyPathProgress[languageCode]` (`{ completedLessonIds: string[]; updatedAt: number }`); tự động đánh dấu hoàn thành bài khi kết thúc `Debrief` hợp lệ (`!emptySession`).
   - **Chống mất tiến độ LWW khi Cloud Sync**: Trong `IndexedDbAdapter.applySyncBatch()` (và `CapacitorSqliteAdapter`), hợp nhất `settings.studyPathProgress` bằng phép **hợp tập hợp (`set-union`) `completedLessonIds` theo từng `languageCode`** (giữ `max(updatedAt)`), thay vì để singleton `settings` ghi đè xóa mất bài đã học trên thiết bị khác.
5. **Weakness Radar (Inline SVG thuần)**:
   - Hiển thị ở `LibraryScreen` khi có **`>= 3` phiên hợp lệ** theo ngôn ngữ đang lọc (`deletedAt == null`, `evaluation != null`, không tính `interpret` và phiên 0 lượt nói).
   - Chuẩn hóa **4 trục cố định `0..100%`** (`Fluency`, `Lexical`, `Grammar / Register`, `Pronunciation / Tone`) bằng hàm ánh xạ tường minh từ mọi rubric (`TOEIC 5 task` / `IELTS` / `HSKK` / `TOPIK` / `BJT` / chung), kèm SVG `role="img"`, `aria-label` và mô tả số liệu cho Screen Reader. Đánh dấu chú thích rõ nếu chỉ có phiên `text_fallback` trên trục Pronunciation.
6. **Anki CSV Export (`UC-11`, `TC-49`)**:
   - Hỗ trợ xuất từ cả **Mistake Bank** và **Phrasebook**, gồm UTF-8 BOM **`\uFEFF`**, tùy chọn chỉ dẫn đầu tệp Anki `#separator:comma` & `#html:false` (tránh Anki tạo nhầm 1 thẻ rác từ dòng tiêu đề), chuẩn hóa furigana `{kanji|kana}` → `kanji[kana]` cho tiếng Nhật.
   - **Chống CSV Formula Injection chuẩn OWASP**: Bất kỳ ô nào khớp regex `^[\s\u0009\u000D]*[=+\-@\t\r]` (bao gồm khoảng trắng/`\t`/`\r` đứng trước `=`, `+`, `-`, `@`) bắt buộc phải thêm tiền tố **`'`** *trước* bước bọc `"..."` và escape `""` theo RFC 4180.

#### (B) `FR-17`: Live Interpret (`Gemini 4 Live Translate`, `BR-13`, `BR-30`, `TC-48`)
1. **Setup Wire Contract (`LiveWsClient.ts` & `ModeStrategy.ts`)**:
   - Dùng `translateModelId` (`gemini-4-live-translate` primary, fallback `gemini-3.5-live-translate-preview`), trạng thái **`interpretDirection: 'to_target' | 'to_vi'`** ánh xạ `targetLanguageCode`: `profile.bcp47` ↔ `'vi-VN'`, `echoTargetLanguage: true`.
   - **Bắt buộc** omit `inputAudioTranscription.languageCodes` trong `Live Interpret` để bộ ASR song ngữ nhận diện tự nhiên cả tiếng Việt lẫn ngôn ngữ đích; khóa cứng `allowClientContent = false`.
   - Mở rộng `LiveSetupOptions` thêm `compressionTriggerTokens?: string` và `slidingWindowTargetTokens?: string`; riêng `interpret` cấu hình ngưỡng nén **thấp hơn `15K` TPM** (mặc định `triggerTokens: '14000'`, `slidingWindow: { targetTokens: '10000' }`).
2. **Đổi chiều & TPM Auto-Rollover qua Clean Transport Reset**:
   - Thêm action `swapInterpretDirection()` và cơ chế auto-rollover khi `usageMetadata.totalTokenCount >= 18_200` (dưới trần `18.5K`, sau cảnh báo `LL-LIVE-403` tại `15K / 20K TPM`).
   - Cả 2 trường hợp dùng **`resetTransportCleanly({ reason: 'direction_swap' | 'tpm_rollover' })`**: mở WS mới **không** truyền `sessionResumption.handle` (tránh giữ ngữ cảnh ~18.5K token & cấu hình dịch chiều cũ), **không** tăng bộ đếm `reconnectAttempts` (`MAX_RECONNECT_ATTEMPTS = 3`), reset `tpmTokens = 0`, và **giữ nguyên** `turns[]`, `activeSpeakingSec`, và `savedTurnAudioBlobs`.
3. **Stage UI Guard & Interpret Debrief**:
   - Khi `activeMode === 'interpret'`, ẩn hoàn toàn `SilenceNudgeBanner`, `HintRescueSheet`, nút `[H]`, `[R]`; khóa phím `H`/`R` trong `useStageShortcuts.ts`; và bỏ qua `armSilenceNudgeTimer()`.
   - `evaluationRunner.ts` rẽ nhánh riêng cho `interpret` (không chấm Band/CEFR, không thêm vào Mistake Bank theo `SPEC-SCORE-01`), tính `avgLatencyMs` / `p95LatencyMs` (từ mốc `activityEnd` / VAD-silence đến frame `audio_24k`/`outputTranscription` đầu tiên) và `peakTpmTokens`, hiển thị cặp câu dịch song ngữ + nút ghim nhanh vào `Phrasebook`.

#### (C) Platform Readiness, D1 CORS & Canary Ops (`TC-46`, `TC-50`)
1. **Cloudflare D1 CORS (`functions/api/sync.ts`)**: Thêm **`'http://tauri.localhost'`** và **`'https://tauri.localhost'`** vào `DEFAULT_NATIVE_ORIGINS` (Windows WebView2); `ALLOWED_NATIVE_ORIGINS` mặc định bật sẵn `DEFAULT_NATIVE_ORIGINS`, chỉ tắt khi bằng `'false'`/`'0'`.
2. **Build Flags (`VITE_TARGET=web|capacitor|tauri`)**:
   - `vite.config.ts` khi `isNativeTarget` (`capacitor` | `tauri`) phải cung cấp Rollup virtual stub không lỗi cho `'virtual:pwa-register'`, xóa/loại bỏ `dist/_headers` khỏi `dist/`, và nhúng `VITE_APP_VERSION` từ `package.json`.
   - `scripts/check-bundle.mjs` phân nhánh theo `VITE_TARGET`: giữ kiểm tra nghiêm ngặt `_headers`/`sw.js`/`manifest.webmanifest` với `web`, còn với `capacitor`/`tauri` kiểm chứng **không** tồn tại `sw.js`, `manifest.webmanifest`, `registerSW.js`, `_headers` trong `dist/` (và giữ `dist/worklets/pcm-processor.js` với `tauri` + entry JS `< 184,320 B` + 0 `pinyin-pro`).
   - `src/adapters/index.ts` chuyển sang `async createPlatformAdapters(target?)` dùng dynamic `import()` / `import.meta.env.VITE_TARGET` DCE để Web entry chứa **0 bytes** Capacitor/Tauri.
   - `src/state/appStore.ts`: bỏ qua kiểm tra `window.isSecureContext` khi `adapters.target === 'capacitor'` (tránh `LL-AUD-301` giả trên iOS `capacitor://localhost` WKWebView); `CloudSyncSettingsPanel` từ chối `/api/sync` tương đối khi `target !== 'web'` và hướng dẫn nhập URL `https://<app>.pages.dev/api/sync`.
   - `src/state/sessionStore.ts`: trong `onInterruption('began')`, bắt buộc gọi **`finalizeActiveUserTurn(deps, rt)`** (và reset timer/PTT) trước khi tạm dừng để không rơi/gộp nhầm Turn WAV đang nói dở khi có cuộc gọi đến.
   - `src/ui/utils/exportFile.ts`: chuẩn hóa hàm xuất file đa nền tảng (`<a download>` trên Web, `@capacitor/filesystem` + `@capacitor/share` trên Mobile, `@tauri-apps/plugin-dialog` + `plugin-fs` trên Desktop) dùng chung cho Backup JSON, Diagnostics và Anki CSV.
3. **Canary Ops (`scripts/canary-models.mjs` + `.github/workflows/maintenance.yml`)**:
   - Chạy lịch hàng tuần tách riêng job với `npm audit` (hoặc `continue-on-error: true` trên dev-dep audit để CVE dev không chặn model canary).
   - Quét `GET /v1beta/models` đối chiếu bộ preset Gemini 4 primary (`gemini-4-live`, `gemini-4-live-translate`, `gemini-4-hydrogen`) + fallback (`gemini-3.8-live`, `gemini-3.6-flash`), scrub URL/key bằng `DiagnosticsScrubber`, và cập nhật/mở tối đa **1 Issue** nhãn `canary-model-drift` khi lệch preset (`TC-50` unit-testable qua `scripts/canary-models.mjs`).

---

### 1.3. Track `M3-B` — Native Mobile (`Capacitor 7`), Optional Desktop (`Tauri v2`) & Release CI (`FR-18`, `FR-19`)

1. **`LingoAudioPlugin` & `NativeCapacitorAudioEngine` (`AudioEngineAdapter` Exact Parity)**:
   - Thực thi **đầy đủ 100%** contract `src/core/audio/AudioEngineAdapter.ts`: `requestPermission`, `initOnUserGesture`, `startCapture`, `stopCapture`, `setMicGate`, `isMicGateOpen`, `getSampleRate`, `setPlaybackRate`, `enqueuePlaybackPcm24k`, **`playStaticAudioUrl`**, **`playWavBytes`**, **`playPcm24kChunks`**, `flushPlayback`, `isPlaying`, **`onPlaybackDrained`** *(không dùng tên cũ `onPlaybackStateChanged`)*, **`onInterruption`**, **`onRouteChange`**, **`onError(err: LingoAppError)`**, `dispose`.
   - **`NativeCapacitorAudioEngine` JS Shadow State**: Duy trì đồng bộ trên JS `cachedSampleRate`, `micGateOpen`, `playbackRate`, `playing`, `playbackGeneration`, và abort resolvers cho M2 playback promises để các hàm đồng bộ (`getSampleRate`, `isMicGateOpen`, `isPlaying`, `setMicGate(false)`, `flushPlayback` `< 100ms`) không bao giờ race với bridge bất đồng bộ Capacitor.
   - **Native Plugin Methods & Events**: `enqueuePlaybackPcm({ base64Pcm, sampleRate: 16000 | 24000, rate, generation })` (dùng cho cả stream 24kHz lẫn `playWavBytes` đã decode WAV 16kHz), `playAudioAsset({ url, rate, generation })` (phát `/packs/audio/*.m4a` trên HSKK ngay trong session native duy nhất, tránh đụng độ route BT với WebView `<audio>`), sự kiện bridge `onPcmChunk`, `onPlaybackDrained` (chỉ phát khi buffer phần cứng đã cạn thực sự kèm `>= 40ms` jitter pre-roll), `onAudioRouteChanged`, `onAudioInterruption`, `onAudioError`.
   - **Phần cứng & Hệ điều hành Edge Cases (`TC-43`, `TC-45`)**:
     - Xin quyền (`requestAudioPermissions()`) **trước** khi kết nối WebSocket (`initOnUserGesture`) để hộp thoại xin quyền OS không làm timeout `setupComplete` (`LL-LIVE-401`).
     - **Android**: Hỗ trợ tách luồng Bluetooth HFP theo API level — **API 29–30 (`Android 10–11`)** khai báo `BLUETOOTH` (`android:maxSdkVersion="30"`) + `startBluetoothSco()`; **API 31+ (`Android 12+`)** khai báo `BLUETOOTH_CONNECT` + `setCommunicationDevice()`; nếu user từ chối `BLUETOOTH_CONNECT` nhưng cấp `RECORD_AUDIO`, **vẫn trả `true`** cho `requestPermission()` và fallback về micro máy/cáp thay vì chặn `LL-AUD-302`. Tích hợp `AudioFocus` → `onAudioInterruption`, kiểm tra null-safe `AcousticEchoCanceler.isAvailable()`, dùng `PlaybackParams.setSpeed(0.85f)` giữ nguyên cao độ (`pitch-preserving`), và khôi phục `AudioManager.MODE_NORMAL` + dừng SCO khi `stopCapture()` / `dispose()` để `<audio>` Debrief phát loa ngoài bình thường.
     - **iOS**: `AVAudioSession.voiceChat`, bật `inputNode.setVoiceProcessingEnabled(true)`, lắng nghe `AVAudioEngineConfigurationChange` và dùng `AVAudioConverter` resample mượt mọi sample rate phần cứng (`48kHz ↔ 16kHz` AirPods) về `16kHz mono Int16`, dùng `AVAudioUnitTimePitch` cho Slow Mode `0.85x`, và `scheduleBuffer(..., completionCallbackType: .dataPlayedBack)` đo hardware drain chuẩn xác.
2. **Native Key Vault & SQLite / Filesystem D1 Sync Parity (`FR-19`, `TC-44`)**:
   - **`LingoSecureStoragePlugin`**: Zero-bloat plugin native dùng **iOS Keychain (`SecItem*`, `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`)** và **Android `KeyStore` (`AES/GCM/NoPadding` bọc ciphertext trong `SharedPreferences` riêng)**, bắt buộc **`android:allowBackup="false"`** trong `AndroidManifest.xml` để tránh lỗi `AEADBadTagException` sau restore cloud. Cài đủ `exportRawKeys`, `importRawKeys`, `saveLocalSecret`, `getLocalSecret`, `deleteLocalSecret`, và **`getVaultRevision()`**.
   - **`CapacitorSqliteAdapter` (`@capacitor-community/sqlite` + `@capacitor/filesystem`)**: Thực thi đầy đủ `LocalDbAdapter` gồm cả **`importBackupSnapshot`**, schema bảng khớp `updated_at`, `deleted_at`, `sync_meta`. File `.wav` lưu tại `Directory.Data/audio/` với **tên file đã sanitize ký tự** (vì `TurnAudioBlob.id` dùng dấu `:`, vd `${sessionId}:${turnId}`), `getAudioBlob()` hydrate lại `Blob('audio/wav')`, và `enforceAudioFifo()` (`50MB / 15 phiên`) **xóa đồng thời dòng SQLite lẫn file `.wav` vật lý** + dọn orphan. Chia sẻ hoàn toàn **`WebCloudSyncAdapter`** bằng `storage` backed bởi bảng `sync_meta` SQLite; thực thi y hệt `stripLocalSyncFieldsFromSettings()` / `mergeLocalSyncFields()` / `set-union studyPathProgress` để không bị Web ghi đè mất `syncEndpointUrl`.
3. **Optional Desktop (`Tauri v2`, `TC-46`)**:
   - Bật `app.windows[].useHttpsScheme: true` (`https://tauri.localhost` trên Windows WebView2 giúp `isSecureContext === true`), cấu hình `src-tauri/capabilities/default.json` (`core:default`, `global-shortcut`, `dialog`, `fs`, custom keyring commands), và **CSP riêng trong `tauri.conf.json`** cho phép `ipc: http://ipc.localhost`, Gemini HTTPS/WSS và `https:` sync endpoints (cấm copy mù `connect-src 'self'` từ Web `_headers`).
   - Tái sử dụng `WebAudioEngine` + `IndexedDbAdapter` + `WebCloudSyncAdapter`; bọc `keyring` crate (hoặc `tauri-plugin-keyring`) + `libsecret-1-dev` (Linux CI) cho `TauriKeyringVault` (kèm `getVaultRevision()`); dùng `@tauri-apps/plugin-global-shortcut` với tổ hợp phím **`CommandOrControl+Shift+Space`** (không chiếm phím `Space` toàn cục), hỗ trợ cả PTT lẫn Hands-Free Pause, và degrade êm xuống phím `Space` trong app (`INFO` log, không báo lỗi chặn phiên) nếu Linux Wayland từ chối global shortcut.
4. **Versioning, CI Release & Store Compliance**:
   - `scripts/sync-version.mjs`: Hỗ trợ `-rc.N`, `-mobile.N`, `-m3`, và GA (`RC = 99`, assert `Y, Z, RC < 100`, `v1.0.0 → 1000099`), đồng bộ `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`, và `src-tauri/tauri.conf.json` / `Cargo.toml`.
   - `release-mobile.yml`: `JDK 21` + Capacitor 7, ABI-split xuất `arm64-v8a` APK **`< 12MB`** + Play Store `.aab` + `SHA256SUMS.txt` + iOS Simulator `.app` (hoặc TestFlight nếu cấu hình signing secrets); `release-desktop.yml` chạy khi `ENABLE_DESKTOP_RELEASE == 'true'`.
   - **Store Compliance**: `PrivacyInfo.xcprivacy` (`NSPrivacyTracking = false`, `CA92.1`, `C617.1`, `E174.1`/`85F4.1`), **`ITSAppUsesNonExemptEncryption = false`**, ATS `NSAllowsArbitraryLoads = false`, `NSMicrophoneUsageDescription`, Play Data Safety, Android `R8/ProGuard` keep rules cho `@CapacitorPlugin`.

---

## 2. Giới hạn Kỹ thuật & Quy chuẩn Ngân sách Web Bundle (`< 180 KiB` = `184,320 B` gzip-9)

- **Không sửa Core State Machine & `TurnWavRecorder`**: Giao tiếp phần cứng chỉ đi qua `AudioEngineAdapter`, `SecureKeyStorageAdapter`, `LocalDbAdapter`, `GlobalHotkeyAdapter`.
- **4 Luật Khóa Ngân sách Bundle Web** *(Web entry hiện tại `~176.8 KiB` so với trần `184,320 B`)*:
  1. **Zero Native Bytes trong Web Entry**: `createPlatformAdapters()` dùng `import.meta.env.VITE_TARGET` + dynamic `import()` để Rollup loại bỏ 100% `@capacitor/*` và `@tauri-apps/*` khỏi bản build `web`.
  2. **Lazy-Load Toàn bộ UI & Runner M3**: Dùng `React.lazy()` cho mọi UI panel/modal M3 (`StudyPathPanel`, `WeaknessRadar`, `InterpretControls`, `Drill432Header`, `DiaryTimer`) và dynamic `import()` trong action handlers cho runners & `AnkiCsvExporter`.
  3. **Zero Static Content JSON & Zero Thư viện Chart/CSV Ngoài**: Toàn bộ `Study Path` packs lưu ở `public/packs/study-paths/*.json` nạp theo ngôn ngữ qua `PackLoader`; `Weakness Radar` viết bằng inline SVG thuần; `Anki CSV` viết bằng pure TypeScript (`< 1.5 KiB`).
  4. **Ngưỡng Cảnh báo Locale**: Nếu entry JS tiệm cận `181 KiB` (`185,344`? — luôn giữ `< 184,320 B`), tách chuỗi `vi.json` dành riêng cho M3 sang chunk lazy-load `vi-m3.json`.

---

## 3. Tiêu chí Nghiệm thu Phân tầng (`Gate M3-Auto` / `Gate M3-CI` / `Gate M3-Device`)

### `Gate M3-Auto` *(Bắt buộc Pass cục bộ & trong `ci.yml` — Không chặn deploy Web `M3-A`)*
- [ ] `npm run validate:docs`, `npm run validate:packs` (gồm `StudyPathPackSchema`), `npm run typecheck`, `npm run typecheck:functions`, `npm run lint`, `npm run format:check` PASS.
- [ ] `vitest run --coverage` PASS (`>= 80%` core coverage): bao gồm chính sách **Gemini 4 Primary + Older Fallback**, mocked `NativeCapacitorAudioEngine` / `CapacitorSqliteAdapter` / `LingoSecureStoragePlugin`, `http://tauri.localhost` CORS, `onInterruption('began')` `finalizeActiveUserTurn`, `sync-version.mjs`, `canary-models.mjs` (`TC-50`), và `Anki CSV` formula safety (`TC-49`).
- [ ] Pass build cả 3 target `VITE_TARGET=web`, `capacitor`, `tauri` cùng `npm run check:bundle` (Web entry JS **`< 184,320 B` gzip-9**; Capacitor/Tauri không chứa `sw.js`/`_headers`/`manifest.webmanifest`).
- [ ] Pass Playwright E2E `TC-01..49` (gồm `Diary`, `4-3-2`, `Debate`, `Live Interpret` Direction Swap + TPM Rollover, `Study Path`, `Weakness Radar`, `Anki CSV`).

### `Gate M3-CI` *(GitHub Actions Release Runners)*
- [ ] `maintenance.yml` (weekly canary + CVE scan) hoạt động tách bạch job và mở tối đa 1 Issue `canary-model-drift` khi lệch preset Gemini 4 (`TC-50`).
- [ ] `release-mobile.yml` build thành công Android `arm64-v8a` APK **`< 12MB`** + `.aab` + `SHA256SUMS.txt` và iOS Simulator `.app` (hoặc TestFlight nếu bật signing secrets), pass Store Compliance static checks (`PrivacyInfo.xcprivacy`, `ITSAppUsesNonExemptEncryption`, `allowBackup=false`, R8 keep rules).
- [ ] `release-desktop.yml` *(khi `ENABLE_DESKTOP_RELEASE == 'true'`)* build thành công gói Tauri v2 với `useHttpsScheme: true`, `capabilities/default.json` và CSP riêng.

### `Gate M3-Device` *(Thiết bị Android/iOS & Desktop Thật)*
- [ ] Kiểm thử trên thiết bị **Android (API 29–30 & API 31+)** và **iOS thật**: tai nghe **Bluetooth HFP (`BLUETOOTH_CONNECT` / SCO)**, **Slow Mode `0.85x` giữ cao độ**, **HSKK `.m4a` qua `playAudioAsset`**, và **gián đoạn cuộc gọi đến (`LL-AUD-306`)** (`TC-43`, `TC-45`).
- [ ] Xác nhận API key & `SYNC_TOKEN` lưu trong iOS Keychain / Android Keystore (hoặc Tauri OS Keyring), WAV nằm trong `@capacitor/filesystem` được FIFO xóa vật lý sạch, và đồng bộ 2 chiều Web ↔ Mobile ↔ Desktop qua Cloudflare D1 thành công (`TC-44`, `TC-46`).
- [ ] Cập nhật [PROJECT_STATE.md](../../PROJECT_STATE.md) (`M3 = COMPLETED`, **`FR-16..19 = DONE`**) và `CHANGELOG.md` tag `v1.0.0`.
