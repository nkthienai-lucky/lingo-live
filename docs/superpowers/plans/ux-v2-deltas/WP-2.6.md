# Delta WP-2.6 — Các chế độ Drill trên PhaseBar, OD-06, mức sửa lỗi (UX v2)

Nhánh `worktree-agent-a80043add6d8ef537` (xuất phát `4576066`). Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 2.B.
ID phủ: UX-MODE-18/19/20/21/22/23/24/25/26/27/29 (phần Việt hóa tiêu đề + chủ đề)/31/33 (các file m4 đã đổi), UX-NAV-14/15, UX-XC-08 (mốc giờ + gia hạn), UX-BM-03, UX-AV-03 (chỉ phần prompt); §0.5 #11 (một phần), #12, #14.
**Chuyển `WP-3.5` (điểm tách cho phép):** `UX-MODE-28` (chuyển pha Debate thủ công, "Lượt 3/6"), `UX-MODE-30` (`InterpretControls`: quy tắc `VI ➜ EN`, bỏ "Rollover"), `UX-MODE-32` (`isAdvancedBand` dùng chung ở `languageHelpers`; hai hàm cũ ở `DebateSetupBar` và `DebateStagePanel` vẫn tách đôi), `UX-MODE-34` (badge loại bài/thời lượng, hạ "Đánh dấu xong" ở `StudyPathPanel`). `UX-MODE-29` làm một phần: tiêu đề Việt hóa ("Nhật ký nói 2 phút", "Nói trôi 4-3-2") và chủ đề phiên (`activeScenario.titleVi`) ở slot `topic` của `PhaseBar`; ba gợi ý Diary đã vào `t()`. `DebateSetupBar`, `InterpretControls`, `StudyPathPanel` **không sửa** (còn cảnh báo `no-restricted-syntax` có từ trước).

## 1. Hành vi đổi

