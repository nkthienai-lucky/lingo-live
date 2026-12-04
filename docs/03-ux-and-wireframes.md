# 03 — Trải nghiệm Người dùng (UX), Wireframes & State Machine

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-03` |
| **Phiên bản** | `v1.2` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [ui-ux-spec.md](specs/ui-ux-spec.md) · [functional-spec.md](specs/functional-spec.md) |

Thiết kế giao diện tuân theo triết lý **"Mở lên là nói"**: tối giản, không nhân vật 3D nặng máy, thao tác một tay thoải mái trên điện thoại và cực nhanh bằng phím tắt trên máy tính.

---

## 1. Cấu trúc 5 Màn hình Lõi (Minimalist Screen Inventory)

1. **Quick Setup / Home**: Chọn nhanh 4 trục (`Ngôn ngữ` × `Track` × `Band` × `Chế độ`), nhớ cấu hình gần nhất để bấm **Bắt đầu ngay** trong 1 chạm. Hiện thêm thẻ *Hôm nay ôn lại 2 lỗi từ Mistake Bank*.
2. **Warm-up Cue Card (Tùy chọn — 30s)**: Hiện 5–8 từ/cụm câu ăn điểm (kèm phiên âm, nghĩa Việt), nút bấm **Vào nói luôn** hoặc **Bỏ qua**.
3. **Live Speaking Stage**: Màn hình nói tối giản (Sóng âm, Mic PTT/Hands-free, Transcript 4 mức, Phao câu A0 / Thẻ đề thi + Đồng hồ + Scratchpad, nút Hint & Nói chậm lại).
4. **Debrief & Self-Playback**: Điểm Band tổng + 4 tiêu chí, nghe lại từng lượt WAV sạch giọng mình, Band Upgrade Ladder, Mistake Bank vừa trích xuất.
5. **Library & Key Vault**: Tab *Sổ lỗi sai (Mistake Bank)*, *Sổ tay cụm câu (Phrasebook)*, *Lịch sử buổi học*, và *Quản lý API Key / Model / Backup JSON*.

---

## 2. Wireframe Desktop & Mobile

### 2.1. Màn hình `Live Speaking Stage` (Desktop vs Mobile)

```text
DESKTOP (Split 2 cột gọn, hỗ trợ phím tắt)
+------------------------------------------------------------------------------+
| [EN] Business · Band 6.5 · Roleplay     TPM: 14.2K / 65K [■■□□□]   [End Esc] |
+---------------------------------------+--------------------------------------+
|                                       |  TRANSCRIPT [4 mức: Ẩn|Gốc|Phiên âm] |
|        ((  Sóng âm AI / User  ))      |                                      |
|                                       |  AI: "Could you walk me through why  |
|   Trạng thái: Đến lượt bạn...         |       the release slipped?"          |
|   [Nút nhắc AI nếu im lặng > 4.5s]    |                                      |
|                                       |  Bạn: "Actually our API integration  |
|   Phao câu (A0/Hint):                 |        took longer than expected..." |
|   • "We hit a blocker with [X]..."    |        [Bấm từ để tra & Ghim]        |
|                                       |                                      |
|   [ Giữ SPACE để nói ]  | Hands-Free  |                                      |
|   [H] Gợi ý   [R] Nói chậm  [T] Chữ   |  [Đang ghi: 00:42 Active Speaking]   |
+---------------------------------------+--------------------------------------+

