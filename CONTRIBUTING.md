# Quy chuẩn Đóng góp & Phát triển (Contributing Guide)

Cảm ơn bạn đã đóng góp vào **LingoLive**. Vì đây là hệ thống đa nền tảng (Web/PWA + Mobile Capacitor + Desktop) tích hợp Real-Time Audio và Sư phạm đa ngôn ngữ, mọi đóng góp cần tuân thủ nghiêm ngặt các quy chuẩn dưới đây.

---

## 1. Quy trình làm việc (Workflow)

1. **Đọc `PROJECT_STATE.md` & `AGENTS.md` trước khi làm**: Kiểm tra [PROJECT_STATE.md](docs/PROJECT_STATE.md) để nắm cột mốc hiện tại, và tuân thủ [AGENTS.md](AGENTS.md) cùng [end-to-end-playbook.md](docs/specs/end-to-end-playbook.md).
2. **Không code trái với Spec/ADR**: Nếu thay đổi yêu cầu, giao thức hoặc mã lỗi `LL-*`, cập nhật `docs/specs/*` và `docs/PROJECT_STATE.md` trong cùng Pull Request.
2. **Nhánh ngắn hạn từ `main`**:
   - `feat/<tên-ngắn>` — Tính năng mới (theo đúng `M0` → `M3`)
   - `fix/<tên-ngắn>` — Sửa lỗi
   - `docs/<tên-ngắn>` — Cập nhật tài liệu / JSON Scenario Packs
   - `perf/<tên-ngắn>` / `refactor/<tên-ngắn>` / `ci/<tên-ngắn>`
3. **Conventional Commits**:
   - Ví dụ: `feat(audio): implement turn-segmented 16kHz WAV capture`
   - Ví dụ: `fix(exam): disable auto-VAD during TOEIC prep and speak phases`
   - Ví dụ: `docs(specs): add IELTS Part 2 scratchpad acceptance criteria`

---

## 2. Yêu cầu Bắt buộc trước khi mở Pull Request

- [ ] Toàn bộ test đơn vị (`Vitest`) và E2E Mock-WS (`Playwright`) chạy xanh 100%.
- [ ] Initial Web JS bundle sau `vite build` vẫn **< 180KB gzipped** (đo tổng script + modulepreload trong `dist/index.html`, không nhúng từ điển 17MB hay webfont CJK nặng).
- [ ] Mọi đường dẫn Markdown trong `docs/` hợp lệ và không làm gãy bảng truy vết trong [00-glossary-and-conventions.md](docs/00-glossary-and-conventions.md).
- [ ] Nếu là PR `feat:` / `fix:` / `perf:`, đã bổ sung mô tả vào `CHANGELOG.md` (mục `[Unreleased]`).
- [ ] Nếu thay đổi logic `AudioWorklet`, WebSocket hoặc Exam Timer: đã test trên **PR Preview HTTPS** bằng ít nhất 1 thiết bị thật (Chrome Desktop hoặc iOS Safari).
- [ ] Đã cập nhật [PROJECT_STATE.md](docs/PROJECT_STATE.md) (nếu thay đổi trạng thái `FR`, Milestone hoặc `Open Decision`) và dùng chuẩn mã lỗi `LL-*` theo [error-codes-and-logging-spec.md](docs/specs/error-codes-and-logging-spec.md).
- [ ] **Tuyệt đối không** commit API key thật, file `.env` cá nhân, hoặc log `apiKey` ra `console`.

---

## 3. Tiêu chuẩn Biên soạn Gói Kịch bản & Đề thi JSON

Khi thêm bài học mới (`ScenarioPack`) hoặc đề thi (`ExamPack`), phải tuân thủ đầy đủ quy tắc tại [scoring-and-rubric-spec.md](docs/specs/scoring-and-rubric-spec.md):
- Ảnh đề thi dùng `.webp`, chiều rộng tối đa `720px`, dung lượng `<= 50KB/ảnh`.
- Chữ Nhật có Kanji trong dữ liệu tĩnh dùng cú pháp `{kanji|kana}` hợp lệ.
- Dữ liệu bảng biểu TOEIC Q8–Q10 phải khớp 100% với câu hỏi và đáp án.
