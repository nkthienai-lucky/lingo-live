# UI/UX Audit 03 — Màn Stage: Phiên nói trực tiếp & Warm-up

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `AUDIT-UX-03` |
| **Phạm vi** | `StageScreen`, `WarmupScreen`, `WaveformStage`, `MicPttControl`, `TranscriptPane`, `TpmGuardMeter`, `HintRescueSheet`, `SilenceNudgeBanner`, `QuickSetupBar`, `WarmupCard`, `Scratchpad`, `PhrasebookPanel`, `GuidedTemplatesBar`, `WordLookupModal`, `m4/SpeakingPartnerBar`, `m4/ObjectiveChecklistPanel`, `m4/CoachRecastSpotlight`, `useStageShortcuts`, `useHoldPttPointer`, `sessionStore`/`sessionTypes`/`sessionStateOps`, `liveEventHandler` |
| **Phương pháp** | Audit TĨNH (đọc code tại commit `c9dbda5`), không chạy dev server, không sửa source |
| **Đối chiếu** | `AGENTS.md`, `STATE-01`, `SPEC-UX-01` (§3 Breakpoints, §4 Component Matrix, §5 A11y), `DOC-03` (§2.1 Wireframe, §3 State Machine, §5 Phím tắt), `SPEC-FUNC-01` (`BR-05..07`, `BR-12..14`, `BR-26`, `BR-33`, `BR-34`) |
| **Ngày** | `2026-12-09` |

---

## 1. Tóm tắt điều hành

1. **Trạng thái "Mic có đang nghe không" bị diễn đạt sai ở nhiều chỗ**: khi AI nói ở Hands-Free, mic gate thực tế ĐÓNG (`liveEventHandler.ts:875-876`) nhưng nút mic vẫn xanh "Micro rảnh tay đang bật" (`MicPttControl.tsx:131-134,171-172`); ở Exam đang thu bài, nút lại hiển thị ổ khóa xám (`MicPttControl.tsx:62-68,264-265`). Logic "mic UI" được viết lại 3 lần, lệch nhau (UI ↔ phím tắt ↔ gate thật) — đã gây lỗi thật ở Retell Q&A.
2. **Commit gần nhất `c9dbda5` bỏ dock cố định đáy** → nút Mic giờ nằm giữa luồng cuộn, dưới transcript `42vh` + header + waveform; trên điện thoại nhỏ nó rơi ra ngoài thumb-zone/màn hình đầu, vi phạm `SPEC-UX-01 §3`. Đồng thời mất nút Chậm/R và nút Phụ đề/T trên mobile; `HintRescueSheet` vẫn dùng offset tính cho dock cũ.
3. **Khôi phục lỗi trong phiên yếu**: mất thiết bị mic/Bluetooth (`LL-AUD-306`) chỉ hiện banner có nút X, không có "Thử lại mic"; không có xác nhận khi bấm Kết thúc/Esc ngoài Exam; nhãn phím tắt "Esc: Đóng hộp thoại" sai chức năng thật.
4. **Phím Space PTT "chết im lặng"** khi focus đang ở bất kỳ nút nào khác (sau khi bấm "Dịch VI", "0.85x"…).
5. **Transcript**: mỗi từ là một `<button>` ở mọi mức (tab-stop bùng nổ, re-segment mỗi lần render), không `role="log"`, không chỉnh cỡ chữ, phiên âm ZH/KO là 1 dòng rời không căn theo chữ, mức "2: Phiên âm" vô nghĩa với EN, lỗi dịch VI bị nuốt.
6. **TTS trình duyệt (`speechSynthesis`) được phát giữa phiên Live** (Hint, Guided Templates, Coach Recast, WordLookup) ngoài `AudioEngine` → có thể lọt vào mic gate đang mở (rủi ro `BR-07`).
7. **QuickSetupBar (1004 dòng, 27 selector)** và **WarmupCard (1118 dòng, 15 `useState`)** cần tách; Warm-up có 2 CTA "Vào nói luôn"/"Bỏ qua" làm cùng một việc.
8. Ưu tiên v2: một **"Turn Indicator + Mic Dock" cố định đáy** dùng chung một selector `selectMicUiState()` dẫn xuất từ `shouldMicGateBeOpen`, transcript chiếm phần còn lại, mọi panel phụ thành bottom-sheet có quản lý mic.

---

## 2. Bảng ánh xạ `SessionState` / `ReadySubState` → UI hiện tại (từ code thực)

Nguồn: `WaveformStage.tsx:32-99,212-347`, `MicPttControl.tsx:44-137,165-182`, `StageScreen.tsx:132-136,212-218,284-297`, `TranscriptPane.tsx:252,320-347`, `SilenceNudgeBanner.tsx:26-28`, `vi.json`.

