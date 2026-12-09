# UI/UX Audit 04 — Chế độ Thi giả lập & Drill / Luyện nâng cao

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Phạm vi** | `exam_sim` (TOEIC/IELTS/HSKK/TOPIK/BJT), Shadowing A/B, Diary, 4-3-2, Debate, Reflex, Pronunciation (Retry Drill), Retell, Interpret, Quick Placement, Study Path |
| **Phương pháp** | Audit **tĩnh** (đọc code tại `main@c9dbda5`), không chạy dev server, không sửa source |
| **Tài liệu đối chiếu** | `AGENTS.md`, `docs/PROJECT_STATE.md` (M3 = `GATE_REVIEW`), `docs/specs/ui-ux-spec.md` (`SPEC-UX-01`), `docs/specs/functional-spec.md` (`BR-05`, `BR-07`, `BR-08`, `UC-02`, `UC-05`, `UC-10`), `docs/02-pedagogy-and-curriculum.md` §3, §5 |
| **Trạng thái** | `DRAFT` — đầu vào cho spec nâng cấp UI/UX |

---

## 1. Tóm tắt điều hành

1. Logic pha của Exam Sim đúng bất biến `BR-05`: chờ `ReadingPrompt` rồi mới chạy Prep/Speak, có watchdog 15s. Phần trình bày thì chưa tạo được cảm giác "thi thật": **không có tiếng bíp** dù spec yêu cầu, khi đổi pha không có thông báo cho screen reader, và đồng hồ hiện `00:00` trong lúc AI đang đọc đề.
2. **Trên mobile, `TranscriptPane` được xếp lên đầu (`order-first`, 42vh)** nên đồng hồ thi, Cue Card, ảnh và biểu đồ bị đẩy xuống dưới màn hình đầu tiên. Đây là lỗi nặng nhất của vùng này.
3. Exam Sim vẫn mở các công cụ "luyện" (Hint `H`, Transcript, đồng hồ Active Speaking, TPM meter, nút Hiện chữ HSKK, Bỏ qua chuẩn bị). Chưa có ranh giới rõ giữa **Thi thật** (nghiêm, ít xao nhãng) và **Luyện** (khoan dung).
4. Mỗi chế độ tự dựng thanh pha riêng: 8 component, 3 kiểu stepper, 5 kiểu đồng hồ, 2 cách xử lý a11y. Bộ đếm Diary, 4-3-2 và Reflex **không có mốc `aria-live`**, khác quy tắc §5 của `SPEC-UX-01`.
5. Nhiều chế độ **bắt đầu đếm ngay khi `setupComplete`** (Diary, 4-3-2), không có bước "Sẵn sàng". Pronunciation ở pha `done` và Retell ở pha `qa` thì không có CTA kết thúc rõ ràng.
6. Có rủi ro sư phạm/bất biến: Retell **hiện lại toàn văn câu chuyện trong Transcript** khi người học đang kể. Prompt Pronunciation cho AI chêm mẹo tiếng Việt vào audio **kể cả với A0** (mâu thuẫn `BR-08`). Chip Debate phát `speechSynthesis` trong lúc phiên Live đang mở mic.
7. Chuỗi UI của m4 (Reflex/Retell/Pronunciation/Debate) **hardcode tiếng Việt**, không qua `vi.json`. Thuật ngữ kỹ thuật lộ ra cho người học: "khóa VAD", "Rollover", "AI Decision", "PTT".
8. Đề xuất chính: một **`ModeShell` / `PhaseBar` thống nhất** (header pha, đồng hồ, tiến độ x/y, CTA kế tiếp, announcer, cờ `strict`) dùng chung cho cả 11 chế độ. Kèm theo đó là **Exam Focus Layout** cho mobile.

---

## 2. Bảng chế độ: các pha hiện có và UI tương ứng (theo code thực tế)

