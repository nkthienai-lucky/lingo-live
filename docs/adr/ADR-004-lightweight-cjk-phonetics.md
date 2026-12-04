# ADR-004: Chiến lược Hiển thị Phiên âm CJK Siêu nhẹ (Zero-Dictionary Bloat)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-004` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [02-pedagogy-and-curriculum.md](../02-pedagogy-and-curriculum.md) · [06-tech-stack-and-deployment.md](../06-tech-stack-and-deployment.md) |

---

## 1. Bối cảnh (Context)
App cần hỗ trợ đồng thời **Tiếng Trung (Pinyin + thanh điệu)**, **Tiếng Nhật (Furigana)** và **Tiếng Hàn (Romanization)** trong khi vẫn giữ tổng JS khởi đầu `< 180KB gzipped`. Nếu nhúng bộ tách từ tiếng Nhật phổ biến (`kuromoji` + từ điển IPADIC ~17MB), thời gian tải lần đầu trên mạng di động sẽ bị phá hỏng hoàn toàn. Ngoài ra, `outputAudioTranscription` từ Gemini Live API chỉ trả về chữ Nhật thuần, không kèm Furigana.

## 2. Quyết định (Decision Outcome)
Áp dụng chiến lược tối ưu riêng cho từng ngôn ngữ CJK:
1. **Tiếng Trung (`zh`)**: Dùng `pinyin-pro` (~30KB gzipped) qua **dynamic `import()`** — chỉ tải khi người dùng chọn học tiếng Trung; chuyển đổi Hán tự → Pinyin có thanh điệu 100% client-side.
2. **Tiếng Hàn (`ko`)**: Tự cài đặt thuật toán **Hangul Jamo → Revised Romanization** bằng TypeScript thuần (~2KB, zero dependency).
3. **Tiếng Nhật (`ja`)**: **Cấm nhúng `kuromoji` (17MB)** vào gói tải mặc định. Toàn bộ dữ liệu tĩnh (`WarmupPhrase`, `GuidedTemplate`, `staticHints`) và đầu ra từ REST (`Hint`, `Debrief`, `BYO`) sử dụng cú pháp `{kanji|kana}` để render thành `<ruby>`. Riêng **Live Transcript** hiển thị văn bản Nhật thuần để đạt độ trễ 0ms.

### Hệ quả (Consequences)
- **Tích cực**: Gói khởi đầu Web giữ ở mức `~85–110KB gzipped`, tải tức thì trên 4G, không cần server tách từ.
- **Đánh đổi**: Người mới học tiếng Nhật (N5) sẽ không thấy Furigana nhảy ngay trên dòng transcript đang chạy realtime (chỉ thấy ở Warm-up, Phao câu A0, nút Hint và màn hình Debrief cuối buổi). Có thể bổ sung tùy chọn tải từ điển tách từ theo nhu cầu (lazy-load cache vào IndexedDB) ở các phiên bản sau nếu người dùng yêu cầu.