| Trạng thái | WaveformStage (orb + nhãn `aria-live=polite`) | Nút Mic (`MicPttControl`) | Header / khác | Gate thật (`shouldMicGateBeOpen`) | Nhận xét |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Idle` / `Warmup` (lỡ vào Stage) | Viền xanh lá, chấm thở, "Sẵn sàng kết nối" | Khóa xám, nhãn rơi vào nhánh cuối "Tạm dừng Micro" (`:122-124`) | — | Đóng | Nhãn mic sai ngữ cảnh |
| `Connecting` / `SetupPending` | Viền brand, vòng xoay + `Radio` pulse, "Đang kết nối Gemini Live...", phụ "Thiết lập kênh âm thanh" | Khóa, "Đang chờ máy chủ sẵn sàng..." | Clock 00:00, TPM `0 / 8,000` (`sessionStore.ts:653`) | Đóng | Transcript nói "Bắt đầu nói để hiện hội thoại..." (`vi.json:225`) — mâu thuẫn; không phân biệt Connecting vs SetupPending, không có mốc thời gian/timeout 10s |
| `Ready:Listening` (HF) | Viền xanh lá, chấm thở, "Đang lắng nghe bạn..." | Xanh lá + ring, "Tạm dừng Micro" / "Micro rảnh tay đang bật" | Chấm xanh pulse cạnh clock "Đang ghi: …" | Mở | OK; nhưng sau 8s hiện chip "Đang bí ý?" (`SilenceNudgeBanner.tsx:11`) |
| `Ready:Listening` (PTT) | Như trên "Đang lắng nghe bạn..." | Viền trung tính, "Giữ SPACE / Chạm giữ để nói" | như trên | Đóng tới khi giữ | Waveform nói "đang lắng nghe" trong khi mic đóng → sai |
| `Ready:UserSpeaking` | Đỏ, 7 thanh theo `rmsEnergy` (10Hz), "Bạn đang nói..." | PTT: đỏ "Đang nói — nhả để gửi"; HF: xanh lá; nút "Gửi AI ngay" | Clock tăng | Mở | OK; HF không đổi màu nút sang đỏ khi đang nói (chỉ `isSpeakingActive` HF khi `UserSpeaking` → có đỏ) |
| `Ready:WaitingAI` | Vàng, 3 chấm, "Đang chờ AI phản hồi..." | HF: vẫn xanh "đang bật" | — | Mở (HF) | Không có bộ đếm/độ trễ; sau 4.5s → `SilenceNudge` |
| `Ready:SilenceNudge` | Như `WaitingAI` | như trên | Banner vàng + [Mở gợi ý] [Nhắc AI trả lời] | Mở | Banner nằm dưới mic card, ngoài tầm nhìn trên mobile |
| `Ready:AiSpeaking` | Xanh dương, 7 thanh **giả lập CSS** (không theo âm lượng), "AI đang nói..." | HF: **xanh "Micro rảnh tay đang bật"** + nút nhỏ "Ngắt lời" | — | **Đóng** (`aiAudioLock`) | Sai lệch nghiêm trọng: UI nói mic bật, thực tế không nghe; giọng nói không thể barge-in |
| `Ready:ReadingPrompt` / `ExamPrep` | Xám mờ + ổ khóa, "Đang đọc đề thi..." / "Thời gian chuẩn bị — Micro đang khóa" | Khóa, "Micro tạm khóa trong pha đọc đề / chuẩn bị" | ExamControlHeader + Scratchpad | Đóng | OK, đúng `BR-05` |
| `Ready` Exam `speak` (auto) | Đỏ "Bạn đang nói..." | **Khóa xám + ổ khóa**, "Đang thu bài thi tự động" | — | Mở | Mâu thuẫn: đang ghi nhưng icon khóa/disabled |
| `Ready:Shadowing*` | Model/Compare: xanh dương; User: đỏ | Khóa trừ `ShadowingUser` | ShadowingStage | Theo PTT | OK |
| `Reconnecting` | Vàng, `RefreshCw` xoay, "Đang làm mới kết nối (giữ nguyên hội thoại)..." + chip | Khóa, nhãn rơi về "Tạm dừng Micro"/"Giữ SPACE…" | Transcript banner "Mất kết nối — nội dung đã thu vẫn được giữ" | Đóng | Không có số lần thử (max 3, `liveEventHandler.ts:40`), không nút Hủy/Kết thúc tại chỗ, không giải thích khi do đổi chế độ mic |
| `Evaluating` | Spinner brand "Đang phân tích và chấm điểm..." | Khóa, nhãn sai ngữ cảnh | — | Đóng | Không skeleton tiến độ |
| `ErrorFallback` | Thay orb bằng thẻ lỗi đỏ: tiêu đề theo `recoveryAction` + CTA (Đổi key / Tải lại / Nối lại / Thử lại / Về trang chủ) | Khóa "Micro tạm khóa do lỗi kết nối" | `End` → về Home | Đóng | Tốt nhất trong các trạng thái |
| `Ready` + `error` (non-302/303) | — | — | Banner inline: chỉ có nút "Đổi API Key" khi `SWITCH_KEY/SELECT_MODEL`, còn lại chỉ nút X (`StageScreen.tsx:316-336`) | — | `LL-AUD-304/306` (RETRY) không có hành động khôi phục |
| `Ready` + `LL-AUD-302/303` | — | Hộp lỗi đỏ dưới nút + "Cấp quyền Micro" (gọi `reconnectSession`) | — | — | Không hướng dẫn theo nền tảng (iOS Settings/Android/Chrome) |

---

## 3. Bảng phát hiện

Quy ước mức: **P0** = sai lệch trạng thái/mất chức năng lõi; **P1** = gây lỗi thao tác/khó dùng đáng kể; **P2** = cải thiện rõ; **P3** = trau chuốt. Công sức: **S** ≤ 0.5 ngày, **M** 1–3 ngày, **L** > 3 ngày.

| ID | Mức | Bằng chứng `file:dòng` | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến AGENTS.md liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-STG-01` | P0 | `liveEventHandler.ts:875-876`; `sessionStateOps.ts:143-145`; `MicPttControl.tsx:77-81,131-134,169-172`; `WaveformStage.tsx:39-43` | Hands-Free khi `AiSpeaking`/đang phát replay: gate mic ĐÓNG (đúng `BR-07`) nhưng nút mic vẫn viền xanh + "Micro rảnh tay đang bật". Người học tưởng có thể chen lời bằng giọng nói; thực tế server không nhận gì. | Thêm trạng thái hiển thị thứ 3 cho nút: **"Mic tạm đóng khi AI nói"** (icon `MicOff` mờ + vòng xanh dương). Biến nút "Ngắt lời" thành hành động chính của nút mic trong `AiSpeaking` (chạm = `bargeInAndSpeak`). Nhãn: "AI đang nói — chạm để chen lời". | S | §2.2 Mic gate `isMicGateOpen() && !isPlaying()`; §2.3 `AiSpeaking → Listening` +150ms |
| `UX-STG-02` | P0 | `MicPttControl.tsx:62-81`; `useStageShortcuts.ts:42-80`; `sessionStateOps.ts:139-179` (đặc biệt `:162-168`) | Ba bản logic "mic" độc lập: UI (`isHardDisabled`/`effectivePttMode`), phím tắt (`usesSpacePttControl`/`isExamAutoMicMode`), gate thật (`shouldMicGateBeOpen`). Lệch đã xảy ra: **Retell pha `qa` + `micMode=hands_free`** → gate chỉ mở khi `isPttPressed`, nhưng nút mic hiển thị chế độ Rảnh tay và chạm chỉ đổi `isMicPaused` → người học không thể nói bằng nút (Space thì được). | Tạo selector thuần `selectMicUiState(state) → {owner:'user'|'ai'|'system', gate:'open'|'closed'|'locked', control:'hold'|'toggle'|'handsfree'|'none', reasonVi}` đặt cạnh `shouldMicGateBeOpen` và dùng chung cho `MicPttControl`, `WaveformStage`, `useStageShortcuts`. Thêm test bảng (mode × phase × micMode). | M | §2.2, §2.4 (`BR-05`), `BR-33` |
| `UX-STG-03` | P0 | `MicPttControl.tsx:62-68,104-106,165-166,264-265` | Exam đang ở pha `speak` (auto) — đang thu bài thật — nút mic lại `disabled`, xám `opacity-60`, icon ổ khóa. Thí sinh không nhận được tín hiệu "đang ghi". | Tách `isInteractive` khỏi `isRecording`: pha speak auto → nút không tương tác nhưng hiển thị **đỏ "Đang thu — 00:32"** (icon `Mic` + chấm REC), `aria-disabled` + `aria-describedby` giải thích "tự dừng khi hết giờ". | S | `BR-05`, §2.4 |
| `UX-STG-04` | P0 | `StageScreen.tsx:255,341-453,477-480`; diff `c9dbda5` (xóa `fixed inset-x-0 bottom-0 … thumb-zone-safe`); `SPEC-UX-01 §3` | Sau commit "inline mic controls", trên mobile thứ tự là: Header (~100px) → Transcript `max-h-[42vh]` (`order-first`) → mode panels/twist/Coach spotlight → Waveform `min-h-[144px]` → Mic card. Trên máy 667px cao, nút mic ≈ 600–700px từ đỉnh, nằm sát/ngoài màn hình đầu, phải cuộn mới nói được; khi Coach/Exam/Twist card xuất hiện còn xa hơn. Vi phạm "Mic/PTT cố định trong 25% đáy + `safe-area`". Commit giải quyết được việc dock che nội dung (`pb-52`) nhưng làm mất thumb-zone. | Khôi phục **Mic Dock cố định đáy** nhưng không overlay: layout `grid-rows-[auto_1fr_auto]` với `h-[100dvh]`, transcript là vùng cuộn duy nhất ở giữa, dock là hàng cuối (không `position:fixed`) → không che nội dung, luôn trong tầm ngón cái. Waveform thu gọn thành "Turn Pill" 40px trong dock trên mobile. | M | `SPEC-UX-01 §3`; §2.2 (AudioContext trong click handler vẫn giữ nguyên) |
| `UX-STG-05` | P1 | diff `c9dbda5` (xóa `replayShortcutButton`, `rightDockButtons`); `HintRescueSheet.tsx:199-232`; `StageScreen.tsx:493-514` | Trên mobile mất nút "Chậm (R)" và "Phụ đề (T)" một chạm; "Nói lại chậm hơn" giờ chỉ nằm trong `HintRescueSheet` ở cuối cột trái. Footer phím tắt chỉ hiện `lg`. `DOC-03 §2.1` yêu cầu `[Nói chậm] [Mic] [Hint]` cạnh nhau. `MicPttControl` vẫn có `leftSlot/rightSlot` nhưng không ai truyền. | Dock v2: `[Nói chậm] [MIC] [Gợi ý]` + menu `⋯` (Phụ đề, Tốc độ 0.85x, Chế độ mic). Dùng lại `leftSlot/rightSlot`. | S | `BR-26`, `BR-33` (Slow 0.85x) |
| `UX-STG-06` | P1 | `HintRescueSheet.tsx:236` | Sheet mobile dùng `max-sm:fixed max-sm:bottom-24 max-sm:mb-36` (≈240px từ đáy) — offset tính cho dock cũ đã bị xóa → sheet lơ lửng giữa màn hình, che transcript/waveform, không backdrop, không focus trap, không `role="dialog"`, Esc đóng được nhưng chạm ngoài không. Nút đóng `min-h-9` (36px) < 44px. | Biến thành **bottom-sheet thật** (`ModalShell` variant `sheet`), neo đáy, `max-h-[60dvh]`, drag-handle, backdrop nhẹ không che dock mic; nút đóng ≥44px. | M | `SPEC-UX-01 §3` |
| `UX-STG-07` | P1 | `HintRescueSheet.tsx:302-311`; `StageScreen.tsx:80-106` | Ô "Bí từ? Tiếng Việt → Ngoại ngữ" là `<input>` trong sheet fixed: bàn phím ảo iOS/Android sẽ đẩy/che sheet; trong khi đó **mic Hands-Free vẫn mở** (chỉ WordLookup mới auto-pause) → tiếng gõ phím/lẩm nhẩm tiếng Việt bị gửi lên Live & ghi WAV. | Tổng quát hóa cơ chế auto-pause: hook `useAutoPauseMicWhile(condition)` áp cho Hint sheet khi input focus, WordLookup, Scratchpad (ngoài Exam). Dùng `visualViewport` để neo sheet trên bàn phím. | S | §2.2 (`BR-07` chỉ ghi khi gate mở) |
| `UX-STG-08` | P1 | `languageHelpers.ts:107-123`; gọi tại `HintRescueSheet.tsx:263,369`, `GuidedTemplatesBar.tsx:132`, `CoachRecastSpotlight.tsx:112-114`, `WordLookupModal.tsx:566` | "Nghe mẫu" dùng `window.speechSynthesis` NGAY TRONG phiên Live. Âm này không đi qua `AudioEngine` nên `isPlaying()` = false → gate HF vẫn mở → TTS lọt vào mic (không tai nghe), có thể kích VAD/`UserSpeaking` giả, ghi vào Turn WAV và chấm điểm sai. | Trong `sessionState==='Ready'`: (a) đóng gate tạm thời qua API store `withMicSuspended(fn)` trong thời gian `utterance.onstart→onend`; hoặc (b) phát mẫu qua `AiTurnAudioCache`/AudioEngine. Ghi chú trong `SPEC-UX-01`. | M | §2.2 (`BR-07`, cấm ghi khi đang phát) |
| `UX-STG-09` | P1 | `useStageShortcuts.ts:30-40,154-157` | Space bị bỏ qua khi `document.activeElement` là bất kỳ `button` nào ≠ mic. Sau khi chuột bấm "Dịch VI", "0.85x", "Mở gợi ý"… focus ở lại nút → giữ Space **không làm gì** (không PTT, không feedback). Lỗi im lặng nguy hiểm với người dùng desktop PTT. | Khi focus ở nút không phải mic và người dùng không điều hướng bằng bàn phím (`:focus-visible` false), vẫn coi Space là PTT (preventDefault). Hoặc `blur()` các nút phụ sau `pointerup`. Hiển thị toast nhỏ "Space đang kích hoạt nút đang chọn — nhấn Esc để trả về Mic" nếu giữ nguyên hành vi. | S | — |
| `UX-STG-10` | P1 | `StageScreen.tsx:146-157,271-281`; `useStageShortcuts.ts:136-148`; `vi.json:596` | Ngoài Exam, nút "Kết thúc phiên" và **Esc** kết thúc ngay (gọi `endSession` → Evaluating, tốn quota REST) không xác nhận. Nhãn phím tắt lại ghi "Esc: Đóng hộp thoại" → người dùng nhấn Esc để đóng Hint, nhấn thêm lần nữa là mất phiên. | Đổi nhãn: "Esc: Đóng / Kết thúc phiên". Esc lần 1 (không có dialog) → hiện popover "Kết thúc & chấm điểm? [Enter] Có · [Esc] Ở lại" (2-step), tương tự cho nút trên mobile (hold 600ms hoặc confirm). | S | `BR-15` (quota Evaluator) |
| `UX-STG-11` | P1 | `WebAudioEngine.ts:332-338`; `sessionStore.ts:1136-1152`; `StageScreen.tsx:212-218,316-336` | Rút tai nghe/Bluetooth đổi thiết bị → `track.onended` → `LL-AUD-306` (RETRY), capture bị teardown. UI chỉ hiện banner đỏ + nút X; không có "Kết nối lại micro", không có bộ chọn thiết bị. Không lắng nghe `devicechange`. | Banner lỗi có CTA theo `recoveryAction`: `RETRY` → "Bật lại micro" (gọi restart capture trong click handler), `REQUEST_MIC` → hướng dẫn theo nền tảng. Lắng nghe `navigator.mediaDevices.ondevicechange` để hiện toast "Đã chuyển sang: AirPods — dùng thiết bị này?". | M | §2.6 `AppError` chuẩn; §2.2 (không dùng MediaRecorder) |
| `UX-STG-12` | P1 | `MicPttControl.tsx:331-341`; `sessionStore.ts:2131-2235` (đặc biệt `:2226-2234`) | SegmentedControl "Rảnh tay / Nhấn giữ / Chạm bật-tắt" nằm ngay dưới nút mic, nút cao `min-h-8` (32px), chữ 11px. Đổi HF↔PTT giữa phiên gọi `resetTransportCleanly` (reconnect WS) → Waveform chuyển "Đang nối lại phiên…" không giải thích; dễ chạm nhầm trong thumb-zone. | Chuyển vào menu `⋯` của dock (hoặc long-press mic), touch target ≥44px; trước khi đổi hiện xác nhận "Đổi chế độ sẽ nối lại kết nối (~1s)"; Waveform hiển thị lý do `mic_mode_switch`. | S | `BR-33` (PTT luôn `automaticActivityDetection.disabled`) ; §2.3 gate `setupComplete` |
| `UX-STG-13` | P1 | `StageScreen.tsx:284-295`; `vi.json:33` | Header luôn ghi "Đang ghi: 00:42 Active Speaking" + chấm xanh pulse khi `Ready` — kể cả khi mic tạm dừng/AI nói. "Đang ghi" bị hiểu là đang thu âm → nhiễu với chỉ báo mic thật. | Đổi nhãn: "Thời gian nói: 00:42"; bỏ chấm pulse khỏi clock, chỉ dùng chỉ báo REC ở Mic Dock khi gate mở thật. | S | `BR-12` |
| `UX-STG-14` | P1 | `TranscriptPane.tsx:51-118,580-616`; `StageScreen.tsx:485-487` | Vì Stage luôn truyền `onWordClick`, ở MỌI mức 1–3 mỗi từ là một `<button>` → hàng trăm tab-stop, screen reader đọc "button" từng từ, mức 1 và 3 gần như trùng nhau. `new Intl.Segmenter` tạo lại trong mỗi lần render cho mọi lượt. | Mức 1–2: text thuần + chạm-giữ/double-tap để tra (event delegation bằng `caretRangeFromPoint`/Segmenter trên 1 container). Chỉ mức 3 mới tokenize; memo hóa token theo `turn.id+text`; cache 1 Segmenter/ngôn ngữ. Mỗi lượt là 1 tab-stop (`article tabIndex=0`) với phím mũi tên điều hướng từ. | M | §2.5 (`<ruby>` React, không `dangerouslySetInnerHTML`) |
| `UX-STG-15` | P1 | `liveEventHandler.ts:619-622`; `StageScreen.tsx:58`; `TranscriptPane.tsx:131-137,349-675` | `rmsEnergy` + `activeSpeakingSec` được `set` mỗi chunk 100ms (`resamplerMath.ts:2` `DEFAULT_FRAME_SIZE=1600` @16kHz). `StageScreen` subscribe `activeSpeakingSec` → khi người dùng nói, toàn bộ Stage (gồm `TranscriptPane` không memo, onWordClick inline) re-render 10 lần/giây, re-segment mọi lượt. Trên máy Android tầm trung có thể giật/tăng độ trễ cảm nhận. | Tách clock thành component nhỏ tự subscribe; `React.memo(TranscriptPane)` + `useCallback` cho `onWordClick`; memo từng `TurnBubble`. Waveform dùng `requestAnimationFrame` + ref (không qua React state). | M | §2.5 (nhẹ, < 180KB) |
| `UX-STG-16` | P1 | `TranscriptPane.tsx:337-342`; `WaveformStage.tsx:334-347` | Transcript không có `role="log"`/`aria-live`; người dùng screen reader không biết có lượt mới. Ngược lại `WaveformStage` phát `aria-live=polite` mỗi lần đổi sub-state ("Bạn đang nói…") — giọng VoiceOver/TalkBack phát ra loa trong lúc mic HF mở có thể bị thu lại như lời người học. | Transcript: `role="log" aria-live="off"` + nút "Đọc lượt AI vừa rồi" (hoặc chỉ announce sau `turnComplete && !isPlaying()`); Waveform: chỉ announce khi đổi **chủ lượt** (User↔AI↔Hệ thống), bỏ announce `UserSpeaking` (người dùng tự biết mình đang nói). | S | `SPEC-UX-01 §5`; §2.2 |
| `UX-STG-17` | P2 | `TranscriptPane.tsx:409-413,430-437`; `SPEC-UX-01 §1` | Lượt cũ `opacity-75`, cụm nút AI cũ `opacity-60` (chỉ phục hồi khi hover — mobile không có hover) → chữ phụ `--text-secondary` trên nền elevated có thể rơi dưới 4.5:1. | Dùng màu token thay opacity (`--text-primary` giữ nguyên; giảm nhấn bằng nền/viền). Kiểm tra lại tương phản bằng axe. | S | — |
| `UX-STG-18` | P2 | `TranscriptPane.tsx:459-520` | Mỗi lượt AI có 3–4 nút (1.0x, 0.85x, Dịch VI, Nghe lại) luôn hiện → nhiễu thị giác khi đang nói; `min-h-9` (36px). | Gộp thành 1 nút `⋯`/long-press mở action sheet; lượt AI mới nhất giữ 1 nút "▶ Nghe lại" lớn. | S | — |
| `UX-STG-19` | P2 | `TranscriptPane.tsx:388-404`; `sessionStore.ts:1997-2040` | "Dịch VI" gọi REST; lỗi (429/timeout/không key) bị `catch {}` nuốt — nút chỉ quay về "Dịch VI", không thông báo. | Hiện inline "Không dịch được (giới hạn API) — thử lại" với mã `LL-*`; tùy chọn "Tự động dịch lượt AI" khi Beginner. | S | §2.6 (`AppError`, không log body) |
| `UX-STG-20` | P2 | `TranscriptPane.tsx:239-250,656-663`; `LanguageRegistry.ts:415` (`en: phoneticsMode 'none'`) | Mức "2: Phiên âm" luôn hiển thị cho EN dù không có phiên âm → mức chết. Với ZH/KO, phiên âm là 1 dòng `text-xs` rời bên dưới câu, không căn với từng chữ → khó dò. | Ẩn/disable mức 2 khi `phoneticsMode==='none'` (hoặc đổi thành "IPA" nếu sau này có). ZH: render pinyin dạng `<ruby>` theo từ (pinyin-pro hỗ trợ mảng theo ký tự) khi mức 2; KO: romaja theo eojeol. | M | §2.5 (`pinyin-pro` lazy chỉ `zh`, ruby React) |
| `UX-STG-21` | P2 | `TranscriptPane.tsx:384-386,290-318`; `StageScreen.tsx:477-480` | Không có điều chỉnh cỡ chữ transcript (A−/A+), cố định 15–16px; với CJK + ruby `line-height` lớn, khung 42vh chỉ chứa ~3–4 dòng. Header pane (tiêu đề + segmented 4 mức) chiếm thêm ~80px của 42vh. | Thêm cài đặt cỡ chữ (3 bậc) lưu `AppSettings`; đưa segmented mức transcript vào menu `⋯`/phím T; header pane 1 dòng 32px. | S | — |
| `UX-STG-22` | P2 | `StageScreen.tsx:261-299`; `TpmGuardMeter.tsx:27-69`; `vi.json:263-265` | Header mobile 2 hàng với TPM "Lưu lượng phiên (TPM) 14,200 / 65,000" — thuật ngữ kỹ thuật, tốn chỗ, gây lo lắng; cảnh báo "nên kết thúc phiên sớm để bảo toàn điểm" thiếu CTA. Ban đầu hiển thị `/ 8,000` trong Connecting (`sessionStore.ts:653`). | Mobile: thu TPM thành vòng tròn 20px cạnh nút End, chỉ đổi màu ≥75%; khi cảnh báo → toast có CTA "Kết thúc & chấm" / "Tiếp tục". Ẩn TPM khi chưa `Ready`. | S | `BR-13` |
| `UX-STG-23` | P2 | `WaveformStage.tsx:56-99,355-359`; `liveEventHandler.ts:40,520-573` | `Reconnecting` không hiện lần thử (x/3), thời gian, hay nút "Kết thúc & chấm phần đã nói"; `Connecting/SetupPending` không có mốc 10s (`LL-LIVE-401`). Người dùng không biết chờ bao lâu. | Waveform/Turn pill: "Đang nối lại (2/3)…" + nút phụ "Kết thúc & chấm"; Connecting: progress 2 bước "Mở kết nối → Cấu hình phiên" với timeout hiển thị. | S | §2.3 gate `setupComplete`; `sessionResumption` |
| `UX-STG-24` | P2 | `MicPttControl.tsx:83-125`; `StageScreen.tsx:132-136` | Ở `Reconnecting`/`Evaluating`/`Idle`, nhãn nút mic rơi vào nhánh mặc định ("Tạm dừng Micro" hoặc "Giữ SPACE / Chạm giữ để nói") trong khi nút bị khóa. | Thêm nhánh nhãn cho từng `SessionState` (dẫn xuất từ `selectMicUiState`, xem `UX-STG-02`). | S | — |
| `UX-STG-25` | P2 | `MicPttControl.tsx:252-255,83-125` | `aria-pressed` kết hợp với `aria-label` thay đổi theo hành động ("Tạm dừng Micro"/"Tiếp tục thu âm") → SR đọc "Tạm dừng Micro, nút bật tắt, đã nhấn" — ngữ nghĩa kép. Ở PTT giữ, nút không có hướng dẫn bàn phím cho `Enter`. | Nhãn cố định "Micro" + `aria-pressed`; trạng thái mô tả qua `aria-describedby`. Hỗ trợ `Enter` = toggle trong chế độ hold khi focus ở nút (cho bàn phím/switch access). | S | `SPEC-UX-01 §5` (Tap-to-Toggle A11y) |
| `UX-STG-26` | P2 | `WaveformStage.tsx:292-302` | Sóng AI là animation CSS cố định, không theo âm lượng đầu ra 24kHz; khi audio thực sự đã phát xong nhưng chờ `turnComplete`+150ms, sóng vẫn nhảy → cảm giác AI "còn nói". | Lấy mức RMS từ playback node (AnalyserNode đã có trong engine hoặc tính trên chunk enqueue) và truyền qua ref; khi `!isPlaying()` nhưng chưa `turnComplete` hiển thị "AI đang hoàn tất…". | M | §2.3 (`serverTurnComplete && !isPlaying()` +150ms) |
| `UX-STG-27` | P2 | `SilenceNudgeBanner.tsx:11,27-28,62-86`; `StageScreen.tsx:459` | Chip "Đang bí ý?" bật sau 8s `Listening` cả khi người dùng chủ động tạm dừng HF hoặc đang đọc transcript; banner Nudge đặt dưới mic card (mobile ngoài màn hình). | Chỉ bật khi `gate open && !isMicPaused`; render Nudge trong Turn pill/Dock (vị trí cố định), không trong luồng cuộn. | S | `BR-14` |
| `UX-STG-28` | P2 | `StageScreen.tsx:341-345,477-480`; `DOC-03 §2.2` | Exam trên mobile: transcript (`order-first`, 42vh) đứng TRƯỚC `ExamControlHeader` và `Scratchpad`; đề thi/đồng hồ Prep bị đẩy xuống dưới. Desktop: Scratchpad nằm cột trái thay vì cột phải như wireframe. | Layout theo mode: Exam → [Đồng hồ + Đề] trên cùng, Scratchpad bottom-sheet khi `prep`, transcript thu gọn mặc định (mức 0 ở pha speak). | M | `BR-05`, `BR-21` |
| `UX-STG-29` | P2 | `ObjectiveChecklistPanel.tsx:97-102`; `CoachRecastSpotlight.tsx:138-197`; `StageScreen.tsx:389-457` | Nhiều thẻ phụ (Coach Recast, Twist "Tung biến cố!", Objectives, Guided Templates) xếp chồng cùng cột với mic → tải nhận thức cao khi đang nói; checkbox `h-4 w-4` (16px). | Gom thành "Context Rail" có tab (Mục tiêu · Gợi ý · Mẫu câu) — desktop cột phải dưới transcript, mobile bottom-sheet; chỉ 1 "spotlight" (Coach Recast) được phép nổi ngay trên Dock trong 8s sau lượt AI. Checkbox vùng chạm ≥44px. | M | — |
| `UX-STG-30` | P2 | `WarmupCard.tsx:493-503,521-530,1064-1102`; `vi.json` `warmupCard.skipCta/startLiveCta` | "Bỏ qua" và "Vào nói luôn" gọi cùng `handleStartLive` → 2 CTA trùng nghĩa, chiếm chỗ ở thanh sticky mobile 3 nút. | Giữ 1 CTA chính "Vào nói" + liên kết phụ "Về trang chủ". | S | §2.2 (giữ `startSession()` đồng bộ trong click) |
| `UX-STG-31` | P2 | `WarmupCard.tsx:450-463,493-503,318-333` | Bấm "Vào nói" khi TTS mẫu đang đọc hoặc mic-check 3s đang chạy: không `speechSynthesis.cancel()`; `stopCapture` của mic-check chạy bất đồng bộ trong cleanup unmount — tiềm ẩn chồng tiếng/đua capture lúc vào phiên. | Trong `handleStartLive`: `speechSynthesis.cancel()` + kết thúc mic-check đồng bộ (gate=false) trước `startSession()`; vẫn gọi `startSession` ngay trong click. | S | §2.2 (AudioContext đồng bộ trong click; không MediaRecorder) |
| `UX-STG-32` | P2 | `WarmupCard.tsx:88-108` (15 `useState`, 5 `useEffect`, 21 selector); `QuickSetupBar.tsx:187-217` (27 selector, logic dẫn xuất `233-324` trong thân render) | Hai component "god" khó bảo trì và khó tối ưu render; QuickSetupBar tính toán catalog/merge/sort trong mỗi render. | Tách WarmupCard: `WarmupMissionBrief`, `WarmupMicCheck` (hook `useMicCheck`), `WarmupPhraseList`/`Deck`, `WarmupCtaBar`. QuickSetupBar: hook `useSetupAxes()` (memo selector), `LanguageTrackBandPicker`, `ScenarioPicker`, `ExamPartPicker`, `PartnerSummary`, `StartCtaBar`. | L | §2.5 (bundle) |
| `UX-STG-33` | P3 | `WaveformStage.tsx:54,276-291` | Thanh sóng user scale theo `rmsEnergy*3.5` cập nhật 10Hz với `duration-75` → giật bậc; ngưỡng "Tín hiệu giọng nói rõ" `0.02` hằng số không theo noise floor `BR-12`. | Nội suy rAF; dùng ngưỡng từ `ActiveSpeakingCalculator`; thêm cảnh báo "Tiếng quá nhỏ" khi `UserSpeaking` > 2s dưới ngưỡng. | S | `BR-12` |
| `UX-STG-34` | P3 | `SpeakingPartnerBar.tsx:14-23,234-261` | Chọn giọng AI không có nút nghe thử; danh sách giọng cố định. | Nút "Nghe thử" (clip tĩnh `.m4a` ≤ 40KB/giọng trong `public/`), không gọi Live. | S | §2.5 (không bundle asset nặng) |
| `UX-STG-35` | P3 | `MicPttControl.tsx:302-328` | Nút "Ngắt lời"/"Gửi AI ngay" `min-h-10` (40px), chữ 12px, nằm dưới nhãn — khó bấm khi đang nói. | Đưa thành hành động của chính nút mic theo trạng thái (xem `UX-STG-01`), hoặc nút ≥44px cạnh mic. | S | — |

