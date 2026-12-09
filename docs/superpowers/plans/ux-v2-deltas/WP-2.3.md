# Delta WP-2.3 — Debrief v2 (thứ bậc, trung thực, Next Best Action, chờ chấm)

Nhánh `feat/ux-2-screens`, chưa commit. Người tích hợp gộp vào tài liệu thật ở cổng 2. Không chạy Playwright/dev server nên `tests/e2e/ux-v2-debrief.spec.ts` và hai spec đã sửa **chưa được chạy**.

## 1. Hành vi đổi

- **Thứ bậc (UX-DBF-10, 11, 12, 43):** thứ tự trang: header (1 nút phụ "Về trang chủ") → hero (điểm + mức tin cậy + khoảng cách tới mục tiêu + 1 câu nhận xét + 1 chip cảnh báo + "Cách tính" + chỉ số nói + tác động hôm nay) → tối đa 2 lỗi chính → Next Best Action → tóm tắt theo chế độ → accordion "Nâng câu" → accordion "Điểm theo tiêu chí" (kèm "Chi tiết kỹ thuật") → accordion "Nghe lại giọng mình". Header không còn "Luyện buổi mới" và "Mở Sổ lỗi sai" (trùng nút Home, tranh CTA chính). Trên Debrief chỉ có đúng 1 `button.ll-btn--primary`.
- **Hero (UX-DBF-10, 15, 43):** KPI (active speaking, tốc độ, từ đệm) hạ xuống hàng nhỏ "Chỉ số nói"; ring chỉ vẽ khi điểm thật từ audio (`trustLevel === 'audio'`) và có tiến độ ước được (`estimateRingProgressPct` mặc định `null`, không bịa); bản ước lượng/placeholder không vẽ ring. Từ đệm khi chấm bằng chữ hiện `—` kèm câu giải thích thay vì dấu gạch trơ. Câu nhận xét đầu = câu đầu của `audioPronunciationNotesVi` (chỉ khi chấm audio); phần còn lại nằm trong accordion tiêu chí.
- **Cảnh báo (UX-DBF-08, tối thiểu):** hero chỉ hiện 1 chip theo ưu tiên mẫu nhỏ (`partialSampleWarning`) > lệch hiệu chuẩn (`calibrationDivergenceVi`) > phạt kính ngữ TOPIK; các cái còn lại chuyển vào "Cách tính".
- **Cách tính (UX-DBF-05, tối thiểu; UX-BM-05, UX-AV-05):** `<details>` dưới điểm: IELTS in phép tính trung bình + quy tắc làm tròn thật; TOEIC/HSKK/TOPIK/BJT mô tả thang; nêu tiêu chí yếu nhất; luôn ghi "Ước lượng bởi AI, không phải điểm chính thức". Placeholder/unscored chỉ giải thích vì sao chưa có điểm. Không đổi công thức chấm.
- **Lỗi chính (UX-DBF-09, 11):** xếp theo số lần xuất hiện trong Sổ lỗi sai (`occurrences`), 2 lỗi đầu hiện ngay, còn lại trong "Xem thêm N lỗi". Tiến độ ghi trung thực "Đã sửa x/3 lần" và "1 lỗi tiến thêm 1 bước (x/3)" thay cho "Đã xử lý"; "đã nắm vững" chỉ khi đủ 3/3.
- **Tiêu chí (UX-AV-05):** mỗi tiêu chí có nhãn chữ Tốt (≥ 75%) / Khá (≥ 60%) / Cần luyện, không chỉ màu. Hiệu chuẩn Gemini Decision 1 gói trong `<details>` "Chi tiết kỹ thuật" (đóng mặc định), dòng tiêu đề còn `CEFR x · y%`.
- **Next Best Action (UX-DBF-13, UX-XC-31):** 1 thẻ, 1 CTA chính + tối đa 2 phương án chữ. Cây quyết định ở mục 3. Mọi CTA bắt đầu phiên gọi `initOnUserGesture()` đồng bộ ở đầu handler; từ chối khi đang chấm nền; thiếu key/không secure context thì mở Key Vault thay vì lỗi im lặng. Gợi ý Retry Drill luôn dùng `mode: 'pronunciation'`, tối đa 5 câu.
- **429 / 503 (UX-DBF-14, 17, UX-XC-31):** thông báo thân thiện theo mã, mã `LL-EVAL-xxx` chỉ nằm trong dòng "Chi tiết kỹ thuật". 429 (`LL-EVAL-503`): CTA chính "Đổi API key" (mở Key Vault) + "Chấm lại bằng Audio" bị khóa 60 giây (đếm theo mốc đồng hồ thật, không phải bộ đếm giảm dần). 503/timeout (`LL-EVAL-506`): "Chấm lại bằng Audio" là CTA chính. Hết WAV (BR-25): nút chấm lại giữ nguyên nhưng disabled kèm lý do. Phiên rỗng (`LL-EVAL-505`): thẻ thân thiện + "kiểm tra micro" + nói lại.
- **Chờ chấm (UX-DBF-16, 18):** `EvaluatingProgress` hiện 4 bước thật theo sự kiện của `evaluationRunner` (chuẩn bị [số đoạn ghi âm + dung lượng thật] → gửi → chấm → lưu), đồng hồ đã chờ, chỉ bước hiện tại được đọc cho screen reader (đồng hồ `aria-hidden`). Sau 20 giây ở bước gửi có "Xem bản nhanh từ chữ": hủy request đang bay (`AbortSignal` xuống `evaluateJson`), chấm bằng chữ, **giữ WAV** (BR-17), `error: null` + thông báo trung tính. Chấm lại bằng audio: Debrief cũ vẫn hiện, mờ + nhãn "Đang cập nhật…", xong thì toast "Đã chấm lại bằng audio…".
- **Điều hướng (App.tsx, chỉ phần khóa):** `Evaluating` (mọi origin) chuyển sang màn Debrief để hiện tiến trình thật; nút Home (logo + tab) **không còn khóa** khi `Evaluating`, vào Home không `resetToIdle` (chấm tiếp ở nền). Khi chấm xong mà người dùng đã rời Debrief/Stage: toast "Đã chấm xong…" thay vì kéo họ về. Library/Settings/Google vẫn khóa khi `Evaluating`.
- **`evaluationRunner`:** thêm pha tiến trình (`evaluationProgressStore`), truyền `signal` xuống `evaluateJson`, bỏ qua model-fallback khi đã hủy, `userRequestedQuickView` bỏ qua await Decision. Logic chấm, ngưỡng, 429 → text fallback `LL-EVAL-503`, guard `isStale()`/`seqAtStart` giữ nguyên. `RestClient.ts` **không sửa** (đã có `signal` và `LL-EVAL-506 reason:'aborted'`).
- Test cũ đổi (đổi hành vi có chủ đích, không nới assertion): `DebriefTrust.test.tsx` (`FALLBACK_BANNER` theo copy mới), `DebriefAndLibrary.test.tsx` (nút header, regex banner), `m1-core-flows.spec.ts` (banner, 429 → "Đổi API key" + chờ 60s bằng `page.clock`, bỏ click "Mở Sổ lỗi sai"), `m4-decision-engine.spec.ts` (mở `Chi tiết kỹ thuật`).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` §Debrief / `DOC-03` §2.3: thứ tự mới ở mục 1; header 1 nút; "Cách tính"; Tốt/Khá/Cần luyện; 1 chip cảnh báo; accordion; màn chờ chấm có bước thật.
- `SPEC-FUNC-01`: BR-17 (WAV giữ khi hủy chấm), BR-31 (Evaluating cho phép về Home, không reset session); thêm quy tắc Next Best Action (mục 3) và backoff 60s sau 429.
- `SPEC-ERR-01`: thông báo người dùng cho `LL-EVAL-503/505/506` ở Debrief (mã chỉ ở chi tiết kỹ thuật); `LL-EVAL-506 reason:'aborted'` là hành động của người dùng, không phải lỗi hiển thị.
- `SPEC-QA-01`: thêm TC mục 5.
- `SPEC-SCORE-01`: không đổi công thức; chỉ ghi chú "Cách tính" lấy nguyên quy tắc làm tròn IELTS.

## 3. Cây Next Best Action (`src/core/scoring/NextBestActionPlanner.ts`, thuần, có test)

Ưu tiên từ trên xuống; hành động đầu = CTA chính, tối đa 2 hành động kế = phương án phụ; trùng `kind` bị loại.

| #   | `kind`             | Điều kiện                                                     | CTA / hành vi                                               |
| :-- | :----------------- | :------------------------------------------------------------ | :---------------------------------------------------------- |
| 1   | `regrade_audio`    | `evaluationMode === 'text_fallback'` và còn WAV               | Chấm lại bằng Audio (429: thành "Đổi API key" + chờ 60s)    |
| 2   | `check_mic`        | phiên rỗng (`LL-EVAL-505`)                                    | Thử lại với biến cố mới (kèm gợi ý kiểm tra micro)          |
| 3   | `retry_drill`      | ≥ 3 câu sai/nâng câu có thể luyện (tối đa 5), ưu tiên lỗi lặp | Luyện lại N câu (`mode: 'pronunciation'`)                   |
| 4   | `review_due`       | `dailyPlan.dueMistakesCount > 0`                              | Ôn N lỗi đến hạn (mở drill lỗi, hoặc Thư viện > Sổ lỗi sai) |
| 5   | `replay_twist`     | có thể bắt đầu phiên và chưa đủ mục tiêu ngày                 | Nói lại với biến cố mới (hiện số phút còn lại tới mục tiêu) |
| 6   | `practice_weakest` | `dailyPlan.weakestAxis`                                       | Luyện kỹ năng yếu nhất                                      |
| 7   | `plan_primary`     | `dailyPlan.primary` (Study Path hiện luôn `null` ở Debrief)   | Bài chính của kế hoạch hôm nay                              |
| 8   | `replay_twist`     | đã đủ mục tiêu nhưng điểm chỉ là ước lượng chữ                | Nói lại (phương án phụ)                                     |
| 9   | `rest`             | không còn gì                                                  | "Hôm nay đủ rồi", không nút                                 |

## 4. Dòng CHANGELOG đề xuất

- `feat: Debrief v2 — thứ bậc điểm → lỗi chính → hành động kế, "Cách tính", accordion chi tiết (UX-DBF-05/10/11/12/43, UX-AV-05)`
- `feat: Next Best Action sau phiên với CTA chính duy nhất (UX-DBF-13)`
- `feat: màn chờ chấm có bước thật, hủy sang bản nhanh từ chữ, chấm lại không che Debrief cũ (UX-DBF-16/18)`
- `fix: 429/503/phiên rỗng ở Debrief dùng copy thân thiện, backoff 60s sau 429, mã lỗi chỉ trong chi tiết (UX-DBF-14/17, UX-XC-31)`
- `fix: tiến độ lỗi trung thực "Đã sửa x/3 lần", từ đệm bản chữ có giải thích (UX-DBF-09/15)`

## 5. TC mới (ID tạm; người tích hợp đánh lại)

| ID tạm        | Test                                                         | Nội dung                                                                                                                      |
| :------------ | :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `TC-UX2.3-01` | `tests/core/ux-v2-next-best-action.test.ts` (13)             | toàn bộ cây mục 3, giới hạn 3–5 câu, trùng `kind`, `goalReached`                                                              |
| `TC-UX2.3-02` | `tests/state/ux-v2-evaluation-progress.test.ts` (9)          | pha thật, số đoạn/dung lượng, hủy → `error: null` + WAV vẫn lưu, stale không ghi, abort không rơi vào model-fallback          |
| `TC-UX2.3-03` | `tests/ui/ux-v2-debrief-view-model.test.ts` (9)              | xếp lỗi theo occurrences, tiến độ lỗi, ring `null`, delta tốc độ/từ đệm                                                       |
| `TC-UX2.3-04` | `tests/state/ux-v2-debrief-actions.test.ts` (6)              | `initOnUserGesture` trước `startSession`, chặn khi chấm nền, no_key/insecure, drill ≤ 5 câu                                   |
| `TC-UX2.3-05` | `tests/ui/ux-v2-debrief-hierarchy.test.tsx` (27)             | thứ tự, 1 nút primary, ring, Cách tính, 1 chip, calibration `<details>`, 429/503/phiên rỗng, chờ chấm, overlay, toast, header |
| `TC-UX2.3-06` | `tests/e2e/ux-v2-debrief.spec.ts` (3, mobile, **chưa chạy**) | tiến trình thật khi chờ, thứ tự điểm/lỗi/NBA, không cuộn ngang, Cách tính, header 1 nút                                       |

TDD: các test mới viết trước, chạy đỏ (NBA/store/VM/actions thiếu module; hierarchy 25 đỏ do chưa có UI), rồi xanh. 64 test mới tổng cộng ở 5 file Vitest.

## 6. Bundle (gzip-9, `npm run build` + `check:bundle`)

- Trước (đầu gói): entry ~148.611 B. Sau (cây chung gồm gói khác): `index-*.js` 162.489 B, tổng entry 162.972 B (< 184.320 B). **Không tách được phần của riêng WP-2.3**: gói này không thêm dependency; `uxDebrief.json` ~3,0 KB gzip nằm trong entry (i18n gộp sớm), `App.tsx` chỉ +22/−8 dòng; code UI Debrief nằm trong chunk lazy `DebriefScreen` (19,5 KB). Phần tăng còn lại của entry đến từ gói khác (store/locale của WP-2.1/2.4). Nếu cap nội bộ của kế hoạch là 159.970 B thì **đã vượt ở cây chung**, cần người tích hợp rà.

## 7. Việc người/gói khác cần làm, lệch kế hoạch, phần chưa làm

1. **`sessionStore` (WP-2.1) nên chặn `startSession`/`viewPastSession`/`resetToIdle` khi `Evaluating`**: Home vẫn mở được lúc đang chấm nền, nên bấm "Bắt đầu" ở Home sẽ tăng `activeRuntimeSeq` và vứt kết quả chấm. Mới chặn ở các CTA của Debrief (`canStartDebriefSession`), chưa chặn ở Home.
2. **Test của gói khác đang đỏ trong cây chung (không do WP-2.3, không sửa):** `HomeAndVault` (CloudSync Google sync), `DebriefAndLibrary` > "renders signed-in Google profile on SettingsScreen…" (cùng cụm CloudSync/Settings), `M2Features` > ByoContentModal `LL-CNT-704` và "renders lazy ShadowingStage…" (Settings/Library, `BYO: Họp nhóm` còn hiện), `StageScreen` > "wraps Tab/Shift+Tab…" (WP-2.1/2.2). Thuộc WP-2.4/2.1/2.2.
3. **Chưa làm:** UX-DBF-05/08 chỉ ở mức tối thiểu (không có biểu đồ so sánh, không bảng điều kiện đầy đủ); UX-BM-05 chưa có trích dẫn bằng chứng và nút ▶ nghe đúng câu; Study Path chưa nạp ở Debrief nên `plan_primary` luôn `null`; Library/Settings vẫn khóa khi `Evaluating`; retry drill cố định `mode: 'pronunciation'`.
4. **Lệch kế hoạch:** nút Home khi chấm nền dùng `setActiveScreen('home')` thay vì `resetToIdle`; `RestClient.ts` không sửa; chip cảnh báo hạ cấp vào "Cách tính" thay vì bị bỏ.
5. Lint: còn 13 cảnh báo `no-restricted-syntax` (chuỗi tiếng Việt cứng) ở mã Debrief **có sẵn từ trước** (`DebriefCoachingSection` nút A/B và "Luyện nói lại câu này", `DebriefDiagnosticsGrid` phần playback, `DebriefModeSummary`); chưa chuyển sang `t()` để không đụng test cũ.
6. `components.debriefScoreCard.textFallbackBanner` (copy cũ "Chấm nhanh từ transcript (dự phòng 429/503)") không còn dùng ở Debrief; để người tích hợp dọn cùng baseline locale.

## 9. Sửa sau review (lượt 2.A)

- **P1-3 CTA "Luyện kỹ năng yếu nhất" không làm gì:** `practice_weakest` chỉ tạo khi `quickDrills` có mục đúng trục (`plan-drill-weakness-<axis>`), không còn nhặt nhầm `upgrade-transfer`; nếu không có thì rơi xuống `plan_primary` / "Hôm nay đủ rồi". Test bảng trong `ux-v2-next-best-action.test.ts` (đỏ 5/5 trước).
- **P2-a Link hero khi đang chấm lại:** `aria-disabled` + chặn handler khi `isUpdating` (Tab+Enter không còn `resetToIdle`); hai test mới trong `ux-v2-debrief-hierarchy.test.tsx` thay cho test "disable during Evaluating" đã bỏ.
- **P2-b `launchPlanItem` bỏ `examId`/`scenarioId`:** nay `async`, gọi `selectSetupAxis` (như `HomeSpeakingHub`) trước khi `startSession`, vẫn mở khóa audio đồng bộ; `NextBestAction` dùng `.then(handleResult)`. Test trong `ux-v2-debrief-actions.test.ts`.
- **P2-d `check_mic` ở Interpret:** `replayWithNewTwist` khởi động lại phiên Interpret đúng chế độ thay vì trả `busy`; test cùng file.

## 10. Sửa sau review (nghiệm thu "màn hình đầu 360×640")

Mục tiêu: ở 360×640, màn hình đầu (không cuộn) hiện cùng lúc điểm + độ tin cậy, MỘT lỗi chính, CTA Next Best Action (1 nút primary), và CTA nằm trên thanh tab dưới. Ca `fits score, one main mistake and the next-action CTA in the first 360x640 screen` trong `tests/e2e/ux-v2-debrief.spec.ts` đã gỡ `fixme`, giữ nguyên khẳng định (hero score, danh sách lỗi chính, cả thẻ NBA và nút CTA nằm trọn trong 640 px) và thêm một khẳng định chặt hơn: đáy CTA không nằm dưới thanh tab dưới.

- **Đo (đỏ trước khi sửa):** điểm y≈366–422; lỗi chính y≈987–1357; CTA y≈1390–1440; hero cao ~800 px.
- **Đo (sau):** hero-score y=176–248; lỗi chính y=313–435; thẻ NBA y=456–564, CTA y=501–551 (thanh tab dưới bắt đầu y=583). Điểm ước lượng (chấm bằng chữ, không có audio): hero-score y=176–268, lỗi chính y=374–496, CTA y=561–611, tức CTA còn bị thanh tab che khoảng 28 px (chưa đạt khẳng định "trên thanh tab" cho trạng thái này, xem mục "Chưa đạt").
- **Cách làm (chỉ `max-sm`/hook `useCompactViewport`, desktop giữ bố cục cũ):** hook `src/ui/components/debrief/useCompactViewport.ts` (`(max-width: 639px)`, `false` khi không có `matchMedia`) quyết định khối nào nằm trên nếp gấp, nên mỗi khối chỉ render một lần (không nhân đôi test id / nội dung đọc màn hình).
  - Header trang: bỏ phụ đề, tiêu đề `text-base`, nút "Về trang chủ" chỉ còn icon trên mobile (chữ `sr-only`, tên truy cập không đổi, 44×44).
  - Hero: một dòng `[EN] Chủ đề` (nhãn track/chế độ `sr-only`), điểm và độ tin cậy gọn một khối (điểm bên trái, mục tiêu/độ tin cậy/CEFR bên phải; ring ẩn trên mobile; điểm không phải audio xếp dọc, mục tiêu + độ tin cậy xếp ngang). Câu nhận xét một dòng chuyển sang thẻ chi tiết dưới CTA.
  - Lỗi chính: chỉ 1 lỗi (xếp theo occurrences) trên mobile, lỗi còn lại trong "Xem thêm N lỗi"; thẻ gọn: nhãn + mẫu sai → bản chuẩn, nút "Nghe mẫu" và "Luyện nói lại câu này" luôn thấy, nút "Chi tiết" (`aria-expanded`) mở phần giải thích, "Đã sửa x/3 lần", 0.85x, A/B, Ghim. Ghi chú "đã lưu vào Sổ lỗi sai" chỉ còn cho trình đọc màn hình.
  - NBA: tiêu đề + thời lượng ước tính một dòng, mô tả `sr-only`, CTA primary cùng hàng với nút "Khác (N)" (mở danh sách phương án phụ; tên truy cập "Lựa chọn khác (N)").
  - Thẻ `debrief-hero-details` (ngay sau NBA): câu nhận xét, "Cách tính", chỉ số nói, tác động hôm nay; sau đó là các accordion cũ (Nâng câu, Tiêu chí, Nghe lại). Trên desktop các khối này vẫn nằm trong hero như trước (`DebriefHeroDetails` ở chế độ nhúng).
- **Khóa i18n mới (fragment `uxDebrief.json`, lazy):** `nba.alternativesMore`, `nba.alternativesMoreLabel`, `mistakes.details`.
- **Test:** `tests/ui/ux-v2-debrief-hierarchy.test.tsx` thêm 5 ca "phone first screen" (thứ tự điểm → lỗi chính → NBA → chi tiết → accordion, 1 lỗi chính, thẻ lỗi gọn có toggle, 1 nút primary, trạng thái ước lượng); đỏ 3/5 trước khi sửa (thứ tự, số lỗi, thẻ gọn), xanh sau.
- **Chưa đạt:** (1) trạng thái "ước lượng từ chữ" trên 360×640: điểm + độ tin cậy + lỗi chính trong màn đầu nhưng CTA bị thanh tab che ~28 px (cần rút thêm đoạn mô tả `estimatedDesc` hoặc đưa nhãn tin cậy gọn hơn: thay đổi nội dung nên để người tích hợp quyết); khi có banner dự phòng (`debrief-fallback-notice`) màn đầu còn dài hơn vì banner chưa có biến thể gọn; (2) mới đo ở Chromium (Pixel 7); `mobile-webkit` chưa chạy được ở máy này.
- **Dòng CHANGELOG đề xuất:** `feat: Debrief mobile 360×640 — điểm, một lỗi chính và CTA Next Best Action nằm trong màn hình đầu (UX-DBF-10/11/13)`.
- **Bundle sau lượt này:** entry `index-*.js` 154.348 B gzip-9 (trước 154.327 B, +21 B), tổng entry 154.831 B (< 184.320 B); chunk lazy `DebriefScreen` 23.888 B (trước ~19,5 KB nếu tính theo ghi chú mục 6, phần tăng là biến thể compact).
