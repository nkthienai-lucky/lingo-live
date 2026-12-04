# Phase 1 / M1 — Core Web/PWA Vertical Slice Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P1-M1` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md) · [functional-spec.md](../../specs/functional-spec.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [sdlc-and-cicd-spec.md](../../specs/sdlc-and-cicd-spec.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

Xây dựng **bản Web/PWA lõi chạy ngon hàng ngày** trên cả Desktop và Mobile browser (deploy Cloudflare Pages HTTPS), kiểm chứng trọn vẹn vòng lặp sư phạm **Setup → Live Speaking → Self-Playback → Multimodal Debrief → Mistake Injection**.

### In-Scope (Đợt 1A)
- **Kiến trúc, Bảo mật & Đồng bộ (`FR-01`, `FR-14`, `FR-19`)**:
  - `Multi-Key Vault` bọc `WebCrypto AES-GCM`, khám phá model động `GET /v1beta/models?pageSize=1000` (header `x-goog-api-key`), ô nhập tay `customModelId`, đổi key 1 chạm (`UC-01`, `BR-01..03`).
  - `IndexedDB` (`idb`, 7 stores + `indexes`, `navigator.storage.persist()`), dọn FIFO `audioBlobs` (`> 50MB` hoặc `> 15 phiên`) bảo toàn lịch sử (`BR-25`), `VersionError` fallback mở DB version-less (`LL-DB-601`, `LL-DB-607`), Export/Import JSON (mặc định omit key, mã hóa `PBKDF2-AES-GCM` nếu tick xuất kèm, `BR-22`, `BR-23`).
  - **Optional Cloud Sync (`FR-19`, `ADR-005`)**: `functions/api/sync.ts` + Cloudflare D1 (`sync_items`) đồng bộ delta metadata `sessions`, `mistakes`, `phrasebook`, `settings`, `customScenarios` (tùy chọn tắt/bật, không đồng bộ WAV, không đi vòng Live Audio, hỗ trợ E2EE API key bằng Sync Passphrase, `UC-09`, `BR-35`).
- **Voice Engine & Live Protocol (`FR-02`, `FR-03`, `FR-04`)**:
  - `WebAudioEngine` (`AudioEngineAdapter`) + `TurnWavRecorder` ở Shared Core (không dùng `MediaRecorder` song song, `BR-07`), `Active Speaking Minutes` với adaptive noise floor & reset hangover (`BR-12`).
  - `Hands-Free` (`800/1200/2500ms` + Hybrid `audioStreamEnd`), `Push-to-Talk` (`Space`/touch + A11y Tap-to-Toggle, `BR-33`), `Barge-in` `< 50ms`, `setupComplete` gate, `turnComplete && !isPlaying()` drain (`+150ms`), `SilenceNudge > 4.5s` (`BR-14`), `TPM Guard / 65K` đồng bộ `usageMetadata` (`BR-13`), `goAway` + `resumable` handle (`BR-04`).
  - Chuẩn hóa toàn bộ lỗi sang `AppError` (`LL-*`) và `scrubSecrets()` cho Diagnostic JSON (`SPEC-ERR-01`).
- **Ngôn ngữ, Track & Chế độ Lõi (`FR-05`, `FR-08`, `FR-09`, `FR-12`)**:
  - **2 ngôn ngữ đầu tiên**: **Tiếng Anh (`EN`)** + **Tiếng Trung (`ZH` — dynamic `import('pinyin-pro')`)**.
  - **Track**: `Everyday` + `Workplace` + **1 Exam Sim hoàn chỉnh: `TOEIC Speaking` (Q1–Q11, Full & Per-Part)** với `ReadingPrompt` → `ExamPrep` (`Scratchpad` cho `Prep >= 30s`, Q3–Q4 `45s/30s`, Q5–Q7 `3s`) → `UserSpeaking` (khóa cứng `automaticActivityDetection.disabled = true`, `BR-05`, `BR-20`, `BR-21`).
  - **Chế độ**: `Roleplay` (`objectiveChecklist[]`) + `Coach` (`BR-32`), `WarmupCard` từ `public/packs/*.json` (`BR-09`), Transcript 4 mức + ghim `Phrasebook` (`BR-34`), nút Hint `< 50ms` (`BR-26`) & Slow Repeat (`R`).