MOBILE (Tối ưu vùng ngón cái dưới đáy màn hình)
+-----------------------------------+
| EN · B2 · Roleplay   14K/65K [End]|
+-----------------------------------+
|  AI: "Could you walk me through   |
|       why the release slipped?"   |
|                                   |
|  Bạn: "Actually our API..."       |
|                                   |
|  [Thẻ Hint / Phao câu trượt lên]  |
+-----------------------------------+
|      ((  Sóng âm tối giản  ))     |
|   [Nói chậm]   [Mic/PTT]  [Hint]  |
|   Mode: Giữ để nói  |  Ẩn chữ     |
+-----------------------------------+
```

### 2.2. Màn hình `Exam Sim` (Ví dụ TOEIC Q8–Q10 & IELTS Part 2)

```text
+------------------------------------------------------------------------------+
| TOEIC SPEAKING · Q9/11 (Respond using info)   [ Prep: 00:00 | Speak: 00:12 ] |
+---------------------------------------+--------------------------------------+
|  THÔNG TIN ĐỀ (HTML Card từ JSON)     |  SCRATCHPAD (Nháp nhanh khi Prep)    |
|  +---------------------------------+  |  +--------------------------------+  |
|  | CONFERENCE SCHEDULE - MAY 14    |  |  | - 10:30 AM: Dr. Lin keynote    |  |
|  | 09:00  Registration (Hall A)    |  |  | - Room 204 instead of 101      |  |
|  | 10:30  Keynote - Dr. Lin (R204) |  |  +--------------------------------+  |
|  | 12:00  Lunch Networking         |  |                                      |
|  +---------------------------------+  |  Trạng thái Mic: [KHÓA TỰ ĐỘNG]      |
|  Câu hỏi AI vừa đọc:                  |  (Auto-VAD tắt · Đồng hồ tự gửi End) |
|  "Hi, could you tell me what time..." |  [Bỏ qua phần chuẩn bị / Nộp sớm]    |
+---------------------------------------+--------------------------------------+
```

### 2.3. Màn hình `Debrief & Self-Playback`

```text
+------------------------------------------------------------------------------+
| KẾT QUẢ BUỔI LUYỆN · Ước lượng: Band 6.5 (Multimodal: Audio + Transcript)    |
| [Trôi chảy: 6.5] [Từ vựng: 6.5] [Ngữ pháp: 6.0] [Phát âm: 6.5] | Active: 03:18|
+------------------------------------------------------------------------------+
| 1. NGHE LẠI GIỌNG MÌNH (Self-Playback — WAV 16kHz sạch tiếng)                |
|    Turn #2 [▶ 00:08] "Actually our API integration took longer..." [Lỗi: -ed] |
|    Turn #4 [▶ 00:14] "We decided to deploy..."                               |
+------------------------------------------------------------------------------+
| 2. THANG NÂNG CẤP CÂU (Band Upgrade Ladder)                                  |
|    • Bạn nói : "Yesterday we very delay because server problem."             |
|    • Tự nhiên: "Yesterday we were delayed due to a server issue." (6.5)      |
|    • Ăn điểm : "We experienced an unexpected setback caused by..." (8.0)     |
+------------------------------------------------------------------------------+
| 3. ĐÃ LƯU VÀO SỔ LỖI SAI (Sẽ gài lại ở buổi sau)                             |
|    [ending_sound] Thiếu bật âm /d/ trong "delayed" | [tense] Quá khứ đơn     |
+------------------------------------------------------------------------------+
```

---

## 3. Session State Machine (Máy trạng thái phiên luyện)

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Warmup: Chọn Warm-up
    Idle --> Connecting: Bấm Bắt đầu nói (init AudioContext sync)
    Warmup --> Connecting: Bấm Vào nói

    Connecting --> SetupPending: ws.onopen (gửi setup)
    SetupPending --> Ready: Nhận setupComplete
    SetupPending --> ErrorFallback: Timeout 10s (LL-LIVE-401)
    Connecting --> ErrorFallback: Key lỗi / Mạng lỗi
    ErrorFallback --> Idle: Đóng / Về Home
    ErrorFallback --> Connecting: Đổi Key / Thử lại

    state Ready {
        [*] --> Listening
        Listening --> ReadingPrompt: Bắt đầu câu Exam Sim
        ReadingPrompt --> ExamPrep: turnComplete && !isPlaying() (khóa mic)
        ExamPrep --> UserSpeaking: Hết Prep Timer -> activityStart
        UserSpeaking --> ReadingPrompt: Hết câu i (còn câu i+1, gửi clientContent)
        Listening --> UserSpeaking: VAD SpeechStart / PTT Down
        UserSpeaking --> WaitingAI: VAD End / PTT Up / ExamClock End
        WaitingAI --> AiSpeaking: Nhận Audio 24kHz
        AiSpeaking --> UserSpeaking: Barge-in (interrupted=true, flush queue, đặt guard turnComplete)
        AiSpeaking --> Listening: turnComplete && !isPlaying() && !ignoreInterruptedTurn (+150ms guard)
        WaitingAI --> SilenceNudge: > 4.5s không có audio (proactive_audio)
        SilenceNudge --> WaitingAI: User bấm Gửi nhắc AI
    }

    Ready --> Reconnecting: Nhận goAway hoặc đứt WS (dùng sessionResumption)
    Reconnecting --> Ready: Nối lại thành công
    Reconnecting --> Evaluating: Hết retry -> giữ transcript & WAV đã thu

    Ready --> Evaluating: User bấm Kết thúc / Hết Exam
    Ready --> Debrief: 0 lượt nói hợp lệ (LL-EVAL-505, thẻ phiên trống)
    Evaluating --> Debrief: Multimodal JSON OK (hoặc Fallback Text-only nếu 429)
    Debrief --> Idle: Xong / Luyện lại
```

