# Đặc tả Giao diện, Design System & Tương tác (UI/UX Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-UX-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [03-ux-and-wireframes.md](../03-ux-and-wireframes.md) · [functional-spec.md](functional-spec.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

---

## 1. Hệ thống Màu sắc & Semantic Tokens (Design Tokens)

Giao diện ưu tiên **Dark Mode mặc định** (dịu mắt khi luyện buổi tối, nổi bật sóng âm và đồng hồ thi) và hỗ trợ **Light Mode** theo hệ thống, đạt chuẩn tương phản tối thiểu **WCAG AA (>= 4.5:1)**.

| Token | Giá trị Dark | Giá trị Light | Ngữ nghĩa sử dụng |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F17` | `#F8FAFC` | Nền chính toàn trang |
| `--bg-surface` | `#131A26` | `#FFFFFF` | Thẻ kịch bản, bảng Transcript, Debrief |
| `--bg-elevated` | `#1C2536` | `#F1F5F9` | Modal, Hint drawer, Scratchpad |
| `--text-primary` | `#F1F5F9` | `#0F172A` | Chữ gốc hội thoại, tiêu đề |
| `--text-secondary` | `#94A3B8` | `#475569` | Pinyin/Furigana/Romanization, ghi chú |
| `--state-recording` | `#EF4444` | `#DC2626` | Nút Mic đang thu / PTT đang giữ (`activityStart`) |
| `--state-ai-speaking` | `#38BDF8` | `#0284C7` | Sóng âm AI đang phát 24kHz |
| `--state-waiting` | `#F59E0B` | `#D97706` | Cảnh báo `75% TPM`, `Silence Nudge`, Prep Timer |
| `--state-success` | `#10B981` | `#059669` | Band tăng, lỗi đã sửa (`resolved`), kết nối WS OK |
| `--border-subtle` | `#243044` | `#E2E8F0` | Đường viền thẻ & bảng đề thi |

---

## 2. Quy chuẩn Typography Đa ngôn ngữ (System-First, Zero Webfont Bloat)

Để giữ bundle `< 180KB gzipped`, **tuyệt đối không nhúng file font CJK (thường nặng 5–15MB)** vào gói cài đặt. Dùng font stack hệ thống kết hợp quy tắc khoảng dòng riêng cho dấu thanh & Furigana:

- **UI & Tiếng Việt / Tiếng Anh**: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` (cỡ chuẩn `16px`, line-height `1.5`).
- **Tiếng Trung (`lang="zh"`)**: `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif` (`line-height: 1.85` khi bật Pinyin để không đụng dấu thanh).
- **Tiếng Nhật (`lang="ja"`)**: `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", sans-serif`.
  - Quy tắc `<ruby>` Furigana: `ruby-position: over; line-height: 2.1;` và thẻ `<rt>` cỡ `0.62em`, màu `--text-secondary`.
- **Tiếng Hàn (`lang="ko"`)**: `"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK KR", sans-serif`.
- **Số liệu Đồng hồ & TPM**: `font-variant-numeric: tabular-nums` để số đếm ngược không bị giật khung ngang mỗi giây.

---

## 3. Quy tắc Bố cục Đáp ứng (Responsive Breakpoints)

| Breakpoint | Thiết bị mục tiêu | Quy tắc Bố cục Bắt buộc |
| :--- | :--- | :--- |
| `< 640px` | Mobile dọc (PWA / Capacitor) | Bố cục 1 cột; thanh điều khiển Mic/PTT & nút Hint/Slow nằm cố định trong **25% đáy màn hình** + `padding-bottom: env(safe-area-inset-bottom)`; nút Mic tối thiểu `64×64px`; thẻ Hint/Scratchpad trượt dạng bottom-sheet. |
| `640px – 1024px` | Tablet / Mobile ngang | Bố cục 2 tầng cân đối, tối ưu chạm ngón cái hai bên. |
| `> 1024px` | Desktop / Laptop | Bố cục Split 2 cột (Trái: Sóng âm / Đề thi / Nút Mic; Phải: Transcript 4 mức / Scratchpad) + thanh gợi ý phím tắt ở chân màn hình. |

---

## 4. Ma trận Trạng thái Thành phần (Component State Matrix)

Mỗi thành phần lõi phải cài đặt đủ các trạng thái dưới đây để không bao giờ để user nhìn màn hình trắng hoặc không rõ app đang làm gì:

