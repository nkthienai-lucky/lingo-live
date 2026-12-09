# Trạng thái Dự án — LingoLive (Single Source of Truth)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `STATE-01` |
| **Phiên bản** | `v1.7` *(mở milestone `M5 — UI/UX v2` ở `GATE_REVIEW`, thêm `FR-22..25` `IN_QA`, cập nhật `OD-07`, số catalog `2.900`)* |
| **Trạng thái** | `Approved — Đã chốt` *(`M0 = COMPLETED`, `M1 = COMPLETED`, `M2 = COMPLETED`, `M3 = GATE_REVIEW`: `M3-A Web DONE`, `M3-B Native/Tauri/Release CI = IN_QA`, chờ `Gate M3-Device`; `M4 = COMPLETED`; `M5 = GATE_REVIEW`: `UX-0..UX-3` đã triển khai và qua cổng tự động, chờ WebKit/thiết bị thật)* |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [README.md](../README.md) · [00-glossary-and-conventions.md](00-glossary-and-conventions.md) · [07-roadmap-and-risk-register.md](07-roadmap-and-risk-register.md) · [end-to-end-playbook.md](specs/end-to-end-playbook.md) |

---

## 1. Snapshot Hiện tại (Current Project Snapshot)

| Trường | Giá trị thực tế |
| :--- | :--- |
| **Giai đoạn PLM hiện tại** | `Phase 3: Core Build & Native Packaging (M3 = GATE_REVIEW: M3-A DONE, M3-B Release CI & Mock Parity IN_QA)` |
| **Cột mốc UI/UX v2 đang mở** | `M5 — UI/UX v2` (`GATE_REVIEW`): `UX-0` (PR `#1`), `UX-1` (PR `#2`), `UX-2` lượt A (PR `#3`), `UX-2` lượt B và `UX-3` đã triển khai trên nhánh tích hợp; đã qua cổng tự động (Vitest, `tsc`, lint, `check:bundle` `web`/`capacitor`/`tauri`, Playwright `chromium` + `mobile-chromium`); **chưa**: `webkit`/`mobile-webkit`, thiết bị thật (`SPEC-QA-01` §3), `WP-3.5` quét cuối; `Gate M3-Device` **không** đóng bởi `M5` |
| **Cột mốc đang mở** | `M3 — Native Mobile (Capacitor), Tauri & Advanced Modes` (`GATE_REVIEW`; `Gate M3-Auto` & Release CI workflows hoàn tất; chờ `Gate M3-Device` trên thiết bị Android/iOS thật) |
| **Phiên bản Release / Tag** | `0.3.0-m3` *(Track `M3-A` live tại Cloudflare Pages + Track `M3-B` Capacitor 7 Android/iOS, Tauri v2, `sync-version.mjs`, Store Compliance & Release CI)* |
| **Remote Repository** | `git@github.com:nkthienai-lucky/lingo-live.git` |
| **Nhánh chính** | `main` |
| **Kênh Deploy** | Web/PWA + D1 Sync: `Cloudflare Pages` (`https://lingo-live-ea1.pages.dev`) · Mobile: `Capacitor Android/iOS` (`M3`) · Desktop: `Tauri v2` (tùy chọn `M3`) |

---

## 2. Quy chuẩn Trạng thái Vòng đời (Lifecycle Status Enums)

Mọi tài liệu, tính năng và cột mốc chỉ được phép dùng các giá trị enum chuẩn sau:

- **Document States (`DocStatus`)**: `DRAFT` | `IN_REVIEW` | `APPROVED` | `DEPRECATED`
- **Feature / FR States (`FeatureStatus`)**: `PLANNED` | `SPEC_READY` | `IN_SPIKE` | `IN_DEV` | `IN_QA` | `DONE` | `BLOCKED`
- **Milestone States (`MilestoneStatus`)**: `NOT_STARTED` | `IN_PROGRESS` | `GATE_REVIEW` | `COMPLETED`

---

## 3. Bảng Trạng thái Tài liệu (Document Approval Matrix)

