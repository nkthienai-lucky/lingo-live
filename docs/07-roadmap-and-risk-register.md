# 07 — Lộ trình Triển khai (Roadmap) & Sổ Rủi ro (Risk Register)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-07` |
| **Phiên bản** | `v1.1` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [00-glossary-and-conventions.md](00-glossary-and-conventions.md) · [qa-and-test-spec.md](specs/qa-and-test-spec.md) · [06-tech-stack-and-deployment.md](06-tech-stack-and-deployment.md) |

Tài liệu này chia nhỏ quá trình xây dựng thành các cột mốc có thể kiểm chứng thực tế sớm (Fail-Fast), tránh sa lầy phạm vi trước khi xác minh xong kết nối Live API và âm thanh trên thiết bị thật.

---

## 1. Lộ trình Triển khai 4 Cột mốc (`M0` → `M3`)

### M0 — Technical Verification Spike (2–3 ngày)
*Mục tiêu: Chứng minh 100% các giả định rủi ro nhất bằng code thử nghiệm tối giản trước khi xây khung app.*
- [ ] Gọi `GET /v1beta/models?pageSize=1000` (dùng header `x-goog-api-key`) với API key thực tế của bạn để xác nhận chính xác model ID của `Gemini 4 Live` / `gemini-3.8-live` và model `generateContent`.
- [ ] Kết nối WebSocket `BidiGenerateContent` trực tiếp từ trình duyệt, kiểm tra âm thanh 16kHz gửi lên & 24kHz phát ra.
- [ ] Kiểm thử `AudioWorklet` + đóng gói clip WAV 16kHz trên **Chrome Desktop** và **Safari iOS** (kể cả loa ngoài lẫn tai nghe Bluetooth).
- [ ] Đo độ trễ & xác nhận JSON output khi gửi 1 clip WAV nhỏ lên model REST Evaluator.

### M1 — Phase 1A: Core Vertical Slice (Web/PWA chạy ngon ngay)
*Mục tiêu: Có app nhẹ dùng hàng ngày được ngay trên PC & điện thoại với chất lượng lõi hoàn chỉnh.*
- [ ] **Key Vault & Model Discovery**: Nhập nhiều API key, tự lấy danh sách model, cho phép gõ tay model ID, thanh `TPM Guard / 65K`, bật `contextWindowCompression` + `sessionResumption`.
- [ ] **Voice Engine chuẩn**: Hands-Free (`1.2s`/`2.5s` + Hybrid `audioStreamEnd`), Push-to-Talk (`Space`/chạm giữ), `barge-in` flush queue, `proactive_audio` silence nudge > 4.5s, WAV capture từng lượt.
- [ ] **2 Ngôn ngữ lõi đầu tiên** *(vd Tiếng Anh + Tiếng Trung hoặc Tiếng Nhật — tùy bạn chốt)* với đầy đủ **Roleplay** + **Coach** + **1 Exam Sim hoàn chỉnh** (TOEIC 5 phần hoặc IELTS Part 1–3, khóa cứng tắt Auto-VAD + Scratchpad).
- [ ] **Debrief & Lưu trữ**: Hybrid Multimodal Evaluator (3–5 clip WAV + fallback `429` text-only), Band Upgrade Ladder, Self-Playback từng lượt, Mistake Bank + tự gài vào buổi sau, Phrasebook, Active Speaking Minutes, Export/Import JSON, và **Optional Cloud Sync (`functions/api/sync.ts` + Cloudflare D1)** (`FR-19`).
- [ ] Deploy lên **Cloudflare Pages** (HTTPS + PWA) để test thực tế trên điện thoại qua 4G/Wi-Fi.

### M2 — Phase 1B: Mở rộng đủ 4 Ngôn ngữ, Beginner A0 & Bộ đề thi
- [ ] Thêm nốt **2 ngôn ngữ còn lại** trong bộ 4 (`EN`, `ZH`, `JA`, `KO`) + cấu hình thêm ngôn ngữ tùy chỉnh bằng JSON.
- [ ] Hoàn thiện **Track Beginner A0→A1**: Quick Placement 3 phút, UI-text tiếng Việt + AI audio thuần ngôn ngữ đích, Guided Sentence Templates (`templates[]`), Sound/Tone Bootcamp, Slow Mode.
- [ ] Hoàn thiện **Full Exam Suite**: Đủ cả TOEIC Q1–Q11, IELTS Part 1–3, HSKK (Sơ/Trung/Cao), TOPIK Speaking (1–6), BJT (cùng lộ trình JLPT N5–N1 Topic Speaking; hỗ trợ cả thi nguyên đề và chọn từng Part).
- [ ] Hoàn thiện **Track Văn phòng**, **Track BYO Content** (kịch bản 1 dòng / dán JD) và **Shadowing Drill**.