| Chế độ | Các pha / trạng thái trong code | UI hiển thị tương ứng | Đồng hồ | Tiến độ | Kết thúc / thoát |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Exam Sim** (TOEIC/IELTS/HSKK/TOPIK/BJT) | `info` (đọc bảng, chỉ TOEIC Q8) → `reading` (AI đọc đề hoặc phát `.m4a` tĩnh, watchdog 15s) → `prep` (nếu `prepSeconds>0`) → `speak` (khóa auto-VAD; `flexible_ptt` cho IELTS P1/P3) → câu kế tiếp hoặc `endSession` (`src/state/examRunner.ts:202-279, 297-365, 420-437, 605-657`) | `ExamControlHeader`: tên đề, badge `Câu x / y · Qn`, nhãn pha, badge "khóa VAD", stepper 3 bước (ẩn trên mobile), đồng hồ `MM:SS`, thanh tiến độ, `ExamVisualStimulus` (ảnh, bảng hoặc biểu đồ SVG, storyboard 4 khung, Cue Card), đề bài (mặt nạ HSKK), nút Bỏ qua chuẩn bị / Bắt đầu trả lời / Xong câu trả lời / Nộp sớm; `Scratchpad` | Đếm ngược theo pha, `aria-live="off"` + announcer `assertive` ở 30s/10s/0s | `Câu x / y` | "Nộp sớm" hoặc Esc → `ConfirmEndExamModal` |
| **Shadowing A/B** | `ShadowingModel` → `ShadowingUser` (PTT) → `ShadowingCompare` (`src/state/shadowingRunner.ts`) | `ShadowingStage`: 3 ô pha, chip `Câu n`, câu mẫu + phiên âm, nút Nghe mẫu / So sánh A/B / Dừng / PTT riêng, tốc độ 0.85x | Không có | Chỉ có chip câu, không có x/y, không đánh dấu câu đã xong | Nút "Kết thúc" chung ở header |
| **Diary (120s)** | `monologue` → `draining` (600ms) → Debrief (`src/state/runners/diaryRunner.ts:62-140`); tự bắt đầu khi `setupComplete` (`src/state/liveEventHandler.ts:806`) | `DiaryTimerBar`: tiêu đề EN, ghi chú, đồng hồ, nút "Kết thúc sớm", 3 câu gợi ý cố định | Đếm ngược 120s, ngừng khi `isMicPaused` | Thanh % | "Kết thúc sớm" chuyển thẳng sang Debrief |
| **4-3-2** | Vòng 1 `speaking` 180s → `inter_round_tip` (REST ≤5s) → `ready_next` → Vòng 2 120s → … → Vòng 3 90s → `endSession` (`src/state/runners/drill432Runner.ts:67-99, 136-275`) | `Drill432Panel`: `Vòng r/3 · Mục tiêu s`, ghi chú pha, đồng hồ, "Xong vòng này" / "Bắt đầu Vòng n", mục tiêu tốc độ, ≤2 mẹo | Đếm ngược theo vòng, ngừng khi pause | `Vòng r/3` | Hết vòng 3 thì tự sang Debrief |
| **Debate** | Không có pha trong runner. Pha UI được **suy ra từ số lượt user** (0 → Mở bài, ≤2 → Phản biện, >2 → Kết luận) (`src/ui/components/m4/DebateStagePanel.tsx:132-133`) | `DebateStagePanel`: luận đề, badge PRO/CON, stepper 3 bước, 4 chip từ nối (TTS trình duyệt); thiết lập ở `DebateSetupBar` | Không có | Stepper suy diễn | Nút "Kết thúc" chung |
| **Reflex** | AI hỏi → `Listening` → đếm ngược `8/12/20s` → user nói (đo latency) hoặc hết giờ (`lateWarning`, AI tự hỏi tiếp) (`src/state/runners/reflexRunner.ts:36-96, 146-216`) | `ReflexStageBar`: segmented 8/12/20s (đổi được bất kỳ lúc nào), số giây, thanh tiến độ, Latency trung bình, `Đúng nhịp a/b`, cảnh báo chậm | Đếm ngược theo lượt | `a / b` lượt | Nút "Kết thúc" chung |
| **Pronunciation / Retry Drill** | `model_audio` → `user_speak` → `ai_feedback` (+ chấm Decision bất đồng bộ) → … → `done` (`src/state/runners/pronunciationRunner.ts:148-260, 309-345, 500-525`) | `PronunciationDrillPanel`: `Câu x / y`, nhãn pha, số lượt thử, badge "AI Decision", "Đã đạt", câu đích + phiên âm + luật biến âm KO, feedback, 4 nút nghe, Thử lại / Câu tiếp / Tự đánh dấu đạt, chip số câu | Không có | `Câu x / y` + chip xanh khi đạt | Pha `done`: nút "Câu tiếp" bị vô hiệu, **không có CTA kết thúc** |
| **Retell** | `listen_story` → `user_retell` (người dùng bấm) → `qa` (AI hỏi 1–2 câu) (`src/state/runners/retellRunner.ts:321-451`) | `RetellPhaseBar`: tiêu đề VI, `n ý chính`, stepper 3 pha, Nghe lại 0.85x / Bắt đầu kể lại, đồng hồ elapsed `x / 01:30`, gợi ý ý chính, "Kể xong — Sang Pha 3", `Đã trả lời: n lượt` | Đếm lên phía UI, **không chặn ở 90s** | Stepper + đếm lượt QA | Pha `qa` không có CTA kết thúc |
| **Interpret** | Chỉ có hướng `to_target` / `to_vi`, đổi hướng bằng reconnect sạch | `InterpretControls`: chiều dịch, `Rollover: n`, nút Đổi chiều dịch | Không có | Không có | Nút "Kết thúc" chung |
| **Quick Placement** | 4 nấc 20/30/45/60s; ghi bằng `TurnWavRecorder`, tự dừng khi chạm trần (`src/state/placementRunner.ts:86-250`) | `QuickPlacementModal`: `Nấc x / 4`, đồng hồ elapsed, 4 vạch tiến độ, nhãn nấc + gợi ý VI, nút Bắt đầu / Lưu lượt, ghi chú chữ, Bỏ qua → A0, Hoàn tất | Đếm lên, không hiện trần | `Nấc x / 4` | Đóng modal là `resetPlacement()` **không hỏi xác nhận** |
| **Study Path** | Danh sách bài theo chặng, người dùng tự đánh dấu xong | `StudyPathPanel`: % tiến độ, chặng gập/mở, thẻ bài (mode, band, phút, mục tiêu), Đánh dấu xong / Bắt đầu | Không có | `% + doneCount/total` | — |

---

## 3. Bảng phát hiện

> Mức: **P0** chặn trải nghiệm cốt lõi hoặc vi phạm bất biến · **P1** ảnh hưởng lớn · **P2** đáng sửa · **P3** đánh bóng. Công sức: **S** ≤0.5 ngày · **M** 1–3 ngày · **L** >3 ngày.

