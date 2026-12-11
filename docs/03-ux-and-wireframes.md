# 03 — Trải nghiệm Người dùng (UX), Wireframes & State Machine

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-03` |
| **Phiên bản** | `v1.3` *(UX v2: IA 4 tab, Home v2, Stage v2 với Turn Pill, Exam Focus, Debrief v2, luồng first-run ≤ 5 chạm, hành vi Back; `WaitingAI` là trạng thái hiển thị, **không đổi state machine**; trước đó `v1.2`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [ui-ux-spec.md](specs/ui-ux-spec.md) · [functional-spec.md](specs/functional-spec.md) · [2026-12-09-ui-ux-v2-implementation.md](superpowers/plans/2026-12-09-ui-ux-v2-implementation.md) |

Thiết kế giao diện tuân theo triết lý **"Mở lên là nói"**: tối giản, không nhân vật 3D nặng máy, thao tác một tay thoải mái trên điện thoại và cực nhanh bằng phím tắt trên máy tính.

---

## 1. Cấu trúc Màn hình & Điều hướng 4 tab (Screen Inventory, UX v2)

Điều hướng chính là **4 tab** `Nói · Khám phá · Ôn tập · Cài đặt` (`OD-05`): thanh dưới ở mobile/tablet dọc, thanh dọc bên trái ở `>= 1024px` (`SPEC-UX-01` §4.11). Stage/Warm-up/Debrief là màn của một buổi nói và **không** là tab.

1. **Nói (Home v2)**: *Hero một CTA* — bài sẽ nói (tên + cấp + chế độ + `~N phút`) và nút **Nói ngay**; chip cấu hình (`EN · B1 · Roleplay`) mở *Tùy chỉnh buổi nói* (bottom-sheet); nút *Đổi bài* → tab Khám phá; thẻ *Ôn nhanh* (lỗi + cụm đến hạn); *Gợi ý khác*; vòng mục tiêu ngày + mục tiêu tuần. Khi `0` phiên: thẻ *Buổi nói đầu tiên* (checklist 3 bước). Home **không** còn form 4 trục, ô chọn tình huống hay kho 2.900 bài.
2. **Warm-up Cue Card (tùy chọn — 30s)**: 5–8 cụm + phiên âm + nghe mẫu + kiểm tra mic; **một** CTA chính *Vào nói* (+ link *Về trang chủ*); dùng được khi chưa có key (chỉ *Vào nói* cần key → mở KeyVault, `pendingIntent`).
3. **Live Speaking Stage**: Sóng âm (ẩn ở mobile, Turn Pill thay thế), Mic PTT/Hands-free, Transcript `role="log"` 4 mức, Phao câu A0 / Thẻ đề thi + Đồng hồ + Scratchpad (Exam Focus Layout), Hint = bottom-sheet ở mobile.
4. **Debrief & Self-Playback**: điểm + mức tin cậy → `<= 2` lỗi chính → **Next Best Action** (1 CTA chính) → accordion (*Nâng câu*, *Điểm theo tiêu chí*, *Nghe lại giọng mình*); màn *Chờ chấm* có 4 bước thật.
5. **Khám phá**: *Kho tình huống* (mặc định theo band, tìm mọi cấp không dấu), *Lộ trình*, *Đề thi*.
6. **Ôn tập**: *Sổ lỗi* (đến hạn trước, *Ôn ngay*), *Cụm câu*, *Tiến độ* (biểu đồ truy cập được, mục tiêu tuần), *Lịch sử* (nhóm theo ngày, *Nói lại*).
7. **Cài đặt**: 8 nhóm (*Kết nối AI → Luyện nói → Trợ năng → Giao diện → Dữ liệu & Đồng bộ → Nội dung của tôi → Nâng cao → Vùng nguy hiểm*), gồm Key Vault, Sao lưu/Khôi phục, Đồng bộ Google.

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

> **Exam Focus Layout (UX v2)**: thanh pha sticky (`ExamPhaseBar`) gồm tiêu đề, `Câu x / y · Qn`, stepper theo cấu hình thật (`Nghe đề → Chuẩn bị → Trả lời`), đồng hồ lớn và **một** nút *Nộp bài*. Pha đọc đề hiện *"Đang đọc đề…"* thay vì `00:00`. Chế độ **`strict`** ẩn Gợi ý/Transcript/đồng hồ nói; **`practice`** giữ và có badge *Chế độ luyện*. Bíp báo bắt đầu nói được phát khi mic còn đóng, mic mở sau bíp; mất kết nối giữa lúc đang đếm giờ thì đồng hồ **dừng** (*"Đang nối lại — đồng hồ tạm dừng"*). Chi tiết: `SPEC-UX-01` §4.9.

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

### 2.4. Màn hình `Home v2` (Nói) — một CTA chính

```text
MOBILE 360x640 (Nói ngay nằm trong màn hình đầu, không bị thanh tab che)
+-----------------------------------+
| LingoLive                  [Ngoại tuyến?]|
+-----------------------------------+
|  Bài hôm nay · ~8 phút            |
|  Gọi đồ uống & sửa món            |
|  EN · B1 · Roleplay               |
|  [        Nói ngay        ]       |   <- đúng 1 nút primary
|  [EN · B1 · Roleplay ▾]  Đổi bài  |   <- chip mở SetupSheet / sang Khám phá
+-----------------------------------+
|  ( 7/10 phút )  Streak 5  Tuần 3/5|
|  Ôn nhanh: 3 lỗi · 2 cụm (~2 ph.) |
|            [ Ôn ngay ]            |
|  Gợi ý khác: Bài lộ trình #4 ...  |
+-----------------------------------+
| [Nói]  [Khám phá]  [Ôn tập] [Cài đặt]|
+-----------------------------------+
```

Khi bấm **Nói ngay** mà chưa đủ điều kiện, nút **không bị vô hiệu hóa** mà mở giải thích: thiếu key → KeyVault (rồi *Tiếp tục: {bài}*); HTTP → `LL-AUD-301` + *Mở bản HTTPS*; offline → *Cần có mạng để nói với AI*; tổ hợp sai → lý do + *Sửa cấu hình*.

### 2.5. Luồng first-run (≤ 5 chạm tới `Connecting`) & nói thử không key

```text
Home trống (0 phiên, chưa key)
  [Thiết lập nhanh] [Thêm Gemini key] [Nói thử không cần key] [Để sau]
        |
        v  Thiết lập nhanh (mỗi bước có "Bỏ qua")
  1 chọn ngôn ngữ -> 2 "Dán từ clipboard" -> 3 "Kiểm tra & Lưu Key"
  -> 4 chọn trình độ -> 5 "Nói ngay"  ==> Connecting
  (lưu key chỉ chuyển bước, không tự khởi động phiên; AudioContext mở trong click "Nói ngay")

