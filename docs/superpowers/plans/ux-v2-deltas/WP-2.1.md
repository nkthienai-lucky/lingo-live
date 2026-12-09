# Delta WP-2.1 — Mic, lượt nói & khung Stage (UX v2)

Nhánh `feat/ux-2-screens`, gốc `b79028b`. Chưa commit, chưa chạy Playwright. Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 2.A.

## 1. Hành vi đổi

- **`selectMicUiState` là nguồn duy nhất cho mic/lượt** (`UX-STG-02`). Thêm `kind` `waiting_ai` (`WaitingAI`/`SilenceNudge`, chỉ hiển thị) và `ai_finishing` (`AiSpeaking` + `aiFinishing`), cùng `turnOwner` (`user|ai|system`), `icon` (`mic|mic_off|lock|link`, cho WCAG 1.4.1), `pillKey`, `canBargeIn`. Cổng mic vẫn do `shouldMicGateBeOpen` tính; bảng ma trận cũ (state × mode × micMode × AI) vẫn xanh. `MicUiInput` thêm `aiFinishing`.
- **Trường store chỉ để hiển thị (không đọc trong `shouldMicGateBeOpen`)**: `aiFinishing` (đặt khi `onPlaybackDrained` mà vẫn `AiSpeaking`, xóa khi có chunk audio mới), `reconnectAttempt` (1..3), `reconnectReason` (`network|mic_mode_switch|direction_swap|tpm_rollover`; đặt ở `handleAttemptReconnect`/`resetTransportCleanly`, xóa khi `setup_complete` sau reconnect). Guard 150ms `AiSpeaking → Listening` giữ nguyên.
- **`restartMicCapture()`** (store): gọi `adapters.audio.startCapture` **đồng bộ** trong click (giữ user-gesture cho `AudioContext.resume()`), xóa `LL-AUD-306` khi xong, `syncMicGate` (không bao giờ mở cổng khi AI đang giữ khóa). Lỗi thì giữ lỗi mới.
- **Đổi thiết bị âm thanh**: `onRouteChange` (đã có trong port) → toast info không kèm tên thiết bị (riêng tư). Native `devicechange` chưa làm (điểm tách).
- **Nút mic**: khi AI nói (hands-free) chạm = `bargeInAndSpeak`; touch/pen phải giữ ≥ 300ms (chạm nhanh → toast hướng dẫn); chuột/bàn phím tức thì. **Bỏ nút "Ngắt lời" rời** (`mic-barge-in-btn` biến mất). "Gửi AI ngay" cao ≥ 44px. `Enter` trên nút ở chế độ giữ = bật/tắt PTT. Hands-free bỏ `aria-pressed` (nhãn đã là hành động); `aria-describedby` trỏ dòng trạng thái phụ. **`aria-label` vẫn là nhãn trạng thái** (không đổi thành cố định "Micro" như audit `UX-STG-25`) vì `M4SpeakingModes.test.tsx` và nhãn E2E dựa vào nó — xem §6.
- **Đổi chế độ mic giữa phiên**: Rảnh tay ↔ PTT hỏi xác nhận "nối lại kết nối (~1 giây)" (`MicModeSwitchConfirm`, `alertdialog`, đóng cổng mic bằng `suspendMicGate('mic_mode_confirm')`); Nhấn giữ ↔ Chạm bật-tắt áp dụng ngay (không reconnect). Các nút ≥ 44px. Waveform/Pill hiện lý do khi `Reconnecting` vì `mic_mode_switch`.
- **Khôi phục mic**: `LL-AUD-306` → khối cạnh nút mic với CTA "Bật lại micro" (không còn banner inline trùng). `LL-AUD-302` + `navigator.permissions.query` = `denied` → hướng dẫn theo nền tảng (iOS/Android/Safari/Chrome) và CTA "Tôi đã cấp quyền, thử lại" (thay "Cấp quyền Micro" vì trình duyệt không hỏi lại). Chưa `denied` → CTA cũ. Phần "Mở cài đặt" native chưa làm.
- **Turn Pill** (`stage/TurnPill.tsx`, 40px, trong dock, trên nút mic): chủ lượt + icon hình + chữ; `Connecting/SetupPending` hiện 2 bước + đếm `x/10` giây; `Reconnecting` hiện "Đang nối lại (x/3)" + "Kết thúc & chấm phần đã nói" (≥ 44px; ẩn khi `mic_mode_switch`). Vùng `aria-live="polite"` duy nhất của lượt nằm ở đây: chỉ khi **đổi chủ lượt**, debounce 400ms, không announce `user_speaking`; `srAnnouncements` `off` tắt, `short` (mặc định) "Đến lượt bạn/Đến lượt AI", `full` đọc nhãn Pill.
- **WaveformStage** đọc selector; bỏ `aria-live` và `aria-label` động; `aria-label` tĩnh "Trạng thái lượt nói"; thanh sóng người dùng cập nhật qua ref + `requestAnimationFrame` có làm mượt (không qua React state); cảnh báo "Tiếng quá nhỏ" khi `UserSpeaking` > 2s dưới `MIN_SPEECH_THRESHOLD`; `ai_finishing` hiện "AI đang hoàn tất…" và sóng AI đứng yên; ở mobile (`< lg`) orb ẩn (`max-lg:hidden`), Pill thay thế; nhánh `ErrorFallback` vẫn hiện đầy đủ ở mọi cỡ.
- **Header**: đồng hồ tách thành `ActiveClock` (subscribe `Math.floor(activeSpeakingSec)`), nhãn "Thời gian nói: 00:42", bỏ chấm pulse. `TranscriptPane` bọc `memo` ở chỗ gọi (không sửa file, `onWordClick`/`headerAction` ổn định). Đo bằng Profiler: 10 khung `activeSpeakingSec`+`rmsEnergy` → ≤ 2 commit; chỉ `rmsEnergy` → 0 commit.
- **Kết thúc phiên**: `Esc` và nút header (khi `Ready`/`Reconnecting`, không phải `exam_sim`, `confirmEndSession !== false`) mở `EndSessionConfirm` (`alertdialog`, focus vào "Kết thúc & chấm", Enter xác nhận, Esc ở lại, `suspendMicGate('end_session_confirm')`). `exam_sim` giữ `ConfirmEndExamModal` cũ; `Connecting`/`Evaluating`/`ErrorFallback` không đổi. Nhãn footer "Esc: Đóng / Kết thúc phiên".
- **Phím tắt**: Space với focus ở nút khác **không** `:focus-visible` (vừa click chuột) vẫn là PTT (preventDefault); nút được focus bằng bàn phím giữ Space cho chính nó. Mọi dialog `aria-modal="true"` trong DOM chặn phím tắt Stage. `singleKeyShortcuts=false` → H/R/T vô hiệu, `Alt+H/R/T` (đọc `event.code`) hoạt động; nhãn footer/dock đổi sang `Alt+…`. Mặc định `true` (không đổi hành vi cũ).
- **TPM** (`UX-STG-22`): ẩn khi chưa `Ready`; mobile là vòng 20px (`role="img"`, `data-level`), thanh số liệu từ `sm`; cảnh báo ≥ 75% có "Kết thúc & chấm" / "Tiếp tục" (≥ 44px). Không còn chuỗi thuật ngữ trên mobile.
- **`SilenceNudgeBanner`**: chip "Đang bí ý?" chỉ khi cổng mic mở thật (đọc `micGateOpen` từ selector; không hiện khi tạm dừng hoặc PTT chưa giữ), render trong dock (vị trí cố định), nút ≥ 44px, nhãn phím theo `singleKeyShortcuts`.
- **INFO** (`LL-AUD-307/308`…) trên Stage là pill tự ẩn sau 4s, `position:absolute` (không chiếm layout), `role="status"`; mã khác giữ banner có nút đóng.
- Chỗ chừa cho `WP-2.2`: comment `StageContextRail` trong cột cuộn của `StageScreen`; `SilenceNudgeBanner` đã rời cột đó (nằm trong dock).