---

## 4. Wireframe Stage v2 & ma trận trạng thái → hiển thị đề xuất

### 4.1. Nguyên tắc
1. **Một nguồn sự thật**: `selectMicUiState()` dẫn xuất từ `shouldMicGateBeOpen` + `readySubState` + mode → mọi thành phần (Dock, Turn pill, phím tắt, aria) đọc chung.
2. **"Ai đang nói" luôn ở cùng một chỗ** (Turn pill ngay trên nút mic), dùng **màu + icon + chữ** (không chỉ màu).
3. **Mic Dock là hàng lưới cuối** (không overlay), luôn trong 25% đáy, `env(safe-area-inset-bottom)`.
4. **Mọi thứ phụ là sheet** (Gợi ý, Mục tiêu, Mẫu câu, Scratchpad mobile, Tra từ) và **tự tạm dừng mic HF** khi có input/TTS.

### 4.2. Mobile dọc (< 640px)

```text
+-----------------------------------------+
| EN · B1 · Roleplay      (◔ TPM)  [Kết thúc]|  ← 44px, 1 hàng
+-----------------------------------------+
| [Coach spotlight / Biến cố — nếu có, 1 dòng, thu gọn được] |
+-----------------------------------------+
|  AI ▸ "Could you walk me through why    |
|        the release slipped?"     [⋯]    |  ← vùng cuộn duy nhất (1fr)
|                                         |     role="log", cỡ chữ A−/A+
|            Bạn ▸ "Actually our API…"    |
|                    ▌(interim)           |
|                        [↓ Mới nhất]     |
+-----------------------------------------+
|  ●  LƯỢT CỦA BẠN · Mic đang nghe  00:42 |  ← Turn pill (màu+icon+chữ)
|                                         |
|   [🐢 Chậm]     (( 🎙 MIC ))    [💡 Gợi ý] |  ← Dock: mic 72px, phụ 48px
|   Rảnh tay ▾          ⋯ (Phụ đề, 0.85x) |  ← 1 dòng, menu ≥44px
+-----------------------------------------+   padding-bottom: safe-area
  Sheet (Gợi ý / Mục tiêu / Mẫu câu) trượt lên TỪ TRÊN Dock, tối đa 60dvh,
  Dock vẫn nhìn thấy; khi có input → mic HF tự tạm dừng + chip "Mic tạm dừng khi gõ".
```