### 3.1. Exam Sim

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-MODE-01` | **P0** | `src/ui/screens/StageScreen.tsx:477-480` (`order-first … max-lg:max-h-[42vh]`), `:341-345` | Trên mobile `< 1024px`, Transcript (42–58vh) đứng **trước** `ExamControlHeader`. Đồng hồ, đề bài, ảnh, biểu đồ và Cue Card nằm dưới màn hình đầu tiên, nên thí sinh phải cuộn trong lúc đồng hồ đang chạy. | Thêm **Exam Focus Layout**: khi `activeMode==='exam_sim'`, bỏ `order-first`, ghim `PhaseBar` (đồng hồ + pha) dạng sticky ở đầu trang, hiển thị đề/kích thích thị giác ngay sau đó, thu Transcript mặc định thành 1 dòng hoặc ẩn (mức 0). | M | `SPEC-UX-01` §3 (mobile 1 cột) |
| `UX-MODE-02` | **P1** | Không có `beep`/`playCue` trong `src/` (grep); `src/ui/components/ExamControlHeader.tsx:94-95` chỉ đặt chữ "Bíp!" vào `aria-label` của một `<span>`; spec: `docs/specs/functional-spec.md:88` ("tiếng bíp"), `docs/02-pedagogy-and-curriculum.md` §5 ("chuông nói reo") | Không có **tín hiệu âm thanh** khi bắt đầu Speak. Khi vào pha nói, giao diện chỉ đổi màu nhãn. Thí sinh đang nhìn Scratchpad dễ lỡ 1–3 giây đầu. `aria-label` trên `<span>` không có role thì không được đọc lên một cách tin cậy. | Phát beep ngắn (≈150ms, tĩnh, `'self'`) **trước** `setMicGate(true)` và **chờ beep phát xong** mới gửi `activityStart` để không thu beep vào WAV. Thêm flash/viền đỏ toàn khung "BẮT ĐẦU NÓI" khoảng 600ms (tôn trọng `prefers-reduced-motion`). Có thể thêm rung nhẹ trên native. | M | `BR-05`, `BR-07` (mic gate/`!isPlaying()`) |
| `UX-MODE-03` | **P1** | `src/state/examRunner.ts:191-199` (`resolvePhaseTransitionAnnouncement` trả `''`), `:216-232`, `:313-329`; announcer `ExamControlHeader.tsx:212-219` | Announcer `assertive` chỉ đọc 30s/10s/0s. **Chuyển pha** (Đọc đề → Chuẩn bị → Nói, sang câu mới) không được thông báo, nên người dùng screen reader không biết lúc nào phải nói. | Khi đổi pha, đặt `announcementText` = "Câu 3/11 · Chuẩn bị 45 giây" / "Bắt đầu nói — 30 giây". Giữ `aria-live="off"` trên số đếm từng giây. | S | `SPEC-UX-01` §5 |
| `UX-MODE-04` | **P1** | `src/state/examRunner.ts:482` (`remainingSec: 0` ở `reading`), `ExamControlHeader.tsx:208` (`formatClock`), `:109-114` (bar 100%) | Trong pha `reading`, đồng hồ hiện **`00:00`** màu cảnh báo còn thanh đầy 100%. Thí sinh dễ hiểu nhầm là đã hết giờ. | Ở `reading`, thay số bằng nhãn "Đang đọc đề…" kèm icon tai nghe và thanh indeterminate. Chỉ hiện `MM:SS` khi `phaseTotalSec>0`. | S | `BR-05` |
| `UX-MODE-05` | **P1** | `ExamControlHeader.tsx:115-116` (`activeStepIdx`: `info`→1), `examRunner.ts:621-656` (`info` chạy **trước** `reading`) | Stepper "1. Đọc đề / 2. Chuẩn bị / 3. Trả lời" bị **lùi bước** ở TOEIC Q8: `info` sáng bước 2, sau đó `reading` quay về bước 1, rồi lại bước 2. Ngoài ra stepper bị `hidden` trên mobile (`:175`). | Định nghĩa stepper theo cấu hình thật của từng câu (`info?` → `reading` → `prep?` → `speak`), ví dụ "Đọc bảng → Nghe đề → Chuẩn bị → Nói". Bỏ qua bước có thời lượng 0. Trên mobile hiện bản rút gọn ("Bước 2/3 · Chuẩn bị"). | S | `BR-05`, `BR-21` |
| `UX-MODE-06` | **P1** | `StageScreen.tsx:193-200` (`exam_sim` không thuộc `isSpecializedMode`, nên `showHintShortcut=true`), `:467-474` (`HintRescueSheet`), `:291-297` (đồng hồ Active + `TpmGuardMeter`), `ExamControlHeader.tsx:250-293` (Hiện chữ HSKK), `:347-356` (Bỏ qua chuẩn bị) | Exam Sim vẫn mở Hint (phím `H`), Transcript, **2 đồng hồ cùng lúc** (Active Speaking xanh và đếm ngược thi), TPM meter, nút Hiện chữ. Không khí phòng thi bị loãng và không có tuỳ chọn "Thi nghiêm ngặt". | Thêm cờ `examStrictness: 'strict' \| 'practice'` (chọn ở QuickSetup). **Strict**: ẩn Hint/Transcript/Active clock/TPM (TPM chỉ hiện khi ≥75%), ẩn Hiện chữ và Bỏ qua chuẩn bị, nền tối giản. **Practice**: giữ như hiện tại nhưng gắn nhãn "Chế độ luyện". | M | `BR-05`, `BR-13` |
| `UX-MODE-07` | **P1** | `src/state/examRunner.ts:246-256`, `:332-341` (interval chỉ kiểm tra `seq` và `phase`, không kiểm tra `sessionState`). So sánh với `drill432Runner.ts:46`, `diaryRunner.ts:38` (có kiểm tra `'Ready'`); `liveEventHandler.ts:542-549` (chuyển `Reconnecting` không xoá exam timer) | *(Cần xác minh runtime.)* Khi WS rơi vào `Reconnecting`, đồng hồ thi có thể tiếp tục chạy (và có thể chuyển câu) trong khi mic và Live chưa sẵn sàng. `ExamControlHeader` không hiện trạng thái mất kết nối. | Tạm dừng exam timer khi `sessionState!=='Ready'`, hiện banner "Đang nối lại — đồng hồ tạm dừng" ngay trong `PhaseBar`, và khi resume thì báo "Tiếp tục câu 4 · còn 0:23". | M | `BR-04`, `BR-05`, `SPEC-ERR-01` |
| `UX-MODE-08` | **P1** | `StageScreen.tsx:524-533`, `ConfirmEndExamModal.tsx:64-70`; `examRunner.ts:246` (timer không dừng khi modal mở) | Modal "Nộp sớm" **không dừng đồng hồ** và không hiện thời gian còn lại, trong khi mic vẫn thu ở pha `speak`. `completedCount = questionIndex` (`StageScreen.tsx:209`) không tính câu đang làm dở. | Strict: ghi rõ "Đồng hồ vẫn chạy" và hiện `MM:SS` còn lại trong modal. Practice: dừng timer và đóng mic gate khi modal mở. Đổi câu thông báo thành "Đã xong 2/11, câu 3 đang làm dở sẽ được chấm phần đã ghi". | S | `BR-05`, `BR-07` |
| `UX-MODE-09` | **P2** | `ExamControlHeader.tsx:358-367` ("Nộp sớm" đỏ), `StageScreen.tsx:271-281` ("Kết thúc [Esc]" đỏ) | Có **2 nút kết thúc màu đỏ** ngang hàng nhau. "Nộp sớm" lại nặng thị giác ngang nút hành động chính. | Trong Exam, ẩn nút header và chỉ giữ một "Nộp bài" dạng secondary/ghost nằm ở góc `PhaseBar`. Esc vẫn mở modal xác nhận. | S | — |
| `UX-MODE-10` | **P2** | `ExamControlHeader.tsx:200-210` (`text-base` 16px), `ExamVisualStimulus.tsx:365` (Cue Card `text-xs`), `:188` (storyboard `text-xs`), `ExamControlHeader.tsx:248` (đề `text-sm`) | Đồng hồ chỉ 16px. Cue Card IELTS P2 (nội dung chính để nói 2 phút) và đề TOPIK chỉ 12–14px, quá nhỏ khi điện thoại đặt cách mặt khoảng 40cm. | Đồng hồ cỡ ≥28px `tabular-nums` (≥40px ở pha `speak`). Cue Card/đề ≥16px, `line-height` theo `SPEC-UX-01` §2 (zh 1.85, ja ruby 2.1). | S | `SPEC-UX-01` §2 |
| `UX-MODE-11` | **P2** | `ExamVisualStimulus.tsx:152-159` (`max-h-64 object-contain`, không phóng to), `:156` (alt chung chung) | Ảnh đề TOEIC Q3–4 và HSKK bị giới hạn ở 256px, không có thao tác phóng to/toàn màn hình. Alt chỉ là "Hình ảnh câu hỏi 3". | Chạm để mở lightbox (pinch-zoom). Thêm `altVi` mô tả trung tính trong pack, có tuỳ chọn để không lộ đáp án. | M | `BR-20` |
| `UX-MODE-12` | **P2** | `ExamVisualStimulus.tsx:240-295` (`fontSize="11"` trong `viewBox 420`, cắt nhãn còn 17 ký tự ở `:254-255`, giá trị tại `x=364`) | Biểu đồ TOPIK trên màn 360px co còn khoảng 9px chữ. Nhãn CJK bị cắt bằng "…", giá trị dài có thể tràn. Bảng bên dưới lặp lại dữ liệu (tốt cho a11y) nhưng làm tăng chiều cao. | Đổi sang layout HTML bar (`flex` + `%` width) để chữ ≥14px và xuống dòng tự nhiên. Trên mobile gộp bảng vào `<details>` "Xem số liệu". Giữ `role="img"` + `aria-describedby` trỏ tới bảng. | M | `SPEC-UX-01` §1 |
| `UX-MODE-13` | **P2** | `ExamVisualStimulus.tsx:58-70`, `:102-110` (fallback hướng dẫn chung), `:186-195` (không phân biệt `fromSource`), `:169` (tiêu đề lẫn EN) | Khi đề TOPIK không có 4 ảnh hoặc bullet, storyboard tự sinh **4 khung chữ tiếng Việt chung chung** trông như đề thật. Người học không biết đó là gợi ý của app. | Đánh dấu rõ khung fallback ("Gợi ý cấu trúc — không phải đề"), nền nét đứt, và ẩn trong chế độ strict. Đổi tiêu đề thành "Trình tự 4 tranh". | S | — |
| `UX-MODE-14` | **P2** | `ExamControlHeader.tsx:298-345` + `MicPttControl.tsx:46-47, 72` (`isFlexibleExam`, PTT chính vẫn hoạt động) | IELTS P1/P3 `flexible_ptt` có **2 điều khiển nói**: "Bắt đầu trả lời" trong header và nút Mic chính. Nhãn cũng không nhất quán ("Tạm dừng trả lời" / "Đang trả lời (Tạm dừng)"). | Chỉ giữ 1 điều khiển nói (nút Mic chính, kích thước ≥64px theo spec). Header chỉ giữ "Xong câu trả lời". Thống nhất nhãn. | S | `BR-05` |
| `UX-MODE-15` | **P2** | `src/locales/vi.json` `"vadLocked": "Chế độ thi tự động khóa VAD"`, `"flexiblePttBadge": "Trả lời linh hoạt (PTT)"`, `"staticAudioBadge": "Audio mẫu (.m4a)"` | Thuật ngữ kỹ thuật (VAD, PTT, .m4a) hiện trước mặt thí sinh, gây nhiễu, nhất là với người A0/A1. | Đổi thành "Micro tự bật khi đến lượt nói" / "Bấm để trả lời, bấm Xong khi trả lời xong" / "Đang phát đề nghe". | S | — |
| `UX-MODE-16` | **P3** | `examRunner.ts:84-96` (chuyển câu ngay), `ExamControlHeader.tsx:116` (chuỗi hardcode), `:174` (`aria-label` hardcode) | Không có interstitial giữa các câu hay giữa các Part (ví dụ "Hết giờ · Chuyển sang Part 2 — Describe a picture"). Chuỗi stepper và các nút HSKK hardcode, không qua `vi.json`. | Thêm interstitial 1.5–2s (không đếm giờ) nêu tên Part và dạng bài kế tiếp. Chuyển chuỗi vào `vi.json`. | S | `SPEC-UX-01` §5 (i18n) |

### 3.2. Drill / Luyện nâng cao

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-MODE-17` | **P0** | `src/ui/components/TranscriptPane.tsx:158` (`isRetellListenPhase` chỉ đúng ở `listen_story`), `:382` (`isMaskedStory`) | Retell: khi sang `user_retell`, lượt AI chứa **toàn văn câu chuyện hết bị che** trong Transcript. Người học có thể đọc lại bài trong lúc "kể lại", làm mất giá trị bài tập và sai lệch chấm `retellKeyPointsCovered`. | Che story turn trong suốt `user_retell` (và mặc định cả ở `qa`). Chỉ cho mở khi người dùng chủ động bấm "Xem lại bài (sẽ đánh dấu là có gợi ý)", rồi ghi cờ đó vào Debrief. | S | `SPEC-SCORE-01` (retell coverage) |
| `UX-MODE-18` | **P1** | `src/core/gemini/PromptBuilder.ts:416-418` (nhánh `pronunciation` được xét **trước** `isBeginnerA0`), `:124` | Ở chế độ Pronunciation, AI được yêu cầu chêm "mẹo tiếng Việt trong ngoặc" vào **audio**, kể cả khi Track `beginner`/A0. Điều này mâu thuẫn trực tiếp với `BR-08` / `AGENTS.md` §2.4 (A0 audio thuần ngôn ngữ đích). *(Thuộc prompt, nhưng tác động trực tiếp đến UX nghe.)* | Với A0, bỏ mẹo VI khỏi audio và hiển thị mẹo đó trong `PronunciationDrillPanel` (trường `feedbackVi` đã có sẵn). Bổ sung test hợp đồng prompt cho tổ hợp `pronunciation + A0`. | S | **`BR-08`** |
| `UX-MODE-19` | **P1** | `src/ui/components/m4/DebateStagePanel.tsx:217-220`, `src/ui/utils/languageHelpers.ts:107-123` (`speechSynthesis.speak`) | Chạm chip từ nối trong Debate sẽ phát TTS trình duyệt **giữa phiên Live** khi mic hands-free đang mở. Âm này có thể bị thu vào lượt user, chồng với audio AI, và nằm ngoài cơ chế `isPlaying()` gate. | Trong phiên Live chỉ hiển thị chữ + nghĩa và bỏ TTS. Nếu vẫn cần nghe mẫu thì phát qua `AudioEngineAdapter` (đóng mic gate trong lúc phát) hoặc chỉ cho phép khi `micPaused`. | S | **`BR-07`**, `ADR-002` |
| `UX-MODE-20` | **P1** | `src/state/liveEventHandler.ts:806-812` (Diary và 4-3-2 bắt đầu ngay khi `setupComplete`), `diaryRunner.ts:62-80`, `drill432Runner.ts:101-104` | Diary (120s) và 4-3-2 Vòng 1 (180s) **bắt đầu đếm và mở mic ngay** khi kết nối xong. Người học chưa kịp đọc chủ đề hay quy tắc. | Thêm pha `ready` dùng chung: thẻ quy tắc ngắn + chủ đề + nút "Bắt đầu nói" (hoặc đếm ngược 3-2-1 có thể bỏ qua). Mic chỉ mở sau thao tác này (gesture này cũng có lợi cho iOS). | M | `ADR-002` (AudioContext trong click) |
| `UX-MODE-21` | **P1** | `src/ui/components/m3/DiaryTimerBar.tsx:46-52`, `m3/Drill432Panel.tsx:85-91`, `m4/ReflexStageBar.tsx:68-78`, `m4/RetellPhaseBar.tsx:150-155` (không có announcer); so với `ExamControlHeader.tsx:212-219` | Chỉ Exam có announcer mốc giờ. Diary, 4-3-2, Reflex, Retell không có `aria-live` cho mốc 30s/10s/hết giờ hay đổi vòng, khác quy tắc §5 `SPEC-UX-01`. Các mẹo giữa vòng 4-3-2 cũng xuất hiện mà không được thông báo. | Gom vào `PhaseAnnouncer` dùng chung (xem §4) và tái dùng `formatMilestoneAnnouncement`. Reflex chỉ thông báo khi "Hết giờ". | S | `SPEC-UX-01` §5 |
| `UX-MODE-22` | **P1** | `src/state/runners/pronunciationRunner.ts:500-525` (`phase:'done'`), `PronunciationDrillPanel.tsx:13-24, 514-523`; `RetellPhaseBar.tsx:206-215` | Pronunciation ở pha `done` chỉ hiện "Đã hoàn thành lượt luyện", nút "Câu tiếp" bị vô hiệu, **không có CTA "Xem kết quả"**. Retell ở pha `qa` cũng không cho biết khi nào xong hay cần bấm gì. | `PhaseBar` luôn có slot **"Bước kế tiếp"**: ở `done` / sau ≥2 lượt QA thì hiện nút primary "Kết thúc & xem Debrief". Retell hiện thêm "Câu hỏi 1/2". | S | — |
| `UX-MODE-23` | **P1** | `RetellPhaseBar.tsx:39-52` (elapsed ở state cục bộ), `:154` (`/ 01:30`); `retellRunner.ts:342-376` (không có giới hạn) | Đồng hồ Retell đếm lên trong UI, **vượt 01:30 vẫn tiếp tục** mà không cảnh báo. Mỗi lần remount (ví dụ reconnect hoặc đổi layout) lại reset về 0. | Đưa elapsed về runner (store). Đổi màu vàng ở 60s ("Đủ tối thiểu") và đỏ ở 90s ("Nên kết thúc"). Có thể bật tuỳ chọn tự chuyển sang QA ở 90s ở mức practice. | S | — |
| `UX-MODE-24` | **P2** | `src/ui/components/ShadowingStage.tsx:260-286` (PTT riêng) và `:289-293` ("Dùng nút Micro chính bên dưới…"); `StageScreen.tsx:446-453` (`MicPttControl`) | Shadowing có **2 nút thu**, và dòng hướng dẫn lại bảo dùng nút kia. Không có tiến độ `Câu x/y`, chip câu không có trạng thái "đã nhại". Ô pha không thông báo khi đổi pha. | Bỏ PTT trong `ShadowingStage` và dùng Mic chính. Thêm `Câu x/y` + dấu ✓ cho câu đã có `hasUserAudio`. Đổi pha thì gửi qua announcer `polite`. | S | `BR-07` |
| `UX-MODE-25` | **P2** | `PronunciationDrillPanel.tsx:18` ("Nhấn giữ nút Mic…" dù a11y toggle), `:367-368` ("AI Decision"), `:430-436` (feedback luôn màu `--state-waiting`), `:345` | Nhãn pha giả định chế độ nhấn-giữ. Badge "AI Decision: …" lẫn tiếng Anh. Feedback màu vàng cả khi Đạt. Hàng nút có tới 7–9 nút trên mobile. | Nhãn theo `a11yTapToTogglePtt`. Đổi thành "Chấm phát âm: Đạt 3/4". Đổi màu feedback theo kết quả. Gom Nghe 1.0x/0.85x thành 1 nút có toggle tốc độ, và đưa "Nghe lại giọng mình" vào A/B. | S | — |
| `UX-MODE-26` | **P2** | `ReflexStageBar.tsx:55-66` (đổi 8/12/20s lúc nào cũng được), `reflexRunner.ts:218-251` (reset countdown), `ReflexStageBar.tsx:100` ("0 ms" khi chưa có dữ liệu) | Đổi giới hạn giữa lượt sẽ reset đồng hồ, dễ thành "gian lận" vô tình. Latency hiện "0 ms" trước lượt đầu. Trong lúc AI nói, số giây giữ giá trị cũ mà không có nhãn "Chờ câu hỏi…". | Chỉ cho đổi giới hạn giữa các lượt (vô hiệu khi đồng hồ đang chạy). Hiện "—" khi chưa có dữ liệu. Thêm trạng thái `waiting_question`. | S | — |
| `UX-MODE-27` | **P2** | `drill432Runner.ts:52-54`, `diaryRunner.ts:44-46`, `reflexRunner.ts:50` (`isMicPaused` thì ngừng đếm); các bar ở `DiaryTimerBar.tsx:46-52`, `Drill432Panel.tsx:85-91` không hiện trạng thái tạm dừng | Khi mic bị tạm dừng, đồng hồ **lặng lẽ đứng yên** mà không có nhãn "Đã tạm dừng". Người học tưởng app bị treo. | `PhaseBar` hiển thị badge "Tạm dừng" + nút "Tiếp tục" ngay cạnh đồng hồ. | S | — |
| `UX-MODE-28` | **P2** | `DebateStagePanel.tsx:132-133` (stage suy từ số lượt), `:15` | Pha Debate (Mở bài → Phản biện → Kết luận) chỉ là heuristic theo số lượt. Người học không biết khi nào nên chuyển sang kết luận. Không có giới hạn lượt hay thời lượng. | Cho phép bấm chuyển pha thủ công ("Sang Kết luận"), hoặc gợi ý theo số lượt (ví dụ "Lượt 3/6"). Hiện câu nhắc nhiệm vụ của pha đang ở. | M | — |
| `UX-MODE-29` | **P2** | `DiaryTimerBar.tsx:79-92` (3 gợi ý hardcode), `vi.json` `"title": "Daily Voice Diary (120s)"`, `drill432Panel.title` "4-3-2 Fluency Drill"; `Drill432Panel.tsx:60-61` (Flame bị `justify-between` đẩy ra xa trên mobile) | Diary và 4-3-2 không hiển thị **chủ đề** đang nói ngay trong panel. Tiêu đề tiếng Anh. Layout header 4-3-2 trên mobile làm icon tách xa nhãn. | Slot `topic` trong `PhaseBar`. Việt hoá tiêu đề ("Nhật ký nói 2 phút", "Nói trôi 4-3-2"). Sửa flex của header. | S | — |
| `UX-MODE-30` | **P2** | `m3/InterpretControls.tsx:43` ("Rollover: n"), không có mô tả quy tắc | Interpret lộ thuật ngữ nội bộ "Rollover" mà không giải thích. Không hướng dẫn "Bạn nói tiếng Việt → AI dịch sang EN". | Thay bằng dòng quy tắc rõ ràng + mũi tên lớn `VI ➜ EN`. Chỉ hiện "Đã làm mới kết nối n lần" trong diagnostics. | S | `BR-30` |
| `UX-MODE-31` | **P2** | `src/ui/components/QuickPlacementModal.tsx:50-55` (`handleClose` gọi `resetPlacement` ngay), `:236-239` (đếm lên, không có trần trực quan), `:327-338` ("Hoàn tất" primary ngay từ nấc 1) | Đóng modal giữa chừng (Esc hoặc nút X) **xoá toàn bộ** các nấc đã thu mà không hỏi. Đồng hồ không cho thấy còn bao lâu tới trần 20/30/45/60s. "Hoàn tất đánh giá" nổi bật ngay từ nấc 1, dễ khiến người dùng kết thúc sớm. | Hỏi xác nhận khi đã có ≥1 nấc. Đổi sang đếm ngược hoặc vòng tiến độ theo `durationLimitSec`. Ở nấc 1–3 để CTA chính là "Bắt đầu nói nấc này"/"Nấc tiếp", còn "Hoàn tất" làm secondary. Thêm 1 câu mẫu ngôn ngữ đích (chữ) cho A0. | S | `UC-02`, `BR-08` |
| `UX-MODE-32` | **P3** | `src/ui/components/m3/DebateSetupBar.tsx:6-35` và `m4/DebateStagePanel.tsx:17-38` | Có hai hàm phân loại band "nâng cao" khác nhau (ví dụ `HSK 7`, chuỗi `B2+`). Cảnh báo ở Setup và bộ chip ở Stage có thể không khớp nhau. | Gom về một helper `isAdvancedBand` trong `languageHelpers`. | S | — |
| `UX-MODE-33` | **P3** | `src/ui/components/m4/ReflexStageBar.tsx`, `RetellPhaseBar.tsx`, `PronunciationDrillPanel.tsx`, `DebateStagePanel.tsx` (không import `t`); `vi.json` không có các khoá `reflexStageBar`, `retellPhaseBar`, … | Toàn bộ chuỗi m4 hardcode, khác `SPEC-UX-01` §5 ("toàn bộ chuỗi vào `locales/vi.json`"). Khó soát giọng văn và đơn giản hoá cho A0. | Di chuyển các chuỗi vào `vi.json` khi refactor `PhaseBar`, kèm glossary giọng văn ("bạn", câu ≤12 từ cho A0). | M | `SPEC-UX-01` §5 |
| `UX-MODE-34` | **P3** | `src/ui/components/m3/StudyPathPanel.tsx:426-453`, `:456-477` | Thẻ bài trong Study Path không nói trước quy tắc hay thời lượng thật của chế độ (chẳng hạn bài `exam_sim` là "thi nghiêm ngặt"). "Đánh dấu xong" thủ công nằm ngang hàng với "Bắt đầu". | Thêm badge "Thi giả lập · 11 câu · ~20 phút" hoặc "Luyện". Hạ "Đánh dấu xong" thành nút icon hoặc menu phụ. | S | `UC-11` |

