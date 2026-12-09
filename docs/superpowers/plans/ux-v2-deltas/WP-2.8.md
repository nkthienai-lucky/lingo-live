# Delta WP-2.8 — Home v2 & Sheet cấu hình (UX v2)

Nhánh `worktree-agent-a0715191a8087bcac` (xuất phát từ `4576066` + cherry-pick hợp đồng `5bf9022`). Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 2.
ID phủ: UX-NAV-17/18/19/20/21/22/24/29 (Hub nuốt lỗi)/36/50 (CTA khi offline)/51, UX-STG-32, UX-STG-34 (nút ẩn khi thiếu clip), UX-MODE-06 (chọn `strict/practice` trong sheet), UX-XC-33, UX-XC-37, UX-BM-12 (mức transcript mặc định theo band, tồn đọng 0.5 #5).
**Chuyển `WP-3.5` (điểm tách của kế hoạch):** `UX-NAV-25` (sheet đối tác AI riêng) và `UX-STG-34` (clip "Nghe thử" thật, `D-3`). Hiện sheet chỉ có dòng tóm tắt đối tác + `SpeakingPartnerBar` mở rộng tại chỗ (dùng lại, không thiết kế lại).

## 1. Hành vi đổi

- **Home chỉ còn một CTA chính** (`UX-NAV-17/18`): `HomeHero` (`home/HomeHero.tsx`) hiện bài sẽ nói (tên + cấp + chế độ + `~N phút`) và nút `Nói ngay` (`data-testid="start-session-btn"`, lớp `ll-btn--primary`, ≥ 44px). Nguồn bài: `plan.primary` của `buildDailySpeakingPlan` (nhãn "Bài hôm nay"); sau khi áp dụng sheet cấu hình thì hero chuyển sang "Bài đang chọn" (axes đang lưu trong store) kèm nút "Về gợi ý hôm nay"; nếu planner không có gợi ý thì luôn dùng axes đang lưu. CTA gọi đúng `launchPlanItem(item)` (chọn axes rồi `startSession({language, track, targetBand, mode, situationId, ...})` + `setActiveScreen('stage')`), hoặc `startSession()` với axes đang lưu. Test: `ux-v2-home.test.tsx`.
- **CTA không bao giờ `disabled`** (`UX-NAV-19/50`, `UX-XC-33`): `home/startGuard.ts#getStartBlock` đọc store lúc bấm. Thiếu key → mở KeyVault (`onOpenKeyVault`); HTTP → `StartBlockedSheet` giải thích `LL-AUD-301` + nút "Mở bản HTTPS" (chỉ khi `canReloadNow()`, `BR-31`); offline (`navigator.onLine === false`) → sheet "Cần có mạng để nói với AI" + nút "Mở Sổ lỗi"; tổ hợp sai (`exam_no_pack`, `no_scenarios`, `band`, `empty_byo`) → sheet nêu lý do + nút "Sửa cấu hình" (mở `SetupSheet`) hoặc "Tạo bài từ nội dung của bạn" (BYO rỗng); đang chấm nền (`Evaluating`) → nút `aria-disabled` + nhãn "Đang chấm bài trước…", bấm vẫn gọi `startSession()` để store tự báo toast và không điều hướng.
- **`initOnUserGesture` đầu handler** (`ADR-002`): mọi nút bắt đầu trong Home (hero, "Ôn ngay", hàng gợi ý) gọi `unlockAudioOnGesture()` đồng bộ ở dòng đầu, trước guard và trước mọi `await`; test kiểm tra thứ tự gọi so với `startSession`.
- **`SetupSheet` thay `QuickSetupBar`** (`UX-NAV-17/21/36`, `UX-STG-32`, `UX-MODE-06`): chip "EN · B1 · Roleplay" (`home-config-chip`) mở bottom-sheet "Tùy chỉnh buổi nói" (`setup/SetupSheet.tsx`, nạp `lazy()`): ngôn ngữ · chủ đề · trình độ · chế độ (`LanguageTrackBandPicker`), track `exam` thêm đề thi + phần thi (`ExamPartPicker`, chuỗi IELTS/HSKK/TOPIK/BJT chuyển vào `uxHome`) + công tắc "Thi nghiêm ngặt / Luyện tập" ghi `settings.examStrictnessDefault` (`UX-MODE-06`), nút "AI sinh đề mới" (`open-ai-exam-btn`), `DebateSetupBar` khi chế độ Debate, `PartnerSummary` (một dòng "Sửa Cân bằng · Tự nhiên · Thân thiện · Giọng Aoede" + mở rộng `SpeakingPartnerBar`). Sửa trên **bản nháp** (`reconcileDraft` giữ track/đề/band/chế độ hợp lệ); "Áp dụng" gọi **một** `selectSetupAxis`, "Hủy"/đóng không ghi gì. Khi band đổi qua ranh A2/B1 (`isScaffoldBand`) "Áp dụng" đặt luôn `settings.transcriptLevel` mặc định (3 với A0–A2, 1 từ B1) — `UX-BM-12`; cùng nhóm band thì không đụng tùy chọn của người học.
- **Bỏ ô chọn tình huống ~100 mục** (`UX-NAV-36`): thay bằng nút "Đổi bài" (`home-change-lesson-btn`, cũng có trong sheet) → `setActiveScreen('explore')`. **Home không còn render `CatalogBrowser`** (kho thuộc tab Khám phá của `WP-2.7`; 20 thẻ "Nói ngay" trên Home vi phạm "đúng 1 nút primary").
- **Một thẻ "Ôn nhanh"** (`UX-NAV-20`, `home/QuickReviewCard.tsx`, `data-testid="home-quick-review"`): "N lỗi · M cụm (~2 phút)", nút "Ôn ngay" (drill SRS của planner), nhúng tối đa 2 lỗi (`mistake-bank-preview`, `BR-18`). Hết chip "Đến hạn ôn", khối xem trước 2 lỗi riêng và `home-daily-plan-strip`. Thẻ thống kê `home-stat-*` giữ (đặt dưới Hub, ≥ 44px, chữ ≥ 12px).
- **Gợi ý khác** (`UX-NAV-18`, `home/MoreSuggestions.tsx`, giữ `data-testid="continue-study-path-card"`): danh sách hàng 44px — "Bài lộ trình tiếp theo" (`continue-study-path-btn`), drill nhanh còn lại (`daily-quick-drill-*`), "Trọng tâm: …" (`home-weakest-axis-pill`).
- **Mục tiêu phút vào popover vòng tiến độ** (`UX-NAV-21`, `home/DailyProgress.tsx`): vòng tiến độ là nút (`home-goal-toggle`, `aria-expanded`); bộ chọn 5/10/15/20/30 chỉ hiện khi mở. Giữ `daily-goal-pct`, `daily-goal-summary`, `speaking-streak-count`, `streak-7d-strip`, `streak-freeze-pill`.
- **0 phiên** (`UX-NAV-51`, `home/FirstSessionCard.tsx`): thẻ "Buổi nói đầu tiên của bạn" (3 bước, bước 1 tích khi đã có key) thay vòng 0%, streak "0 ngày" và dải 7 ngày.
- **Hub báo lỗi** (`UX-NAV-29`): `useHomePlan` phân biệt "không có lộ trình" với "tải lộ trình lỗi"; lỗi hiện `home-path-error` (`role="alert"`) có nút "Thử lại" (`home-path-retry`). Lỗi khởi động bài (`launchPlanItem` ném) hiện `role="alert"` dưới hero thay vì nuốt.
- **AI Exam Generator** (`UX-NAV-24`): sinh đề **không** gọi `selectSetupAxis`; chỉ "Thi ngay" / "Chọn đề" (đổi tên từ "Chọn dùng") mới đổi cấu hình, và nếu đề khác ngôn ngữ đang luyện thì hiện xác nhận "Đổi sang {ngôn ngữ}?" (`ai-exam-switch-confirm`, nút "Đổi và tiếp tục"/"Giữ nguyên"). Mọi chuỗi cứng của modal và `SpeakingPartnerBar` chuyển sang `uxHome.aiExamModal.*`/`uxHome.partnerBar.*`; nút/hàng của `SpeakingPartnerBar` nâng lên `min-h-11` và chữ ≥ 12px.
- **"Nghe thử" giọng AI** (`UX-STG-34`, `D-3`): `m4/voicePreviewClips.ts` là bảng clip tĩnh, **rỗng** → nút `partner-voice-preview-btn` bị ẩn. Khi chủ sản phẩm duyệt `D-3`, thêm URL `.m4a` cùng origin (≤ 40 KB) vào bảng là nút tự hiện.
- **Prefetch** (`UX-XC-37`): `HomeScreen` prefetch `SetupSheet`, `ByoContentModal`, `QuickPlacementModal` lúc idle (`prefetchOnIdle`) và khi hover/focus liên kết (`prefetchNow`).
- **Eager shell tối giản**: `HomeScreen` (còn trong entry) chỉ giữ `h1` (`screens.home.title`, giữ nguyên vì `m1-core-flows.spec.ts` kiểm tra), thẻ "Kết nối key Gemini" (`empty-key-vault-cta`, kiểu secondary, chỉ khi chưa có key), thống kê, hai liên kết phụ (Kiểm tra trình độ, Tạo bài từ nội dung của bạn) và tip tai nghe; hero/Hub/sheet/modal đều lazy.
- **i18n**: `uxHome.entry.json` (eager: `connectKey`, `hubLoading`) + `uxHome.json` (lazy qua `src/locales/lazy/home.ts`: hero, blocked, goal, first, review, more, setup, examParts, aiExam, aiExamModal, partnerBar).
- Không đổi state machine, không `MediaRecorder`, không `dangerouslySetInnerHTML`, không thêm thư viện, không log key/transcript.

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` (mục Home/Setup, `SPEC-P4-M4` §3.2): Home = hero một CTA + chip cấu hình + sheet; bảng trạng thái CTA không disable (key/HTTPS/offline/combo sai/đang chấm); quy tắc "đúng 1 nút primary", vùng chạm ≥ 44px, chữ phụ ≥ 12px (`UX-NAV-22`); thẻ Ôn nhanh duy nhất; mục tiêu phút trong popover; thẻ "Buổi nói đầu tiên" khi 0 phiên.
- `SPEC-P4-M4` §3.2: thứ tự Hub mới (hero → mục tiêu/first-run → Ôn nhanh → Gợi ý khác), bỏ `CatalogBrowser` khỏi Home, bỏ ô chọn tình huống; `data-testid` còn lại/đổi (bảng §6).
- `SPEC-FUNC-01`: gợi ý của planner là nguồn của "Bài hôm nay"; `examStrictnessDefault` chọn được trong sheet (hành vi Stage thuộc `WP-2.5`); mặc định `transcriptLevel` theo band (`UX-BM-12`, `BR-08`: tiếng Việt chỉ trên UI text).
- `SPEC-ERR-01`: `LL-AUD-301` có bề mặt giải thích trên Home (`StartBlockedSheet`) ngoài banner `ErrorSurface`.
- `SPEC-QA-01`: thêm TC dưới đây; ghi mục chưa xác minh trên thiết bị (§8).
- `DOC-00` (thuật ngữ UI): "Nói ngay", "Đổi bài", "Tùy chỉnh buổi nói", "Ôn nhanh", "Gợi ý khác".
- `CHANGELOG.md` (đề xuất):
  - `feat(home): Home v2 — hero một CTA "Nói ngay", chip cấu hình + bottom-sheet, thẻ Ôn nhanh, gợi ý khác (UX-NAV-17/18/20/21/22/36/51)`
  - `feat(home): CTA không bao giờ disabled, giải thích thiếu key/HTTP (LL-AUD-301)/offline/combo sai (UX-NAV-19/50)`
  - `fix(home): AI Exam Generator không tự đổi ngôn ngữ/track, cần xác nhận khi khác ngôn ngữ (UX-NAV-24)`
  - `fix(home): lỗi tải Study Path hiện thông báo có "Thử lại" thay vì im lặng (UX-NAV-29)`
  - `feat(setup): chọn thi nghiêm ngặt/luyện tập (UX-MODE-06), mức transcript mặc định theo band (UX-BM-12)`
  - `perf: QuickSetupBar ra khỏi entry, SetupSheet/HomeHero lazy — entry −12,7 KiB`
- `docs/PROJECT_STATE.md`: không đổi milestone; ghi `FR`/mục UX: Home v2 xong trừ `UX-NAV-25`/`UX-STG-34` (→ `WP-3.5`).

## 3. TC mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất)   | Nội dung                                                                                                                                                                                      | File                                  |
| :------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------ |
| TC-UX-HOME-01  | Hero hiển thị đúng bài planner (tên, cấp, chế độ, phút); CTA gọi `startSession` đúng tham số; `initOnUserGesture` gọi đồng bộ, trước `startSession`                                           | `tests/ui/ux-v2-home.test.tsx`        |
| TC-UX-HOME-02  | CTA không disabled: thiếu key mở KeyVault, HTTP → `LL-AUD-301`, offline → "Cần có mạng", combo sai → lý do + nút sửa, đang chấm → `aria-disabled`                                             | `tests/ui/ux-v2-home.test.tsx`        |
| TC-UX-HOME-03  | 0 phiên: thẻ "Buổi nói đầu tiên", ẩn streak/vòng mục tiêu; đúng 1 `.ll-btn--primary` (có key và không key); bỏ select tình huống + catalog khỏi Home                                          | `tests/ui/ux-v2-home.test.tsx`        |
| TC-UX-HOME-04  | Một thẻ Ôn nhanh (top 2 lỗi + 1 drill); popover mục tiêu phút; Study Path lỗi → "Thử lại"; vùng chạm/chữ tối thiểu; axe                                                                       | `tests/ui/ux-v2-home.test.tsx`        |
| TC-UX-SETUP-01 | `SetupSheet`: áp dụng một lần `selectSetupAxis`, hủy không đổi gì, nháp giữ hợp lệ khi đổi ngôn ngữ, track thi (mode khóa, phần thi, strictness), tóm tắt đối tác, "Đổi bài", `UX-BM-12`, axe | `tests/ui/ux-v2-setup-sheet.test.tsx` |
| TC-UX-SETUP-02 | AI Exam Generator không gọi `selectSetupAxis` khi sinh; xác nhận khi khác ngôn ngữ; "Nghe thử" ẩn khi chưa có clip                                                                            | `tests/ui/ux-v2-setup-sheet.test.tsx` |
| TC-UX-HOME-E2E | `mobile-chromium` 360×640: "Nói ngay" trong màn hình đầu và là nút primary duy nhất, offline giải thích, sheet nháp/hủy, "Đổi bài" → Khám phá, axe (**chưa chạy**, §8)                        | `tests/e2e/ux-v2-home-mobile.spec.ts` |

Test cũ sửa (thuộc gói này): `HomeAndVault.test.tsx` (thẻ Ôn nhanh, hero không disabled), `M4CatalogHome.test.tsx` (Hub → hero + hàng "Bài lộ trình tiếp theo"; AI exam qua sheet, xác nhận đổi ngôn ngữ), `m4-catalog-speaking.spec.ts` (catalog ở tab Khám phá, mục tiêu phút trong popover, track thi qua sheet; **chưa chạy**). Helper E2E mới `tests/e2e/helpers/homeSetup.ts` (`setHomeAxes`, `homeStartButton`) cho các spec khác.

## 4. Bundle (entry JS web, gzip-9; `npm run build && npm run check:bundle`)

|                              |         Trước |           Sau |                                           Δ |
| :--------------------------- | ------------: | ------------: | ------------------------------------------: |
| `index-*.js` (entry)         | **154.378 B** | **141.404 B** | **−12.974 B (−12,67 KiB)** — đạt "≥ −2 KiB" |
| Tổng entry + `theme-boot.js` |     154.861 B |     141.887 B |                                   −12.974 B |

Chunk lazy mới: `HomeSpeakingHub` 6.501 B, `SetupSheet` 4.646 B, `AiExamGeneratorModal` 2.706 B, `DailySpeakingPlanner` 2.492 B, `home` (fragment locale) 3.507 B, `useSetupAxes` 1.419 B. Mọi chunk modal < 10 KB.

**Cổng còn đỏ do chuỗi chunk, cần người tích hợp xử lý:** `check:bundle` dừng ở `Chunk budget exceeded: assets/StageScreen-*.js 30950 B > 30720 B (stage)` (trước gói: `30711 B`, chỉ còn 9 B dư). Mã Stage không đổi; nguyên nhân là việc bỏ `QuickSetupBar` khỏi entry làm 8 module dùng chung (`languageHelpers`, `RubyText`, `SegmentedControl`, `Sheet`, icon `play`/`clock`/`volume-2`/`chevron-down`) thôi nằm trong entry và thành chunk riêng, nên `StageScreen` phải thêm 8 câu `import{…}from"./x-HASH.js"` (+~240 B gzip). Đã thử: ghim lại 8 module vào entry (+4,2 KiB) chỉ còn dư 8 B (`30728 B`), `experimentalMinChunkSize: 2000` không giúp (`30872 B`); không sửa `vite.config.ts`/`check-bundle.mjs` vì không thuộc gói. Hướng xử lý đề xuất: `WP-2.5` (chủ `StageScreen`, lượt 2.B) cắt ≥ 300 B ở chunk Stage, hoặc người tích hợp quyết định trần Stage. Các cổng còn lại của `check-bundle` (CSP, PWA, worklet, `pinyin-pro`) chưa chạy tới vì script dừng ở assert đầu tiên.

## 5. Test của gói khác bị ảnh hưởng (KHÔNG sửa, không nới assertion; chủ sở hữu cập nhật)

Home không còn form 4 trục, nút "Bắt đầu ngay", "Warm-up 30s" và `CatalogBrowser`. Các spec dưới đây chạy trên Home cũ: dùng `setHomeAxes`/`homeStartButton` (§3) hoặc `getByTestId('start-session-btn')`; chọn bài từ Kho phải qua tab Khám phá.

- `tests/e2e/m1-core-flows.spec.ts` (`WP-2.7`): `Bắt đầu ngay` (dòng 236, 287, 295, 479, 537, 572, 587, 619, 672, 726, 755, 770, 884), `Warm-up 30s` (290, 322), `getByLabel('Chế độ'/'Ngôn ngữ'/'Chủ đề'/'Tình huống')` (321, 585–586, 617, 670, 724). Ô "Tình huống" đã bỏ: `toContainText('nhà hàng')` nay kiểm tra `home-hero-title`. `h1` "Chọn cấu hình luyện nói" (292, 306, 1030) **còn nguyên**: nên đổi h1 thành lời chào/mục tiêu (`UX-NAV-17`) cùng lúc sửa 3 dòng này và `screens.home.title`.
- `tests/e2e/m2-full-flows.spec.ts` (`WP-2.5`): form trục ở 365–516, 563–685, 735–767 (`Ngôn ngữ`, `Chủ đề`, `Đề thi chuẩn`, `Trình độ mục tiêu`, `Chế độ`, `Tình huống`); `quicksetup-byo-fallback` (748) không còn trên Home.
- `tests/e2e/m3-advanced-modes.spec.ts`, `m4-speaking-modes.spec.ts` (`WP-2.6`): `getByLabel('Chế độ')` + `Bắt đầu ngay` (171–272, 187, 288); `toggle-speaking-partner-btn` (179) nay nằm trong sheet.
- `tests/e2e/m4-decision-engine.spec.ts`, `ux-v2-a11y-smoke.spec.ts` (25: `Bắt đầu ngay`), `ux-v2-debrief.spec.ts` (113), `ux-v2-stage-desktop-dock.spec.ts` (37–38), `ux-v2-stage-mic.spec.ts` (44–45): cùng mẫu.
- Vitest: `QuickSetupBar` vẫn được `M2Features.test.tsx`, `M4SpeakingModes.test.tsx`, `ux-v2-block-while-grading-ui.test.tsx` (và 3 test còn lại trong `M4CatalogHome.test.tsx`/`HomeAndVault.test.tsx`) render trực tiếp; file đánh dấu `@deprecated`, không còn được import từ mã sản phẩm. Xóa `QuickSetupBar.tsx` cùng các test này ở `WP-3.5`. `M2Features.test.tsx` dòng ~848 (`Tạo bài từ nội dung của bạn` trên `HomeScreen`) vẫn xanh nhờ liên kết phụ eager.
- `data-testid` còn: `start-session-btn`, `home-stat-*`, `empty-key-vault-cta`, `daily-goal-pct/-summary`, `speaking-streak-count`, `streak-7d-strip`, `streak-freeze-pill`, `mistake-bank-preview`, `home-srs-due-summary`, `home-weakest-axis-pill`, `daily-quick-drill-*`, `continue-study-path-card/-btn`, `open-ai-exam-btn` (nay trong sheet), `toggle-speaking-partner-btn` (trong sheet), `home-speaking-hub`. Bỏ: `jump-to-catalog-btn`, `invalid-combo-notice`, `empty-byo-notice`, `quicksetup-*`, `daily-plan-level-match-btn`, `daily-plan-primary-btn`, `home-daily-plan-strip`. Mới: `home-hero`, `home-hero-title`, `home-hero-meta`, `home-config-chip`, `home-change-lesson-btn`, `home-back-to-plan-btn`, `home-first-session`, `home-quick-review`, `home-goal-toggle`, `home-path-error`, `home-path-retry`, `start-blocked-sheet`, `start-blocked-body`, `start-blocked-action`, `setup-sheet`, `setup-apply-btn`, `setup-cancel-btn`, `setup-current-lesson`, `setup-change-lesson-btn`, `ai-exam-switch-confirm`, `ai-exam-switch-yes`, `partner-voice-preview-btn`.

## 6. File chia sẻ đã chạm (ngoài danh sách sở hữu, tối thiểu)

- `src/locales/index.ts`: tách `uxHome` thành `uxHome.entry.json` (eager) + `uxHome.json` (lazy, `src/locales/lazy/home.ts`), cập nhật bảng ghi chú và kiểu `ViDictionary`. `WP-3.5` rà lại khi dọn locale.
- Cherry-pick `5bf9022` (hợp đồng `AppScreen` `'explore'`/`'review'`) vào nhánh vì nhánh xuất phát chưa có; không sửa thêm `App.tsx`/`appStore.ts`.
- Đọc (không sửa): `m4/catalogDisplay.ts`, `transcript/scaffoldBand.ts`, `utils/reloadApp.ts`, `utils/prefetch.ts`, `ui/*`.

## 7. Lệch kế hoạch / lưu ý

- `QuickSetupBar` không bị xóa (xem §5) nên `setup/*` là bản viết lại gọn, không tái dùng mã cũ; hai bản trùng logic dẫn xuất (`useSetupAxes` ↔ phần đầu `QuickSetupBar`) cho tới `WP-3.5`.
- `h1` giữ `screens.home.title` (khóa đóng băng) để không làm đỏ `m1-core-flows.spec.ts` do `WP-2.7` sở hữu; vì thế `h1` còn là "Chọn cấu hình luyện nói" bên cạnh hero "Nói ngay".
- Dòng "Bài đang chọn" không phát hiện được bài chọn từ Khám phá mà không bấm "Nói": Kho hiện chỉ có "Nói ngay" (bắt đầu luôn). Nếu `WP-2.7` thêm "Chọn bài" không bắt đầu, hero sẽ cần đọc `selectedScenarioId` (đã có `useSetupAxes().activeCatalogSituation`) để chuyển sang nguồn `setup`.
- `examStrictnessDefault` mới chỉ được lưu; hành vi ẩn Hint/Transcript/đồng hồ trong Exam Sim thuộc `WP-2.5`.
- Debate (`DebateSetupBar`) trong sheet ghi thẳng vào `debateDraft` của store, không theo "Hủy".
- Còn 4 test trong `HomeAndVault`/`M4CatalogHome` kiểm tra `QuickSetupBar` cũ (bắt buộc giữ vì chưa xóa component); không nới assertion.
- `m4/SpeakingPartnerBar.tsx`: cảnh báo ESLint chuỗi cứng đã hết ở file này và `AiExamGeneratorModal.tsx`; `QuickSetupBar.tsx` (legacy) vẫn còn cảnh báo cũ.

## 8. Cần xác minh trên thiết bị thật

- Mobile 360×640 (Pixel/iPhone SE): `Nói ngay` nằm trong màn hình đầu, không bị bottom bar che; vùng chạm ≥ 44px; chữ ≥ 12px; sheet cấu hình không bị bàn phím ảo che ô chọn (`SelectField` dạng popover).
- iOS Safari/WKWebView: `AudioContext` mở được từ nút `Nói ngay` sau khi thêm bước guard (dòng đầu handler vẫn là `unlockAudioOnGesture()`); sheet HTTPS/offline có VoiceOver đọc tiêu đề + nội dung và trả focus về nút.
- Offline thật (chế độ máy bay) và `http://` ngoài `localhost` cho sheet `LL-AUD-301`.
- Toàn bộ `tests/e2e/ux-v2-home-mobile.spec.ts` và `m4-catalog-speaking.spec.ts` chưa chạy (máy dev không có trình duyệt Playwright); tên nút điều hướng tab ("Nói"/"Trang chủ", "Khám phá") là suy ra từ `uxShell.title.*`, cần đối chiếu với `WP-2.7`.