Exam (mobile): hàng 2 thay bằng `[Q9/11 · Prep 00:24 ▮▮▮▯]` + thẻ đề thu gọn; Scratchpad là sheet tự mở trong `prep`, tự khóa `readOnly` ở `speak`; transcript mặc định mức 0 trong pha speak.

### 4.3. Desktop (> 1024px)

```text
+-------------------------------------------------------------------------------------+
| [EN] Everyday · B1 · Roleplay           Thời gian nói 03:18   TPM ▮▮▯▯ 22%   [Kết thúc Esc] |
+-------------------------------------------+-----------------------------------------+
|  TURN STAGE                               |  HỘI THOẠI   [Gốc|Phiên âm|Tra từ] A− A+  |
|   ( orb theo RMS thật )                   |                                         |
|   ● AI ĐANG NÓI — mic tạm đóng            |  AI ▸ …                     [▶][⋯]       |
|     Space: chen lời                       |  Bạn ▸ …                                 |
|                                           |  AI (đang nói) ▸ … ▌                     |
|   [🐢 Chậm R]  (( 🎙 ))  [💡 Gợi ý H]       |                                         |
|   Chế độ: Rảnh tay ▾                      |                                         |
+-------------------------------------------+-----------------------------------------+
|  CONTEXT RAIL (tab): Mục tiêu 1/3 · Gợi ý · Mẫu câu A0 · Coach Recast               |
+-------------------------------------------------------------------------------------+
| Space: Giữ nói / Chen lời · H: Gợi ý · R: Nói chậm · T: Phụ đề · Esc: Đóng / Kết thúc |
+-------------------------------------------------------------------------------------+
```