---

## 4. Đề xuất "Phase Bar / Mode Shell" thống nhất

### 4.1. Hiện trạng phân mảnh

| Khía cạnh | Exam | Shadowing | Diary | 4-3-2 | Reflex | Pronun. | Retell | Debate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Stepper | `<ol>` ẩn mobile | grid `role=list` | — | — | — | nhãn chữ | `<ol>` có icon | `<ol>` |
| Đồng hồ | `MM:SS` ↓ | — | `MM:SS` ↓ | `MM:SS` ↓ | `Ns` ↓ | — | `MM:SS` ↑ (UI) | — |
| Tiến độ | `Câu x/y` | chip | thanh % | `Vòng r/3` | `a/b` | `Câu x/y` + chip | đếm QA | — |
| Announcer | assertive 30/10/0 | — | — | — | `role=status` (trễ) | — | — | — |
| CTA kế tiếp | nhiều nút | 4 nút | Kết thúc sớm | Xong vòng / Vòng n | — | Thử lại / Câu tiếp | Bắt đầu kể / Kể xong | — |
| i18n | phần lớn có | có | có | có | **không** | **không** | **không** | **không** |

### 4.2. Kiến trúc đề xuất

```
<ModeShell mode strictness="strict|practice">
  ├─ <PhaseBar>                    // sticky top on mobile, single source of truth
  │    • modeTitle + topic (1 line, truncate, tap for full text)
  │    • steps[]: {id,label,durationSec?,state:'todo'|'active'|'done'|'skipped'}
  │    • timer: {kind:'down'|'up'|'none', remainingSec, totalSec, paused, softLimitSec?}
  │    • progress: {label:'Câu'|'Vòng'|'Lượt'|'Nấc', current, total}
  │    • status: 'ready'|'running'|'paused'|'reconnecting'|'done'
  │    • primaryAction (exactly 1) + secondaryActions (≤2, overflow menu)
  │    • <PhaseAnnouncer>   // aria-live assertive: phase change + 30/10/0s; polite: tips
  ├─ <StimulusSlot>          // exam: image/chart/cue card; retell: listen; pronunciation: target sentence
  ├─ <ScaffoldSlot>          // practice only: hints, templates, key points, VI tips (UI text only, BR-08)
  ├─ <MicDock>               // ONE mic control, ≥64px, bottom 25% (SPEC-UX-01 §3)
  └─ <TranscriptSlot>        // strict: hidden/1 line; practice: collapsible
```

