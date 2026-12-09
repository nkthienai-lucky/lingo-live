# Delta WP-2.5 — ModeShell & Exam Focus Layout (UX v2)

Gốc `4576066` (lượt 2.B, chạy song song với WP-2.6/2.7/2.8). Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 2.B.
ID phủ: UX-MODE-01 (phần còn lại), 02, 03, 04, 05, 06 (phía Stage; chọn strict/practice ở sheet thuộc WP-2.8), 07, 08, 09, 10, 13, 14, 15; UX-STG-05 (nút Gợi ý + `⋯`), UX-STG-28, UX-STG-29 (gắn rail); UX-AV-03 (ràng buộc, không đổi prompt). **Chuyển đi / chưa làm:** UX-MODE-11, UX-MODE-12 (→ WP-3.5, điểm tách cho phép), UX-MODE-16 (interstitial), UX-STG-12 (xem §6).

## 1. Hành vi đổi

- **Cờ `examStrictness` có hành vi** (`UX-MODE-06`). Giá trị hiệu lực = `resolveExamStrictness` (`examHelpers.ts`): track `beginner` luôn `practice`, còn lại theo `sessionStore.examStrictness` (WP-1.0 đã nạp từ `examStrictnessDefault`). `StageScreen` đặt `data-exam-strictness` trên `<main>`.
  - **strict**: ẩn nút Gợi ý trong dock + phím `H` vô hiệu, ẩn Transcript (không render `stage-transcript-region`; cột trái `lg:col-span-8 lg:col-start-3`), ẩn nút Phụ đề và mục "Đổi mức phụ đề" trong `⋯`, ẩn đồng hồ "Thời gian nói" (`ActiveClock`), ẩn `TpmGuardMeter` cho tới khi `tpmWarning` hoặc `>= 75%`, ẩn "Bỏ qua chuẩn bị", ẩn nút "Hiện chữ (luyện tập)" của HSKK (phần nghe vẫn che chữ), ẩn storyboard TOPIK khi có khung tự sinh. Không có nhãn "Chế độ luyện".
  - **practice**: giữ như trước, thêm badge "Chế độ luyện".