### 4.4. Ma trận trạng thái → hiển thị đề xuất

| Trạng thái (dẫn xuất) | Turn pill (chữ · màu · icon) | Nút Mic (hình · hành động chạm) | Phụ trợ / Live region |
| :--- | :--- | :--- | :--- |
| `Connecting` | "Đang kết nối… (1/2)" · brand · spinner | Khóa, xám, không icon REC | Transcript: skeleton 2 bong bóng mờ "Đang chuẩn bị phiên…"; announce 1 lần |
| `SetupPending` | "Đang cấu hình phiên… (2/2)" + đếm tới 10s | Khóa | Sau 10s → thẻ lỗi `LL-LIVE-401` [Thử lại] [Đổi model] |
| `Ready:Listening` + gate mở (HF) | "LƯỢT CỦA BẠN · Mic đang nghe" · xanh lá · `Mic` | Xanh lá, vòng thở; chạm = tạm dừng | Announce "Đến lượt bạn" (chỉ khi đổi chủ lượt) |
| `Ready:Listening` + PTT | "LƯỢT CỦA BẠN · Giữ để nói" · trung tính | Viền nổi; giữ = nói | — |
| `Ready:Listening` + HF tạm dừng | "Mic đang tạm dừng" · vàng · `MicOff` | Vàng; chạm = mở | Chip auto-pause nếu do Gợi ý/Tra từ |
| `Ready:UserSpeaking` | "Bạn đang nói · 00:07" · đỏ · REC | Đỏ + halo theo RMS; HF: [Gửi AI ngay] ≥44px | Không announce (tránh SR lọt mic) |
| `Ready:WaitingAI` | "AI đang suy nghĩ… 1.8s" · vàng · 3 chấm | HF: xanh mờ "vẫn nghe"; PTT: khóa mềm | Sau 4.5s → Nudge trong pill: [Nhắc AI] [Gợi ý] |
| `Ready:AiSpeaking` | "AI ĐANG NÓI · mic tạm đóng" · xanh dương · `Volume2` | Xanh dương, icon `Hand`; chạm/Space = chen lời (`bargeInAndSpeak`) | Announce "AI đang trả lời" 1 lần |
| AI phát xong, chờ `turnComplete`+150ms | "AI đang hoàn tất…" | Khóa mềm | Không đổi sang Listening trước guard |
| `ReadingPrompt` | "Đang đọc đề — nghe hết đề" · xám · `Lock` | Khóa | Timer chưa chạy (`BR-05`) |
| `ExamPrep` | "Chuẩn bị 00:24" · vàng | Khóa | Scratchpad sheet mở; announce 30s/10s/0s (`SPEC-UX-01 §5`) |
| Exam `speak` auto | "ĐANG THU BÀI · 00:32" · đỏ · REC | Đỏ, không tương tác, `aria-disabled` + mô tả | Đồng hồ `aria-live=off`, mốc assertive |
| `Reconnecting` | "Đang nối lại (2/3)… giữ nguyên hội thoại" · vàng | Khóa | [Kết thúc & chấm phần đã nói]; nếu do đổi chế độ mic: "Đang áp dụng chế độ mic mới…" |
| Mic lỗi (`LL-AUD-302/303/304/306`) | "Micro không khả dụng" · đỏ | `MicOff` đỏ; chạm = khôi phục theo `recoveryAction` | Hướng dẫn theo nền tảng + bộ chọn thiết bị |
| `Evaluating` | "Đang chấm điểm…" | Ẩn Dock | Skeleton Debrief |
| `ErrorFallback` | Thẻ lỗi thay Stage | Ẩn | CTA theo `recoveryAction` (giữ như hiện tại) |

