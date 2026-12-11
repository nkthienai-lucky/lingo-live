# Delta WP-3.3 — Tiến độ, lịch sử & động lực lành mạnh (UX v2)

Nhánh `worktree-agent-a2bcc49e25b0a698a` (xuất phát UX-2 lane A + lane B qua merge `claude/fervent-cray-9a3hkw`). Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 3.
ID phủ: UX-DBF-25 (Radar), 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41 (bản tối thiểu, xem §6), 45 (chuỗi trong file sở hữu), UX-NAV-38, UX-XC-07, UX-BM-14, UX-AV-01/02.
**Chuyển `WP-3.5`:** `UX-NAV-31` (index nhẹ catalog), `UX-NAV-34` (sheet "Tạo thêm bằng AI"), §0.5 #8 (*Cách tính*/gom cảnh báo), #9 (trích dẫn bằng chứng + ▶), #10 (`plan_primary`/retry drill theo mode). Lý do: các mục này nằm ở file của `WP-3.2` (Coaching/Diagnostics, `NextBestAction`, `useDebriefViewModel`) hoặc `CatalogBrowser`/`AiExamGeneratorModal`, tránh xung đột song song.

## 1. Hành vi đổi

- **`src/core/scoring/progressSeries.ts` (mới, thuần):** `buildBandSeries` chỉ gán band cho phiên `getEvaluationTrustLevel === 'audio'`; phiên fallback/ước lượng/chưa chấm trả điểm rỗng (`band: null`) và `fillerCount: null` ("—", loại khỏi `averageFiller`). `computeBandDelta` so với phiên audio liền trước cùng ngôn ngữ + track (`null` nếu phiên hiện tại không phải audio). `computeProgressKpis` (14 ngày vs 14 ngày trước: phút, ngày đạt mục tiêu, số phiên). `groupSessionsByPeriod` (Hôm nay / 7 ngày gần nhất / Cũ hơn). `pickDebriefCelebration` (lỗi 3/3 → đạt mục tiêu ngày do phiên này vượt → kỷ lục tốc độ với ≥ 3 phiên trước cùng ngôn ngữ+đơn vị; không có gì thì `null`).
- **`SpeakingStreakCalculator.ts`:** thêm `computeWeeklySpeakingGoal` (tuần bắt đầu thứ Hai, mục tiêu = mục tiêu ngày × 5, nghỉ 2 ngày vẫn đạt) và `describeStreakContext` (`hidden` | `counted` | `needMore`; không dùng ngôn từ mất mát).
- **`SpeakingProgressChart` (viết lại):** KPI có icon đúng nghĩa (Clock/CalendarCheck/ListChecks) và dòng Δ "so với 14 ngày trước" (kèm ▲/▼); khối **Mục tiêu tuần** (`role="progressbar"`, lời nhắn khoan dung); biểu đồ cột 14 ngày `role="group"` + `<title>`, mỗi cột là `<g role="button" tabIndex=0>` có `aria-label` (kèm "đạt mục tiêu"), vùng chạm = cả chiều rộng bước cột × chiều cao khung, dấu **✓** trên cột đạt, tooltip mở bằng hover/focus/chạm/Enter, đóng bằng **Esc** (`role="status"`), `<details>` "Xem dạng bảng" (bảng 14 ngày có cột Đạt ✓/Chưa đạt); **Xu hướng band** (`BandTrendChart.tsx`, mới): chỉ phiên audio có giá trị, phiên khác là chấm rỗng ○ nét đứt nằm ở đáy kèm chú giải, điểm focus được, có `aria-describedby` tới chú giải; biểu đồ tốc độ: hit-area chạm qua `stroke` trong suốt 20 đơn vị (bán kính chấm giữ `3` để không vỡ test cũ), dải "vùng tối ưu" theo `getCefrPaceBenchmark`, nhãn đơn vị. Bảng chi tiết 20 phiên: từ đệm "—" cho `text_fallback`.
- **Bộ lọc ngôn ngữ chung (`UX-DBF-33`):** `ProgressLanguageFilter.tsx` (mới) đặt ở đầu tab Tiến độ trong `ReviewScreen`; `SpeakingProgressChart` nhận `languageFilter`, `WeaknessRadarSvg` nhận `language` (`'all'` → dùng ngôn ngữ ưa thích + ghi chú). Khi `SpeakingProgressChart` dùng độc lập (không prop) vẫn tự có bộ lọc (giữ test cũ).
- **Radar (`UX-DBF-25/37`):** `resolveRetryTarget` — `track`/`targetBand` lấy từ phiên mới nhất cùng ngôn ngữ, nếu không có thì từ `settings` chỉ khi cùng ngôn ngữ ưa thích, còn không thì để mặc định của `startSession` (không bao giờ dùng band của ngôn ngữ khác). Nút ghi "Luyện {kỹ năng} · {chế độ} (~5 phút)".
- **Lịch sử (`UX-NAV-38`, `UX-DBF-40`):** nhóm Hôm nay/Tuần này/Cũ hơn (`h3`, tiêu đề bài thành `h4`), lọc ngôn ngữ + chế độ (`history-mode-filter`, chỉ hiện khi có > 1 chế độ), "Tải thêm 20" kèm "Đang hiển thị x / y", chip Δ band (`history-band-delta`, chỉ phiên audio có tiền nhiệm audio), nút **Nói lại** gọi `replayWithNewTwist` của `debriefActions` (khởi động lại đúng kịch bản/đề thi; với tình huống catalog thì xoay twist kế tiếp — xem §5).
- **Debrief (`UX-DBF-38/39`):** chip streak theo ngữ cảnh (`debrief-streak-chip`: "Hôm nay đã tính ✓ (ngày thứ N)" / "Nói thêm N giây để tính cho hôm nay", ẩn nếu chưa từng có). Celebration (`debrief-celebration`, `role="status"`, một dòng + icon, dùng `lingo-panel-in` nên tôn trọng `prefers-reduced-motion` và `data-motion="reduce"`) chỉ khi có lỗi 3/3, vừa đạt mục tiêu ngày (chỉ với phiên kết thúc hôm nay) hoặc kỷ lục tốc độ; `settings.celebrationsEnabled === false` tắt hẳn. Không confetti, không đếm ngược, không thông báo mất streak.
- **Home (`UX-BM-14`):** `home/WeeklyGoalLine.tsx` (mới) dưới `DailyProgress` trong `HomeSpeakingHub` (không hiện ở phiên đầu tiên).
- **Chia sẻ tóm tắt (`UX-DBF-41`, bản tối thiểu):** `debrief/ShareSummary.tsx` — `buildShareSummaryText` (chủ đề, track/mode, band **chỉ khi audio/ước lượng**, tiêu chí, ≤ 2 mẫu lỗi chỉ ghi `patternSummary`, tốc độ; **không** transcript và **không** câu của người học mặc định), `ShareSummaryPanel` (checkbox "Kèm bản ghi hội thoại" tắt mặc định, xem trước, `navigator.share` nếu có, luôn có "Tải về (.txt)" bằng Blob). 0 request mạng, không log. Nút "Chia sẻ tóm tắt" nằm cuối `DebriefScreen` (không đặt trong `<header>` vì `ux-v2-debrief-hierarchy` yêu cầu header chỉ có 1 nút), chỉ hiện khi đã có kết quả và không `Evaluating`.
- **Locale:** `uxProgress` chuyển **eager → lazy** (`src/locales/lazy/progress.ts`, nạp bởi chart, radar, lịch sử, hero, `DebriefScreen`, `ReviewScreen`, Hub tuần). Sửa tối thiểu `src/locales/index.ts` (bỏ import/đăng ký eager, thêm `import type`). Chuỗi cứng trong `SpeakingProgressChart`, `WeaknessRadarSvg`, `LibraryHistoryPanel` đã chuyển sang `uxProgress`.

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01`: tab Tiến độ (bộ lọc chung, KPI Δ, mục tiêu tuần, chart truy cập được, xu hướng band chỉ audio), Lịch sử (nhóm/lọc/Tải thêm/Δ/Nói lại), Debrief (chip streak ngữ cảnh, celebration có điều kiện, chia sẻ tóm tắt), Home (dòng mục tiêu tuần).
- `SPEC-SCORE-01` §2.2–2.3: điểm band chỉ vẽ cho `trustLevel === 'audio'`; từ đệm fallback là "—" và không vào trung bình.
- `SPEC-FUNC-01`: mục tiêu tuần = mục tiêu ngày × 5 (khoan dung); không league, không trả tiền sửa streak (`UX-AV-01/02`); chia sẻ tóm tắt chỉ client-side (`BR-35`).
- `CHANGELOG.md`: `feat(progress): biểu đồ truy cập được, xu hướng band chỉ phiên audio, KPI Δ 14 ngày, mục tiêu tuần khoan dung` · `feat(history): nhóm theo ngày, lọc chế độ, tải thêm, chip Δ band, Nói lại` · `feat(debrief): chip streak theo ngữ cảnh, celebration có điều kiện, chia sẻ tóm tắt client-side` · `fix(radar): retry drill truyền track/targetBand`.

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất) | Nội dung | File |
| :--- | :--- | :--- |
| TC-UX-PRG-01 | `progressSeries`: band chỉ audio, điểm rỗng, Δ bỏ qua fallback, KPI Δ, nhóm kỳ, celebration | `tests/core/ux-v2-progress-series.test.ts` |
| TC-UX-PRG-02 | Mục tiêu tuần theo tuần thứ Hai; chip streak ẩn/đã tính/còn N giây | `tests/core/ux-v2-progress-series.test.ts` |
| TC-UX-PRG-03 | Chart: `role="group"`, 14 cột focus được, ✓, tooltip focus/click/Esc, bảng, band hollow, "—", bộ lọc dùng chung, axe | `tests/ui/ux-v2-progress-chart.test.tsx` |
| TC-UX-PRG-04 | Radar: `resolveRetryTarget`, retry truyền `track`/`targetBand`, nhãn nút | `tests/ui/ux-v2-progress-chart.test.tsx` |
| TC-UX-PRG-05 | Lịch sử: nhóm, tải thêm 20, lọc mode, Δ chỉ audio, Nói lại, axe | `tests/ui/ux-v2-history.test.tsx` |
| TC-UX-PRG-06 | Chia sẻ: mặc định không transcript, `navigator.share`/tải file, 0 `fetch`, placeholder không thành điểm | `tests/ui/ux-v2-share-summary.test.tsx` |
| TC-UX-PRG-07 | Hero: chip streak ngữ cảnh, celebration một dòng, tắt bằng `celebrationsEnabled` | `tests/ui/ux-v2-debrief-motivation.test.tsx` |
| TC-UX-PRG-08 | E2E mobile: cột chart focus bằng bàn phím, bảng thay thế, bộ lọc chung | `tests/e2e/ux-v2-progress.spec.ts` (**chưa chạy**, theo yêu cầu không chạy Playwright) |

## 4. Số đo bundle (`npm run build && npm run check:bundle`)

- Entry JS web: trước (trên nền sau merge lane B) **143.168 B** → sau **143.170 B** gzip-9 (+2 B; trần 159.970 B). `uxProgress` chuyển lazy nên chuỗi mới không vào entry.
- Chunk: `DebriefScreen` 23.980 B, `ReviewScreen` 10.021 B (Chart/Radar/History còn lazy hơn). Entry+theme-boot 143.653 B < 184.320 B.

## 5. Ghi chú, hạn chế & chuyển giao

- **"Nói lại" từ Lịch sử** dùng `replayWithNewTwist` (có sẵn): khởi động lại cùng kịch bản/đề thi/`selectSetupAxis`; riêng phiên catalog có `situationId` thì chuyển sang twist kế tiếp, không giữ đúng twist cũ. Nếu cần "đúng y hệt" phải thêm hàm ở `debriefActions.ts` (thuộc `WP-3.2`/`3.5`).
- **`celebrationsEnabled`** đã có schema/mặc định/backup nhưng **chưa có điều khiển trong Cài đặt** (`AccessibilitySection` thuộc `WP-2.4`); đề nghị `WP-3.5` thêm công tắc "Ghi nhận khi có tiến bộ". Hiện tắt được qua dữ liệu/sao lưu.
- Khóa cũ không còn dùng: `uxDebrief.hero.streak` (chip hero nay dùng `uxProgress.streak.*`); `WP-3.5` xóa. `DailyProgress.tsx` (Home) đã có chip ngữ cảnh từ `WP-2.8`, không sửa.
- `HomeSpeakingHub` chỉ thêm `WeeklyGoalLine`; KPI Δ nằm ở tab Tiến độ.
- Chưa làm: sub-tab "Lộ trình 15 bài" khỏi Tiến độ (`UX-NAV-40`), so sánh 2 phiên trong Lịch sử (`UX-DBF-40` phần "so sánh"), vòng ngoài radar mờ Δ 5 phiên trước (`UX-DBF-32` phần radar), nút "Audio đã dọn" khi blob bị FIFO (`BR-25`), chia sẻ dạng ảnh (chỉ văn bản). `UX-DBF-41` tối thiểu đã làm theo "điểm tách cho phép"; phần ảnh/menu chia sẻ đầy đủ ở `WP-3.5`.
- 10+ cảnh báo `no-restricted-syntax` trong `SpeakingProgressChart`/`LibraryHistoryPanel`/`WeaknessRadarSvg` đã về 0 trong 3 file sở hữu.
- `tests/ui/ux-v2-debrief-hierarchy.test.tsx` (header chỉ 1 nút) giữ nguyên; nút chia sẻ vì vậy nằm cuối trang.

## 6. Chưa xác minh trên thiết bị / chưa chạy

- E2E `ux-v2-progress.spec.ts` **chưa chạy** (cổng 4173 dùng chung).
- Cần máy thật: `navigator.share` trên iOS/Android (hộp thoại hệ thống, hủy = `AbortError` không báo lỗi), tải `.txt` trên iOS Safari, chạm cột biểu đồ ≥ 24 px, đọc bằng VoiceOver/TalkBack (nhãn cột, tooltip `role="status"`).