- **Đánh giá & Vòng lặp Sửa lỗi (`FR-06`, `FR-07`)**:
  - Hybrid Multimodal Evaluator (`<= 5.5 MB` Base64, max 5 clips, `BR-16`) + Fallback `429`/`503`/`Timeout 30s`/`Offline` (`LL-EVAL-503/506`, `BR-17`), `Band Upgrade Ladder`, `Turn WAV Self-Playback`, `Mistake Bank` (auto-inject top-2 lỗi `open`, `resolved` ở 3 lần, `BR-18`, `BR-19`).
- **CI/CD & PWA (`SPEC-OPS-01`)**: Materialize `ci.yml` + `deploy-web.yml` (Cloudflare Pages + `_headers` CSP `'self'` + `no-cache` cho `sw.js`/`index.html`), `BR-31` Safe PWA Update.

### Out-of-Scope (Đẩy sang M2 / M3)
- Tiếng Nhật (`JA`), Tiếng Hàn (`KO`), Beginner `A0→A1` (`Quick Placement`, `Bootcamp`, `templates[]`), `IELTS`/`HSKK`/`TOPIK`/`BJT`, `BYO Content`, `Shadowing`, `Capacitor` Mobile, `Tauri` Desktop, `Diary`/`4-3-2`/`Debate`/`Live Interpret`.

---

## 2. Cấu trúc Thư mục & Ranh giới Module (`src/`)

```text
lingo-live/
├── functions/api/sync.ts            # (Optional Cloud Sync) Cloudflare Pages Function -> D1 SQLite
├── public/
│   ├── _headers                     # CSP + Cache-Control (SPEC-OPS-01)
│   ├── worklets/pcm-processor.js    # Static 'self' AudioWorklet (~7.5kHz LPF + 16kHz PCM)
│   └── packs/                       # JSON ScenarioPack, ExamPack (TOEIC Q1-Q11), images/*.webp (<= 50KB)
├── src/
│   ├── adapters/web/                # WebAudioEngine, WebCryptoKeyVault, IndexedDbAdapter
│   ├── core/
│   │   ├── audio/                   # AudioEngineAdapter interface, TurnWavRecorder, wavEncoder
│   │   ├── gemini/                  # LiveWsClient (BidiGenerateContent), RestClient (x-goog-api-key), PromptBuilder
│   │   ├── scoring/                 # ToeicScaler, ActiveSpeakingCalculator, WpmSpmCalculator
│   │   ├── storage/                 # LocalDbAdapter interface, FifoCleanup, BackupCrypto, DiagnosticsScrubber
│   │   └── errors/                  # AppError & LingoErrorCode (LL-*)
│   ├── state/                       # Zustand stores + Session State Machine
│   └── ui/                          # 5 screens tối giản + WCAG AA Tailwind tokens (SPEC-UX-01)
└── tests/                           # Vitest unit/contract + Playwright E2E (Chromium + WebKit mock)
```
- **Quy tắc phụ thuộc bắt buộc**: `src/ui/` → `src/state/` → `src/core/` → `src/adapters/` (một chiều; `core` & `ui` không import `AudioContext` hay `IndexedDB`).

---

## 3. Tiêu chí Nghiệm thu (`Gate M1` Exit Criteria)

- [ ] Pass 100% Unit/Contract (`Vitest >= 80%` trên `src/core/*` & `src/adapters/*`) và `Playwright` E2E cho **`TC-01..23, TC-26..28, TC-31, TC-33, TC-34, TC-36, TC-38, TC-40..42`**.
- [ ] Initial Web JS (`<script src>` + `<link rel="modulepreload">` trong `dist/index.html`) **`< 180KB gzipped`** (`pinyin-pro` lazy-load tách chunk riêng); ảnh `.webp` `<= 50KB/file`.
- [ ] Pass `Real-Device Audio Matrix` trên **Chrome Desktop** (tai nghe & loa ngoài) + **Safari iOS** qua HTTPS Cloudflare Pages Preview/Prod.
- [ ] Cập nhật trạng thái `M1 = COMPLETED` và `FR` tương ứng thành `DONE` trong `docs/PROJECT_STATE.md`.
