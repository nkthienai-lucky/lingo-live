# Trạng thái Dự án — LingoLive (Single Source of Truth)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `STATE-01` |
| **Phiên bản** | `v1.7` |
| **Trạng thái** | `Approved — Đã chốt` *(`M0 = COMPLETED`, `M1 = COMPLETED`, `M2 = COMPLETED`, `M3 = GATE_REVIEW`: `M3-A Web DONE`, `M3-B Native/Tauri/Release CI = IN_QA`, chờ `Gate M3-Device`; `M4 = COMPLETED`; `M5 = IN_PROGRESS` (UI/UX v2; `Gate UX-1.5` chạy 2026-12-11: PASS theo quyết định — LCP chấm theo throttling thật `+12 ms` thay vì mô phỏng `+150 ms`, cần đo lại trên CI/preview sau deploy))* |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [README.md](../README.md) · [00-glossary-and-conventions.md](00-glossary-and-conventions.md) · [07-roadmap-and-risk-register.md](07-roadmap-and-risk-register.md) · [end-to-end-playbook.md](specs/end-to-end-playbook.md) |

---

## 1. Snapshot Hiện tại (Current Project Snapshot)

| Trường | Giá trị thực tế |
| :--- | :--- |
| **Giai đoạn PLM hiện tại** | `Phase 3: Core Build & Native Packaging (M3 = GATE_REVIEW: M3-A DONE, M3-B Release CI & Mock Parity IN_QA)` |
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
| `STATE-01` | [PROJECT_STATE.md](PROJECT_STATE.md) | `v1.7` | `APPROVED` | Nguồn chân lý duy nhất về tiến độ |
| `DOC-00` | [00-glossary-and-conventions.md](00-glossary-and-conventions.md) | `v1.5` | `DRAFT` | Từ điển (kèm UI Glossary §4.1, +6 thuật ngữ UX-2.A, + XP/Chặng/Bước/Checkpoint/Mốc hành trình/Bóng/Mục tiêu UX-1.5) & Ma trận truy vết (`FR-01..19`, `FR-22`, `FR-26`, `TC-01..74`, `TC-91..97`) |
| `DOC-01` | [01-product-prd.md](01-product-prd.md) | `v1.1` | `DRAFT` | PRD 19 tính năng (`FR-01..19`) |
| `DOC-02` | [02-pedagogy-and-curriculum.md](02-pedagogy-and-curriculum.md) | `v1.2` | `DRAFT` | Sư phạm & Chuẩn thi (HSKK `.m4a` iOS-safe) |
| `DOC-03` | [03-ux-and-wireframes.md](03-ux-and-wireframes.md) | `v1.2` | `DRAFT` | State Machine + `SetupPending` timeout & guard |
| `DOC-04` | [04-architecture-and-audio-engine.md](04-architecture-and-audio-engine.md) | `v1.2` | `DRAFT` | Shared Core + `AudioEngineAdapter` + Tauri split |
| `DOC-05` | [05-data-models-and-prompts.md](05-data-models-and-prompts.md) | `v1.5` | `DRAFT` | 8 IndexedDB stores + `vaultMeta` + D1 v1.2; + 12 trường `AppSettings` UX v2 & `EvaluationResult.isLocalPlaceholder`; UX-2.A: không đổi schema, ghi chú trạng thái runtime & khóa `localStorage`; UX-1.5: trường tùy chọn `AppSettings.speakingJourneyByLanguage`, `SessionRecord.xpAwarded`, `theme` mặc định `'light'` (không migration) |
| `DOC-06` | [06-tech-stack-and-deployment.md](06-tech-stack-and-deployment.md) | `v1.2` | `DRAFT` | Tech Stack, D1 `wrangler.toml`/`migrations/` & Deploy |
| `DOC-07` | [07-roadmap-and-risk-register.md](07-roadmap-and-risk-register.md) | `v1.1` | `DRAFT` | Roadmap `M0..M3` & Risk Register |
| `SPEC-FUNC-01` | [functional-spec.md](specs/functional-spec.md) | `v1.5` | `DRAFT` | SRS: `BR-01..38` & `UC-01..11`; UX-1.5: `BR-36` (XP), `BR-37` (Checkpoint đổi chặng), `BR-38` (mốc hành trình); ghi chú `suspendMicGate` (`BR-07`), `BR-31` (`vite:preloadError`) & đính chính `BR-35`; UX-2.A: ghi chú `BR-07/08/17/19/22/31/33/35`, `UC-04/06/08` (xóa dữ liệu cục bộ) |
| `SPEC-SCORE-01` | [scoring-and-rubric-spec.md](specs/scoring-and-rubric-spec.md) | `v1.5` | `DRAFT` | Công thức chấm điểm, EMA noise floor & `.m4a`; §2.4 mức tin cậy & `isLocalPlaceholder`; §2.5 Next Best Action, §2.6 "Cách tính" (không đổi công thức); §2.7 XP nỗ lực & 7 chặng (UX-1.5) |
| `SPEC-UX-01` | [ui-ux-spec.md](specs/ui-ux-spec.md) | `v1.5` | `DRAFT` | UX-1.5: theme sáng mặc định, bảng màu "Sticker ấm" v3 (52 cặp tương phản), `--on-accent` mực + `--accent-strong`, font Nunito (`ADR-006`), class sticker opt-in, primitive `Highlight`/`XpBar`/`StageTrack`, Bóng, Stage tối giản; trước đó: Token v2 đối chiếu `tokens.css` (WCAG AA, viền control `>= 3:1`), 18 components + primitive/`PhaseBar`/`ErrorSurface`, overlay/a11y contract; UX-2.A: §4.3–4.8 Mic Dock/Turn Pill, Stage, Transcript `role="log"`, panel phụ, Debrief v2, Cài đặt 8 nhóm |
| `SPEC-API-01` | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) | `v1.5` | `DRAFT` | WS `BidiGenerateContent`, REST `v1beta` & `POST /api/sync` (+ trường tùy chọn UX-1 trong backup/sync; UX-1.5: `speakingJourneyByLanguage`, `xpAwarded` + luật gộp mốc, không đổi giao thức); UX-2.A: `AbortSignal` cho Evaluator, `LocalDbAdapter.eraseAllData?()` (không đổi giao thức) |
| `SPEC-QA-01` | [qa-and-test-spec.md](specs/qa-and-test-spec.md) | `v1.5` | `DRAFT` | Test matrix `TC-01..74`, `TC-91..97` (nhóm H `TC-59..65` UX-1, nhóm I `TC-66..74` UX-2.A, nhóm J `TC-91..97` UX-1.5) & `Gate M0-Auto/Live..M4`, `Gate UX-1`, `Gate UX-2.A`, `Gate UX-1.5` |
| `SPEC-OPS-01` | [sdlc-and-cicd-spec.md](specs/sdlc-and-cicd-spec.md) | `v1.5` | `DRAFT` | PLM 7 giai đoạn & 5 CI/CD workflows (`injectRegister: false`, `runtimeCaching`); + `check:locales`, ngân sách chunk, project mobile, Lighthouse 3 route; UX-1.5: ngân sách `woff2 <= 45 KiB`, `StageScreen <= 31 KiB`, Lighthouse trên preview trước merge |
| `SPEC-ERR-01` | [error-codes-and-logging-spec.md](specs/error-codes-and-logging-spec.md) | `v1.4` | `DRAFT` | 51 mã lỗi `LL-*` (`LL-SYNC-805`), `ErrorSurface` & bảng mã → bề mặt/CTA (§3.9; UX-2.A: Stage/Debrief, không đổi mã), Logging redaction |
| `SPEC-FLOW-01` | [end-to-end-playbook.md](specs/end-to-end-playbook.md) | `v1.0` | `DRAFT` | Quy trình toàn trình 8 giai đoạn |
| `ADR-001` | [ADR-001-cross-platform-stack.md](adr/ADR-001-cross-platform-stack.md) | `v1.0` | `DRAFT` | Stack đa nền tảng |
| `ADR-002` | [ADR-002-audio-engine-and-turn-wav.md](adr/ADR-002-audio-engine-and-turn-wav.md) | `v1.1` | `DRAFT` | `TurnWavRecorder` + `AudioEngineAdapter` |
| `ADR-003` | [ADR-003-hybrid-multimodal-evaluation.md](adr/ADR-003-hybrid-multimodal-evaluation.md) | `v1.1` | `DRAFT` | Hybrid Multimodal Evaluator (`<= 5.5MB`) |
| `ADR-004` | [ADR-004-lightweight-cjk-phonetics.md](adr/ADR-004-lightweight-cjk-phonetics.md) | `v1.0` | `DRAFT` | Chiến lược CJK siêu nhẹ |
| `ADR-005` | [ADR-005-optional-cloud-sync-d1.md](adr/ADR-005-optional-cloud-sync-d1.md) | `v1.3` | `DRAFT` | Optional Cloud Sync (Cloudflare D1, `PBKDF2` `600_000`); §4 ghi chú đính chính 2026-12-09: khóa `encryptedKeyVault` dẫn xuất ở server, chờ quyết định `OD-07`; UX-2.A: copy UI đã sửa cho đúng (4 trạng thái), mật mã không đổi |
| `ADR-006` | [ADR-006-display-font-exception.md](adr/ADR-006-display-font-exception.md) | `v1.0` | `DRAFT` | Ngoại lệ font tiêu đề Latin/Việt cho `ADR-004`: Nunito 800 tự host, `woff2 <= 45 KiB`, `swap` + fallback có metric, không preload, CJK giữ font hệ thống (`OD-10`) |
| `SPEC-MASTER` | [2026-12-04-lingo-live-design.md](superpowers/specs/2026-12-04-lingo-live-design.md) | `v2.1` | `APPROVED` | Master Superpowers Spec Index theo 4 Phase |
| `SPEC-P0-M0` | [2026-12-04-phase-0-m0-technical-spike-design.md](superpowers/specs/2026-12-04-phase-0-m0-technical-spike-design.md) | `v1.1` | `APPROVED` | Phase 0 Foundational Scaffold + Core Spike |
| `SPEC-P1-M1` | [2026-12-04-phase-1-m1-core-web-pwa-design.md](superpowers/specs/2026-12-04-phase-1-m1-core-web-pwa-design.md) | `v1.2` | `APPROVED` | Phase 1 Core Web/PWA (`EN+ZH`, TOEIC, D1 Sync, Extension Points) |
| `SPEC-P2-M2` | [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](superpowers/specs/2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) | `v1.1` | `APPROVED` | Phase 2 đủ 4 ngôn ngữ, A0, IELTS/HSKK/TOPIK/BJT |
| `SPEC-P3-M3` | [2026-12-04-phase-3-m3-native-mobile-advanced-design.md](superpowers/specs/2026-12-04-phase-3-m3-native-mobile-advanced-design.md) | `v1.2` | `APPROVED` | Phase 3 `M3-A`/`M3-B` split, Gemini 4 Primary Policy, Adapter Parity `M2`, Bundle `< 180 KiB` & 3-Tier Exit Gate; Plan: [2026-12-06-phase-3-m3-advanced-modes-native.md](superpowers/plans/2026-12-06-phase-3-m3-advanced-modes-native.md) |
| `SPEC-P4-M4` | [2026-12-07-phase-4-m4-speaking-studio-design.md](superpowers/specs/2026-12-07-phase-4-m4-speaking-studio-design.md) | `v1.1` | `APPROVED` | Phase 4 Speaking Studio (`M4-A` Kho 2,400+ tình huống `A0..C1` `1..100` + 14 đề thi + Home Speaking-First; `M4-B` `reflex`/`pronunciation`/`retell` + `Retry Drill` + Partner Controls); Plan: [2026-12-07-phase-4-m4-speaking-studio.md](superpowers/plans/2026-12-07-phase-4-m4-speaking-studio.md) |
| `AUDIT-01` | [2026-12-04-full-docs-audit.md](superpowers/specs/2026-12-04-full-docs-audit.md) | `v1.0` | `APPROVED` | Đã vá 11 CRITICAL, 17 HIGH & Governance Pass |
| `SPEC-UX-V2` | [2026-12-09-ui-ux-overhaul-design.md](superpowers/specs/2026-12-09-ui-ux-overhaul-design.md) | `v0.4` | `DRAFT` | Spec nâng cấp UI/UX toàn diện (4 giai đoạn `UX-0..UX-3`); đầu vào: 7 báo cáo audit tĩnh trong [ui-ux-audit/](superpowers/specs/ui-ux-audit/) (`AUDIT-UX-01..07`); `OD-04..06`, `OD-08` đã chốt 2026-12-09, `OD-07` còn mở. **Tiến độ:** `UX-0` đã merge (PR `nkthienai-lucky/lingo-live#1`); `UX-1` (`WP-1.0..1.4`) đã merge (PR `#2`); `UX-2` lượt A (`WP-2.1..2.4`) đã merge (PR `#3`, commit `4576066`; `Gate UX-2.A-Auto` PASS, `TC-66..74`; thiết bị thật và tồn đọng ở `PLAN-UX-V2` §0.5); đợt nền **`UX-1.5`** (`SPEC-UX-VIS-01`, `WP-1.5-0..c`) hoàn tất trên nhánh `feat/ux-1.5-visual-foundation`, `Gate UX-1.5` chạy 2026-12-11 — PASS theo quyết định (LCP chấm theo throttling thật, xem `SPEC-QA-01` §4); `UX-2` lượt B và `UX-3` chưa bắt đầu. `v0.4`: P7/§7 mở ngoại lệ font Nunito (`ADR-006`). Milestone `M5` (UI/UX v2) mở `IN_PROGRESS` 2026-12-11; `FR-22`, `FR-26` ghi ở §4 (`FR-23..25` giữ chỗ cho đề xuất cũ); trạng thái `FR-01..21` và `M0..M4` không đổi |
| `PLAN-UX-V2` | [2026-12-09-ui-ux-v2-implementation.md](superpowers/plans/2026-12-09-ui-ux-v2-implementation.md) | `v1.2` | `DRAFT` | Kế hoạch triển khai UI/UX v2: đợt `UX-1`, `UX-1.5`, `UX-2`, `UX-3` (26 gói `WP-1.0..3.6`, gồm `WP-2.9` card chặng, `WP-3.3a/b`, `WP-3.6` Checkpoint sau cờ `JOURNEY_CHECKPOINT_ENABLED`), ngân sách bundle theo gói, cổng kiểm tra & bảng tài liệu phải cập nhật. Delta tài liệu của `UX-1`, `UX-2` lượt A và `UX-1.5` đã gộp vào spec (file delta nằm trong [ux-v2-deltas/](superpowers/plans/ux-v2-deltas/)); §0.5 ghi tồn đọng chuyển đợt sau |
| `SPEC-UX-VIS-01` | [2026-12-11-visual-v3-sticker-xp-design.md](superpowers/specs/2026-12-11-visual-v3-sticker-xp-design.md) | `v0.4` | `DRAFT` | Nền thị giác "Sticker ấm" (token v3 sáng mặc định, Nunito, class sticker opt-in, linh vật Bóng) + Hành trình nói (XP nỗ lực, 7 chặng, Checkpoint, mốc hành trình theo ngôn ngữ); quyết định `D1..D9` → `OD-09..13`; benchmark [RES-UX-SC-01](research/studychill/README.md). **Tiến độ:** `UX-1.5` (`WP-1.5-0`, `a1`, `a2`, `a3`, `b`, `c`) xong; `Gate UX-1.5` 2026-12-11 PASS theo quyết định (LCP, xem `SPEC-QA-01` §4); UI hành trình thuộc `WP-2.9`/`UX-3` |
| `PLAN-UX-VIS-01` | [2026-12-11-ux-1.5-visual-foundation.md](superpowers/plans/2026-12-11-ux-1.5-visual-foundation.md) | — | `DRAFT` | Kế hoạch thực thi `UX-1.5` (Task 0–12, TDD, delta mỗi gói); mục tiêu entry đợt nâng `155.000` → `156.000 B` (phán quyết) |

