# Báo cáo Review & Kiểm tra Khả thi — LingoLive

- **Ngày review**: 2026-12-04
- **Tài liệu được review**: [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md)
- **Phương pháp**: Đánh giá độc lập từ 2 góc độ:
  1. **Builder Feasibility Check** (Kỹ sư Full-stack & Real-time Web Audio) — tìm điểm mơ hồ phải đoán khi lập kế hoạch code.
  2. **Product, UX & Sư phạm (SLA) Review** — phản biện thẳng thắn xem app có thực sự giúp người học nói tốt lên và giữ được sự "cực nhẹ" hay không.

---

## 1. Kết luận tổng quan: App thiết kế như vậy đã đủ tốt và mạnh chưa?

**Trả lời thẳng: Tư duy cốt lõi rất mạnh và giải đúng chỗ ngứa của thị trường, NHƯNG bản thiết kế v1.0 có 2 rủi ro lớn cần siết lại trước khi code:**

1. **"Cực nhẹ" về hạ tầng, nhưng đang "quá nặng" về phạm vi Phase 1**: Dù không cần backend, việc ôm trọn **4 ngôn ngữ × 5 tracks × 5 chế độ × đề thi chuẩn** ngay ở Phase 1 sẽ biến MVP thành một dự án nhiều tuần/tháng tinh chỉnh prompt, đồng hồ thi và edge-case đa ngôn ngữ.
2. **Có 4 điểm gãy kỹ thuật – sư phạm giữa WebSocket Live và thực tế trình duyệt/sư phạm**: Nếu không sửa trước trong spec, khi chạy thật trên Desktop và iOS Safari app sẽ gặp lỗi thu lẫn tiếng AI, bị mất tiếng trên iOS, hoặc hụt hẫng ở tính năng Furigana / Guided Templates / Exam Timer.

---

## 2. Điểm mạnh vượt trội (So với ChatGPT Voice, Speak, Praktika, ELSA)

1. **Kiến trúc Đánh giá Lai (`Live WebSocket` + `Multimodal REST Evaluator`)**: Đánh trúng điểm yếu lớn nhất của ChatGPT Voice — mô hình hội thoại trực tiếp thường "quá lịch sự" và tự đoán đúng ý dù người học nuốt ending sound hoặc sai thanh điệu. Việc lưu riêng audio người nói để chấm đa phương thức sau buổi học giúp bắt được lỗi phát âm thật.
2. **Chống cắt lời người học**: Kết hợp `Push-to-Talk` (`automaticActivityDetection.disabled = true`) và `Hands-Free` tùy chỉnh thời gian chờ giúp người A0–B1 không bị AI nhảy vào họng mỗi khi ngập ngừng 1.5 giây.
3. **Chiến lược CJK giữ bundle siêu nhẹ**: `pinyin-pro` (~30KB gzipped) cho tiếng Trung và thuật toán Hangul Romanization thuần JS (~2KB) cho tiếng Hàn, kiên quyết tránh nhúng từ điển 17MB.
4. **Vòng lặp Sổ lỗi sai khép kín & Chỉ số thực chất**: Tự nhúng 1–2 lỗi hay lặp lại vào `systemInstruction` buổi sau + chỉ đếm `Active User Speaking Minutes` (loại bỏ thời gian AI nói và khoảng lặng).
5. **Dynamic Model Discovery + Multi-Key Vault**: Không hardcode tên model, tự khớp được cả tài khoản mở `Gemini 4 Live` lẫn `gemini-3.8-live`.

---

## 3. Điểm yếu, Điểm mù & Rủi ro thực tế phát hiện được

### 3.1. Rủi ro kỹ thuật & Âm thanh trình duyệt
1. **Bẫy `MediaRecorder` chạy song song `AudioWorklet`**:
   - Nếu bật `MediaRecorder` liên tục suốt buổi: (a) khi dùng loa ngoài sẽ thu dính **giọng AI** khiến Evaluator chấm nhầm, (b) thu cả **50–70% khoảng lặng** làm lãng phí token audio khi chấm, (c) trên iOS Safari, chạy `MediaRecorder` (`audio/mp4`) song song `AudioWorklet` dễ gây rè/glitch và lệch mốc thời gian khi tua `Self-Playback`.
   - **Cách sửa**: Bỏ `MediaRecorder` song song; trích xuất và đóng gói trực tiếp **clip WAV 16kHz theo từng lượt nói** từ chính buffer PCM trong `AudioWorklet` (chỉ ghi khi gate mic mở và loa AI đang im).
