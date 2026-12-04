# LingoLive — Ultra-Lightweight Multi-Language Speaking Trainer

**LingoLive** là ứng dụng web tĩnh (Local-first PWA) siêu nhẹ chuyên dùng để **luyện phản xạ & chấm điểm Speaking đa ngôn ngữ** (Anh, Trung, Nhật, Hàn và mở rộng tùy biến) sử dụng **Gemini Live API** theo mô hình cá nhân tự quản lý API key (BYOK — Bring Your Own Key).

## Điểm cốt lõi

- **Cực nhẹ & không cần backend**: Chạy trực tiếp trên trình duyệt (Desktop + Mobile PWA), lưu toàn bộ dữ liệu, lịch sử luyện tập, sổ lỗi sai và audio tự nghe lại ngay trên máy qua `IndexedDB`.
- **Tự quản lý Key & Model linh hoạt**: Thêm 1 hoặc nhiều Gemini API key (chuyển nhanh khi hết hạn mức), tự động phát hiện danh sách model Live hỗ trợ `bidiGenerateContent` (tương thích cả tài khoản có `Gemini 4 Live` / `Gemini 4 Live Translate` lẫn `gemini-3.8-live`) và theo dõi ước lượng TPM trực quan để tránh chạm trần 65K TPM.
- **Sư phạm thực chiến từ Mất gốc (A0) đến Luyện thi (Exam)**:
  - **Tiếng Anh**: Giao tiếp, Văn phòng, **IELTS Speaking (4.0–9.0)**, **TOEIC Speaking (0–200, đủ 5 phần chuẩn ETS)**.
  - **Tiếng Trung**: Giao tiếp, Văn phòng, **HSK 1–6 / HSKK (Sơ–Trung–Cao)** kèm **Pinyin + thanh điệu**.
  - **Tiếng Nhật**: Giao tiếp, Văn phòng (Keigo), **JLPT N5–N1 / BJT** kèm chiến lược **Furigana** nhẹ.
  - **Tiếng Hàn**: Giao tiếp, Văn phòng (kính ngữ), **TOPIK Speaking 1–6** kèm **Romanization**.
- **Giải quyết 4 điểm yếu của các app AI Speaking phổ biến**:
  1. Chống *"ảo giác trôi chảy"* bằng cơ chế **Coach sửa trực tiếp** + **Chấm điểm đa phương thức sau buổi học (audio + transcript)** + **Thang nâng cấp câu (Band Upgrade Ladder)**.
  2. Chống *đơ họng* cho người mới bằng **Quick Placement**, **Song ngữ dẫn dắt (Bilingual Scaffolding)**, **Phao khung câu (Guided Templates)** và nút **Cứu nguy (Hint)**.
  3. Chống *AI cắt lời khi đang nghĩ từ* bằng **2 chế độ mic**: Hands-free (tùy chỉnh thời gian chờ im lặng) và **Push-to-Talk** (giữ phím `Space` / nút chạm).
  4. Tự tạo kịch bản 1 dòng hoặc dán JD / bài đọc riêng để luyện tức thì.

## Tài liệu thiết kế & Đánh giá

- Tài liệu thiết kế chi tiết: [2026-12-04-lingo-live-design.md](docs/superpowers/specs/2026-12-04-lingo-live-design.md)
- Báo cáo phản biện & kiểm tra khả thi: [2026-12-04-lingo-live-review.md](docs/superpowers/specs/2026-12-04-lingo-live-review.md)

> Trạng thái hiện tại: **Giai đoạn Tài liệu Thiết kế (Design Spec)** — chưa scaffold code ứng dụng, chờ duyệt spec trước khi lập kế hoạch triển khai.