| Doc ID | Tài liệu | Phiên bản | Trạng thái | Ghi chú |
| :--- | :--- | :--- | :--- | :--- |
| `STATE-01` | [PROJECT_STATE.md](PROJECT_STATE.md) | `v1.7` | `APPROVED` | Nguồn chân lý duy nhất về tiến độ; `M5` UI/UX v2 `GATE_REVIEW`, `FR-22..25` |
| `DOC-00` | [00-glossary-and-conventions.md](00-glossary-and-conventions.md) | `v1.5` | `DRAFT` | Từ điển (UI Glossary §4.1 mở rộng UX-2.B/UX-3) & Ma trận truy vết (`FR-01..25`, `TC-01..90`, `UC-01..14`) |
| `DOC-01` | [01-product-prd.md](01-product-prd.md) | `v1.2` | `DRAFT` | PRD 25 tính năng (`FR-01..25`); câu "100% riêng tư" viết lại trung thực (`UX-AV-07`) |
| `DOC-02` | [02-pedagogy-and-curriculum.md](02-pedagogy-and-curriculum.md) | `v1.2` | `DRAFT` | Sư phạm & Chuẩn thi (HSKK `.m4a` iOS-safe) |
| `DOC-03` | [03-ux-and-wireframes.md](03-ux-and-wireframes.md) | `v1.3` | `DRAFT` | IA 4 tab, Home v2, first-run ≤ 5 chạm, Back, Stage/Exam/Debrief v2; `WaitingAI` là trạng thái hiển thị (không đổi state machine) |
| `DOC-04` | [04-architecture-and-audio-engine.md](04-architecture-and-audio-engine.md) | `v1.2` | `DRAFT` | Shared Core + `AudioEngineAdapter` + Tauri split |
| `DOC-05` | [05-data-models-and-prompts.md](05-data-models-and-prompts.md) | `v1.5` | `DRAFT` | 8 IndexedDB stores + `vaultMeta` + D1 v1.2; 12 trường `AppSettings` UX v2, `isLocalPlaceholder`; UX-2.B/UX-3: `reconnectPausedSec`, `imageAltVi`, `dismissedAt`, `mastery`, `turnIndex`, prompt Pronunciation A0/`[Correction Policy]`, khóa `localStorage` mới |
| `DOC-06` | [06-tech-stack-and-deployment.md](06-tech-stack-and-deployment.md) | `v1.3` | `DRAFT` | Tech Stack, D1 `wrangler.toml`/`migrations/` & Deploy; plugin Capacitor `@capacitor/app`/`haptics`/`keep-awake`, ngân sách chunk |
| `DOC-07` | [07-roadmap-and-risk-register.md](07-roadmap-and-risk-register.md) | `v1.1` | `DRAFT` | Roadmap `M0..M3` & Risk Register |
| `SPEC-FUNC-01` | [functional-spec.md](specs/functional-spec.md) | `v1.5` | `DRAFT` | SRS: `BR-01..35` & `UC-01..14`; ghi chú UX-2.B/UX-3 (`BR-05/07/08/17/18/19/31/35`, `UC-12` Back, `UC-13` first-run, `UC-14` nói thử không key); không đổi nội dung các `BR` |
| `SPEC-SCORE-01` | [scoring-and-rubric-spec.md](specs/scoring-and-rubric-spec.md) | `v1.5` | `DRAFT` | Công thức chấm điểm, EMA noise floor & `.m4a`; §2.4 mức tin cậy; §2.5 NBA, §2.6 "Cách tính"; §2.7 xu hướng band chỉ từ phiên audio, §2.8 `turnIndex` (không đổi công thức) |
| `SPEC-UX-01` | [ui-ux-spec.md](specs/ui-ux-spec.md) | `v1.5` | `DRAFT` | Token v2, 18 components + primitive/`PhaseBar`/`ErrorSurface`, overlay/a11y; §4.3–4.8 Stage/Transcript/Debrief/Cài đặt; §4.9–4.16 Exam Focus, Drill, IA 4 tab/Back, Home v2, Onboarding, Ôn tập, Tiến độ, Nền tảng |
| `SPEC-API-01` | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) | `v1.5` | `DRAFT` | WS `BidiGenerateContent`, REST `v1beta` & `POST /api/sync`; `AbortSignal` Evaluator, `turnIndex?`, `getOutputLevel?`, `openAppSettings?`, `eraseAllData?` (không đổi giao thức) |
| `SPEC-QA-01` | [qa-and-test-spec.md](specs/qa-and-test-spec.md) | `v1.5` | `DRAFT` | Test matrix `TC-01..90` (nhóm H–K: `TC-59..90` UX v2) & `Gate M0-Auto/Live..M4`, `Gate UX-1`, `Gate UX-2`, `Gate UX-3` (`GATE_REVIEW`); bảng ánh xạ ID tạm của delta |
| `SPEC-OPS-01` | [sdlc-and-cicd-spec.md](specs/sdlc-and-cicd-spec.md) | `v1.4` | `DRAFT` | PLM 7 giai đoạn & 5 CI/CD workflows (`injectRegister: false`, `runtimeCaching`); + `check:locales`, ngân sách chunk, project mobile, Lighthouse 3 route |
| `SPEC-ERR-01` | [error-codes-and-logging-spec.md](specs/error-codes-and-logging-spec.md) | `v1.5` | `DRAFT` | 51 mã lỗi `LL-*`, `ErrorSurface` & bảng mã → bề mặt/CTA (§3.9; bổ sung Home/Capacitor/Explore, không đổi mã), Logging redaction |
| `SPEC-FLOW-01` | [end-to-end-playbook.md](specs/end-to-end-playbook.md) | `v1.0` | `DRAFT` | Quy trình toàn trình 8 giai đoạn |
| `ADR-001` | [ADR-001-cross-platform-stack.md](adr/ADR-001-cross-platform-stack.md) | `v1.0` | `DRAFT` | Stack đa nền tảng |
| `ADR-002` | [ADR-002-audio-engine-and-turn-wav.md](adr/ADR-002-audio-engine-and-turn-wav.md) | `v1.1` | `DRAFT` | `TurnWavRecorder` + `AudioEngineAdapter` |
| `ADR-003` | [ADR-003-hybrid-multimodal-evaluation.md](adr/ADR-003-hybrid-multimodal-evaluation.md) | `v1.1` | `DRAFT` | Hybrid Multimodal Evaluator (`<= 5.5MB`) |
| `ADR-004` | [ADR-004-lightweight-cjk-phonetics.md](adr/ADR-004-lightweight-cjk-phonetics.md) | `v1.0` | `DRAFT` | Chiến lược CJK siêu nhẹ |
| `ADR-005` | [ADR-005-optional-cloud-sync-d1.md](adr/ADR-005-optional-cloud-sync-d1.md) | `v1.4` | `DRAFT` | Optional Cloud Sync (Cloudflare D1, `PBKDF2` `600_000`); §4 đính chính + §4.1 hiện trạng `OD-07` (copy trung thực xong, mật mã chờ `D-1`, không đổi quyết định) |
| `SPEC-MASTER` | [2026-12-04-lingo-live-design.md](superpowers/specs/2026-12-04-lingo-live-design.md) | `v2.1` | `APPROVED` | Master Superpowers Spec Index theo 4 Phase |
| `SPEC-P0-M0` | [2026-12-04-phase-0-m0-technical-spike-design.md](superpowers/specs/2026-12-04-phase-0-m0-technical-spike-design.md) | `v1.1` | `APPROVED` | Phase 0 Foundational Scaffold + Core Spike |
| `SPEC-P1-M1` | [2026-12-04-phase-1-m1-core-web-pwa-design.md](superpowers/specs/2026-12-04-phase-1-m1-core-web-pwa-design.md) | `v1.2` | `APPROVED` | Phase 1 Core Web/PWA (`EN+ZH`, TOEIC, D1 Sync, Extension Points) |
| `SPEC-P2-M2` | [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](superpowers/specs/2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) | `v1.1` | `APPROVED` | Phase 2 đủ 4 ngôn ngữ, A0, IELTS/HSKK/TOPIK/BJT |
| `SPEC-P3-M3` | [2026-12-04-phase-3-m3-native-mobile-advanced-design.md](superpowers/specs/2026-12-04-phase-3-m3-native-mobile-advanced-design.md) | `v1.2` | `APPROVED` | Phase 3 `M3-A`/`M3-B` split, Gemini 4 Primary Policy, Adapter Parity `M2`, Bundle `< 180 KiB` & 3-Tier Exit Gate; Plan: [2026-12-06-phase-3-m3-advanced-modes-native.md](superpowers/plans/2026-12-06-phase-3-m3-advanced-modes-native.md) |
| `SPEC-P4-M4` | [2026-12-07-phase-4-m4-speaking-studio-design.md](superpowers/specs/2026-12-07-phase-4-m4-speaking-studio-design.md) | `v1.2` | `APPROVED` | Phase 4 Speaking Studio (`M4-A` Kho tình huống — `2.900` hiện tại, `2,400` lúc thiết kế — + 14 đề thi + Speaking-First Home; `M4-B` `reflex`/`pronunciation`/`retell` + `Retry Drill` + Partner Controls); đính chính UX v2: Home không còn form 4 trục, kho ở tab *Khám phá*; Plan: [2026-12-07-phase-4-m4-speaking-studio.md](superpowers/plans/2026-12-07-phase-4-m4-speaking-studio.md) |
| `AUDIT-01` | [2026-12-04-full-docs-audit.md](superpowers/specs/2026-12-04-full-docs-audit.md) | `v1.0` | `APPROVED` | Đã vá 11 CRITICAL, 17 HIGH & Governance Pass |
| `SPEC-UX-V2` | [2026-12-09-ui-ux-overhaul-design.md](superpowers/specs/2026-12-09-ui-ux-overhaul-design.md) | `v0.4` | `DRAFT` | Spec nâng cấp UI/UX toàn diện (4 giai đoạn `UX-0..UX-3`); đầu vào: 7 báo cáo audit trong [ui-ux-audit/](superpowers/specs/ui-ux-audit/) (`AUDIT-UX-01..07`); `OD-04..06`, `OD-08` đã chốt, `OD-07` *RESOLVED một phần*. **Tiến độ:** `UX-0` (PR `#1`), `UX-1` (PR `#2`), `UX-2` lượt A (PR `#3`) đã merge; **`UX-2` lượt B (`WP-2.5..2.8`) và `UX-3` (`WP-3.1..3.4`) đã triển khai trên nhánh tích hợp và qua cổng tự động**; `WP-3.5` (quét cuối) chưa làm; milestone `M5` = `GATE_REVIEW` (mục 4), `FR-22..25` = `IN_QA`. Chờ chủ sản phẩm duyệt §9 để chuyển `APPROVED` |
| `PLAN-UX-V2` | [2026-12-09-ui-ux-v2-implementation.md](superpowers/plans/2026-12-09-ui-ux-v2-implementation.md) | `v1.2` | `DRAFT` | Kế hoạch triển khai UI/UX v2: 3 đợt `UX-1..UX-3`, gói `WP-1.0..3.5`, ngân sách bundle, cổng kiểm tra & bảng tài liệu. Delta `WP-1.0..3.4` (trong [ux-v2-deltas/](superpowers/plans/ux-v2-deltas/)) **đã gộp hết** vào tài liệu chính; tồn đọng phân loại A/B/C tại [OPEN-ITEMS.md](superpowers/plans/ux-v2-deltas/OPEN-ITEMS.md) (đầu vào `WP-3.5`) |