2. **Bẫy `Proactive Audio` im lặng**:
   - Các model Live mới (`gemini-3.8-live`) bật sẵn `proactive_audio` (không tắt được). Nếu người mới ngập ngừng quá rời rạc hoặc có tạp âm, model có thể **chủ động im lặng không đáp**. Cần có bộ đếm im lặng bất thường (4–5 giây sau khi user dừng) để hiện nút nhắc nhanh.
3. **Chính sách Autoplay của iOS Safari & Bluetooth**:
   - `AudioContext` phải được khởi tạo và `resume()` **ngay bên trong sự kiện click nút "Bắt đầu"** (không chờ WebSocket mở xong mới gọi).
4. **Giới hạn 2 phút của kênh `video` khi thi mô tả ảnh**:
   - Gửi ảnh TOEIC Q3–Q4 qua `sendRealtimeInput({ video })` có thể kích hoạt giới hạn phiên Audio+Video 2 phút. Phải gửi 1 ảnh tĩnh qua `sendClientContent`.
5. **Đổi chế độ mic giữa buổi bằng `sessionResumption`**:
   - Đổi Hands-Free ↔ Push-to-Talk bằng reconnect WebSocket gây trễ 1–2 giây. Ở chế độ hội thoại có thể dùng client-side mic gate + `audioStreamEnd` (Hybrid VAD) cho mượt hơn, còn `Exam Sim` thì khóa cứng `automaticActivityDetection.disabled = true` ngay từ đầu phiên.

### 3.2. Rủi ro Hạn mức & Độ trễ các lệnh REST phụ
- **Lệch kỳ vọng "Free Unlimited"**: Chỉ **Live API** có RPM/RPD Unlimited (trần 65K TPM); còn **REST `generateContent`** (dùng cho Evaluator, Hint, Warm-up) có **RPM và RPD Free Tier chặt hơn nhiều**, và audio gửi lên REST tốn ~32 tokens/giây.
- **Hệ quả**:
  - Không nên gọi REST để sinh Warm-up hay đề Exam mỗi lần bấm bắt đầu (vừa chậm 2–4 giây, vừa dễ dính lỗi `429`). Nên **soạn sẵn bộ JSON tĩnh** cho Warm-up, Guided Templates và đề thi chuẩn.
  - Khi chấm điểm cuối buổi, chỉ nên gửi **3–5 lượt nói dài/quan trọng nhất** (thay vì toàn bộ file 10 phút) để tiết kiệm token và tránh `429`.

### 3.3. Rủi ro Sư phạm & Trải nghiệm học (SLA)
1. **Furigana tiếng Nhật trên Transcript trực tiếp**:
   - `outputAudioTranscription` / `inputAudioTranscription` của Gemini Live trả về **text thuần không có markup `{kanji|kana}`**, nên không thể tự hiện Furigana realtime nếu không có bộ tách từ nặng (`kuromoji` 17MB).
   - **Giải pháp thực tế**: Giữ transcript realtime là chữ Nhật thuần; chỉ hiển thị Furigana `{kanji|kana}` ở **Warm-up, Guided Templates tĩnh, nút Hint/Tra từ và Debrief cuối buổi** (hoặc tải bộ từ điển tách từ theo nhu cầu nếu người dùng bật tùy chọn N5–N4).
2. **Bẫy "Accent Bleed" ở Song ngữ dẫn dắt (A0)**:
   - Ép một giọng Native Audio nói xen lẫn 70% tiếng Việt + 30% tiếng Nhật/Anh trong cùng 1 câu dễ khiến giọng đọc bị lơ lớ. Nên tách **hướng dẫn/giải thích tiếng Việt ra thẻ chữ trên màn hình**, còn **giọng AI chỉ đọc thuần ngôn ngữ đích** (chậm, câu ngắn 3–5 từ).
3. **Bẫy "Transcript sai → Pinyin sai → Sửa lỗi nhầm"**:
   - Người A0 nói sai âm cuối hoặc thanh điệu rất dễ bị ASR nhận nhầm thành từ khác/Hán tự đồng âm khác nghĩa. Đây là lý do càng phải giữ bản **audio clip từng lượt** để Evaluator nghe trực tiếp âm thanh gốc thay vì tin tuyệt đối vào `inputAudioTranscription`.
4. **Shadowing Mode trên Live API**:
   - Model hội thoại `Live` có xu hướng trả lời tiếp câu chuyện thay vì chấm nhại từng âm. Shadowing chuẩn hơn nên dùng audio mẫu (từ ngân hàng hoặc TTS/Live clip ngắn) + thu âm từng câu gửi Evaluator nhẹ hoặc tách sang Phase 1.5/2.
5. **Exam Sim thiếu Scratchpad & dễ bị auto-VAD cắt**:
   - TOEIC Q11 (45s chuẩn bị) và IELTS Part 2 (60s chuẩn bị) cần ô **nháp nhanh (Scratchpad)** ngay trên màn hình và **khóa cứng tắt auto-VAD** để thí sinh ngừng nghĩ 3 giây không bị mất lượt.