**Nguyên tắc:**
- Mỗi runner xuất một selector `getPhaseModel(state) → PhaseModel`. UI không tự suy pha (bỏ heuristic của Debate, bỏ elapsed cục bộ của Retell).
- `strict` (Exam, Placement): nền trung tính, không màu ăn mừng, ẩn ScaffoldSlot/Hint/TPM (<75%)/Active clock, một nút "Nộp bài" ghost. Có beep và flash khi bắt đầu nói. Khi Reconnecting thì dừng đồng hồ.
- `practice` (Drill): cho phép tạm dừng, có pha `ready` trước khi đếm, hiện mẹo tức thì **sau** lượt nói (không chen giữa lượt), mẹo VI chỉ hiện trên UI.
- Phản hồi tức thì (recast, feedback phát âm) chỉ xuất hiện khi `readySubState !== 'UserSpeaking'` để không làm gián đoạn dòng nói. Hiện tại `feedbackVi` của Pronunciation chỉ cập nhật sau lượt (`pronunciationRunner.ts:309-345`), nên giữ nguyên hành vi này làm chuẩn chung.

### 4.3. Wireframe ASCII

**(a) Exam Sim — TOEIC Q3 "Describe a picture", mobile 360px, `strict`, pha `prep`**

```
┌────────────────────────────────────┐
│ TOEIC Speaking · Câu 3/11      ⋯  │  ← PhaseBar (sticky)
│ ● Nghe đề ─ ◉ Chuẩn bị ─ ○ Nói     │    steps from question config
│ ┌──────────────────────────────┐   │
│ │   00:32      CHUẨN BỊ        │   │  ← timer ≥28px, amber
│ │ ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░   │   │
│ └──────────────────────────────┘   │
│ 🎤 Micro sẽ tự bật sau tiếng bíp   │  ← plain language, no "VAD"
├────────────────────────────────────┤
│ ┌──────────────────────────────┐   │
│ │        [ ẢNH ĐỀ ]            │   │  ← StimulusSlot, tap = zoom
│ │                         ⤢    │   │
│ └──────────────────────────────┘   │
│ Describe the picture in as much    │  ← ≥16px
│ detail as you can.                 │
├────────────────────────────────────┤
│ ✎ Giấy nháp (chỉ trong Chuẩn bị)   │  ← bottom sheet, collapsed 1 line
├────────────────────────────────────┤
│        ( ●  MIC KHÓA )             │  ← MicDock ≥64px, disabled state
│                    [Nộp bài ▸]     │  ← single ghost exit
└────────────────────────────────────┘
 Transcript: ẩn (strict)
```