---

## 4. Theo dõi Tiến độ Cột mốc & Tính năng (`FR-01` → `FR-25`)

### Tiến độ Cột mốc (`Milestones`)
| Milestone | Mô tả | Trạng thái | Điều kiện hoàn thành |
| :--- | :--- | :--- | :--- |
| `M0` | Foundational Scaffold & Production Core Spike | `COMPLETED` | Pass `Gate M0-Auto` (72 tests, 93.1% core) & `Gate M0-Live` API (`gemini-4-live` 1,063ms, `gemini-3.8-live` 890ms, `gemini-3.6-flash` 3,221ms, `gemini-3.5-flash` 3,349ms, `gemini-3.5-flash-lite` 1,230ms; Safari iOS device check chuyển sang Preview `M1`) |
| `M1` | Phase 1 Web/PWA Vertical Slice (`EN+ZH`, TOEIC, D1 Sync) | `COMPLETED` | Live HTTPS URL `https://lingo-live-ea1.pages.dev`; Automated `Gate M1` Unit/Contract + Chromium/WebKit E2E + Bundle `< 180KB` + `validate:packs` + Lighthouse `>= 0.90` + Live Deploy PASS; Closeout Audit Batches A/B/C hoàn tất (`v0.2.0-m1`) |
| `M2` | Phase 1B Full 4-Lang, Beginner A0 & Exams | `COMPLETED` | Pass toàn bộ `TC-01..42`, `validate:packs` (12 Scenario Packs + 7 Exam Packs + `.m4a <= 40KB` + `.webp <= 50KB`), Unit/Contract + Chromium E2E (`15/15` specs), Bundle `< 180 KiB` (`v0.3.0-m2`) |
| `M3` | Native Mobile (Capacitor), Tauri & Advanced Modes | `GATE_REVIEW` | `SPEC-P3-M3` `v1.2` `APPROVED`; `Gate M3-Auto` PASS (Track `M3-A` live + Mocked Capacitor/Tauri parity + `sync-version.mjs` + Bundle `< 180 KiB` across `web`/`capacitor`/`tauri`), `Gate M3-CI` PASS (`release-mobile.yml` `#47744211273`, `release-desktop.yml` `#47746609721` Ubuntu/macOS/Windows, `test-native-emulators.yml` `#47749894576` Android Emulator API 30/34 & iOS Simulator), chờ `Gate M3-Device` (thiết bị vật lý BT HFP & cuộc gọi thật) |
| `M4` | Speaking Studio (Kho tình huống & Deep Speaking Modes) | `COMPLETED` | `SPEC-P4-M4` `v1.2` `APPROVED`; `Gate M4-A` + `Gate M4-B` PASS (lúc đóng: 2,400 curated situations `A0..C1`; **hiện `2.900` tình huống `A0..C2`** theo `validate:packs`, commit `becee61`; 14 exam packs, 60 unique StudyPath lessons, AI Forge `+10` & AI Exam Gen, Speaking-First Home, `reflex`/`pronunciation`/`retell`, `Retry Drill` `BR-19`, Partner Controls, `SpeakingProgressChart`, 59/59 Vitest `538` tests, 20/20 Chromium E2E, Bundle `< 180 KiB` across `web`/`capacitor`/`tauri`) |
| `M5` | UI/UX v2 (`SPEC-UX-V2`/`PLAN-UX-V2`: Design System & A11y, Stage & chế độ v2, IA 4 tab/Home/Onboarding, Ôn tập & tiến độ) | `GATE_REVIEW` | `UX-0..UX-3` đã triển khai; **đã qua cổng tự động** (Vitest, `tsc`, lint, `check:locales`, `check:bundle` `web`/`capacitor`/`tauri` — web: entry `142.064 B`, tổng `142.547 B`, `StageScreen` `28.306 B`; Playwright `chromium` + `mobile-chromium` `153` pass/`0` fail; `WP-3.5`, `WP-3.6` và `WP-3.7` (mọi mục tồn đọng làm được bằng code) đã xong, Playwright `114` pass/`0` fail, Vitest `1.585`: lint i18n `error`, `check:locales --strict` 0 thừa, axe 0 `serious/critical` trên 11 cảnh × 2 theme, baseline visual opt-in `UX_VISUAL=1`). **Còn chờ (không PASS cuối):** `webkit`/`mobile-webkit` chưa chạy; thiết bị thật iOS/Android/Bluetooth/Tauri/trình đọc màn hình (`SPEC-QA-01` §3, danh sách B ở `OPEN-ITEMS.md`); mục tồn đọng còn lại của `WP-3.5` (xem `WP-3.5.md`); quyết định `D-1..D-6`. `Gate UX-1/2/3` ở `GATE_REVIEW`. **Không đóng** `Gate M3-Device` |

