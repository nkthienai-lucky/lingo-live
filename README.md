# LingoLive — Ultra-Lightweight Multi-Language Speaking Trainer

**LingoLive** là ứng dụng luyện **Speaking đa ngôn ngữ** (Tiếng Anh, Tiếng Trung, Tiếng Nhật, Tiếng Hàn và mở rộng tùy biến) theo mô hình **Local-First, BYOK (tự quản lý API key cá nhân)**, sử dụng **Gemini Live API** kết hợp **Multimodal Evaluator**, triển khai đồng bộ cho cả **Web/PWA, Mobile App (Android/iOS) và Desktop**.

---

## Hệ thống Tài liệu Chuẩn hóa (Documentation Suite)

### 1. Trạng thái Dự án & Tài liệu Tổng quan (`STATE-01`, `DOC-00` → `DOC-07`)

| Mã | Tài liệu | Nội dung chính |
| :--- | :--- | :--- |
| `STATE-01` | [PROJECT_STATE.md](docs/PROJECT_STATE.md) | **Single Source of Truth**: Trạng thái hiện tại, trạng thái phê duyệt tài liệu, tiến độ `FR-01..19` & các quyết định mở. |
| `DOC-00` | [00-glossary-and-conventions.md](docs/00-glossary-and-conventions.md) | Quy ước phân tầng tài liệu, từ điển thuật ngữ song ngữ, quy ước ID & **Ma trận truy vết `FR ↔ UC ↔ BR ↔ ADR ↔ TC`**. |
| `DOC-01` | [01-product-prd.md](docs/01-product-prd.md) | Tầm nhìn, định vị, 4 chân dung người dùng, ma trận 19 yêu cầu chức năng (`FR-01` → `FR-19`) & NFR. |
| `DOC-02` | [02-pedagogy-and-curriculum.md](docs/02-pedagogy-and-curriculum.md) | Vòng lặp SLA 5 bước, đặc tả EN/ZH/JA/KO, Track Mất gốc A0→A1, chuẩn **TOEIC Speaking 5 phần**, **IELTS**, **HSKK**, **TOPIK**, **BJT** (và JLPT N5–N1 Topic Speaking). |
| `DOC-03` | [03-ux-and-wireframes.md](docs/03-ux-and-wireframes.md) | 5 màn hình tối giản, Wireframe Desktop & Mobile, Session State Machine, xử lý tình huống biên & phím tắt. |
| `DOC-04` | [04-architecture-and-audio-engine.md](docs/04-architecture-and-audio-engine.md) | Kiến trúc Shared Core + Platform Adapters, `AudioWorklet` 16k/24k, Turn-segmented WAV, `BidiGenerateContent`, `TPM Guard`, Hybrid Evaluator. |
| `DOC-05` | [05-data-models-and-prompts.md](docs/05-data-models-and-prompts.md) | Schema `TypeScript` & `IndexedDB`, JSON mẫu `ScenarioPack`/`ExamPack`, `BackupExportPayload`, bộ khuôn Prompt & JSON Schema. |
| `DOC-06` | [06-tech-stack-and-deployment.md](docs/06-tech-stack-and-deployment.md) | Chọn Stack triển khai đa nền tảng, ngân sách bundle (`< 180KB` gzipped Web / `~6–12MB` APK), playbook deploy & CI/CD. |
| `DOC-07` | [07-roadmap-and-risk-register.md](docs/07-roadmap-and-risk-register.md) | Lộ trình 4 cột mốc (`M0` Spike → `M3` Native Mobile & Advanced Drills) và Sổ quản lý rủi ro (`R-01` → `R-07`). |

### 2. Bộ Đặc tả Chính thức (`SPEC-*` — Formal Specifications)

| Mã | Tài liệu | Nội dung chính |
| :--- | :--- | :--- |
| `SPEC-FUNC-01` | [functional-spec.md](docs/specs/functional-spec.md) | **SRS Chi tiết**: 35 Quy tắc nghiệp vụ bất biến (`BR-01` → `BR-35`) và đặc tả 11 Ca sử dụng (`UC-01` → `UC-11`). |
| `SPEC-SCORE-01` | [scoring-and-rubric-spec.md](docs/specs/scoring-and-rubric-spec.md) | Công thức chấm điểm chuẩn **IELTS**, **TOEIC 0–200 (Lv 1–8)**, **HSKK**, **TOPIK/BJT**, công thức `Active Speaking`, `WPM/SPM/CPM` & chuẩn nội dung JSON. |
| `SPEC-UX-01` | [ui-ux-spec.md](docs/specs/ui-ux-spec.md) | Design Tokens (Dark/Light WCAG AA `>= 4.5:1`), Typography đa ngôn ngữ (Zero CJK webfont bloat), Responsive rules, Ma trận trạng thái 18 components & Accessibility. |
| `SPEC-API-01` | [interface-and-protocol-spec.md](docs/specs/interface-and-protocol-spec.md) | Hợp đồng JSON chính xác của WebSocket `BidiGenerateContent`, REST `v1beta` (`x-goog-api-key`), `/api/sync`, ma trận lỗi & `LingoAudioPlugin`. |
| `SPEC-ERR-01` | [error-codes-and-logging-spec.md](docs/specs/error-codes-and-logging-spec.md) | **Mã lỗi & Logging**: Danh mục 50 mã lỗi `LL-<DOMAIN>-<NNN>` (gồm `LL-SYNC-*`), hợp đồng `AppError`, phân cấp Severity & `scrubSecrets()`. |
| `SPEC-QA-01` | [qa-and-test-spec.md](docs/specs/qa-and-test-spec.md) | Tháp kiểm thử, 50 Test Cases chính thức (`TC-01` → `TC-50`), Real-Device Audio Matrix & Go/No-Go Release Gates. |
| `SPEC-OPS-01` | [sdlc-and-cicd-spec.md](docs/specs/sdlc-and-cicd-spec.md) | **PLM & CI/CD**: Vòng đời 7 giai đoạn, Git/SemVer/Migration (`VersionError` guard), 5 GitHub Actions blueprints, cập nhật PWA an toàn (`BR-31`), Rollback & Redacted Diagnostics. |
| `SPEC-FLOW-01` | [end-to-end-playbook.md](docs/specs/end-to-end-playbook.md) | **Quy trình Toàn trình**: Chuẩn hóa 8 giai đoạn từ `Research → Spec → Plan → Dev → Review → QA → Deploy → Ops`. |