## 2. Mục cần sửa trong tài liệu thật

- `SPEC-UX-01`: §3 Stage (dock = Turn Pill + nút mic; orb ẩn ở mobile; TPM vòng), §4 bảng trạng thái mic (thêm `waiting_ai`, `ai_finishing`, chủ lượt, icon, chen lời bằng chạm/giữ 300ms), §5 phím tắt (Space vs `:focus-visible`, `singleKeyShortcuts`, `Alt+H/R/T`, Esc = hỏi trước khi kết thúc), §5 a11y (vùng live theo chủ lượt, `srAnnouncements`, Enter trên PTT), mục lỗi mic (hướng dẫn theo nền tảng, "Bật lại micro").
- `DOC-03` §2.1–§2.2: màn Stage (Turn Pill, `EndSessionConfirm`, `MicModeSwitchConfirm`, đồng hồ "Thời gian nói").
- `SPEC-FUNC-01`: ghi `restartMicCapture`, trường hiển thị `aiFinishing/reconnectAttempt/reconnectReason` (không ảnh hưởng `BR-07`), `confirmEndSession`/`singleKeyShortcuts`/`srAnnouncements` được Stage đọc, đổi mic mode HF↔PTT reconnect ~1s (BR-33).
- `SPEC-ERR-01`: `LL-AUD-306` có CTA "Bật lại micro" tại nút mic; `LL-AUD-302` có nhánh `denied`; INFO trên Stage là pill 4s.
- `SPEC-QA-01`: thêm TC dưới đây.