### Theo dõi Yêu cầu Chức năng (`Feature Delivery Tracker`, `FR-01` → `FR-25`)
| FR ID | Tính năng | Milestone | Trạng thái | Test Gate |
| :--- | :--- | :--- | :--- | :--- |
| `FR-01` | Multi-Key Vault & Model Discovery | `M1` | `DONE` | `TC-01..04` *(Automated E2E + Live Deploy verified)* |
| `FR-02` | Session Lifecycle, TPM Guard & PWA Safe Update | `M1` | `DONE` | `TC-05..08, TC-36` *(Automated E2E + Live Deploy verified)* |
| `FR-03` | Dual Mic Modes (`Hands-Free`/`PTT`) & Barge-in | `M1` | `DONE` | `TC-09..12` *(Automated E2E + Live Deploy verified)* |
| `FR-04` | Turn-Segmented Self-Playback (`TurnWavRecorder`) | `M1` | `DONE` | `TC-13, TC-14` *(Automated E2E + Live Deploy verified)* |
| `FR-05` | Roleplay & Coach Modes | `M1` | `DONE` | `TC-15, TC-16, TC-38` *(Automated E2E + Live Deploy verified)* |
| `FR-06` | Hybrid Multimodal Debrief & `429` Fallback | `M1` | `DONE` | `TC-17..20` *(Automated E2E + Live Deploy verified)* |
| `FR-07` | Mistake Bank & Spaced Mistake Injection | `M1` | `DONE` | `TC-21, TC-22` *(Automated E2E + Live Deploy verified)* |
| `FR-08` | Multi-Language Profiles & CJK Phonetics | `M1` (`EN+ZH`) / `M2` (`JA+KO`) | `DONE` | `TC-23..25` *(`M1` `EN+ZH` & `pinyin-pro` DONE; `M2` `JA` `<ruby>`, `KO` Hangul RR & Custom `LanguageProfile` JSON DONE)* |
| `FR-09` | Exam Sim (`TOEIC 5 phần` & `IELTS P1–P3`) | `M1` (`TOEIC`) / `M2` (Full) | `DONE` | `TC-26..28` *(`M1` TOEIC Q1–Q11 DONE; `M2` IELTS P1–P3 `flexible_ptt` & Part 2 `60s` prep/cueCard DONE)* |
| `FR-10` | Exam Sim (`HSKK` / `TOPIK` / `BJT`) | `M2` | `DONE` | `TC-29` *(`HSKK` `.m4a <= 40KB`, `TOPIK` Q1–Q6 & Cấp 1–6 / `-15%` banmal, `BJT` J5–J1+ DONE)* |
| `FR-11` | Beginner `A0→A1` Suite | `M2` | `DONE` | `TC-30, TC-37` *(4-rung Quick Placement + `0`-REST skip/`< 2s` A0 + `GuidedTemplatesBar` DONE)* |
| `FR-12` | Scaffolding, Hint & Instant Phrasebook | `M1` | `DONE` | `TC-31` *(Automated E2E + Live Deploy verified)* |
| `FR-13` | Bring Your Own Content (`BYO`) | `M2` | `DONE` | `TC-32, TC-39` *(`4,000`-char `LL-CNT-704` guard, `<untrusted_user_content>`, `429` local fallback DONE)* |
| `FR-14` | Local Storage, `VersionError` Guard & Safe Backup | `M1` | `DONE` | `TC-33, TC-34, TC-40` *(Automated E2E + Live Deploy verified)* |
| `FR-15` | Shadowing Drill (A/B Replay) | `M2` | `DONE` | `TC-35` *(`ShadowingModel -> ShadowingUser (PTT) -> ShadowingCompare` A/B + `0.85x` DONE)* |
| `FR-16` | Advanced Drills (`Diary`, `4-3-2`, `Debate`, `Path`, `Anki`) | `M3` | `DONE` | `TC-47, TC-49` *(Track `M3-A`: Unit + Chromium E2E + `validate:packs` 60 lessons + OWASP Anki CSV verified)* |
| `FR-17` | Live Interpret (`Gemini 4 Live Translate`) | `M3` | `DONE` | `TC-48` *(Track `M3-A`: Unit + Chromium E2E `VI ↔ Target` swap, `18.2K` rollover, summary-only Debrief verified)* |
| `FR-18` | Native Mobile (`Capacitor`) & Desktop (`Tauri`) | `M3` | `IN_QA` | `TC-43..46` *(Track `M3-B`: Capacitor 7 + Tauri v2, `Gate M3-CI` PASS trên Android Emulator API 30/34 & iOS Simulator `#47749894576`, `release-desktop.yml` Linux/macOS/Windows `#47746609721`, `release-mobile.yml` `#47744211273`; chờ `Gate M3-Device` BT HFP & cuộc gọi trên máy thật)* |
| `FR-19` | Optional Cloud Sync (`Cloudflare Pages Functions + D1`) | `M1` / `M3` | `M1 DONE / M3 IN_QA` | `TC-41, TC-42, TC-44` *(`M1` Web/D1 Sync DONE; `M3` SQLite `sync_meta` & Keystore/Keyring D1 Sync Parity mocked PASS, chờ test thiết bị thật)* |
| `FR-20` | Kho 2.900 Tình huống `A0..C2` (`#1..#100` + AI Forge), 14 Đề & Speaking-First Home *(Home nay là Home v2, kho ở tab Khám phá — `FR-24`)* | `M4` | `DONE` | `TC-51..54` *(2.900 catalog situations — số lúc đóng M4 là 2,400 — + 14 exams + 60 StudyPath lessons validated; Unit + Chromium E2E + `web`/`capacitor`/`tauri` Bundle `< 180 KiB` PASS)* |
| `FR-21` | Chế độ Speaking Sâu (`reflex`, `pronunciation`, `retell`), `Retry Drill` & Partner Controls | `M4` | `DONE` | `TC-55..58` *(Whole-Branch `pro` Review APPROVED; Unit + Chromium E2E PASS)* |
| `FR-22` | Design System & A11y (token v2, primitive, overlay, `ErrorSurface`, WCAG 2.2 AA, locale theo namespace) | `M5` | `IN_QA` | `TC-59..65`, `TC-90` *(UX-1 đã merge + cổng tự động PASS; chờ `mobile-webkit`, High Contrast/Dynamic Type/trình đọc màn hình trên máy thật; ESLint i18n còn `warn`)* |
| `FR-23` | Stage & chế độ v2 (Turn Pill/mic, transcript `role="log"`, Exam Focus `strict`/`practice`, thanh pha Drill, wake lock/haptics/sóng AI) | `M5` | `IN_QA` | `TC-66..70`, `TC-75..78`, `TC-88`, `TC-89` *(Vitest + Chromium/`mobile-chromium` PASS; chưa kiểm bíp không lọt WAV, Back/Bluetooth/wake lock trên máy thật)* |
| `FR-24` | IA 4 tab, Home v2, Onboarding & Cài đặt (Back an toàn, first-run `<= 5` chạm, nói thử không key `OD-04`, Cài đặt 8 nhóm) | `M5` | `IN_QA` | `TC-73`, `TC-74`, `TC-79..84` *(cổng tự động PASS; chờ iOS `AudioContext`/clipboard/Android Back; câu chữ dữ liệu free tier chờ `D-4`; `OD-07` mật mã chờ `D-1`)* |
| `FR-25` | Ôn tập, Debrief & Tiến độ (NBA, Sổ lỗi theo lịch, A/B đúng lượt, xu hướng band chỉ từ phiên audio) | `M5` | `IN_QA` | `TC-71`, `TC-72`, `TC-85..87` *(cổng tự động PASS; chưa đo độ chính xác `turnIndex` của Gemini; chờ máy thật cho A/B/TTS đa nền tảng)* |