---

## 4. Phân loại các câu hỏi từ Builder Check (3 nhóm)

| Nhóm | Nội dung từ Builder Check | Cách xử lý |
| :--- | :--- | :--- |
| **Đã có câu trả lời trong Spec** | Phạm vi code Phase 1 vs Phase 2 (`translateModelId` chỉ là trường cấu hình chờ sẵn cho Phase 2). | Ghi rõ trong Spec v1.1: kế hoạch code đầu tiên chỉ triển khai **Phase 1**, không làm State Machine cho Phase 2. |
| **Quyết định nhỏ đã tự chốt (Minor — Our Call)** | 1. **Nguồn dữ liệu kịch bản/đề**: Dùng **Static JSON Banks** làm mặc định (mở nói < 5s, offline-ready, chuẩn đề) + nút tùy chọn "AI tạo thêm chủ đề mới" qua REST.<br>2. **Scaffolding & Tra từ trong buổi**: Guided Templates & Warm-up đọc từ JSON soạn sẵn; chỉ gọi REST sidecar khi người học chủ động bấm **Hint** hoặc **Chạm từ chưa có trong từ vựng bài**.<br>3. **Chụp ảnh & Audio**: Bỏ `MediaRecorder` song song, đóng gói WAV 16kHz theo lượt từ `AudioWorklet`; gửi ảnh đề TOEIC qua `sendClientContent`. | Đã cập nhật trực tiếp vào Spec v1.1 (mục 5.5, 5.6, 6.2, 8). |
| **Cần bạn chốt trước khi lập kế hoạch code (Theirs)** | 1. **Độ gọn của Phase 1 MVP**: Làm **2 ngôn ngữ + 2 tracks chính trước** để chạy thử ngon nghẻ trên PC & điện thoại, hay vẫn làm đủ **4 ngôn ngữ ngay đợt 1**?<br>2. **Phạm vi Exam Sim đợt 1**: Đợt 1 làm **cả 4 kỳ thi** (TOEIC 5 phần, IELTS 1–3, HSKK, TOPIK/JLPT) hay làm **TOEIC + IELTS** trước; và bạn thích **thi nguyên đề 1 mạch** hay **luyện rời từng Part** (hoặc cả hai)?<br>3. **Furigana tiếng Nhật lúc đang nói**: Chấp nhận Furigana chỉ hiện ở **Warm-up / Templates / Hint / Debrief** (giữ app siêu nhẹ <1MB), hay cần tải thêm từ điển tách từ (~5–17MB cache về máy) để hiện Furigana realtime ngay lúc đang nói? | Trình bày rõ để bạn chọn trước khi duyệt Spec sang bước lập kế hoạch code. |

---

## 5. Đề xuất tinh chỉnh xếp hạng (Actionable Roadmap)

1. **Bắt buộc cập nhật vào Spec trước khi code (Đã cập nhật vào v1.1)**:
   - Bỏ `MediaRecorder` song song → đóng gói **clip PCM/WAV theo từng lượt từ `AudioWorklet`**.
   - Khóa cứng **tắt auto-VAD ở Exam Sim** + thêm **Scratchpad** cho đồng hồ chuẩn bị.
   - Gửi ảnh đề thi qua `sendClientContent` thay cho `video` stream.
   - Thêm cơ chế **iOS `AudioContext.resume()` đồng bộ trong click handler** + **nút nhắc khi `proactive_audio` im lặng > 4–5 giây**.
   - Chốt **Static JSON Banks** cho Warm-up / Templates / Exam để không đốt quota REST `generateContent` và đảm bảo tốc độ mở bài < 5 giây.
   - Tách **hướng dẫn tiếng Việt cho người A0 ra UI Text**, giữ luồng audio AI thuần ngôn ngữ đích.
   - Giới hạn Evaluator cuối buổi phân tích **3–5 lượt nói tiêu biểu nhất** để tránh `429` Free Tier.
2. **Đề xuất gọt Phase 1 để thực sự "cực nhẹ" và ra sản phẩm chạy được nhanh**:
   - Đợt 1A (Vertical Slice): **2 ngôn ngữ** (vd `EN` + `ZH` hoặc `EN` + `JA`), **Roleplay + Coach + 1 Exam Sim hoàn chỉnh (TOEIC hoặc IELTS)** để kiểm chứng thực tế WebSocket + AudioWorklet + iOS/Desktop + Evaluator.
   - Đợt 1B: Mở rộng nốt 2 ngôn ngữ còn lại + bộ đề HSKK/TOPIK/JLPT + Shadowing + Quick Placement.