Nói thử không cần key (0 request mạng)
  nghe câu mẫu (speechSynthesis) -> thu <= 20s (TurnWavRecorder) -> nghe lại
```

### 2.6. Hành vi nút Back / `popstate` (web PWA & Android)

```text
Back ưu tiên:  (1) đóng dialog trên cùng
               (2) đang Connecting/SetupPending/Ready/Reconnecting
                   -> hỏi "Rời khỏi buổi nói?"  [Ở lại] [Kết thúc buổi nói]
                   (Back KHÔNG tự kết thúc phiên, KHÔNG reload — BR-31)
               (3) Evaluating -> bỏ qua
               (4) còn lại -> màn trước; từ mọi tab về "Nói"; ở "Nói" -> thoát app (Android)
```

### 2.7. Stage v2 (mobile) & Debrief v2 (mobile)

```text
STAGE MOBILE 360x640                      DEBRIEF MOBILE 360x640
+-----------------------------------+     +-----------------------------------+
| EN · B1 · Roleplay  Thời gian nói |     | [EN] Chủ đề              [Về nhà] |
|   00:42            [Kết thúc]     |     +-----------------------------------+
+-----------------------------------+     |  Band 6.5 (ước lượng audio)       |
| AI: "Could you walk me through…"  |     |  Tin cậy: Audio · mục tiêu 7.0    |
| Bạn: "Actually our API…"          |     +-----------------------------------+
|        (transcript role=log)      |     |  Lỗi chính: "delay" -> "delayed"  |
+-----------------------------------+     |  [Nghe mẫu] [Luyện nói lại câu này]|
|  [ Đến lượt bạn · Turn Pill 40px ]|     +-----------------------------------+
|  [Gợi ý] [Chậm] ((MIC 64px)) [⋯]  |     | Next Best Action: Luyện lại 4 câu |
|  Giữ để nói · Chế độ micro · TPM ○|     |  [   Luyện lại   ]   [Khác (2)]   |
+-----------------------------------+     +-----------------------------------+
```

`Turn Pill` hiển thị chủ lượt (bạn / AI / hệ thống) bằng icon + chữ; trạng thái `WaitingAI`/`ai_finishing` chỉ là **trạng thái hiển thị** suy ra từ `selectMicUiState`, không phải trạng thái mới của máy trạng thái (§3).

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

> **Ghi chú UX v2 (không đổi máy trạng thái):** `WaitingAI` và `SilenceNudge` là trạng thái đã có; UI chỉ **hiển thị** thêm `waiting_ai`/`ai_finishing` (Turn Pill). Pha `ready` của Nhật ký/4-3-2 là pha **con** của runner (cổng mic đóng tới khi bấm *Bắt đầu nói*), không phải `SessionState` mới. `Evaluating` cho phép người học về tab *Nói* (chấm tiếp ở nền). *Nói thử không key* chạy ngoài máy trạng thái (không mở WebSocket).

---

## 4. Xử lý các Tình huống Biên (Edge-Case UX States)

| Tình huống thực tế | Hành vi UX & Khôi phục |
| :--- | :--- |
| **`proactive_audio` im lặng > 4.5s** | Hiện banner nhỏ không che chữ: *"AI chưa nghe rõ hoặc đang chờ bạn nói tiếp"* kèm nút 1 chạm **[Nhắc AI trả lời]** (gửi tín hiệu thúc nhẹ qua `sendClientContent`) hoặc nói tiếp. |
| **Lỗi `429` từ REST Evaluator cuối buổi** | Không báo lỗi trắng màn hình: tự động chuyển sang **Text-only Fallback Debrief**, hiển thị rõ nhãn *"Chấm nhanh từ transcript (Evaluator audio đang chạm giới hạn Free Tier)"* và giữ nguyên clip WAV để user bấm **[Chấm lại bằng Audio]** sau khi đổi Key hoặc chờ 1 phút. |
| **WebSocket `goAway` (sắp quá 10 phút)** | Hiển thị chấm trạng thái nhỏ *"Đang làm mới kết nối..."*, ngầm tái kết nối bằng `sessionResumption` handle mà không xóa lịch sử hội thoại trên màn hình. |
| **Mở trên Mobile bằng HTTP (không phải localhost)** | Kiểm tra `window.isSecureContext` ngay màn hình Home; nếu `false` cảnh báo rõ cần mở qua HTTPS để trình duyệt cho phép bật Micro. |
| **Không đeo tai nghe (Speaker Echo)** | Nhắc nhẹ 1 dòng khi vào buổi *"Nên dùng tai nghe để chấm phát âm chuẩn nhất"*; đồng thời khóa gate ghi WAV `Self-Playback` trong lúc loa AI đang phát. |
| **Bấm *Nói ngay* khi thiếu key / HTTP / offline / tổ hợp sai** | Nút không bị vô hiệu hóa: mở KeyVault kèm *Tiếp tục: {bài}* / `StartBlockedSheet` giải thích (`LL-AUD-301`, *Cần có mạng để nói với AI*, lý do tổ hợp sai). |
| **Nhấn Back (hoặc vuốt Back) giữa buổi nói** | Hỏi *"Rời khỏi buổi nói?"* (*Ở lại* / *Kết thúc buổi nói*); không mất phiên, không reload (`BR-31`). |
| **Mất mạng 5–10s giữa pha `speak` của Exam Sim** | Đồng hồ dừng, không nhảy câu; hiện *"Đang nối lại — đồng hồ tạm dừng"*; khi nối lại thông báo *"Tiếp tục câu N · còn M:SS"*. |
| **Đang chấm nền (`Evaluating`) mà người học về *Nói*** | Cho về (không `resetToIdle`); không bắt đầu phiên mới cho tới khi chấm xong; xong thì toast *"Đã chấm xong…"*. |
| **Bộ nhớ Audio gần chạm 50MB / 15 phiên** | Tự động xóa clip WAV của phiên cũ nhất theo FIFO khi lưu phiên mới, nhưng **giữ vĩnh viễn** transcript, điểm số và Mistake Bank. |

---

## 5. Phím tắt Desktop & Khả năng tiếp cận (Accessibility)

- `Space` (giữ/thả): Nói ở chế độ Push-to-Talk (hoặc Tạm dừng/Mở mic nhanh ở Hands-Free).
- `H`: Mở thẻ **Hint / Cứu nguy**.
- `R`: Yêu cầu AI **Nói lại chậm hơn**.
- `T`: Xoay vòng 4 mức **Transcript** (Ẩn → Gốc → Phiên âm → Chi tiết).
- `Esc`: mở **xác nhận kết thúc phiên** (`Enter` xác nhận, `Esc` ở lại; tắt được bằng `confirmEndSession`); ở Exam Sim là hộp thoại *Nộp bài*. `Esc` trong menu/dialog chỉ đóng chính nó.
- Tắt phím một phím (WCAG 2.1.4): Cài đặt › Trợ năng › *Phím tắt một phím*; khi tắt dùng `Alt+H/R/T`. `Space` vẫn là PTT khi focus ở nút do chuột (không `:focus-visible`).
- Desktop Tauri: `Ctrl/Cmd+Shift+Space` (phím toàn cục) — nếu bị app khác chiếm sẽ có toast.
- Mobile: Nút Mic/PTT tối thiểu `64×64px` đặt ở 25% dưới màn hình, rung phản hồi nhẹ (`navigator.vibrate(15)`) khi chạm giữ PTT.
