# LingoLive — Ultra-Lightweight Multi-Language Speaking Trainer

**LingoLive** là ứng dụng luyện **Speaking đa ngôn ngữ** (Tiếng Anh, Tiếng Trung, Tiếng Nhật, Tiếng Hàn và mở rộng tùy biến) theo mô hình **Local-First, BYOK (tự quản lý API key cá nhân)**, sử dụng **Gemini Live API** kết hợp **Multimodal Evaluator**, triển khai đồng bộ cho cả **Web/PWA, Mobile App (Android/iOS) và Desktop**.

---

## Mục lục Tài liệu Kiến trúc & Sản phẩm (Documentation Suite)

| Tài liệu | Nội dung chính |
| :--- | :--- |
| [01-product-prd.md](docs/01-product-prd.md) | Tầm nhìn, định vị, 4 chân dung người dùng, ma trận 18 yêu cầu chức năng (`FR-01` → `FR-18`), chỉ số hiệu quả học tập. |
| [02-pedagogy-and-curriculum.md](docs/02-pedagogy-and-curriculum.md) | Vòng lặp SLA 5 bước, đặc tả EN/ZH/JA/KO (Pinyin, Furigana nhẹ, Romanization, Keigo/kính ngữ), Track Mất gốc A0→A1, chuẩn thi **TOEIC Speaking 5 phần**, **IELTS**, **HSKK**, **TOPIK**, **JLPT/BJT**. |
| [03-ux-and-wireframes.md](docs/03-ux-and-wireframes.md) | 5 màn hình tối giản, Wireframe Desktop & Mobile, Session State Machine, xử lý tình huống biên & phím tắt. |
| [04-architecture-and-audio-engine.md](docs/04-architecture-and-audio-engine.md) | Kiến trúc Shared Core + Platform Adapters, `AudioWorklet` 16k/24k, Turn-segmented WAV capture, giao thức WebSocket `BidiGenerateContent`, `TPM Guard`, Hybrid Multimodal Evaluator. |
| [05-data-models-and-prompts.md](docs/05-data-models-and-prompts.md) | Schema `TypeScript` & `IndexedDB` (7 stores), JSON mẫu `ScenarioPack`/`ExamPack`, `BackupExportPayload`, bộ khuôn Prompt & JSON Schema chấm điểm. |
| [06-tech-stack-and-deployment.md](docs/06-tech-stack-and-deployment.md) | **ADR-001** chọn Stack (`Vite + React + TS + Tailwind v4 + Capacitor + Tauri + Cloudflare Pages`), ngân sách bundle (`< 180KB` gzipped Web / `~6–12MB` APK), quy trình deploy & CI/CD. |
| [07-roadmap-and-risk-register.md](docs/07-roadmap-and-risk-register.md) | Lộ trình 4 cột mốc (`M0` Spike → `M3` Native Mobile & Advanced Drills) và Sổ rủi ro kỹ thuật/sư phạm. |
| [2026-12-04-lingo-live-design.md](docs/superpowers/specs/2026-12-04-lingo-live-design.md) | Bản đặc tả tổng hợp gốc `v1.1` (từ bước Brainstorming). |
| [2026-12-04-lingo-live-review.md](docs/superpowers/specs/2026-12-04-lingo-live-review.md) | Báo cáo phản biện độc lập (Builder Feasibility Check & SLA Pedagogy Review). |

---

## Tóm tắt Tech Stack & Triển khai Đề xuất (ADR-001)

- **Shared Core & UI**: `Vite 6` + `React 19` + `TypeScript` + `Tailwind CSS v4` + `Zustand` + `idb` + Thin Raw `WebSocket`/`fetch` Gemini Client (initial Web JS **~85–110KB gzipped**, trần cứng `< 180KB`).
- **Web / PWA**: **Cloudflare Pages** (miễn phí băng thông, HTTPS tự động cho `getUserMedia`, PWA offline shell).
- **Mobile App (Android & iOS)**: **Capacitor** bọc chung mã nguồn web (`~6–12MB` APK) + plugin `AudioEngineAdapter` native cho hardware AEC, Bluetooth HFP và Keychain/Keystore.
- **Desktop App (Tùy chọn)**: **Tauri v2** (`~6–10MB`, hỗ trợ global hotkey Push-to-Talk).

> **Trạng thái hiện tại**: Hoàn tất bộ tài liệu thiết kế & kiến trúc (`Docs-Only`). Chưa scaffold code sản phẩm cho đến khi chốt cột mốc triển khai (`M0` Spike hoặc lập kế hoạch `M1`).