| Component | Empty / Idle | Loading / Connecting | Active / Speaking | Disabled / Locked | Error / Fallback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `QuickSetupBar` | Nhắc thêm API key nếu Vault rỗng | Loading danh sách model từ API | Cho chọn 4 trục nhanh, nhớ lần cuối | Khóa đổi ngôn ngữ khi đang trong phiên | Banner cảnh báo thiếu HTTPS (`!isSecureContext`) |
| `WarmupCard` | Ẩn nếu user tắt Warm-up | Đọc từ JSON `< 16ms` (không cần spinner) | Hiện 5–8 cụm + phiên âm + nút nghe mẫu | — | Fallback dùng cụm cơ bản nếu JSON thiếu |
| `WaveformStage` | Sóng phẳng tĩnh chờ bấm nói | Nhịp pulse nhẹ *"Đang kết nối Gemini..."* | Sóng biên độ theo `rmsEnergy` (đỏ: User, xanh: AI) | Xám mờ khi Prep Timer đang chạy | Đỏ đứt đoạn + nút *Nối lại* nếu rớt WS |
| `MicPttControl` | Nhãn *"Giữ SPACE / Chạm giữ để nói"* | Vô hiệu hóa nhẹ tới khi `setupComplete` | Nút đỏ phát sáng + rung `15ms` (mobile) + đồng hồ Active Time | **Khóa cứng trong pha Prep Exam Sim** | Cảnh báo đỏ *"Chưa cấp quyền Micro"* + link hướng dẫn |
| `TranscriptPane` | *"Bắt đầu nói để hiện hội thoại..."* | Hiệu ứng typing `...` theo interim stream | Hiện 4 mức (Ẩn / Gốc / Phiên âm / Chạm từ) | Làm mờ nội dung khi ở chế độ `Ẩn hoàn toàn` | Giữ nguyên chữ đã thu nếu mất mạng giữa chừng |
| `ExamControlHeader` | Hiện tổng số câu & thời gian dự kiến | Đồng bộ câu mở màn đề thi | Đếm ngược `tabular-nums` (Prep → Bíp → Speak) | Khóa nút đổi VAD (luôn tắt Auto-VAD) | Cho phép *Tạm dừng khẩn cấp* hoặc *Nộp sớm* |
| `Scratchpad` | Placeholder *"Ghi nhanh 3–4 từ khóa..."* | — | Nhập text tự do trong suốt pha Prep | Chuyển sang chế độ chỉ đọc (`readOnly`) khi đang nói | Tự lưu vào state phiên đề phòng chuyển câu |
| `DebriefScoreCard` | *"Chưa có buổi luyện nào"* | Skeleton + *"Đang phân tích phát âm từ audio..."* | Hiện Band, 4 điểm, Playback từng lượt, Upgrade Ladder | Vô hiệu nút *Chấm lại* nếu không có WAV blob | Banner vàng *"Chấm qua Transcript (429 Fallback)"* + nút thử lại |
| `KeyVaultModal` | CTA *"Nhập Gemini API Key từ AI Studio"* | Spinner kiểm tra `GET /v1beta/models` | Hiện danh sách key, key active, chọn/gõ tay model ID | Khóa nút Lưu nếu key rỗng | Báo rõ lỗi `401/403/429` từng key |

---

## 5. Đa ngôn ngữ Giao diện (`i18n`) & Accessibility (A11y)

- **Ngôn ngữ UI (`i18n`)**: Mặc định tiếng Việt (`vi`) cho toàn bộ nhãn, giải thích lỗi và hướng dẫn người mới; tách toàn bộ chuỗi UI vào từ điển phẳng `locales/vi.json` (sẵn sàng thêm `en.json` không cần sửa component).
- **Accessibility**:
  - `aria-live="polite"` cho trạng thái lượt nói (*"Đến lượt bạn"*, *"AI đang trả lời"*) và `aria-live="assertive"` cho đồng hồ thi hết giờ.
  - Mọi Modal (`KeyVaultModal`, `WordLookupModal`, `ConfirmEndExam`) hỗ trợ đóng bằng `Esc` và bẫy tiêu điểm (focus trap).
  - Không dùng màu sắc là tín hiệu duy nhất (luôn đi kèm chữ trạng thái hoặc icon rõ ràng cho người mù màu).
