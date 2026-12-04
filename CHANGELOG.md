# Changelog

Tất cả thay đổi đáng chú ý của **LingoLive** được ghi nhận tại đây theo chuẩn [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) và quy ước [Semantic Versioning](https://semver.org/).

## [Unreleased]
- Chuẩn bị cột mốc `M0 — Technical Verification Spike` (kiểm chứng model ID thực tế trên AI Studio, WebSocket `BidiGenerateContent`, và `AudioWorklet` trên Desktop + iOS Safari).

## [0.1.0-docs] - 2026-12-04
### Added
- Khởi tạo kho tài liệu chuẩn hóa 4 tầng cho LingoLive (`Docs-Only`):
  - **Tài liệu Tổng quan (`DOC-00` → `DOC-07`)**: Thuật ngữ & Ma trận truy vết, Product PRD (`FR-01..FR-18`), Sư phạm & Chuẩn thi (EN/ZH/JA/KO, TOEIC 5 phần, IELTS, HSKK, TOPIK, JLPT/BJT), UX & Wireframes, Kiến trúc Shared Core + Audio Engine, Data Models & Prompts, Tech Stack & Deployment, Roadmap & Risk Register.
  - **Bộ Đặc tả Chính thức (`SPEC-*`)**:
    - `SPEC-FUNC-01`: 30 Quy tắc nghiệp vụ (`BR-01..30`) và 8 Ca sử dụng (`UC-01..08`).
    - `SPEC-SCORE-01`: Công thức chấm điểm IELTS/TOEIC/HSKK/TOPIK, `Active Speaking`, `WPM` vs `SPM`, từ điển từ đệm và chuẩn nội dung JSON.
    - `SPEC-UX-01`: Design tokens WCAG AA, Typography đa ngôn ngữ (zero webfont bloat), Responsive rules, ma trận trạng thái 9 components & Accessibility.
    - `SPEC-API-01`: Hợp đồng Wire WebSocket `BidiGenerateContent`, REST `v1beta`, ma trận xử lý lỗi mạng và `LingoAudioPlugin` (Capacitor).
    - `SPEC-QA-01`: 35 Test Cases chính thức (`TC-01..35`), Real-Device Audio Matrix và Release Gates (`M0..M3`).
    - `SPEC-OPS-01`: Quản lý vòng đời sản phẩm (PLM 7 giai đoạn), Git/SemVer/Schema migration, 5 GitHub Actions CI/CD blueprints, cập nhật PWA an toàn (`BR-31`), Rollback & Zero-Telemetry Diagnostics.
  - **Quyết định Kiến trúc (`ADR-001` → `ADR-004`)**: Stack đa nền tảng (`Vite + React + TS + Capacitor + Cloudflare Pages`), bỏ `MediaRecorder` song song sang Turn WAV 16kHz, Hybrid Multimodal Evaluator, và chiến lược CJK siêu nhẹ.
  - **Quản trị Repository**: `CONTRIBUTING.md`, `CHANGELOG.md`, PR Template & Issue Templates.