---

## 4. Theo dõi Tiến độ Cột mốc & Tính năng (`FR-01` → `FR-22`, `FR-26`)

### Tiến độ Cột mốc (`Milestones`)
| Milestone | Mô tả | Trạng thái | Điều kiện hoàn thành |
| :--- | :--- | :--- | :--- |
| `M0` | Foundational Scaffold & Production Core Spike | `COMPLETED` | Pass `Gate M0-Auto` (72 tests, 93.1% core) & `Gate M0-Live` API (`gemini-4-live` 1,063ms, `gemini-3.8-live` 890ms, `gemini-3.6-flash` 3,221ms, `gemini-3.5-flash` 3,349ms, `gemini-3.5-flash-lite` 1,230ms; Safari iOS device check chuyển sang Preview `M1`) |
| `M1` | Phase 1 Web/PWA Vertical Slice (`EN+ZH`, TOEIC, D1 Sync) | `COMPLETED` | Live HTTPS URL `https://lingo-live-ea1.pages.dev`; Automated `Gate M1` Unit/Contract + Chromium/WebKit E2E + Bundle `< 180KB` + `validate:packs` + Lighthouse `>= 0.90` + Live Deploy PASS; Closeout Audit Batches A/B/C hoàn tất (`v0.2.0-m1`) |
| `M2` | Phase 1B Full 4-Lang, Beginner A0 & Exams | `COMPLETED` | Pass toàn bộ `TC-01..42`, `validate:packs` (12 Scenario Packs + 7 Exam Packs + `.m4a <= 40KB` + `.webp <= 50KB`), Unit/Contract + Chromium E2E (`15/15` specs), Bundle `< 180 KiB` (`v0.3.0-m2`) |
| `M3` | Native Mobile (Capacitor), Tauri & Advanced Modes | `GATE_REVIEW` | `SPEC-P3-M3` `v1.2` `APPROVED`; `Gate M3-Auto` PASS (Track `M3-A` live + Mocked Capacitor/Tauri parity + `sync-version.mjs` + Bundle `< 180 KiB` across `web`/`capacitor`/`tauri`), `Gate M3-CI` PASS (`release-mobile.yml` `#47744211273`, `release-desktop.yml` `#47746609721` Ubuntu/macOS/Windows, `test-native-emulators.yml` `#47749894576` Android Emulator API 30/34 & iOS Simulator), chờ `Gate M3-Device` (thiết bị vật lý BT HFP & cuộc gọi thật) |
| `M4` | Speaking Studio (2,400+ Situations & Deep Speaking Modes) | `COMPLETED` | `SPEC-P4-M4` `v1.1` `APPROVED`; `Gate M4-A` + `Gate M4-B` PASS (2,400 curated situations `A0..C1`, 14 exam packs, 60 unique StudyPath lessons, AI Forge `+10` & AI Exam Gen, Speaking-First Home, `reflex`/`pronunciation`/`retell`, `Retry Drill` `BR-19`, Partner Controls, `SpeakingProgressChart`, 59/59 Vitest `538` tests, 20/20 Chromium E2E, Bundle `< 180 KiB` across `web`/`capacitor`/`tauri`) |
| `M5` | UI/UX v2 (`SPEC-UX-V2` + `SPEC-UX-VIS-01`; đợt `UX-1`, `UX-2.A`, `UX-1.5`, `UX-2.B`, `UX-3`) | `IN_PROGRESS` | Mở 2026-12-11 (`OD-12`). Đã xong: `UX-0` (PR `#1`), `UX-1` (PR `#2`), `UX-2.A` (PR `#3`, `Gate UX-2.A-Auto` PASS), `UX-1.5` (code xong trên nhánh `feat/ux-1.5-visual-foundation`; `Gate UX-1.5` 2026-12-11 **PASS theo quyết định**: LCP chấm theo median throttling thật `devtools` (`/` `+12 ms`) thay vì mô phỏng Lantern (`+146..151 ms`, do tính 2 file `woff2` là một vòng chặn render); `font-display: optional` đo tệ hơn nên đã hoàn tác; bằng chứng là median 3 lần trên máy đang tải, phải đo lại trên CI/preview sau deploy; chủ sản phẩm vẫn có thể chọn preload hoặc bỏ Nunito — xem `SPEC-QA-01` §4). Hoàn thành khi `Gate UX-2`, `Gate UX-3` (`PLAN-UX-V2` §4.3) và kiểm tra thiết bị thật (§0.5 #18a/#18b) PASS |

### Theo dõi Yêu cầu Chức năng (`Feature Delivery Tracker`)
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
| `FR-20` | Kho 2,400+ Tình huống `A0..C1` (`#1..#100` + AI Forge), 14 Đề & Speaking-First Home | `M4` | `DONE` | `TC-51..54` *(2,400 catalog situations + 14 exams + 60 StudyPath lessons validated; Unit + Chromium E2E + `web`/`capacitor`/`tauri` Bundle `< 180 KiB` PASS)* |
| `FR-21` | Chế độ Speaking Sâu (`reflex`, `pronunciation`, `retell`), `Retry Drill` & Partner Controls | `M4` | `DONE` | `TC-55..58` *(Whole-Branch `pro` Review APPROVED; Unit + Chromium E2E PASS)* |
| `FR-22` | Design System & A11y UI v2 (token v3 "Sticker ấm" sáng mặc định, font Nunito, class sticker, primitive v3, linh vật Bóng) | `M5` | `IN_DEV` | `TC-91..95` *(`UX-1.5` a1/a2/a3/b xong; `Gate UX-1.5` 2026-12-11 PASS theo quyết định (LCP chấm theo throttling thật `+12 ms`; đo lại trên CI/preview sau deploy; preload/bỏ Nunito vẫn mở lại được); hình khối sticker gắn vào màn ở lượt 2.B/`UX-3`)* |
| `FR-26` | Hành trình nói: XP nỗ lực, Chặng, Checkpoint | `M5` | `IN_DEV` | `TC-96`, `TC-97` *(engine XP/chặng + mốc hành trình + `xpAwarded` xong ở `UX-1.5` c; UI card chặng `WP-2.9`; Checkpoint `PLANNED` ở `WP-3.6`, ẩn sau `JOURNEY_CHECKPOINT_ENABLED = false`)* |

---

## 5. Quyết định Mở & Điểm Chờ Chốt (Open Decisions & Blockers)

| ID | Nội dung cần chốt | Ảnh hưởng | Trạng thái |
| :--- | :--- | :--- | :--- |
| `OD-01` | Chốt 2 ngôn ngữ lõi cho `M1` (`EN + ZH`) và kỳ thi ưu tiên đầu tiên (`TOEIC Speaking Q1–Q11`). | Phạm vi JSON Packs & UI cho `M1` | `RESOLVED (2026-12-04): EN + ZH, TOEIC Speaking Q1–Q11` |
| `OD-02` | Xác nhận chạy `M0 Foundational Scaffold + Core Spike` trước, giữ lại module lõi cho `M1`. | Lịch trình triển khai đầu tiên | `RESOLVED (2026-12-04): Chạy M0 Foundational Core trước rồi nối thẳng M1` |
| `OD-03` | Tài khoản Apple Developer trả phí (cho TestFlight/App Store ở `M3`). | Kênh phân phối iOS (TestFlight vs Xcode cục bộ) | `DEFERRED (M3)` |
| `OD-04` | Có làm "nói thử không cần key" (Warm-up + tự thu + nghe lại, chạy local) không? | Phạm vi `UX-3` của `SPEC-UX-V2` (`WP-3.1`) | `RESOLVED (2026-12-09): CÓ làm nói thử không key (chạy local)` — theo `PLAN-UX-V2` §0.1 |
| `OD-05` | Chuyển IA từ 3 mục sang 4 tab (Nói · Khám phá · Ôn tập · Cài đặt)? | `App.tsx`, deep link, E2E điều hướng (`WP-2.7`) | `RESOLVED (2026-12-09): CÓ đổi IA sang 4 tab` — theo `PLAN-UX-V2` §0.1 |
| `OD-06` | Mode Pronunciation với A0: mẹo tiếng Việt trong audio hay chỉ hiện chữ? (xung đột `BR-08`) | `PromptBuilder`, `SPEC-FUNC-01` (`WP-2.6`) | `RESOLVED (2026-12-09): mẹo tiếng Việt chỉ hiển thị chữ trên UI, không vào audio` (khớp `BR-08`) — theo `PLAN-UX-V2` §0.1 |
| `OD-07` | Mở track bảo mật cho Sync key: `vault-key` do server cấp tất định theo user, lệch mô tả E2EE `BR-35`/`ADR-005`. | `ADR-005`, copy KeyVault/CloudSync | `OPEN (2026-12-09)` — không thiết kế lại mật mã trong đợt này; chỉ làm copy trung thực + ghi chú `ADR-005` (đã thêm §4 đính chính, `BR-35` ghi chú tương ứng); phương án passphrase E2EE chờ chủ sản phẩm quyết định (`PLAN-UX-V2` §7 `D-1`), cần review bảo mật. *Cập nhật 2026-12-09:* copy UI trung thực đã triển khai ở `UX-2` lượt A (`WP-2.4`, 4 trạng thái `KeySyncNotice`); mật mã **chưa** đổi, trạng thái vẫn `OPEN` |
| `OD-08` | Đưa giai đoạn `UX-0` (hotfix ngõ cụt/điểm giả) vào bản vá `0.3.x` hay gộp milestone mới? Lưu ý: `FR-14` đang ghi `DONE` nhưng UI Backup/Restore đã bị gỡ ở commit `62d5fc9`. | Lịch phát hành, trạng thái `FR-14` | `RESOLVED (2026-12-09): UX-0 đã merge (PR nkthienai-lucky/lingo-live#1)` — bản vá riêng. *Ghi chú lịch sử khi triển khai:* `UX-0` (`HF-01..08`) đã triển khai trên nhánh `fix/ux-0-hotfix` (Vitest 669 test, tsc, lint, bundle `147.682 B` và Chromium E2E `20/20` PASS; chưa chạy WebKit và chưa kiểm tra trên thiết bị thật); UI Sao lưu/Khôi phục của `FR-14` đã được khôi phục, `TC-34/40` nay kiểm tra nội dung file tải về (không chứa khóa API thô, `?key=` hay transcript) |
| `OD-09` | Phong cách thị giác UI v2 và cách áp hình khối (`SPEC-UX-VIS-01` `D2`, `D8`). | `tokens.css`, mọi màn | `RESOLVED (2026-12-11): Phong cách A "Sticker ấm"` (nền kem, chữ/viền mực navy, bóng lệch cứng, nút chính cam, highlight vàng, pastel theo họ chế độ); đợt nền chỉ đổi màu + font toàn app, **hình khối sticker đến từng màn theo gói** |
| `OD-10` | Có mở ngoại lệ "không thêm font" (`SPEC-UX-V2` P7/§7, `SPEC-UX-01` §2) cho font tiêu đề không? (`D4`) | `ADR-004`, bundle, CSP | `RESOLVED (2026-12-11): CÓ — riêng Nunito 800 Latin + Việt tự host` (`ADR-006`, `woff2 <= 45 KiB`); **vẫn cấm webfont CJK** |
| `OD-11` | Mô hình tiến độ: chặng thuần XP, thuần CEFR hay lai? (`D5`, `D7`) | `SPEC-SCORE-01` §2.7, `BR-36..38` | `RESOLVED (2026-12-11): Lai` — XP theo công sức mở Checkpoint; chỉ Checkpoint chấm audio mới lên chặng; mỗi ngôn ngữ một hành trình; số liệu chống cày theo `SPEC-UX-VIS-01` `v0.2` §11. *Chờ xác nhận thêm:* trần ngày `20` cho XP xong buổi (phán quyết khi triển khai, xem `SPEC-SCORE-01` §2.7) |
| `OD-12` | Đưa nền thị giác/hành trình vào đâu trong lộ trình UI v2? (`D6`) | `PLAN-UX-V2` | `RESOLVED (2026-12-11): chèn đợt nền UX-1.5 trước UX-2 lượt B`; mở milestone `M5` |
| `OD-13` | Giao diện mặc định sáng hay theo hệ thống? (`D9`) | `tokens.css`, `theme-boot.js`, `appStore` | `RESOLVED (2026-12-11): mặc định sáng (kem) cho mọi người`; tối và *Theo hệ thống* vẫn chọn được; người dùng cũ đang lưu `'system'` được chuyển sang `'light'` một lần kèm toast |

---

## 6. Giao thức Bắt buộc Cập nhật `PROJECT_STATE.md` (State-Sync Protocol)

Mọi lập trình viên và AI agent làm việc trong repo **bắt buộc** cập nhật tệp này trong cùng commit/PR khi xảy ra một trong các sự kiện sau:
1. **Bắt đầu hoặc kết thúc một Milestone** (`NOT_STARTED → IN_PROGRESS → GATE_REVIEW → COMPLETED`).
2. **Chuyển trạng thái bất kỳ `FR-xx` nào** (`SPEC_READY → IN_SPIKE → IN_DEV → IN_QA → DONE` hoặc `BLOCKED`).
3. **Duyệt hoặc sửa phiên bản tài liệu** (`DRAFT → APPROVED` trong Bảng 3).
4. **Phát sinh hoặc đóng một `Open Decision` / `Blocker`** (cập nhật Bảng 5 kèm ngày và quyết định).