Khi chuyển sang `speak`: beep, viền đỏ nhấp nháy khoảng 600ms, timer đổi thành `00:30 · ĐANG NÓI` (≥40px, đỏ), announcer đọc "Bắt đầu nói, 30 giây".

**(b) 4-3-2 Drill — `practice`, giữa Vòng 1 và Vòng 2 (`ready_next`)**

```
┌────────────────────────────────────┐
│ Nói trôi 4-3-2 · Vòng 2/3      ⋯  │
│ ✓ Vòng 1 (3:00) ─ ◉ Vòng 2 (2:00) ─ ○ Vòng 3 (1:30)
│ Chủ đề: "A trip you will never forget"
├────────────────────────────────────┤
│ Vòng 1: 92 wpm  → Mục tiêu > 92    │
│ 💡 Mẹo (sau vòng, không chen lượt): │
│  • Gộp ý 2 và 3 thành một câu      │
│  • Bớt "uh" ở đầu câu              │
├────────────────────────────────────┤
│   [ ▶ Bắt đầu Vòng 2 (2:00) ]      │  ← the ONE primary action
│        ( mic chờ )                 │
└────────────────────────────────────┘
```

Khi đang chạy: `02:00 ↓` lớn. Nếu mic tạm dừng thì hiện badge `⏸ Tạm dừng · [Tiếp tục]`. Mốc 30s/10s đi qua announcer.