---

## 5. Rủi ro

| Rủi ro | Tác động | Giảm thiểu |
| :--- | :--- | :--- |
| Refactor `selectMicUiState` làm lệch hành vi gate thật | Ghi WAV khi AI phát (vi phạm `BR-07`) hoặc mất lượt nói | Selector chỉ ĐỌC; không đổi `shouldMicGateBeOpen`; test bảng mode×phase×micMode + giữ nguyên test `TC-09..14` |
| Dock grid `100dvh` trên iOS Safari (thanh URL co giãn, bàn phím ảo) | Dock nhảy/che nội dung | Dùng `dvh` + fallback `svh`; `visualViewport` cho sheet có input; xác minh thiết bị thật |
| Chạm nút mic để barge-in khi AI nói | Chạm nhầm cắt lời AI | Yêu cầu giữ 300ms hoặc double-tap cho barge-in trên mobile; Space giữ nguyên trên desktop |
| Đóng gate khi phát TTS mẫu | Bỏ lỡ lời người dùng nói chồng | Chỉ đóng trong thời lượng utterance; hiển thị chip "Đang phát mẫu — mic tạm đóng" |
| Xác nhận Kết thúc phiên | Thêm 1 bước cho người dùng thành thạo | Esc→Enter nhanh; có thể tắt trong Settings |
| Tách `QuickSetupBar`/`WarmupCard` | Hồi quy E2E (`data-testid`) | Giữ nguyên `data-testid`, tách dần theo từng PR nhỏ |
| Giảm re-render (memo) | Bỏ sót cập nhật interim/draft | Snapshot test TranscriptPane với stream giả lập |
| Thay đổi hành vi/nhãn | Phải cập nhật `SPEC-UX-01` §3–§5, `DOC-03` §2.1/§5, `CHANGELOG.md` | Theo Definition of Done của `AGENTS.md` §3 |