- **`ModeShell`** (`mode/ModeShell.tsx`): khung dùng chung của chế độ có giờ (vùng `region` có tên, thanh sticky `top-0`, chỗ cho live region). `ExamControlHeader` chạy trên `ModeShell` + **`ExamPhaseBar`** (`mode/ExamPhaseBar.tsx`): tiêu đề, badge `Câu x / y · Qn`, stepper, đồng hồ lớn, một nút **"Nộp bài"** dạng ghost (tên truy cập `Nộp bài (nộp sớm)` để selector E2E cũ `Nộp sớm` vẫn khớp). `PhaseBar` của WP-1.3 không sửa được ở lượt này nên `ExamPhaseBar` theo cùng hợp đồng (steps/status/timer) nhưng có đồng hồ cỡ lớn và chỉ báo "đang đọc đề".
- **Đồng hồ** (`UX-MODE-10`): `text-3xl` (30px) mọi pha có giờ, `text-[2.5rem]` (40px) ở `speak`; Cue Card, đề, khung storyboard `text-base` (16px); ô Giấy nháp `text-base` (tránh iOS zoom khi focus).
- **Pha `reading`** (`UX-MODE-04`): không còn `00:00`; hiện "Đang đọc đề..." (testid `exam-reading-indicator`) + thanh indeterminate (`animate-pulse`, tắt khi `motion-reduce`). `exam-countdown-timer` chỉ render ở `info/prep/speak`. Thêm nhãn pha cạnh đồng hồ ("Đọc bảng"/"Chuẩn bị"/"Đang trả lời", `exam-phase-label`).
- **Stepper theo cấu hình thật** (`UX-MODE-05`): `buildExamSteps(question)` → `info? → reading → prep? → speak`, bỏ bước 0 giây; nhãn `reading` là "Nghe đề" (AI/âm thanh) hoặc "Đọc đề" (`text_only`). TOEIC Q8 không còn lùi bước. Mobile (< `sm`) hiện "Bước 2/4 · Nghe đề".
- **Announcer chuyển pha** (`UX-MODE-03`) làm ở **UI**, không đổi `examState.announcementText` (các test `sessionStore` ghim đúng `'' / 'Hết giờ!'`): `exam-phase-announcer` (`PhaseAnnouncer`, `assertive`) đọc "Câu 3/11 · Chuẩn bị 45 giây", "Câu 3/11 · Bắt đầu nói — 30 giây" (hoặc "Đến lượt bạn trả lời — bấm micro để bắt đầu" với `flexible_ptt`). `exam-milestone-announcer` (30/10/0 giây) giữ nguyên. Số đếm giữ `aria-live="off"`.
- **Tín hiệu bắt đầu nói** (`UX-MODE-02`, `BR-07`): `examRunner.enterExamSpeakPhase` (nhánh `locked_timer`, không phải resume, không phải `flexible_ptt`) **đóng gate**, phát `public/audio/exam-beep.wav` (880 Hz, 150 ms, 4,8 KB, phục vụ `'self'`) bằng `playStaticAudioUrl`, và chỉ sau khi phát xong mới `setMicGate(shouldMicGateBeOpen)` rồi `sendActivityStart`. Chặn: trần chờ 1,5 s (quá hạn → `flushPlayback` để `isPlaying()` về false), lỗi phát → vẫn mở mic, đổi câu/phase/`seq`/`sessionState` trong lúc bíp → không mở. Đồng hồ chạy ngay từ đầu pha. `shouldMicGateBeOpen` giữ `suspendMicGate` và `isPlaying()` làm điều kiện đóng. UI nháy viền đỏ toàn khung 600 ms (`exam-speak-flash`, ẩn khi `prefers-reduced-motion` hoặc `data-motion="reduce"`).
- **Mất kết nối** (`UX-MODE-07`): ba vòng `setInterval` của `examRunner` bỏ qua tick khi `sessionState !== 'Ready'`; khi `Reconnecting` cộng dồn giây vào bộ đếm module (`getExamReconnectPausedSec()`). `ExamPhaseBar` hiện "Đang nối lại — đồng hồ tạm dừng" (`role="status"`), đồng hồ mờ; khi về `Ready` announcer đọc "Tiếp tục câu 4 · còn 00:23". Chỉ dừng vì mất kết nối thật, không có nút tạm dừng thủ công (đúng quy tắc strict).
- **Hộp thoại Nộp bài** (`UX-MODE-08`): `ConfirmEndExamModal` nhận `strict`, `remainingSec`. Nội dung "Đã xong 2/11. Câu 3 đang làm dở sẽ được chấm phần đã ghi." + dòng đồng hồ: strict "Đồng hồ vẫn chạy — còn 00:23."; practice "Đồng hồ và micro tạm dừng…". `useExamSubmitPause`: practice → `setExamClockPausedByModal(true)` + `suspendMicGate('exam_submit_confirm')`; strict không làm gì.
- **Nút kết thúc** (`UX-MODE-09`): header Stage không hiện "Kết thúc [Esc]" đỏ ở `exam_sim`; `Esc` vẫn mở hộp thoại.
- **IELTS P1/P3** (`UX-MODE-14`): header chỉ còn "Xong câu trả lời"; điều khiển nói duy nhất là nút mic chính. Bỏ `exam-flexible-start-btn` và nút "Chạm để bật / tắt Micro" ở header.
- **Copy** (`UX-MODE-15`): "Micro tự bật khi đến lượt nói", "Bấm micro để trả lời, bấm Xong khi trả lời xong", "Đang phát đề nghe" / "Đề nghe"; không còn VAD/PTT/.m4a. Chuỗi cứng của stepper/HSKK/storyboard/biểu đồ đã chuyển sang `t()`.
- **Stimulus** (`UX-MODE-13`): khung storyboard tự sinh có viền nét đứt, huy hiệu "Gợi ý cấu trúc — không phải đề", chữ mờ hơn; tiêu đề "Trình tự 4 tranh". `ExamQuestionItem.imageAltVi?` (schema `imageAltVi`, 1–240 ký tự) được dùng làm `alt` nếu có; chưa thêm `altVi` vào pack nào.
- **Dock** (`UX-STG-05`): nút "Gợi ý" (`stage-dock-hint-btn`, `aria-haspopup="dialog"`) ở bên trái cùng nút Chậm; bên phải Phụ đề + menu **`⋯`** (`StageDockMenu`: `role="menu"`, mũi tên, Esc đóng và không kết thúc phiên; mục "Đổi mức phụ đề", "Kết thúc phiên" — ẩn ở exam).
- **Context Rail** (`UX-STG-29`): `StageScreen` gắn `StageContextRail` (lazy; Mục tiêu + Gợi ý) thay `ObjectiveChecklistPanel` đứng riêng; `GuidedTemplatesBar` của Beginner vẫn đứng riêng (rail không bật `showTemplates`) để khung câu mẫu luôn thấy. Rail không gắn trong `exam_sim`.
- **`CoachRecastSpotlight` render đôi** (tồn đọng #7): đọc code ở gốc `4576066` chỉ còn **1** lần gắn trong `StageScreen`; thêm test `renders the Coach recast spotlight at most once` làm rào chắn.
- **Tách chunk**: `ExamControlHeader` + `Scratchpad` nay nằm trong `mode/ExamStagePanel.tsx` (`lazy()` trong `StageScreen`, chỉ tải khi `exam_sim`).
- **Schema**: `SessionRecord.reconnectPausedSec?` (int ≥ 0) và `ExamQuestionItem.imageAltVi?` (tùy chọn, mặc định vắng); backup cũ vẫn nhập được.

## 2. Mục cần sửa trong tài liệu thật

- `SPEC-UX-01` §3/§4 (Stage + Exam): strict/practice, thanh pha sticky, stepper theo cấu hình, "Đang đọc đề…", cỡ đồng hồ/đề, dock (Gợi ý + `⋯`), rail; §5: announcer chuyển pha/tiếp tục, bíp + nháy viền; bỏ chuỗi VAD/PTT/.m4a khỏi copy thí sinh.
- `SPEC-FUNC-01`: `BR-05` bổ sung "bíp phát khi gate đóng, mic mở sau khi phát xong; đồng hồ dừng khi `Reconnecting`; practice dừng đồng hồ + đóng gate khi mở hộp thoại Nộp bài; strict không"; `BR-07` ghi cue tĩnh không vào WAV.
- `SPEC-API-01` (hợp đồng nội bộ): `public/audio/exam-beep.wav` là tài nguyên `'self'`; `SessionRecord.reconnectPausedSec?`.
- `DOC-03` §2.2 (Exam Sim): mô tả `ModeShell`/`ExamPhaseBar`.
- `SPEC-QA-01`: TC bên dưới.
- `ADR-002`: không đổi (không `MediaRecorder`, cue qua cùng engine phát, mic mở sau `playStaticAudioUrl`).
- `CHANGELOG.md`:
  - `feat(exam): Exam Focus Layout — thanh pha sticky, stepper theo cấu hình, đồng hồ lớn, "Nộp bài" duy nhất (UX-MODE-01/04/05/09/10/14/15)`
  - `feat(exam): chế độ strict/practice (UX-MODE-06) và bíp bắt đầu nói không lọt WAV (UX-MODE-02)`
  - `fix(exam): đồng hồ dừng khi Reconnecting, practice dừng khi mở hộp thoại Nộp bài (UX-MODE-07/08)`
  - `feat(stage): nút Gợi ý + menu ⋯ trong dock, gắn StageContextRail (UX-STG-05/29)`
  - `perf(web): tách ExamStagePanel khỏi chunk Stage (30,7 KB → 26,8 KB)`

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất)              | Nội dung                                                                                                                                                                                                                                                                                  | File                                                                                              |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| TC-UX-EXAM-01             | Bíp phát khi gate đóng → mic mở sau khi phát xong → `activityStart`; lỗi/treo bíp không chặn; không bíp khi resume/`flexible_ptt`                                                                                                                                                         | `tests/state/ux-v2-exam-beep.test.ts`                                                             |
| TC-UX-EXAM-02             | Đồng hồ đứng và không chuyển câu khi `Reconnecting`, đếm `reconnectPausedSec`; đứng khi hộp thoại practice mở                                                                                                                                                                             | `tests/state/ux-v2-exam-reconnect.test.ts`                                                        |
| TC-UX-EXAM-03             | `buildExamSteps` (bỏ bước 0 giây, không lùi ở TOEIC Q8); `resolveExamStrictness` (beginner → practice)                                                                                                                                                                                    | `tests/state/ux-v2-exam-strict.test.ts`                                                           |
| TC-UX-EXAM-04             | Strict vs practice trên Stage (hint/transcript/ActiveClock/TPM/skip/storyboard/H), "Nộp bài" duy nhất, reading, cỡ đồng hồ, announcer chuyển pha/tiếp tục, banner nối lại, IELTS 1 điều khiển, hộp thoại strict/practice, dock Gợi ý + `⋯`, rail, Coach 1 lần, axe không serious/critical | `tests/ui/ux-v2-exam-focus.test.tsx`                                                              |
| TC-UX-EXAM-05 (chưa viết) | E2E mobile 360×740: đồng hồ + đề trong màn hình đầu ở mọi pha; reconnect giữa `speak`                                                                                                                                                                                                     | `tests/e2e/ux-v2-exam-mobile.spec.ts` — **chưa làm** (môi trường không có trình duyệt Playwright) |