**(c) Retell — `practice`, pha `user_retell`**

```
┌────────────────────────────────────┐
│ Nghe & Kể lại · "Chuyến tàu muộn"  │
│ ✓ Nghe ─ ◉ Kể lại ─ ○ Hỏi đáp (0/2)│
│ ┌──────────────────────────────┐   │
│ │ 01:12 / 01:30   ●đủ tối thiểu │   │  ← vàng ≥60s, đỏ ≥90s
│ └──────────────────────────────┘   │
│ Kể lại bằng lời của bạn, đủ 4 ý.   │
│ [💡 Xem gợi ý ý chính (VI)]         │  ← ScaffoldSlot, logged in Debrief
├────────────────────────────────────┤
│        ( ●  ĐANG THU )             │
│        [ Kể xong → Hỏi đáp ]       │  ← primary
└────────────────────────────────────┘
 Transcript: câu chuyện gốc bị che ▒▒▒ (UX-MODE-17)
```

---

## 5. Rủi ro

| Rủi ro | Ảnh hưởng | Giảm thiểu |
| :--- | :--- | :--- |
| Beep đi vào WAV hoặc bị đọc là giọng user | Sai `BR-07`, nhiễu chấm điểm | Phát beep khi mic gate đóng; chỉ `setMicGate(true)` + `activityStart` sau khi `!isPlaying()` (tái dùng `onPlaybackDrained`) |
| Thay đổi layout Exam trên mobile làm vỡ E2E (`data-testid` của exam, `mobile-transcript-expand-btn`) | CI đỏ | Giữ nguyên `data-testid`, chỉ đổi thứ tự/ẩn theo `strictness`. Thêm spec Playwright viewport 360×740 |
| Refactor `ModeShell` làm tăng initial bundle | Vượt `< 180KB` (`ADR-001`) | `ModeShell` nằm trong chunk Stage, các slot theo mode vẫn `lazy()` như hiện tại (`StageScreen.tsx:31-41`) |
| Tạm dừng exam timer khi Reconnecting làm lệch trải nghiệm "thi thật" | Người dùng lợi dụng mất mạng | Ghi `reconnectPausedSec` vào Debrief; strict chỉ dừng khi mất kết nối thật (không có nút pause thủ công) |
| Ẩn Hint/Transcript trong strict khiến người A0 bị ngợp khi vô tình chọn thi thật | Bỏ cuộc | Mặc định `practice` cho track `beginner`. Strict cần chọn rõ ràng ở QuickSetup |
| Sửa prompt Pronunciation cho A0 làm giảm chất lượng sửa phát âm | Học viên A0 mất mẹo | Mẹo VI chuyển sang `feedbackVi` trên UI (đã có), audio chỉ đọc lại mẫu chậm |
| Gỡ TTS trình duyệt ở Debate | Mất nghe mẫu từ nối | Phát qua `AudioEngineAdapter` với mic gate đóng |