- **Pha `ready` cho Diary và 4-3-2 (`UX-MODE-20`)**: sau `setupComplete` runner vào `diaryState.phase = 'ready'` / `drill432State.phase = 'ready'` (`initDiaryReady`, `initDrill432Ready`): đồng hồ đứng yên ở tổng đã nhân hệ số, cổng mic **đóng**, **không** gửi `activityStart`. Action mới `startDrillSpeaking()` (store) chạy **đồng bộ** trong click "Bắt đầu nói" (`rt.drillSpeakStarter` do `liveEventHandler` gán khi nạp runner) → mở cổng + `sendActivityStart` trong cùng tick; bị bỏ qua nếu `sessionState !== 'Ready'` hoặc `!wsClient.isSetupComplete()` (gate `setupComplete` giữ nguyên, TC-05). Nhánh offline-fallback của Diary (`enterDiaryOfflineRecordingFallback`) vẫn vào thẳng `monologue` (người học đã nói trước khi mất kết nối). Reconnect khi đang `ready` giữ nguyên `ready`.
- **`PhaseBar` cho 8 thanh pha** (`UX-MODE-21/22/24/25/27`): `DiaryTimerBar`, `Drill432Panel`, `ReflexStageBar`, `RetellPhaseBar`, `PronunciationDrillPanel`, `ShadowingStage`, `DebateStagePanel` dùng `PhaseBar` + `PhaseAnnouncer` + `useTimerAnnouncer` (mốc 30/10/0 chỉ một lần, đổi pha đọc tên pha). Đúng 1 CTA primary mỗi pha; badge "Tạm dừng" + nút "Tiếp tục" cho Diary/4-3-2 (`toggleHandsFreePause`). Giữ nguyên các `data-testid` cũ, **trừ** các ô đồng hồ riêng (`diary-remaining-clock`, `drill432-clock`) nay là `role="timer"` của `PhaseBar` (test/E2E đã đổi sang `getByRole('timer')`).
- **Pronunciation (`UX-MODE-22/25`)**: nhãn bước theo `a11yTapToTogglePtt` ("Nhấn giữ…" / "Chạm nút Micro để bắt đầu…"); badge "Chấm phát âm: Đạt 3/4 · 80% tin cậy" (bỏ "AI Decision"); `pronunciation-feedback` có `data-result="pass|retry"` và màu theo kết quả; một nút "Nghe mẫu (1.0x)" + công tắc tốc độ `pronunciation-speed-toggle` thay hai nút `play-1x`/`play-slow`; ở `done` CTA primary "Kết thúc & xem Debrief" (`pronunciation-finish-btn`, gọi `endSession`).
- **Retell (`UX-MODE-22/23`)**: `retellState.elapsedSec` do runner tick (`rt.monologueTimer`, dừng khi tạm dừng mic/kết thúc, khởi động lại sau reconnect) → không reset khi remount; chữ "Đủ tối thiểu" ở 60s, "Nên kết thúc" + `data-over` ở 90s (kèm chữ, không chỉ màu; ngưỡng nhân `drillTimeExtension`); pha `qa` hiện "Câu hỏi n/2" và sau ≥ 2 lượt trả lời mới có CTA primary "Kết thúc & xem Debrief" (`retell-finish-session-btn`), trước đó chỉ có nút phụ.
- **Reflex (`UX-MODE-26`)**: "—" thay "0 ms" khi chưa có latency; trạng thái `waiting_question` ("Chờ câu hỏi từ AI…", bước "Chờ câu hỏi"); nút 8/12/20s bị khóa khi đồng hồ đang chạy, và `setReflexTimeLimitOps` bỏ qua thay đổi khi `rt.reflexTimer` đang chạy (không reset ngầm).
- **Shadowing (`UX-MODE-24`)**: bỏ nút PTT riêng (`shadowing-ptt-button`) và dòng "Dùng nút Micro chính…" chỉ hiện ở pha `ShadowingUser`; "Câu x/y" qua `progress` của `PhaseBar`; chip câu đã nhại có dấu ✓ + chữ SR "Câu n đã nhại"; "Nghe mẫu" là CTA primary của `PhaseBar`.
- **Debate (`UX-MODE-19`)**: chạm chip từ nối chỉ hiện nghĩa, **bỏ** `speechSynthesis` giữa phiên Live (mic mở, nằm ngoài cổng `isPlaying()`); stage list dùng `PhaseBar`, đổi giai đoạn được đọc `polite`.
- **OD-06 / `BR-08` (`UX-MODE-18`)**: `compileLiveSystemInstruction` với `mode='pronunciation'` và `track='beginner'` hoặc band `A0`: khối 3 không còn câu "add 1 ultra-short Vietnamese tip", khối 4 là `[4. Beginner A0 Anti-Accent-Bleed]` kèm "any Vietnamese pronunciation tip is shown as UI text only". B1 trở lên giữ nguyên chữ cũ. `feedbackVi` vẫn hiển thị trên panel.
- **`correctionLevel` theo mode (`UX-BM-03`, `UX-AV-03`)**: `CompileLiveSystemInstructionParams.correctionLevel` (store luôn truyền `resolveUxSettings().correctionLevel`, mặc định `light`). Khối `[Correction Policy]` chỉ cho **Roleplay** (recast ngầm, không ngắt, dồn Debrief; `none` = không sửa) và **Coach** (elicitation, nói lại **một** lần; `thorough` tối đa 2 lỗi/lượt, mỗi lỗi một lần). **Exam Sim** không có khối này bất kể setting. Khi cả `correctionIntensity` (thanh đối tác) lẫn policy cùng có, policy ghi "overrides any conflicting correction instruction"; `none` bỏ hẳn dòng intensity.
- **`drillTimeExtension` (§0.5 #14)**: Diary và 4-3-2 đã nhân hệ số từ `WP-2.4` (`state/drillTime.ts`); gói này thêm test bao phủ cả pha `ready` và áp hệ số cho ngưỡng Retell 60/90s. Reflex (giới hạn do người dùng chọn) và Exam **không** nhân (Exam cố định theo `BR-05`).
- **Placement (`UX-MODE-31`, `UX-NAV-14/15`)**: đóng bằng X/Esc khi đã có ≥ 1 nấc → thẻ xác nhận "Dừng bài đánh giá?" (Tiếp tục / Đóng và xóa); "Hoàn tất" chỉ bật khi có ≥ 1 lượt (hoặc đang thu), là nút phụ ở nấc 1–3 và primary ở nấc cuối; "Bỏ qua — Xếp A0" thành link "Tôi mới bắt đầu (xếp A0)"; đồng hồ đếm ngược theo `durationLimitSec`; màn kết quả có CTA chính "Nói bài đầu tiên ở {level}" (`placement-first-session-btn`, gọi `startSession()` đồng bộ trong click → `initOnUserGesture` chạy đầu tiên; ẩn khi chưa có key, kèm hướng dẫn) và "Áp dụng & Đóng" là nút phụ. Chưa làm: câu mẫu chữ cho A0, picker CEFR tự chọn.
- **§0.5 #12 (chunk Retell đến muộn)**: cờ runtime `rt.retellStoryTurnOpen` (đặt khi gửi `<read_aloud>`, xóa ở `turn_complete`/`interrupted`); `commitAiDraftTurn` cộng `storyTurnCount` khi một lượt story commit sau khi rời `listen_story`. Hạn chế còn lại: transcript đến **sau** `turnComplete` của truyện vẫn thành lượt Q&A.
- **§0.5 #11**: `startSession` và `viewPastSession` đã bị chặn khi `Evaluating` từ `WP-2.3` (`refuseWhileGrading`, có test). **`resetToIdle` chưa chặn có chủ đích**: test cũ "does not overwrite Idle back to Debrief if resetToIdle() is called while evaluateJson…" coi nó là đường hủy chấm, và `AppErrorBoundary` dùng nó để thoát lỗi. Khuyến nghị cho `WP-2.8`: các nút ở Home/`HomeSpeakingHub` (`resetToIdle()` rồi `startSession`) phải kiểm `sessionState === 'Evaluating'` trước khi gọi.
- i18n: `uxDrill.json` (lazy, đăng ký bởi `src/locales/lazy/drill.ts`, mỗi panel import trước tiên) — không đưa vào entry. `uxDrill` bỏ khỏi `index.ts` eager (chỉ còn `import type`).

## 2. Mục cần sửa trong tài liệu

- `SPEC-FUNC-01`: `BR-08` (Pronunciation A0 audio thuần ngôn ngữ đích, mẹo VI chỉ trên UI — `OD-06`); `UC` Diary/4-3-2: thêm pha `ready` và nút "Bắt đầu nói"; Retell: ngưỡng 60s/90s và CTA kết thúc; mô tả `correctionLevel` (Roleplay/Coach/Exam).
- `SPEC-UX-01` §4–§5: 8 thanh pha dùng `PhaseBar`; Shadowing bỏ PTT riêng; Debate không TTS giữa phiên; Placement xác nhận đóng + CTA "Nói bài đầu tiên".
- `SPEC-API-01`/`DOC-05` §3.1: prompt `pronunciation` A0 và khối `[Correction Policy]`.
- `SPEC-QA-01`: thêm TC bên dưới; cập nhật TC-47 (Diary/4-3-2 có pha `ready`), TC-35 (Shadowing không PTT riêng), TC-37 (Placement).
- `CHANGELOG` đề xuất:
  - `feat: pha ready cho Diary/4-3-2, đồng hồ chỉ chạy sau "Bắt đầu nói" (UX-MODE-20)`
  - `feat: 8 thanh pha Drill dùng PhaseBar, mốc 30/10/0s, badge Tạm dừng, một CTA kế tiếp (UX-MODE-21/22/24/25/26/27)`
  - `fix: Pronunciation A0 không còn mẹo tiếng Việt trong audio (BR-08, UX-MODE-18)`
  - `fix: Debate bỏ TTS trình duyệt giữa phiên Live (UX-MODE-19)`
  - `feat: mức sửa lỗi theo mode — Roleplay recast ngầm, Coach nói lại một lần, Exam không sửa (UX-BM-03)`
  - `feat: Placement xác nhận khi đóng, Hoàn tất cần ≥ 1 lượt, CTA "Nói bài đầu tiên" (UX-MODE-31, UX-NAV-14/15)`
  - `fix: lượt truyện Retell đến muộn không còn lộ chữ thành lượt Q&A (UX-MODE-17 phần còn lại)`

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| Đề xuất  | Test                                                                                         | Nội dung                                                                                                                             |
| :------- | :------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- |
| `TC-61`  | `tests/core/ux-v2-prompt-pronunciation-a0.test.ts`                                           | `pronunciation` + A0/`beginner` không có mẹo VI trong audio; B1 không đổi                                                            |
| `TC-62`  | `tests/core/ux-v2-prompt-correction-level.test.ts`                                           | `correctionLevel` Roleplay/Coach × none/light/thorough; Exam không có policy                                                         |
| `TC-63`  | `tests/state/ux-v2-drill-ready.test.ts`                                                      | `ready` đóng cổng, không `activityStart`, đồng hồ đứng; bắt đầu mở cổng + gửi; Reflex khóa giới hạn khi đang chạy                    |
| `TC-64`  | `tests/state/ux-v2-retell-elapsed.test.ts`                                                   | `elapsedSec` trong store, dừng khi tạm dừng/kết thúc                                                                                 |
| `TC-65`  | `tests/state/m4Runners.test.ts` (mới: "story chunk that arrives after finishRetellSpeaking") | chunk truyện muộn vẫn bị che, câu hỏi Q&A đầu tiên hiện                                                                              |
| `TC-66`  | `tests/ui/ux-v2-drill-phase-bars.test.tsx`                                                   | PhaseBar cho Diary/4-3-2/Reflex/Retell/Pronunciation/Debate: 1 primary, mốc 30s một lần, ngưỡng Retell, CTA kết thúc, không TTS, axe |
| `TC-67`  | `tests/ui/ux-v2-placement.test.tsx`                                                          | xác nhận đóng, Hoàn tất cần clip, CTA "Nói bài đầu tiên"                                                                             |
| cập nhật | `tests/state/sessionStore.test.ts`                                                           | Diary/4-3-2 qua `ready` + `startDrillSpeaking`; `startDrillSpeaking` trước `setupComplete` là no-op                                  |

## 4. Test của gói khác bị ảnh hưởng (KHÔNG sửa, cần chủ sở hữu cập nhật)

- `tests/e2e/m2-full-flows.spec.ts` (`WP-2.5`): ~dòng 504 `getByRole('button', { name: 'Bỏ qua — Xếp A0' })` → `'Tôi mới bắt đầu (xếp A0)'`; ~dòng 779 `shadowing-ptt-button` không còn (dùng Mic chính `mic-ptt-button`/phím Space, bỏ khẳng định `pttBtn`). Hai chỗ này **chưa chạy Playwright** (xem §7).
- `src/ui/components/AppErrorBoundary.tsx`, `HomeSpeakingHub.tsx`, `StudyPathPanel.tsx`, `MistakeBankPanel.tsx`… gọi `resetToIdle()` trước `startSession()` (xem §0.5 #11 ở trên).
- `selectMicUiState.ts` (`WP-2.1`): ở pha `ready` của Diary/4-3-2 nhãn mic vẫn là "Giữa các vòng" (`stageMic.betweenRounds`); nên thêm nhãn "Sẵn sàng — bấm Bắt đầu nói".

## 5. Bundle

- Entry JS web (gzip-9, `check-bundle`): **154.344 B → 154.516 B (+172 B ≈ +0,17 KiB)**, trong hạn mức +0,5 KiB (gốc đo bằng `git archive HEAD` + `vite build` cùng môi trường).
- **Chunk `StageScreen` vượt ngưỡng 30.720 B: 30.699 B → 30.732 B (+33 B, vượt 12 B)** nên `npm run check:bundle` báo `Chunk budget exceeded (stage)`. Nguyên nhân: danh sách `__vite__mapDeps` của 8 `lazy()` panel nay có thêm 3 tên chunk băm ngẫu nhiên (`PhaseBar`, `Button` — dùng chung với Debrief — và `drill` = locale `uxDrill`); nội dung các panel nằm ở chunk riêng, không vào Stage. Thử gom `PhaseBar`+locale vào một module chung (`drillKit`) lại tách thêm chunk (30.761 B) nên đã bỏ. **Đề nghị người tích hợp nâng ngưỡng `stage` thêm ≥ 1 KiB trong `scripts/check-bundle.mjs`** (file `WP-1.0`/`WP-3.5`), hoặc gom locale `uxDrill` vào `manualChunks` `locale-stage` ở `vite.config.ts` (không thuộc gói).
- Chunk mới: `drill` 5,7 KB (locale, lazy), `PhaseBar` 2,3 KB, `Button` 0,4 KB (cả hai đã có sẵn nhưng trước đây không ai nạp); panel lazy: Diary 2,3 KB, 4-3-2 3,7 KB, Pronunciation 14,5 KB, Retell 5,2 KB.

## 6. Lệch kế hoạch / lưu ý

- Ô đồng hồ riêng của Diary/4-3-2 bỏ testid (`diary-remaining-clock`, `drill432-clock`) vì `PhaseBar` không có prop testid cho timer (file `WP-1.3`, không sửa). Đề xuất thêm `timerTestId?` ở `PhaseBar` nếu muốn khôi phục.
- Reflex giữ chip đếm ngược `reflex-countdown` riêng (định dạng `8s`) bên cạnh `PhaseBar` (không dùng timer của `PhaseBar`) để khỏi đổi E2E hiện có.
- `PhaseBar.progress` ghép "nhãn n/m", nên "Câu hỏi n/2" của Retell nằm ngoài `PhaseBar` (testid `retell-qa-question`).
- `UX-MODE-33`: chỉ chuyển chuỗi của các file đã sửa; `DebateSetupBar`, `InterpretControls`, `StudyPathPanel` còn chuỗi cứng (cảnh báo `no-restricted-syntax` có sẵn) → `WP-3.5`.
- Khóa `uxDrill.*` cũ không dùng: không có (đã dọn); `check-locales`: 1181 khóa, 0 thiếu.
- Tên action mới `startDrillSpeaking` thay vì tái dùng `startNextDrill432Round` vì cần chạy đồng bộ trong click (module runner nạp sẵn lúc `ready`).

## 7. Cần xác minh trên thiết bị thật / chưa chạy

- iOS Safari/WKWebView: bấm "Bắt đầu nói" ở Diary/4-3-2 mở mic ngay (không trễ do `import()`); VoiceOver/TalkBack đọc `PhaseAnnouncer` ở mốc 30/10/0 không chồng tiếng AI.
- E2E Playwright (`m3-advanced-modes.spec.ts` đã sửa theo `ready` + `getByRole('timer')`; `m4-speaking-modes.spec.ts` không đổi) **chưa chạy** trong gói này; hai chỗ của `m2-full-flows.spec.ts` ở §4 sẽ đỏ tới khi `WP-2.5` sửa.
- Mốc 60/90s Retell và `drillTimeExtension ×1,5/×2` trên thiết bị thật (ngưỡng nhân hệ số).
