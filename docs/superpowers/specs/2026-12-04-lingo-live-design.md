# LingoLive — Master Superpowers Spec Index (Split by Phase)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-MASTER` |
| **Phiên bản** | `v2.1` *(Đồng bộ `FR-19` D1 Sync, `M0` Foundational Core, và `TC-01..50`)* |
| **Trạng thái** | `Approved — Đã chốt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [PROJECT_STATE.md](../../PROJECT_STATE.md) · [README.md](../../../README.md) · [00-glossary-and-conventions.md](../../00-glossary-and-conventions.md) · [2026-12-04-full-docs-audit.md](2026-12-04-full-docs-audit.md) |

---

## 1. Tầm nhìn & Kiến trúc Cốt lõi (Tóm tắt điều hướng)

**LingoLive** là ứng dụng luyện **Speaking đa ngôn ngữ** (`EN`, `ZH`, `JA`, `KO` và mở rộng JSON), vận hành theo mô hình **Local-First BYOK**, kết hợp **Gemini Live API** (`BidiGenerateContent` speech-to-speech) và **Hybrid Multimodal Evaluator** (`generateContent` JSON), triển khai chung một mã nguồn ra **Web/PWA (`< 180KB` gzipped trên Cloudflare Pages)**, **Mobile App (`Capacitor Android/iOS`, APK `< 12MB`)** và tùy chọn **Desktop (`Tauri v2`)**.

Để tránh ôm đồm thành một bản kế hoạch khổng lồ, đặc tả tổng hợp ban đầu (`v1.1`) đã được **chia tách dứt điểm thành 4 Phase Specs độc lập**, mỗi spec đi thẳng vào một chu kỳ `writing-plans → implement → gate verify`:

---

## 2. Danh sách 4 Phase Specs (`superpowers/specs/`)

| Phase / Cột mốc | Tài liệu Spec | Trọng tâm & Đầu ra Kiểm chứng | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Phase 0 / `M0`** | [2026-12-04-phase-0-m0-technical-spike-design.md](2026-12-04-phase-0-m0-technical-spike-design.md) (`SPEC-P0-M0`) | **Foundational Scaffold + Production Core Spike (2–3 ngày)**: Dựng `Vite 6 + React 19 + TS + Vitest + _headers`, module lõi `AppError`/`TurnWavRecorder`/`WebAudioEngine`/`RestClient`/`LiveWsClient` kế thừa thẳng sang M1 + `SpikeApp` test key thật, `pcm-processor.js`, Safari iOS sync resume & Evaluator JSON. | `Gate M0-Auto` + `Gate M0-Live` |
| **Phase 1 / `M1`** | [2026-12-04-phase-1-m1-core-web-pwa-design.md](2026-12-04-phase-1-m1-core-web-pwa-design.md) (`SPEC-P1-M1`) | **Core Web/PWA Vertical Slice**: Key Vault (`WebCrypto`, Store #8 `vaultMeta`), Voice Engine + `TurnWavRecorder` + Slow Mode `0.85x`, **EN + ZH**, Roleplay/Coach, **TOEIC Speaking (Q1–Q11)**, Hybrid Evaluator + `429` fallback, Mistake Bank, `IndexedDB` (`VersionError` guard), **Optional Cloud Sync (`FR-19` / `ADR-005`: `functions/api/sync.ts` + D1)**, `ci.yml` + `deploy-web.yml` Cloudflare Pages. | `Gate M1` (`< 180KB`) |
| **Phase 2 / `M2`** | [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) (`SPEC-P2-M2`) | **Full 4 Languages, Beginner A0 & Exams**: Thêm **JA** (`<ruby>` không `kuromoji`, `CPM`) & **KO** (2KB Romanizer, `SPM`), Beginner `A0→A1` (`Quick Placement`, `templates[]`, `Bootcamp`, `Slow Mode`), **IELTS / HSKK 3 cấp (`.m4a`) / TOPIK / BJT**, `BYO Content` (prompt-injection guard + Zod), `Shadowing` A/B replay. | `Gate M2` (`TC-01..42`) |
| **Phase 3 / `M3`** | [2026-12-04-phase-3-m3-native-mobile-advanced-design.md](2026-12-04-phase-3-m3-native-mobile-advanced-design.md) (`SPEC-P3-M3`) | **Native Mobile, Desktop & Advanced Modes**: `Capacitor` Android/iOS (`LingoAudioPlugin` hardware AEC + Bluetooth HFP, Keychain/Keystore, SQLite + Filesystem WAV + Mobile D1 Sync `FR-19`, APK `< 12MB`), tùy chọn `Tauri v2`, `Diary`, `4-3-2`, `Debate`, `Live Interpret` (`20K TPM`), `Study Path`, `Weakness Radar`, `Anki CSV`, `maintenance.yml`. | `Gate M3` (`TC-43..50`) |

---

## 3. Luồng Thực thi & Tài liệu Tham chiếu Bắt buộc

1. **Thứ tự thực thi chuẩn**: `SPEC-P0-M0` → `SPEC-P1-M1` → `SPEC-P2-M2` → `SPEC-P3-M3` (mỗi Phase chạy riêng `superpowers:writing-plans` và cập nhật [PROJECT_STATE.md](../../PROJECT_STATE.md)).
2. **Chi tiết quy chuẩn áp dụng chung mọi Phase**:
   - Yêu cầu & Quy tắc nghiệp vụ (`BR-01..35`, `UC-01..11`): [functional-spec.md](../../specs/functional-spec.md)
   - Giao thức WS/REST & `LingoAudioPlugin`: [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md)
   - Mã lỗi `LL-*` & Bảo mật Log: [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md)
   - Công thức chấm điểm & Nội dung: [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md)
   - Design Tokens & State Matrix: [ui-ux-spec.md](../../specs/ui-ux-spec.md)
   - Quy chuẩn kiểm thử (`TC-01..50`): [qa-and-test-spec.md](../../specs/qa-and-test-spec.md)
   - PLM, CI/CD & Rollback: [sdlc-and-cicd-spec.md](../../specs/sdlc-and-cicd-spec.md)
   - Quy trình 8 giai đoạn & Quy tắc repo: [end-to-end-playbook.md](../../specs/end-to-end-playbook.md) · [AGENTS.md](../../../AGENTS.md)
3. **Biên bản lịch sử**: [2026-12-04-lingo-live-review.md](2026-12-04-lingo-live-review.md) · [2026-12-04-full-docs-audit.md](2026-12-04-full-docs-audit.md)