## 4. Test của gói khác sửa tối thiểu (do hành vi mới; không nới assertion)

- `tests/state/sessionStore.test.ts` (thuộc WP-2.6 ở lượt này): 3 test phát mẫu giọng ngay sau `skipExamPrep()` thêm `await flushMicrotasks()` vì mic mở sau bíp (mock `playStaticAudioUrl` resolve ngay). Có thể xung đột nhẹ khi gộp với WP-2.6 — chỉ 3 dòng.
- `tests/ui/M2Features.test.tsx` (WP-2.6): (a) header IELTS không còn nút "Chạm để bật / tắt Micro" ngay cả khi `a11yTapToTogglePtt` (đảo `getByRole` → `queryByRole(...).not`), (b) badge HSKK đọc "Đang phát đề nghe" thay "Micro đã khóa".
- `tests/ui/StageScreen.test.tsx` (WP-2.1): 2 test exam dùng `await findBy…` vì panel exam nay là `lazy()`.
- `tests/e2e/m2-full-flows.spec.ts` (thuộc WP-2.5): dòng "Trả lời linh hoạt (PTT)" → "Bấm micro để trả lời, bấm Xong khi trả lời xong". Các selector `Đang đọc đề...`, `Đang trả lời`, `Chuẩn bị`, `Nộp sớm`, `Bỏ qua chuẩn bị`, `Xong câu trả lời`, `exam-countdown-timer` được giữ khớp có chủ ý để `m1-core-flows.spec.ts` (WP-2.7) không phải sửa. **Chưa chạy E2E** (không có trình duyệt Playwright trong môi trường).