### 3. Quyết định Kiến trúc (`ADR-001` → `ADR-005`) & Quy tắc Repo

- **Quy tắc cho Agent & Dev**: [AGENTS.md](AGENTS.md) · [01-architecture-and-coding.md](.agents/rules/01-architecture-and-coding.md) · [02-audio-and-gemini-protocol.md](.agents/rules/02-audio-and-gemini-protocol.md) · [03-process-state-and-release.md](.agents/rules/03-process-state-and-release.md)
- **Quản trị phát triển**: [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md)

| Mã | Tài liệu | Quyết định cốt lõi |
| :--- | :--- | :--- |
| `ADR-001` | [ADR-001-cross-platform-stack.md](docs/adr/ADR-001-cross-platform-stack.md) | Chọn `Vite 6 + React 19 + TS + Tailwind v4 + Capacitor + Tauri v2 + Cloudflare Pages` + Thin Raw WS/fetch client. |
| `ADR-002` | [ADR-002-audio-engine-and-turn-wav.md](docs/adr/ADR-002-audio-engine-and-turn-wav.md) | Bỏ `MediaRecorder` song song; dùng `AudioEngineAdapter` + đóng gói WAV 16kHz theo lượt tại `TurnWavRecorder` (Shared Core). |
| `ADR-003` | [ADR-003-hybrid-multimodal-evaluation.md](docs/adr/ADR-003-hybrid-multimodal-evaluation.md) | Live WS + Multimodal REST Evaluator (3–5 clip WAV + fallback `429`) + Static JSON Banks. |
| `ADR-004` | [ADR-004-lightweight-cjk-phonetics.md](docs/adr/ADR-004-lightweight-cjk-phonetics.md) | `pinyin-pro` lazy-load (`zh`), 2KB Hangul JS (`ko`), `{kanji|kana}` nhẹ không nhúng `kuromoji` 17MB (`ja`). |
| `ADR-005` | [ADR-005-optional-cloud-sync-d1.md](docs/adr/ADR-005-optional-cloud-sync-d1.md) | Đồng bộ đám mây tùy chọn bằng **Cloudflare Pages Functions + D1** (`LWW` JSON delta, không sync WAV, E2EE API key). |

### 4. Superpowers Phase Specs (`docs/superpowers/specs/`) & Lịch sử Kiểm toán

- [2026-12-04-lingo-live-design.md](docs/superpowers/specs/2026-12-04-lingo-live-design.md) (`SPEC-MASTER` `v2.1`) — Chỉ mục tổng hợp chia tách theo 4 Phase sẵn sàng cho `writing-plans`:
  - `Phase 0 / M0`: [2026-12-04-phase-0-m0-technical-spike-design.md](docs/superpowers/specs/2026-12-04-phase-0-m0-technical-spike-design.md) (`SPEC-P0-M0`)
  - `Phase 1 / M1`: [2026-12-04-phase-1-m1-core-web-pwa-design.md](docs/superpowers/specs/2026-12-04-phase-1-m1-core-web-pwa-design.md) (`SPEC-P1-M1`)
  - `Phase 2 / M2`: [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](docs/superpowers/specs/2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) (`SPEC-P2-M2`)
  - `Phase 3 / M3`: [2026-12-04-phase-3-m3-native-mobile-advanced-design.md](docs/superpowers/specs/2026-12-04-phase-3-m3-native-mobile-advanced-design.md) (`SPEC-P3-M3`)
- [2026-12-04-lingo-live-review.md](docs/superpowers/specs/2026-12-04-lingo-live-review.md) — Báo cáo Builder Check & SLA Pedagogy Review.
- [2026-12-04-full-docs-audit.md](docs/superpowers/specs/2026-12-04-full-docs-audit.md) — **Báo cáo Kiểm toán 3 Góc độ (`AUDIT-01`)**: Kiến trúc/Audio, Sản phẩm/Sư phạm/QA và DevOps/SRE/PLM.

---

> **Trạng thái hiện tại**: **Phase 1 (M1) — `COMPLETED`** (`v0.2.0-m1`, live tại [https://lingo-live-ea1.pages.dev](https://lingo-live-ea1.pages.dev)) · **Phase 2 (M2) — `COMPLETED`** (`v0.3.0-m2`: đủ 4 ngôn ngữ `EN/ZH/JA/KO`, Beginner `A0→A1`, `IELTS`/`HSKK`/`TOPIK`/`BJT`, `BYO Content`, `Shadowing Drill`, Custom `LanguageProfile`, `Gate M2` Automated Unit/Contract + Chromium E2E + Bundle `< 180 KiB` + `validate:packs` PASS). Bước tiếp theo: **Phase 3 (`M3`)** (`SPEC-P3-M3`).