## 3. Dòng CHANGELOG đề xuất

- `feat: Turn Pill, trạng thái waiting_ai/ai_finishing và chủ lượt từ selectMicUiState; Waveform đọc selector và vẽ mức vào qua rAF (UX-STG-02/04/33, UX-BM-01)`
- `feat: chạm nút mic khi AI nói để chen lời (giữ 300ms trên cảm ứng), bỏ nút "Ngắt lời" rời (UX-STG-01/35, UX-BM-09)`
- `feat: xác nhận kết thúc phiên (Esc/nút) và xác nhận đổi chế độ micro; đóng cổng mic khi hộp thoại mở (UX-STG-10/12)`
- `feat: "Bật lại micro" cho LL-AUD-306, hướng dẫn quyền mic theo nền tảng, toast đổi thiết bị âm thanh (UX-STG-11, UX-XC-28)`
- `fix: Space vẫn là PTT khi focus ở nút do chuột (UX-STG-09); phím tắt một phím tắt được, Alt+H/R/T (UX-XC-03)`
- `perf: tách ActiveClock, memo TranscriptPane, rmsEnergy qua ref — Stage không render lại theo từng khung (UX-STG-15, UX-XC-35)`
- `fix: header "Thời gian nói" không còn "Đang ghi"; TPM thành vòng trên mobile, ẩn khi chưa Ready, cảnh báo có CTA (UX-STG-13/22)`
- `fix: announce theo chủ lượt, bỏ aria-live/aria-label động của Waveform, tùy chọn srAnnouncements (UX-STG-16, UX-XC-15)`
- `fix: chip "Đang bí ý?" chỉ khi cổng mic mở; INFO là pill tự ẩn (UX-STG-27, UX-XC-32)`

## 4. TC mới đề xuất (đánh số khi gộp, tránh trùng các gói khác)

