# Phase 1 / M1 — Core Web/PWA Vertical Slice Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P1-M1` |
| **Phiên bản** | `v1.2` *(Hoàn tất `M1` & Closeout Audit: `injectRegister: false` via `virtual:pwa-register`, Workbox `runtimeCaching`, `AppErrorBoundary`, `HomeScreen` single `KeyVaultModal`, `Q8–Q10` shared `Scratchpad`, `https://lingo-live-ea1.pages.dev`)* |
| **Trạng thái** | `Approved — Đã chốt` |
| **Cập nhật lần cuối** | `2026-12-06` |
| **Tài liệu liên quan** | [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md) · [2026-12-04-phase-0-m0-technical-spike-design.md](2026-12-04-phase-0-m0-technical-spike-design.md) · [functional-spec.md](../../specs/functional-spec.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) · [sdlc-and-cicd-spec.md](../../specs/sdlc-and-cicd-spec.md) · [ADR-005](../../adr/ADR-005-optional-cloud-sync-d1.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

Kế thừa trực tiếp nền tảng `src/core/` & `WebAudioEngine` từ `M0` để xây dựng **bản Web/PWA lõi chạy ngon hàng ngày** trên cả Desktop và Mobile browser (deploy Cloudflare Pages HTTPS), kiểm chứng trọn vẹn vòng lặp sư phạm **Setup → Live Speaking → Self-Playback → Multimodal Debrief → Mistake Injection**.

### In-Scope (Đợt 1A)
- **Kiến trúc, Bảo mật & Đồng bộ (`FR-01`, `FR-14`, `FR-19`)**:
  - `Multi-Key Vault` bọc `WebCrypto AES-GCM` (`{ v: 1, alg: 'AES-GCM', ivBase64, ctBase64 }`), khóa bọc non-extractable và `SYNC_TOKEN` cục bộ cất trong Store #8 `vaultMeta` (loại khỏi Backup & Cloud Sync), khám phá model động `GET /v1beta/models?pageSize=1000` (header `x-goog-api-key`), ô nhập tay `customModelId`, đổi key 1 chạm (`UC-01`, `BR-01..03`).
  - `IndexedDB` (`idb`, **8 Object Stores** gồm `apiKeys`, `settings`, `sessions`, `audioBlobs`, `mistakes`, `phrasebook`, `customScenarios`, `vaultMeta` + `updatedAt` index, gọi `navigator.storage.persist()`), dọn FIFO `audioBlobs` (`> 50MB` hoặc `> 15 phiên`) bảo toàn lịch sử (`BR-25`), `VersionError` fallback mở DB version-less (`LL-DB-601`, `LL-DB-607`), Export/Import JSON (mặc định omit key, mã hóa `PBKDF2-HMAC-SHA-256` `600_000` vòng + `AES-256-GCM` nếu tick xuất kèm, `BR-22`, `BR-23`).
  - **Optional Cloud Sync (`FR-19`, `ADR-005`)**: `functions/api/sync.ts` (export hàm thuần `handleSyncRequest(request, env)` để Vitest test không cần Cloudflare account) + `wrangler.toml` + `migrations/0001_create_sync_items.sql` + `tsconfig.functions.json` + Cloudflare D1 (`sync_items` tách `client_updated_at` LWW & `server_updated_at` cursor, composite pagination `limit <= 200`, `<= 1MB` body `413`, fail-closed `503` khi chưa config token, `SHA-256` `timingSafeEqual`, chặn audio nhị phân & raw `AIza...` keys, E2EE `encryptedKeyVault`, `UC-09`, `BR-35`, `LL-SYNC-801..805`).
- **Voice Engine & Live Protocol (`FR-02`, `FR-03`, `FR-04`)**:
  - Kế thừa `WebAudioEngine` (`setPlaybackRate(0.85 | 1.0)`, `getSampleRate()`, `onError(AppError)`), `TurnWavRecorder` và `AiTurnAudioCache` (`<= 120s` RAM, `TC-15`), `Active Speaking Minutes` với EMA adaptive noise floor (`init = 0.004`, clamp `[0.002, 0.04]`, reset hangover, `BR-12`).
  - `Hands-Free` (`800/1200/2500ms` + Hybrid `audioStreamEnd`), `Push-to-Talk` (`Space`/touch + A11y Tap-to-Toggle, `BR-33`), **Slow Mode (`0.85x / 1.0x`, `TC-16`)**, `Barge-in` `< 50ms`, `setupComplete` gate, `turnComplete && !isPlaying()` drain (`+150ms`), `interrupted -> turnComplete` guard, `SilenceNudge > 4.5s` (`BR-14`), `TPM Guard / 65K` đồng bộ `usageMetadata` (`BR-13`), `goAway` + `resumable` handle (`BR-04`).
  - Chuẩn hóa toàn bộ lỗi sang `AppError` (`LL-*`) và `scrubSecrets()` cho Diagnostic JSON (`SPEC-ERR-01`).
- **Ngôn ngữ, Track, Chế độ Lõi & Starter Content (`FR-05`, `FR-08`, `FR-09`, `FR-12`)**:
  - **2 ngôn ngữ đầu tiên**: **Tiếng Anh (`EN`)** + **Tiếng Trung (`ZH` — dynamic `import('pinyin-pro')`)** thông qua `LanguageRegistry` (`M1` cũng cài sẵn pure-math `IeltsScaler` & `WpmSpmCpmCalculator` hỗ trợ `ja -> cpm` để `TC-18` pass ngay ở `M1`).
  - **Track & Starter Packs (`public/packs/manifest.json`)**: `scenarios/en-everyday.json`, `scenarios/en-workplace.json`, `scenarios/zh-everyday.json`, `scenarios/zh-workplace.json` (tối thiểu 2 kịch bản/file) + **1 Exam Sim hoàn chỉnh: `exams/toeic-speaking-01.json` (TOEIC Speaking Q1–Q11, Full & Per-Part)** kèm `images/toeic-q3.webp`, `images/toeic-q4.webp` (`<= 50KB/file`), `ReadingPrompt` → `ExamPrep` (`Scratchpad` cho `Prep >= 30s`, Q3–Q4 `45s/30s`, Q5–Q7 `3s`, Q8–Q10 `infoReadingSeconds: 45` + `prepSeconds: 3`), `UserSpeaking` (`automaticActivityDetection.disabled = true`, `BR-05`, `BR-20`, `BR-21`).
  - **Chế độ**: `Roleplay` (`objectiveChecklist[]`) + `Coach` (`BR-32`), `WarmupCard` từ `public/packs/*.json` (`BR-09`), Transcript 4 mức + `WordLookup` REST JSON (`{ phrase, phonetics, meaningVi, example }`) + tách từ `ZH` bằng native `Intl.Segmenter('zh', { granularity: 'word' })` + ghim `Phrasebook` (`BR-34`), nút Hint `< 50ms` (`BR-26`) & Slow Repeat (`R`).
  - **UI `M1` (`src/locales/vi.json`, 15 components)**: `QuickSetupBar`, `WarmupCard`, `WaveformStage`, `MicPttControl`, `TranscriptPane`, `ExamControlHeader`, `Scratchpad`, `TpmGuardMeter`, `SilenceNudgeBanner`, `HintRescueSheet`, `WordLookupModal`, `ConfirmEndExamModal`, `DebriefScoreCard`, `MistakeBankPanel`/`PhrasebookPanel`, `PwaUpdateBanner`/`KeyVaultModal`, và `CloudSyncSettingsPanel` (`SPEC-UX-01`).
- **Đánh giá & Vòng lặp Sửa lỗi (`FR-06`, `FR-07`)**:
  - Hybrid Multimodal Evaluator (`<= 5.5 MB` Base64, max 5 clips, `BR-16`, `selectAndTrimEvaluatorClips()` 3 cửa sổ) + Fallback `429`/`503`/`Timeout 30s`/`Offline` (`LL-EVAL-503/506`, `BR-17`), `Band Upgrade Ladder`, `Turn WAV Self-Playback`, `Mistake Bank` (auto-inject top-2 lỗi `open`, `resolved` ở 3 lần, `BR-18`, `BR-19`).
- **CI/CD & PWA (`SPEC-OPS-01`)**: Materialize `ci.yml` (gồm `npm run validate:packs` bằng `Zod` + check `.webp <= 50KB`) + `deploy-web.yml` (Cloudflare Pages + optional D1 migration + `_headers` CSP `'self'` + `no-cache` cho `sw.js`/`index.html` + Lighthouse median `>= 0.90`), `VitePWA` với `injectRegister: false` (đăng ký qua `virtual:pwa-register` + Workbox `runtimeCaching` cho `/packs/*` và `/worklets/pcm-processor.js`) và `BR-31` Safe PWA Update.

### Out-of-Scope (Đẩy sang M2 / M3)
- Ngôn ngữ Tiếng Nhật (`JA`), Tiếng Hàn (`KO`), Beginner `A0→A1` (`Quick Placement`, `Bootcamp`, `GuidedTemplates`), `IELTS`/`HSKK`/`TOPIK`/`BJT` Exam Runners, `BYO Content`, `Shadowing`, `Capacitor` Mobile, `Tauri` Desktop, `Diary`/`4-3-2`/`Debate`/`Live Interpret`.

---

## 2. Cấu trúc Thư mục & Extension Points `M1 → M2 → M3`

```text
lingo-live/
├── wrangler.toml                     # D1 binding `DB` & `migrations_dir = "migrations"`
├── tsconfig.functions.json           # `@cloudflare/workers-types` tách khỏi browser DOM
├── migrations/
│   └── 0001_create_sync_items.sql    # Bảng `sync_items` + `idx_sync_cursor`
├── functions/api/sync.ts             # `onRequestPost` + pure `handleSyncRequest()` (D1 Delta Sync)
├── public/
│   ├── _headers                      # CSP + Cache-Control (SPEC-OPS-01)
│   ├── worklets/pcm-processor.js     # Static 'self' AudioWorklet
│   └── packs/
│       ├── manifest.json             # Index gói ScenarioPack & ExamPack
│       ├── scenarios/*.json          # en-everyday, en-workplace, zh-everyday, zh-workplace
│       ├── exams/toeic-speaking-01.json
│       └── images/toeic-q{3,4}.webp  # <= 50KB/file
├── src/
│   ├── adapters/
│   │   ├── index.ts                  # `createPlatformAdapters(VITE_TARGET)` factory (DCE an toàn)
│   │   └── web/                      # WebAudioEngine, WebCryptoKeyVault, IndexedDbAdapter, CloudSyncAdapter
│   ├── core/
│   │   ├── audio/                    # AudioEngineAdapter, TurnWavRecorder, AiTurnAudioCache, wavEncoder, resamplerMath
│   │   ├── gemini/                   # LiveWsClient (nhận ModeStrategy), RestClient, PromptBuilder, WordLookup
│   │   ├── languages/                # LanguageProfile, LanguageRegistry, PhoneticsProvider (lazy zh)
│   │   ├── scoring/                  # ExamScorer, ExamScorerRegistry (ToeicScaler + IeltsScaler), ActiveSpeakingCalculator, WpmSpmCpmCalculator
│   │   ├── storage/                  # LocalDbAdapter, SecureKeyStorageAdapter, CloudSyncPort, FifoCleanup, BackupCrypto, DiagnosticsScrubber
│   │   └── errors/                   # AppError & LingoErrorCode (LL-*)
│   ├── locales/vi.json
│   ├── state/                        # Zustand stores + Session State Machine (ModeStrategy hooks)
│   └── ui/                           # 5 screens tối giản + 15 M1 components + WCAG AA Tailwind tokens
└── tests/                            # Vitest unit/contract + Playwright E2E (Chromium + WebKit mock)
```

### Extension Points Bắt buộc Chốt ngay tại M1 (Không phải viết lại ở M2/M3)
| Hợp đồng / Registry tại M1 | M2 sử dụng để cắm vào | M3 sử dụng để cắm vào |
| :--- | :--- | :--- |
| `AudioEngineAdapter.setPlaybackRate(rate)` & `getSampleRate()` | Slow Mode `0.85x` | `LingoAudioPlugin.setPlaybackRate` (Swift/Kotlin) |
| `AiTurnAudioCache` (`<= 120s` RAM) | Replay AI (`TC-15`) + Shadowing A/B (`TC-35`) | Giữ nguyên Core trên Native |
| `LanguageProfile` + `LanguageRegistry` + `PhoneticsProvider` | Cắm `JA` (`<ruby>`), `KO` (`2KB` RR), Custom JSON (`FR-08`) | Giữ nguyên Core |
| `ExamScorer` + `ExamScorerRegistry` + `ExamQuestionItem` mở rộng | Cắm `IELTS`, `HSKK 3x`, `TOPIK`, `BJT` | Giữ nguyên Core |
| `ModeStrategy` (`buildSetupPatch`, `tpmLimit`, `allowClientContent`, `onTurnComplete`) | Cắm `ShadowingStage`, `QuickPlacement` | Cắm `Live Interpret` (`20K TPM`, no `clientContent`), `4-3-2`, `Diary`, `Debate` |
| `LocalDbAdapter` (`getChangesSince`, `applySyncBatch`) + `updatedAt`/`deletedAt` | Sync `customScenarios` (BYO) | `@capacitor-community/sqlite` + `@capacitor/filesystem` D1 sync parity |
| `SecureKeyStorageAdapter` (`saveLocalSecret`/`getLocalSecret`, `exportRawKeys`/`importRawKeys`) | — | iOS Keychain / Android Keystore / Tauri Keyring + E2EE Vault |
| `createPlatformAdapters(VITE_TARGET)` | Web bundle `< 180KB` giữ nguyên | Hoán đổi sạch sang `capacitor` / `tauri` (tắt PWA SW) |

- **Quy tắc phụ thuộc bắt buộc**: `src/ui/` → `src/state/` → `src/core/` → `src/adapters/` (một chiều; `core` & `ui` không import `AudioContext` hay `IndexedDB`).

---

## 3. Tiêu chí Nghiệm thu (`Gate M1` Exit Criteria)

- [x] Pass 100% Unit/Contract (`Vitest >= 80%` trên `src/core/*` & `src/adapters/*`, gồm contract test `handleSyncRequest()` với mock D1) và `Playwright` E2E (`Chromium` + `WebKit` mock) cho **`TC-01..23, TC-26..28, TC-31, TC-33, TC-34, TC-36, TC-38, TC-40..42`** *(trong đó `TC-26/27` kiểm trên TOEIC Q1–Q11)*.
- [x] Initial Web JS (`<script src>` + `<link rel="modulepreload">` trong `dist/index.html`) **`< 180KB gzipped`** (`pinyin-pro` lazy-load tách chunk riêng, lazy-load `StageScreen`/`WarmupScreen`/`DebriefScreen`/`LibraryScreen`); `npm run validate:packs` pass; ảnh `.webp` `<= 50KB/file`.
- [x] Triển khai Live HTTPS trên Cloudflare Pages (`https://lingo-live-ea1.pages.dev`) + Lighthouse `>= 0.90` + xóa bỏ harness tạm `SpikeApp`.
- [x] Cập nhật trạng thái `M1 = COMPLETED` và các `FR` hoàn tất thành `DONE` trong `docs/PROJECT_STATE.md`.