### M3 — Native Mobile App & Tính năng Nâng cao
- [ ] Đóng gói **Capacitor Android (.apk/.aab)** và **Capacitor iOS** kèm plugin `LingoAudioPlugin` (hardware AEC, Bluetooth HFP mượt, lưu Keychain/Keystore, dữ liệu lưu `@capacitor-community/sqlite` chống bị iOS dọn khi đầy bộ nhớ).
- [ ] Đóng gói **Desktop Tauri v2** (nếu cần Global Hotkey Push-to-Talk).
- [ ] Tính năng luyện sâu: **Daily Voice Diary** (2 phút), **4-3-2 Fluency Drill**, **Debate**, **Live Interpret** (`Gemini 4 Live Translate` + quản lý trần `20K TPM`), **Study Path 15–30 bài**, **Weakness Radar**, **Export Anki CSV**.

---

## 2. Sổ Quản lý Rủi ro (Risk Register)

| Mã | Rủi ro | Mức độ | Dấu hiệu nhận biết | Biện pháp phòng ngừa & Xử lý (Mitigation) |
| :--- | :--- | :--- | :--- | :--- |
| **R-01** | **Sai khác tên Model ID giữa AI Studio UI và API endpoint** | Cao | WebSocket setup trả lỗi `model not found` | Dùng `GET /v1beta/models` (header `x-goog-api-key`) lọc `bidiGenerateContent` + ô gõ tay `customModelId` + `maintenance.yml` canary hàng tuần. Kiểm chứng ngay ở **M0**. |
| **R-02** | **Model REST Evaluator chạm `429` Free Tier** | Cao | Kết thúc buổi học quay spinner mãi hoặc báo `RESOURCE_EXHAUSTED` | Dùng Static JSON Banks cho Warm-up/Templates/Exam (0 REST call đầu buổi); cuối buổi chỉ gửi **3–5 clip WAV (`<= 5.5 MB` Base64)**; tự động fallback Text-only Debrief và cho đổi Key dự phòng chấm lại. |
| **R-03** | **iOS Safari khóa tiếng / lỗi `AudioWorklet` / Bluetooth rè** | Cao | Sóng âm chạy nhưng không có tiếng hoặc thu mic rè | Khởi tạo & `resume()` `AudioContext` **đồng bộ trong click handler**; worklet tách file tĩnh `'self'` (không bị CSP chặn); bỏ `MediaRecorder` song song; chạy qua HTTPS; dùng **Capacitor Native Audio (M3)** cho Bluetooth HFP. |
| **R-04** | **`proactive_audio` im lặng khi user nói ngập ngừng** | Trung bình | User nói xong 5s mà AI không trả lời | Hiện nút nhắc 1 chạm sau 4.5s im lặng để gửi tín hiệu đánh thức qua `sendClientContent`. |
| **R-05** | **ASR (`inputAudioTranscription`) nhận nhầm từ ở người A0** | Trung bình | User nói sai thanh điệu/âm cuối → transcript hiện Hán tự/từ khác | Truyền `languageCodes` khi phù hợp; dùng **clip WAV gốc** gửi Multimodal Evaluator để nghe chính xác âm thanh thực tế. |
| **R-06** | **iOS Safari xóa `IndexedDB` (ITP 7 ngày) hoặc `VersionError` khi rollback** | Trung bình | Mất lịch sử hoặc lỗi mở DB sau rollback | Bật **Optional Cloud Sync (Cloudflare D1, `ADR-005`)**, gọi `navigator.storage.persist()`, nhắc **Add to Home Screen (PWA)**, nút **Export JSON 1 chạm**, fallback `VersionError` mở DB version-less, và dùng `@capacitor-community/sqlite` ở **M3**. |
| **R-07** | **Độ dài phiên chạm trần 65K TPM hoặc reset 10 phút** | Thấp–TB | Mất kết nối giữa buổi nói dài | Bật mặc định `contextWindowCompression: { slidingWindow: {} }`, hiển thị thanh `TPM Guard` (đồng bộ `usageMetadata`), xử lý `goAway` + `sessionResumption` (chỉ lưu khi `resumable: true`). |