## 5. Việc cần người/gói khác (file không thuộc WP-2.5)

- `src/state/sessionStore.ts` (WP-2.6): khi dựng `SessionRecord` của phiên exam, gán `reconnectPausedSec: getExamReconnectPausedSec()` (import từ `examRunner`);. Chưa nối nên trường chưa được lưu.
- `src/locales/index.ts` + `src/locales/lazy/stage.ts` (WP-3.5): chuyển `uxMode` từ eager sang `lazy/stage.ts` (thêm `import uxMode` vào `registerLocaleFragment`, đổi import ở `index.ts` thành `import type`). Entry sẽ giảm ≈ 0,9 KiB; chunk Stage còn chỗ (26,8 KB / 30 KB).
- `vite.config.ts` (WP-2.7): thêm `wav` vào `workbox.globPatterns` (hiện `**/*.{js,css,html,svg,png,ico,webmanifest}`) để `exam-beep.wav` được precache; offline lần đầu không có bíp (mic vẫn mở sau lỗi/hết 1,5 s).
- `src/ui/components/MicPttControl.tsx` (WP-2.1/3.4) — `UX-STG-12`: cần prop ẩn `SegmentedControl` chọn chế độ mic (`mic-mode-pill-group`) để đưa vào menu `⋯`; dock đã có chỗ (`StageDockMenu` nhận `items`).
- `src/ui/components/mode` `PhaseBar` (WP-1.3/3.5): thêm `timerSize`/`timerTestId` để `ExamPhaseBar` có thể quay lại dùng `PhaseBar`.
- WP-2.8 (QuickSetup/`SetupSheet`): nơi người dùng chọn `strict/practice` (`UX-MODE-06`); hiện chỉ có `settings.examStrictnessDefault`/`params.examStrictness`.