| Gợi ý  | File                                                                | Nội dung                                                                                                                                                                                                                                               |
| :----- | :------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-A` | `tests/state/selectMicUiState.test.ts` (mở rộng)                    | `waiting_ai`, `ai_finishing`, `turnOwner`, `icon`, `pillKey` có trong từ điển, `canBargeIn`                                                                                                                                                            |
| `TC-B` | `tests/ui/ux-v2-turn-pill.test.tsx`                                 | Pill, announcer (đổi chủ lượt, debounce 400ms, không `user_speaking`, `off/short/full`), 2 bước kết nối + đếm, `x/3` + "Kết thúc & chấm", lý do `mic_mode_switch`, `ActiveClock`, Waveform không `aria-live`, "Tiếng quá nhỏ", chip bí ý theo cổng mic |
| `TC-C` | `tests/ui/ux-v2-stage-render-count.test.tsx`                        | Profiler ≤ 2 commit / 10 khung                                                                                                                                                                                                                         |
| `TC-D` | `tests/state/ux-v2-mic-recovery.test.ts`                            | `restartMicCapture` đồng bộ, lỗi giữ, không mở cổng khi AI khóa, `aiFinishing`, toast route                                                                                                                                                            |
| `TC-E` | `tests/ui/MicPttControlState.test.tsx` (mở rộng)                    | chen lời (chuột/giữ 300ms/PTT không), Enter PTT, aria, xác nhận đổi mode, "Bật lại micro", hướng dẫn 4 nền tảng                                                                                                                                        |
| `TC-F` | `tests/ui/StageShortcutsMicUi.test.tsx` (mở rộng)                   | Space/`:focus-visible`, `singleKeyShortcuts` + `Alt+`                                                                                                                                                                                                  |
| `TC-G` | `tests/ui/ux-v2-stage-screen.test.tsx`                              | Esc/nút xác nhận kết thúc, `confirmEndSession=false`, `suspendMicGate`, dock có Pill, INFO pill, `LL-AUD-306` một lần, nhãn Alt, TPM vòng/CTA                                                                                                          |
| `TC-H` | `tests/e2e/ux-v2-stage-mic.spec.ts` (mobile 360×640, **chưa chạy**) | Pill + mic trong màn đầu, mic ≥ 44px, 2 bước kết nối, TPM vòng/CTA, Reconnecting `x/3`, xác nhận kết thúc                                                                                                                                              |

## 5. Bundle (entry JS web, gzip-9, `npm run build && npm run check:bundle`)

Đo cô lập trên worktree sạch tại `b79028b` + chỉ file của gói này: entry **`154.635 B` → `156.252 B` (+1.617 B ≈ +1,58 KiB)**, vượt hạn mức +0,5 KiB khoảng 1,1 KiB. Chunk Stage `25.257 B` → `28.629 B` (+3,3 KiB; trần 30 KB còn 1,4 KB). Gần như toàn bộ phần tăng ở entry là chuỗi `uxMic.json` (4,6 KB thô / 1,9 KB gzip riêng lẻ) vì mọi fragment được import tĩnh; phần còn lại là `restartMicCapture`/`onRouteChange`/toast trong `sessionStore` và `KIND_DEFAULTS` của selector. Chuỗi chỉ Stage dùng (xác nhận, hướng dẫn quyền, twist) là ứng viên cho nạp fragment theo chunk nếu cần giảm. Đo trên cây làm việc chung (có việc dở của gói khác): entry `162.511 B`, tổng `162.994 B` — **vượt trần UX v2 `159.970 B`** nhưng do cộng dồn các gói song song; người tích hợp cần xem lại ngân sách.

## 6. Lệch kế hoạch / quyết định an toàn

- `UX-STG-25`: không đổi `aria-label` thành "Micro" cố định (làm vỡ `M4SpeakingModes.test.tsx` thuộc `WP-2.6`, `M2Features`, nhãn E2E). Thay bằng bỏ `aria-pressed` ở hands-free, thêm `aria-describedby` và Enter-PTT.
- Fragment `stageMic`/`shortcuts` bị `tests/locales/ux-v2-fragments.test.ts` khóa giá trị (573 cặp) nên **không sửa giá trị cũ**; văn bản mới dùng khóa mới trong `uxMic` (`uxMic.aiSpeakingBargeIn*`, `uxMic.shortcuts.escape`). Khóa cũ `stageMic.aiSpeakingMicClosed/aiSpeakingSub`, `shortcuts.escape`, `screens.stage.activeClock` thành "không dùng" (xóa ở `WP-3.5`).
- Xác nhận kết thúc áp cho cả nút header (audit nêu mobile), không chỉ Esc như mục TDD (3) của kế hoạch. Hệ quả: 14 chỗ E2E có sẵn bấm "Kết thúc phiên" nay đi qua `tests/e2e/helpers/endStageSession.ts` (bấm xác nhận nếu hộp thoại hiện).
- Chuỗi E2E `Đang ghi: 00:0x Active Speaking` đổi thành `Thời gian nói: 00:0x` (3 chỗ).
- `onRouteChange` của port được dùng cho toast đổi thiết bị; **không** thêm `onDeviceChange` vào `ports.ts`/`WebAudioEngine` (adapter web hiện chưa phát `onRouteChange` từ `devicechange` — cần thêm khi làm phần native/`WP-3.4`; hiện toast chỉ chạy với adapter phát route).
- `WebAudioEngine.ts`/`ports.ts` không sửa (không có RMS đầu ra vì `UX-STG-26` thuộc `WP-3.4`).
- `SilenceNudgeBanner` ở chế độ `SilenceNudge` (nhắc AI) cũng nằm trong dock thay vì cột cuộn.
- Mức chạy lệch: `HintRescueSheet` nay do `WP-2.2` đổi → `StageScreen.test.tsx` "renders HintRescueSheet mobile drawer classes" đỏ không thuộc gói này.

## 7. Cần xác minh trên máy thật

- iOS Safari/WKWebView: "Bật lại micro" sau khi rút tai nghe (resume `AudioContext` trong click), PTT/chen lời bằng giữ 300ms, vùng live không bị thu lại ở Hands-Free, thanh sóng rAF trên máy yếu.
- Chrome Android: `:focus-visible` sau chạm vào nút phụ rồi giữ Space (bàn phím rời); `navigator.permissions.query('microphone')` = `denied` hiện đúng hướng dẫn.
- Rút/cắm Bluetooth giữa phiên: `track.onended` → `LL-AUD-306` → khôi phục; toast đổi thiết bị (cần adapter phát `onRouteChange`).
- Đổi HF↔PTT giữa phiên: thời gian reconnect thực tế và không mất lượt (mục D của audit).
- Chạy `tests/e2e/ux-v2-stage-mic.spec.ts` trên `mobile-chromium`/`mobile-webkit` và toàn bộ E2E desktop (đã sửa 14 chỗ kết thúc phiên, 3 regex đồng hồ) — chưa chạy ở gói này.
- Layout 360×640: Pill + mic nằm trong màn đầu ở roleplay/coach/exam (header 2 hàng + dock ≈ 215px).

## 8. Test của gói khác bị ảnh hưởng

- Sửa theo ý nghĩa mới (thuộc danh sách sở hữu): `tests/ui/StageScreen.test.tsx` (Esc → xác nhận rồi kết thúc), `tests/ui/MicPttControlState.test.tsx` (nhãn chen lời), `tests/state/selectMicUiState.test.ts` (khóa nhãn mới).
- Không thuộc gói, đang đỏ do công việc song song (không sửa): `HintRescueSheet` mobile drawer (`WP-2.2`), nhiều test Debrief (`WP-2.3`), `HomeAndVault`/`M2Features` (BYO/Cloud sync — `WP-2.4`), `appStore.test.ts` (`WP-2.4`).

## 9. Sửa sau review (lượt 2.A)

- **P1-1 Esc trong hộp thoại đổi chế độ mic kết thúc phiên:** nhánh Esc của `useStageShortcuts` chạy trước kiểm hộp thoại; `useDialogFocus` đã đóng hộp thoại (gọi `preventDefault`) rồi listener window vẫn `requestEnd()`. Nay bỏ qua khi `event.defaultPrevented` hoặc còn `[aria-modal="true"]` trong DOM (Esc không có hộp thoại vẫn mở EndSessionConfirm). Test: `ux-v2-stage-screen.test.tsx` (`it.each` `confirmEndSession` true/false, đỏ trước: mở thêm hộp thoại kết thúc / gọi `endSession`).
- **P2-c Toast đổi thiết bị:** nút "Bật lại micro" chỉ có khi `LL-AUD-306`, nên sửa copy `uxMic.deviceChanged` cho đúng sự thật ("kiểm tra tai nghe/micro rồi nói lại"), test khẳng định không nhắc nút. `WebAudioEngine` gộp chuỗi `devicechange` trong 500 ms thành một sự kiện route (fake timers; hủy khi dispose/ngắt).
- **P2-f haptics:** helper `src/state/haptics.ts` (`vibrateShort`, 10 ms, tôn trọng `hapticsEnabled`, no-op khi không có `navigator.vibrate`). Gọi khi `isPttPressed` đổi (một `subscribe` trong `sessionStore`, phủ chuột/Space/chạm-bật-tắt) và khi chen lời (`bargeInAndSpeak`). Test `ux-v2-haptics.test.ts` + một case trong `sessionStore.test.ts`.
- Bundle sau sửa: entry `154.349 B`, `StageScreen` `30.620 B`.

## Sửa sau CI WebKit (dock desktop)

- Nguyên nhân: dock mic cao ~240 px ở ≥ lg làm vùng nội dung Stage chỉ còn ~249 px, thẻ thi (cao ~922 px) cuộn trong cột cuộn nằm trong lưới cuộn. Trace CI WebKit: `pointerdown`/`mousedown` trúng nút "Bỏ qua chuẩn bị" nhưng `mouseup` rơi vào đoạn văn Cue Card (nội dung trượt ~87 px), nên không có `click`.
- Sửa: ở ≥ lg dock là `flex-row flex-wrap` (Turn Pill | mic + slot | nhãn | chế độ micro); banner im lặng và các khối lỗi mic vẫn chiếm cả dòng. Mobile giữ cột dọc.
- Test: `tests/e2e/ux-v2-stage-desktop-dock.spec.ts` (1280×720: dock ≤ 150 px, vùng cuộn không tràn, log ≥ 160 px). Chunk `StageScreen` 30.719 B (trần 30.720 B).