---

## 6. Cần xác minh bằng mắt hoặc trên thiết bị thật

1. **Mobile 360–390px (iOS Safari, Android Chrome, Capacitor WebView)**: trong Exam Sim, đồng hồ và đề có hiện trong màn hình đầu tiên không khi Transcript ở trạng thái 42vh (`UX-MODE-01`), và bàn phím ảo của Scratchpad có che đồng hồ không.
2. **Reconnect giữa pha `speak`** (tắt Wi-Fi 5–10s): đồng hồ có tiếp tục chạy hoặc nhảy câu không, và lúc resume `remainingSec` hiển thị thế nào (`UX-MODE-07`).
3. **VoiceOver / TalkBack**: có đọc được việc đổi pha Đọc đề → Chuẩn bị → Nói không, `aria-label` "Bíp!" trên `<span>` có được đọc không, mốc 30/10/0 có chèn lên tiếng AI đang đọc đề không (`UX-MODE-02/03`).
4. **TOEIC Q8** (`infoReadingSeconds`): stepper có bị lùi bước như phân tích tĩnh không (`UX-MODE-05`).
5. **Biểu đồ TOPIK** với nhãn tiếng Hàn dài và giá trị kiểu `"1,234명 (45%)"`: có bị tràn ngoài `viewBox` hay cỡ chữ thực tế còn đọc được không (`UX-MODE-12`).
6. **Retell**: sau khi bấm "Bắt đầu kể lại", toàn văn câu chuyện có hiện trong Transcript ở mức hiển thị 1–3 không (`UX-MODE-17`).
7. **Pronunciation + Track `beginner`**: nghe audio AI có câu tiếng Việt không (`UX-MODE-18`).
8. **Debate hands-free**: chạm chip từ nối có làm TTS trình duyệt lọt vào transcript user hoặc gây barge-in AI không (`UX-MODE-19`).
9. **Diary / 4-3-2 trên iOS**: mic tự mở ngay khi `setupComplete` có tạo cảm giác bị "giật" và có thu tiếng ồn đầu buổi không (`UX-MODE-20`).
10. **Độ tương phản** của `--state-waiting` trên `--tint-wait-bg` (badge Prep, feedback Pronunciation) ở Light Mode, đo thực tế ≥4.5:1.
11. **Ảnh WebP ≤50KB** khi phóng to (`UX-MODE-11`): độ nét có đủ để mô tả chi tiết không.