## 6. Chưa làm / chuyển đi

- **`UX-MODE-11`** (lightbox pinch-zoom ảnh đề) và **`UX-MODE-12`** (biểu đồ TOPIK dạng thanh HTML + bảng trong `<details>`) → **WP-3.5** (điểm tách cho phép). Phần cho phép làm ngay đã làm: `imageAltVi`.
- **`UX-MODE-16`** (interstitial 1,5–2 s giữa Part): chưa làm — cần hoãn chuyển câu trong `examRunner` làm lệch nhịp mọi test fake-timer của `sessionStore.test.ts` (WP-2.6). Phần chuỗi cứng của stepper/HSKK đã chuyển `t()`. Đề xuất: WP-3.5 hoặc 2.6.
- **`UX-STG-12`**: xem §5 (cần `MicPttControl`).
- **`UX-MODE-01` phần "thu Transcript thành 1 dòng" ở practice**: vẫn `max-lg:max-h-[28vh]` (test hiện có của WP-2.1 ghim giá trị); strict thì ẩn hẳn. Có thể hạ khi đổi test đó.
- **`UX-MODE-03`**: mức "không chèn lên tiếng AI đang đọc đề" chưa kiểm được (cần thiết bị thật, §7).
- Tạo mới `tests/e2e/ux-v2-exam-mobile.spec.ts`: chưa viết.
- Không đổi `PromptBuilder`/state machine; `UX-AV-03` (Exam không sửa lỗi trong phiên) giữ nguyên, là ràng buộc cho WP-2.6 `correctionLevel`.

## 7. Cần xác minh trên thiết bị thật

1. Bíp không lọt vào WAV lượt nói (nghe lại clip lượt đầu của câu) trên iOS Safari và Android Chrome; thời gian trễ từ bíp tới mic mở không làm mất âm đầu câu.
2. Đồng hồ + đề trong màn hình đầu 360×740 ở mọi pha với bàn phím ảo của Giấy nháp mở (thanh sticky có bị che không).
3. Ngắt Wi-Fi 5–10 s ở pha `speak`: đồng hồ đứng, không nhảy câu, announcer "Tiếp tục câu N · còn M:SS" đúng; TalkBack/VoiceOver đọc chuyển pha và không giẫm lên tiếng đề.
4. `prefers-reduced-motion`: không có nháy viền, thanh indeterminate đứng yên.
5. Offline lần đầu: không có tệp bíp trong precache (xem §5) nhưng mic vẫn mở.

## 8. Số đo bundle (`npm run build && npm run check:bundle`, gzip-9)

|                                  |              Gốc `4576066` |                                                                   WP-2.5 |
| :------------------------------- | -------------------------: | -----------------------------------------------------------------------: |
| Entry JS (`index-*.js`)          |                  154.344 B | 155.236 B (+892 B; chủ yếu `uxMode.json` eager — xem §5, mục `index.ts`) |
| Tổng entry (kèm `theme-boot.js`) |                  154.827 B |                    155.719 B (< trần 180 KiB; < trần kế hoạch 159.970 B) |
| Chunk `StageScreen`              | 30.699 B (sát trần 30.720) |                                                                 26.811 B |
| Chunk mới `ExamStagePanel`       |                          — |                                       6.698 B (lazy, chỉ khi `exam_sim`) |
| `public/audio/exam-beep.wav`     |                          — |                                                           4.844 B (tĩnh) |

Hạn mức kế hoạch cho WP-2.5 là 0 ở entry: vượt 892 B do `uxMode` eager (chưa có `lazy/` để không sửa file chia sẻ); đã nêu cách thu hồi ở §5.
