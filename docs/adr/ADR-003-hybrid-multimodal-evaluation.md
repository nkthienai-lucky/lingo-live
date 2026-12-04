# ADR-003: Kiến trúc Đánh giá Lai Đa phương thức & Ngân hàng Dữ liệu Tĩnh

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-003` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [02-pedagogy-and-curriculum.md](../02-pedagogy-and-curriculum.md) · [scoring-and-rubric-spec.md](../specs/scoring-and-rubric-spec.md) · [functional-spec.md](../specs/functional-spec.md) |

---

## 1. Bối cảnh (Context)
- Chỉ dùng `Live API` để hội thoại thường tạo ra *"ảo giác trôi chảy"*: ASR tích hợp tự đoán đúng từ dù người học nuốt ending sound hoặc sai thanh điệu tiếng Trung.
- Ngược lại, Free Tier chỉ **Unlimited RPM/RPD cho Live API** (`65K TPM`), còn các lệnh REST `generateContent` vẫn có giới hạn RPM/RPD chặt và audio gửi qua REST tốn `~32 tokens/giây`. Nếu gọi REST liên tục ở mọi bước (Warm-up, Guided Templates, chấm toàn bộ 10 phút audio cuối buổi), người dùng sẽ nhanh chóng dính lỗi `429`.

## 2. Quyết định (Decision Outcome)
1. **Kiến trúc Đánh giá Lai (Hybrid Multimodal Evaluation)**:
   - *Trong buổi*: `Live API` chịu trách nhiệm hội thoại mượt 2 chiều và thu các clip WAV sạch từng lượt.
   - *Cuối buổi*: Lọc tối đa **3–5 clip WAV dài/tiêu biểu nhất** (tổng Base64 **`<= 5.5 MB`**, tương đương ~125 giây audio, giữ tổng request `<= 6 MB`) gửi kèm transcript + rubric lên model `generateContent` (`responseMimeType: "application/json"`) để chấm phát âm/thanh điệu thật.
   - *Fallback an toàn*: Gặp `429` hoặc mất mạng → tự động hạ cấp sang **Text-only Fallback Debrief** và giữ nguyên WAV để bấm *Chấm lại bằng Audio* sau.
2. **Static JSON Banks cho Đầu buổi & Đề thi**:
   - Đóng gói sẵn `WarmupPhrase`, `templates[]`, `staticHints[]` và bộ đề `TOEIC / IELTS / HSKK / TOPIK` dạng JSON tĩnh (mở bài `< 5s`, `0` REST calls, offline-ready). Chỉ gọi REST khi user chủ động tạo bài `BYO Content` hoặc tra từ ngoài bài.

### Hệ quả (Consequences)
- **Tích cực**: Bảo vệ hạn mức Free Tier của REST model, tốc độ vào bài tức thì, và vẫn giữ được chất lượng chấm phát âm thực sự từ audio.
- **Đánh đổi**: Không chấm ở mức từng âm vị (phoneme alignment) như ELSA, nhưng bù lại đánh giá được đúng lỗi âm cuối, thanh điệu, ngữ điệu trong ngữ cảnh hội thoại tự nhiên.