---

## 4. Xử lý các Tình huống Biên (Edge-Case UX States)

| Tình huống thực tế | Hành vi UX & Khôi phục |
| :--- | :--- |
| **`proactive_audio` im lặng > 4.5s** | Hiện banner nhỏ không che chữ: *"AI chưa nghe rõ hoặc đang chờ bạn nói tiếp"* kèm nút 1 chạm **[Nhắc AI trả lời]** (gửi tín hiệu thúc nhẹ qua `sendClientContent`) hoặc nói tiếp. |
| **Lỗi `429` từ REST Evaluator cuối buổi** | Không báo lỗi trắng màn hình: tự động chuyển sang **Text-only Fallback Debrief**, hiển thị rõ nhãn *"Chấm nhanh từ transcript (Evaluator audio đang chạm giới hạn Free Tier)"* và giữ nguyên clip WAV để user bấm **[Chấm lại bằng Audio]** sau khi đổi Key hoặc chờ 1 phút. |
| **WebSocket `goAway` (sắp quá 10 phút)** | Hiển thị chấm trạng thái nhỏ *"Đang làm mới kết nối..."*, ngầm tái kết nối bằng `sessionResumption` handle mà không xóa lịch sử hội thoại trên màn hình. |
| **Mở trên Mobile bằng HTTP (không phải localhost)** | Kiểm tra `window.isSecureContext` ngay màn hình Home; nếu `false` cảnh báo rõ cần mở qua HTTPS để trình duyệt cho phép bật Micro. |
| **Không đeo tai nghe (Speaker Echo)** | Nhắc nhẹ 1 dòng khi vào buổi *"Nên dùng tai nghe để chấm phát âm chuẩn nhất"*; đồng thời khóa gate ghi WAV `Self-Playback` trong lúc loa AI đang phát. |
| **Bộ nhớ Audio gần chạm 50MB / 15 phiên** | Tự động xóa clip WAV của phiên cũ nhất theo FIFO khi lưu phiên mới, nhưng **giữ vĩnh viễn** transcript, điểm số và Mistake Bank. |

---

## 5. Phím tắt Desktop & Khả năng tiếp cận (Accessibility)

- `Space` (giữ/thả): Nói ở chế độ Push-to-Talk (hoặc Tạm dừng/Mở mic nhanh ở Hands-Free).
- `H`: Mở thẻ **Hint / Cứu nguy**.
- `R`: Yêu cầu AI **Nói lại chậm hơn**.
- `T`: Xoay vòng 4 mức **Transcript** (Ẩn → Gốc → Phiên âm → Chi tiết).
- `Esc`: Kết thúc buổi và chuyển sang **Debrief** (có xác nhận nhanh nếu đang thi Exam Sim).
- Mobile: Nút Mic/PTT tối thiểu `64×64px` đặt ở 25% dưới màn hình, rung phản hồi nhẹ (`navigator.vibrate(15)`) khi chạm giữ PTT.