---

## 5. Quyết định Mở & Điểm Chờ Chốt (Open Decisions & Blockers)

| ID | Nội dung cần chốt | Ảnh hưởng | Trạng thái |
| :--- | :--- | :--- | :--- |
| `OD-01` | Chốt 2 ngôn ngữ lõi cho `M1` (`EN + ZH`) và kỳ thi ưu tiên đầu tiên (`TOEIC Speaking Q1–Q11`). | Phạm vi JSON Packs & UI cho `M1` | `RESOLVED (2026-12-04): EN + ZH, TOEIC Speaking Q1–Q11` |
| `OD-02` | Xác nhận chạy `M0 Foundational Scaffold + Core Spike` trước, giữ lại module lõi cho `M1`. | Lịch trình triển khai đầu tiên | `RESOLVED (2026-12-04): Chạy M0 Foundational Core trước rồi nối thẳng M1` |
| `OD-03` | Tài khoản Apple Developer trả phí (cho TestFlight/App Store ở `M3`). | Kênh phân phối iOS (TestFlight vs Xcode cục bộ) | `DEFERRED (M3)` |
| `OD-04` | Có làm "nói thử không cần key" (Warm-up + tự thu + nghe lại, chạy local) không? | Phạm vi `UX-3` của `SPEC-UX-V2` (`WP-3.1`) | `RESOLVED (2026-12-09): CÓ làm nói thử không key (chạy local)` — theo `PLAN-UX-V2` §0.1. *Đã triển khai ở `WP-3.1` (`UC-14`, `TC-84`).* |
| `OD-05` | Chuyển IA từ 3 mục sang 4 tab (Nói · Khám phá · Ôn tập · Cài đặt)? | `App.tsx`, deep link, E2E điều hướng (`WP-2.7`) | `RESOLVED (2026-12-09): CÓ đổi IA sang 4 tab` — theo `PLAN-UX-V2` §0.1. *Đã triển khai ở `WP-2.7` (`UC-12`, `TC-79/80`).* |
| `OD-06` | Mode Pronunciation với A0: mẹo tiếng Việt trong audio hay chỉ hiện chữ? (xung đột `BR-08`) | `PromptBuilder`, `SPEC-FUNC-01` (`WP-2.6`) | `RESOLVED (2026-12-09): mẹo tiếng Việt chỉ hiển thị chữ trên UI, không vào audio` (khớp `BR-08`) — theo `PLAN-UX-V2` §0.1. *Đã triển khai ở `WP-2.6` (`TC-78`).* |
| `OD-07` | Mở track bảo mật cho Sync key: `vault-key` do server cấp tất định theo user, lệch mô tả E2EE `BR-35`/`ADR-005`. | `ADR-005`, copy KeyVault/CloudSync | `RESOLVED một phần (2026-12-09): copy trung thực xong; mật mã chờ D-1` — copy UI trung thực đã triển khai (`WP-2.4` 4 trạng thái `KeySyncNotice`; `WP-3.1` khối *Dữ liệu của bạn đi đâu?*) và `ADR-005` §4/§4.1 + `BR-35` đã ghi đính chính; **mật mã không đổi** (server vẫn cấp `vaultKey` tất định theo user, không phải E2EE). Việc còn mở: chọn phương án passphrase E2EE hay ngừng đồng bộ key (`PLAN-UX-V2` §7 `D-1`), công tắc opt-in `D-2`, review bảo mật |
| `OD-08` | Đưa giai đoạn `UX-0` (hotfix ngõ cụt/điểm giả) vào bản vá `0.3.x` hay gộp milestone mới? Lưu ý: `FR-14` đang ghi `DONE` nhưng UI Backup/Restore đã bị gỡ ở commit `62d5fc9`. | Lịch phát hành, trạng thái `FR-14` | `RESOLVED (2026-12-09): UX-0 đã merge (PR nkthienai-lucky/lingo-live#1)` — bản vá riêng. *Ghi chú lịch sử khi triển khai:* `UX-0` (`HF-01..08`) đã triển khai trên nhánh `fix/ux-0-hotfix` (Vitest 669 test, tsc, lint, bundle `147.682 B` và Chromium E2E `20/20` PASS; chưa chạy WebKit và chưa kiểm tra trên thiết bị thật); UI Sao lưu/Khôi phục của `FR-14` đã được khôi phục, `TC-34/40` nay kiểm tra nội dung file tải về (không chứa khóa API thô, `?key=` hay transcript) |
| `D-1`..`D-6` | Quyết định riêng của chủ sản phẩm chờ chốt (`PLAN-UX-V2` §7): `D-1` mô hình mật mã Sync key (= phần còn mở của `OD-07`); `D-2` công tắc opt-in đồng bộ key (`UX-NAV-11`); `D-3` clip *Nghe thử* giọng AI (`UX-STG-34`, cần quyền phân phối audio sinh bởi model); `D-4` câu chữ dữ liệu free tier Gemini (`UX-BM-08`, `UX-AV-07`) cần duyệt pháp lý; `D-5` phạm vi bản dịch tiếng Anh (`UX-XC-20`); `D-6` các giá trị mặc định đã giả định (`examStrictnessDefault = practice`, `confirmEndSession = true`, `correctionLevel = light`, gợi ý cài PWA sau `2` phiên, ngưỡng *Xem bản nhanh từ chữ* `20s`, mục tiêu tuần = ngày × `5`) | Câu chữ `KeyVaultModal`/onboarding, `ADR-005`, nút *Nghe thử*, `M5` phát hành | `OPEN (2026-12-09)` — chi tiết và phân loại ở `ux-v2-deltas/OPEN-ITEMS.md` §C |

---

## 6. Giao thức Bắt buộc Cập nhật `PROJECT_STATE.md` (State-Sync Protocol)

Mọi lập trình viên và AI agent làm việc trong repo **bắt buộc** cập nhật tệp này trong cùng commit/PR khi xảy ra một trong các sự kiện sau:
1. **Bắt đầu hoặc kết thúc một Milestone** (`NOT_STARTED → IN_PROGRESS → GATE_REVIEW → COMPLETED`).
2. **Chuyển trạng thái bất kỳ `FR-xx` nào** (`SPEC_READY → IN_SPIKE → IN_DEV → IN_QA → DONE` hoặc `BLOCKED`).
3. **Duyệt hoặc sửa phiên bản tài liệu** (`DRAFT → APPROVED` trong Bảng 3).
4. **Phát sinh hoặc đóng một `Open Decision` / `Blocker`** (cập nhật Bảng 5 kèm ngày và quyết định).