---

## 6. Cần xác minh bằng mắt / thiết bị thật

1. **Vị trí nút mic sau `c9dbda5`** trên iPhone SE (667px), iPhone 15, Android 360×780 ở từng mode (roleplay, coach có Recast, exam TOEIC, beginner có Guided Templates): mic có nằm trong màn hình đầu không (`UX-STG-04`).
2. **`HintRescueSheet` trên mobile** (`bottom-24 mb-36`): vị trí thực, có che transcript/mic không; khi focus ô dịch nhanh, bàn phím ảo iOS/Android đẩy sheet ra sao (`UX-STG-06/07`).
3. **TTS `speechSynthesis` lọt mic** khi dùng loa ngoài ở HF: có kích `UserSpeaking`/ghi vào Turn WAV không (`UX-STG-08`); và VoiceOver/TalkBack đọc trạng thái có bị thu lại không (`UX-STG-16`).
4. **Rút tai nghe / chuyển Bluetooth HFP** giữa phiên (Chrome Android, Safari iOS, Capacitor): `track.onended` có bắn, UI còn đường khôi phục nào ngoài Kết thúc (`UX-STG-11`); liên quan `Gate M3-Device`.
5. **Space sau khi click chuột vào nút khác** trên Chrome/Firefox/Safari desktop & Tauri (`UX-STG-09`).
6. **Retell pha Q&A với `micMode=hands_free`**: chạm nút mic có mở được lượt nói không (`UX-STG-02`).
7. **Hiệu năng render** khi nói liên tục 60s với transcript 30+ lượt ZH/JA trên Android tầm trung (React Profiler, `UX-STG-14/15`).
8. **Tương phản** lượt cũ `opacity-75`/`opacity-60` trên dark & light (axe/Lighthouse, `UX-STG-17`).
9. **Ai nói trước khi vào `Ready`** (AI chào mở đầu hay chờ người học): UI đang hiển thị "Đang lắng nghe bạn..." — cần xem hành vi thực tế từng mode để quyết định cue "Bạn nói trước" hay "AI sẽ mở lời".
10. **Đổi chế độ mic giữa phiên** (HF↔PTT) → reconnect: thời gian thực tế, có mất lượt/handle không, UI hiển thị gì (`UX-STG-12`).
11. **PTT chạm rất nhanh (< 200ms)** trên mobile: có tạo lượt rỗng `LL-AUD-307` gây nhiễu transcript/Debrief không.
12. **`prefers-reduced-motion`**: các animation `animate-spin`, `lingo-wave`, `lingo-breathe` đã có `motion-reduce:animate-none`; xác nhận thực tế trên iOS "Giảm chuyển động" và Android "Xóa hoạt ảnh".
13. **Ruby JA ở mức 3 (chạm tra từ)**: `<ruby>` bọc trong `<button>` có căn dòng/line-height 2.1 đúng trên Safari/WebView Android không.
