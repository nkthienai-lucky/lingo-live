# Tồn đọng sau `UX-3` — đầu vào cho `WP-3.5` (quét cuối) — `PLAN-UX-V2`

Ngày: `2026-12-09`. Trạng thái: `UX-0..UX-3` đã triển khai và qua cổng tự động (Vitest, `tsc`, lint, `check:bundle` `web`/`capacitor`/`tauri`, Playwright `chromium` + `mobile-chromium`); milestone `M5` = `GATE_REVIEW` ([PROJECT_STATE.md](../../../PROJECT_STATE.md)). Mọi delta `WP-1.0..3.4` đã được gộp vào tài liệu chính; file này gom **mọi mục còn tồn đọng** từ: phần *Hoãn / chuyển `WP-3.5`* của các delta (`WP-1.x..3.4`), [kế hoạch](../2026-12-09-ui-ux-v2-implementation.md) §0.5, §6 (thiết bị thật) và §7 (quyết định `D-1..D-6`), cộng các điểm lệch tìm thấy khi đối chiếu code lúc gộp tài liệu. Không có mục nào đổi bất biến của `AGENTS.md` §2.

> **Cập nhật sau `WP-3.5`:** `WP-3.5` đã đóng `A-01` (lint i18n `error`), `A-02` (xóa khóa chết, `check:locales --strict`), `A-03` (xóa `QuickSetupBar`), phần codemod của `A-05`, `A-08` (precache `wav`), và các mục B của gói: hero giữ bài chọn, lọc cụm câu, công tắc `celebrationsEnabled`, tách `DebriefHeroCard`/`PhrasebookPanel`. Các bảng bên dưới là ảnh chụp **trước** `WP-3.5`; mục còn mở xem `WP-3.5.md` (phần *Hoãn*). Bundle sau `WP-3.5`: entry web `142.064 B`.

> **Cập nhật sau `WP-3.7`:** ký hiệu ở cột ID của mục `A`: ✅ đã đóng (`WP-3.5`/`3.6`/`3.7`, đã đối chiếu code), ◐ đóng một phần (phần còn lại ghi trong ngoặc), ✖ không làm lần này (lý do và số đo ở [WP-3.7](WP-3.7.md) §3). Mục `B` (thiết bị thật) và `C` (quyết định `D-1..D-6`, `C-01..C-14`) **không** đổi. Bundle sau `WP-3.7`: entry web `142.555 B`, `StageScreen` `28.811 B`.

**Phân loại:** **(A)** làm được bằng code ngay (agent/dev, kiểm bằng Vitest/Playwright Chromium); **(B)** cần thiết bị thật hoặc CI WebKit/môi trường native (không thể xác nhận bằng test hiện có); **(C)** cần quyết định của chủ sản phẩm (hoặc pháp lý/bảo mật) trước khi làm. *"Đề xuất xử lý"* là gợi ý người/gói nhận, không phải phân công đã chốt.

**Số đo hiện tại (đối chiếu khi viết file, `npm run build && npm run check:bundle` web):** entry `143.826 B`, tổng kèm `theme-boot.js` `144.309 B` (< trần UX v2 `159.970 B`, < trần cứng `184.320 B`); `StageScreen` `28.489 B` (≤ `30.720 B`); CSS `18.108 B` (≤ `20 KiB`). `npx eslint src`: **0 lỗi, 43 cảnh báo** `no-restricted-syntax` (`CatalogBrowser` 13, `WarmupCard` 13, `QuickSetupBar` 9 *(legacy)*, `WordLookupModal` 4, `CoachRecastSpotlight` 3, `StudyPathPanel` 1). `check:locales`: `1729` khóa, `0` thiếu, `0` lệch `{{var}}`, **`136` khóa không dùng** (cảnh báo).

---

## A. Làm được bằng code ngay

### A.1. Dọn dẹp, lint, ngân sách (nên làm đầu `WP-3.5`)

| ID | ID audit | Gói gốc | Mục còn lại | Lý do chưa làm | Đề xuất xử lý |
| :-- | :-- | :-- | :-- | :-- | :-- |
| A-01 ✅ | `UX-XC-18`, `UX-XC-20`, `UX-NAV-48` | `WP-1.0` → mọi gói | Chuyển chuỗi tiếng Việt cứng còn lại sang `t()` (`CatalogBrowser` 13, `WarmupCard` 13, `WordLookupModal` 4, `CoachRecastSpotlight` 3, `StudyPathPanel` 1) rồi **nâng `no-restricted-syntax` từ `warn` lên `error`** (hiện `TC-90` mới ở mức `warn`) | File ngoài danh sách sở hữu của gói tương ứng; `WarmupCard` ~1000 dòng | `WP-3.5` |
| A-02 ✅ | `UX-XC-20` (khóa chết) | `WP-1.0`, `2.1`, `2.7`, `2.8`, `3.1`, `3.3` | Xóa **136 khóa không dùng** (`check-locales`): `stageMic.aiSpeakingMicClosed/aiSpeakingSub`, `shortcuts.escape`, `screens.stage.activeClock`, `components.debriefScoreCard.textFallbackBanner`, `nav.home`, `nav.library`, `screens.library.title/subtitle`, `uxHome.first.step1..3`, `uxDebrief.hero.streak`, `components.cloudSyncSettingsPanel.*`, `components.keyVaultModal.*`, `screens.library.settingsPanel.*`, một phần `uxOnboarding.*`… Sửa `tests/locales/i18n.test.ts` và snapshot tham chiếu `nav.*`/`screens.library.*` khi xóa; xác nhận `tests/locales/ux-v2-fragments.test.ts` chỉ khẳng định "khóa snapshot còn tồn tại" (không đòi rỗng/đúng `573`) | Fragment cũ đóng băng (kế hoạch §1.4) | `WP-3.5` |
| A-03 ✅ | `UX-NAV-17` (dọn), `UX-STG-32` | `WP-2.8` | Xóa `QuickSetupBar.tsx` (`@deprecated`, 9 cảnh báo lint) cùng các test còn render nó (`M2Features`, `M4SpeakingModes`, `ux-v2-block-while-grading-ui`, 3 test trong `M4CatalogHome`/`HomeAndVault`); gộp logic trùng `useSetupAxes` ↔ phần đầu `QuickSetupBar` | Test cũ ghim component | `WP-3.5` |
| A-04 ✅ | `UX-NAV-17` | `WP-2.8` | Đổi `h1` Home từ `screens.home.title` ("Chọn cấu hình luyện nói") sang lời chào/mục tiêu; sửa 3 dòng `m1-core-flows.spec.ts` (292, 306, 1030) và `SPEC-P4-M4` ghi chú | `m1-core-flows` thuộc gói khác | `WP-3.5` |
| A-05 ◐ (WP-3.7: còn ~126 viền `border-[var(--border-control)]`, 14 `focus:outline-none`, 7 `h-8 w-8`) | `UX-DS-05/12/18/19`, `UX-XC-06` | `WP-1.1` | Migrate `.tsx` sang token mới: `border-[var(--border-control)]` → `border-control-strong` (`SegmentedControl`/`SelectField`/checkbox, viền `1,5:1` → `>= 3:1`); `text-[10px\|11px]` (≈ `80` lượt) → `text-2xs`; `bg-black/70`, `ring-white/10` → `--scrim`/`--ring-inset-highlight`; `min-h-screen`/`vh` → `min-h-app`/`dvh`; `63` `focus-visible:outline-none` + `13` `focus:outline-none` → `.lingo-focusable`; `h-8 w-8`/`min-h-9` → `.ll-icon-btn`/`.lingo-hit`; bỏ fallback `var(--scrim, …)`/`--ring-focus` ở overlay | Không thuộc gói sở hữu file | `WP-3.5` (quét `rg`) |
| A-06 ✅ | `UX-DS-14` | `WP-1.1`, `2.2` | Gắn `lang="zh-Latn-pinyin"`/`"ko-Latn"` cho **mọi** chỗ hiển thị phiên âm Latin còn ngoài `getPhoneticsLangAttr` | Chưa quét | `WP-3.5` |
| A-07 ✖ (đo: không làm; xem WP-3.7 §3) | `UX-NAV-31` | `WP-2.7` | Index nhẹ `catalog-index.json` (parse catalog ~`0,45 MB` trên máy yếu); hiện chỉ có "chỉ tải khi mở Khám phá" | Hoãn sang `WP-3.3` rồi `WP-3.5` | `WP-3.5` |
| A-08 ✅ | `UX-MODE`/`UX-XC-37` | `WP-2.5` | Chuyển `uxMode` từ eager sang `src/locales/lazy/stage.ts` (entry giảm ≈ `0,9 KiB`); thêm `wav` vào `workbox.globPatterns` ở `vite.config.ts` để **precache `exam-beep.wav`** (offline lần đầu hiện không có bíp, mic vẫn mở) | Sửa file chia sẻ (`index.ts`, `vite.config.ts`) | `WP-3.5` |
| A-09 ◐ (WP-3.7: `ExamPhaseBar` giữ riêng) | `UX-MODE-21` | `WP-1.3`, `2.5`, `2.6` | `PhaseBar` thêm `timerSize`/`timerTestId` để `ExamPhaseBar` quay lại dùng `PhaseBar` và khôi phục testid `diary-remaining-clock`/`drill432-clock`; `PhaseBar.progress` ghép "nhãn n/m" nên *Câu hỏi n/2* của Retell nằm ngoài (`retell-qa-question`); thêm badge `ready`/`done` | `PhaseBar` thuộc `WP-1.3` | `WP-3.5` |
| A-10 ✅ | `UX-DS-09`, `UX-DBF-46` | `WP-3.2`, `3.3` | Tách file lớn: `PhrasebookPanel` ~`540` dòng, `DebriefHeroCard.tsx` `531` dòng, `NextBestAction.tsx` `346` dòng, `WarmupCard` ~`1000` dòng (`UX-STG-32`: `WarmupMissionBrief`/`WarmupPhraseList`) | Ngoài danh sách sở hữu từng gói | `WP-3.5` |
| A-11 ✅ | `UX-XC-50` | `WP-1.0` | Xác nhận lại **baseline axe ratchet** sau Home v2 (Home từng có `1` vi phạm `label-content-name-mismatch` ở nút mục tiêu mỗi ngày; nay mục tiêu nằm trong popover) và hạ ngưỡng nếu đã `0`; thêm khóa baseline theo `testInfo.project.name` nếu `mobile-webkit` lệch | Số đo cũ ở `WP-1.0` | `WP-3.5` |
| A-12 ◐ (WP-3.7: còn skeleton khớp từng màn, "Gửi chẩn đoán") | `UX-XC-34` | `WP-1.4` | Skeleton có kích thước khớp từng màn thật (hiện khối ước lượng) — đo CLS bằng Lighthouse; hash `#backup`/`#sync` cho CTA lỗi (`LL-AUTH-103`, `LL-SYNC-801/804`) — hiện CTA chỉ mở màn Cài đặt; `React.lazy` nhớ lần tải lỗi nên *Thử lại* của `AppErrorBoundary` không cứu chunk hỏng (cần tải lại từng panel); "Gửi chẩn đoán" | Chờ `WP-2.7` (đã có deep link `?screen=`) | `WP-3.5` |

### A.2. Hành vi / logic

| ID | ID audit | Gói gốc | Mục còn lại | Lý do chưa làm | Đề xuất xử lý |
| :-- | :-- | :-- | :-- | :-- | :-- |
| A-13 ✅ | `UX-MODE-02`/`UX-AV-03` (ghi dữ liệu) | `WP-2.5`, `2.6` | **`reconnectPausedSec` chưa được ghi**: `sessionStore` phải gán `reconnectPausedSec: getExamReconnectPausedSec()` khi dựng `SessionRecord` của phiên exam (schema đã có) | File thuộc gói khác lúc đó | `WP-3.5` (+ test) |
| A-14 ✅ | §0.5 #11 | `WP-2.1`, `2.3`, `2.6` | `startSession`/`viewPastSession` đã chặn khi `Evaluating`; **`resetToIdle` cố ý chưa chặn** (đường hủy chấm + lối thoát `AppErrorBoundary`). Còn các nút gọi `resetToIdle()` rồi `startSession()` (`MistakeBankPanel:129`, `PhrasebookPanel:146/233`, `StudyPathPanel:206`, `WeaknessRadarSvg:500`, `LibraryHistoryPanel:101`, `DebriefHeroCard:405`, `DebriefScoreCard:163`, `WaveformStage`) cần kiểm `sessionState === 'Evaluating'` **trước** khi gọi (hoặc dùng helper chung); xem `C-09` về chính sách | Tránh phá test hủy chấm | `WP-3.5` + quyết định `C-09` |
| A-15 ✅ | §0.5 #12 | `WP-2.2`, `2.6` | Retell: transcript truyện đến **sau** `turnComplete` của truyện (sau `finishRetellSpeakingOps`) vẫn thành lượt Q&A (đã có cờ `rt.retellStoryTurnOpen` cho phần commit sớm) | Cần cờ runtime thêm ở `sessionTypes` | `WP-3.5` |
| A-16 ✅ | `UX-XC-01` | `WP-2.1`, `2.2` | "Chỉ đọc khi AI audio không phát": lượt AI chốt tại `turnComplete` (có thể còn phát nốt) nên `role="log"` vẫn `polite`; thêm cờ "đang phát" nếu cần (hiện người dùng SR có `srAnnouncements = off`) | Cần cờ từ `sessionStore` | `WP-3.5` |
| A-17 ✖ (không làm (a11y); xem WP-3.7 §3) | `UX-STG-25` | `WP-2.1` | Đổi `aria-label` nút mic thành cố định *"Micro"* (hiện là nhãn trạng thái); phải sửa `M4SpeakingModes.test.tsx`, `M2Features`, nhãn E2E | Phụ thuộc test của `WP-2.6` | `WP-3.5` |
| A-18 ✖ (hoãn; xem WP-3.7 §3) | `UX-STG-20`, `UX-STG-21` (bố cục) | `WP-2.2` | Phiên âm pinyin dạng `<ruby>` **theo từ**; chạm-giữ/double-tap tra từ ở mức `1–2` (hiện mức `1–3` đều token hóa từng từ); thu header pane còn 1 dòng `32px`, đưa mức transcript vào `⋯`; hạ `max-lg:max-h-[28vh]` của Transcript ở `practice` (`UX-MODE-01`) | Đổi test đang ghim giá trị | `WP-3.5` / đợt sau |
| A-19 ✅ | `UX-STG-12` | `WP-2.1`, `2.5` | Prop ẩn `SegmentedControl` chọn chế độ mic (`mic-mode-pill-group`) trong `MicPttControl` để đưa vào menu `⋯` của dock (`StageDockMenu` đã nhận `items`) | Cần sửa `MicPttControl` | `WP-3.5` |
| A-20 ✅ | `UX-MODE-11`, `UX-MODE-12`, `UX-MODE-16` | `WP-2.5` | Lightbox pinch-zoom ảnh đề; biểu đồ TOPIK dạng thanh HTML + bảng trong `<details>`; interstitial `1,5–2s` giữa Part (cần hoãn chuyển câu trong `examRunner`, làm lệch nhịp mọi test fake-timer của `sessionStore.test.ts`) | Điểm tách cho phép | `WP-3.5` |
| A-21 ✅ | `UX-MODE-28/30/32/33/34` | `WP-2.6` | Debate: chuyển pha thủ công + *"Lượt 3/6"*; `InterpretControls`: quy tắc `VI ➜ EN`, bỏ *"Rollover"*; gộp `isAdvancedBand` (`DebateSetupBar` vs `DebateStagePanel`); badge loại bài/thời lượng và hạ *Đánh dấu xong* ở `StudyPathPanel`; chuyển chuỗi cứng của `DebateSetupBar`/`InterpretControls`/`StudyPathPanel` sang `t()` | Điểm tách cho phép | `WP-3.5` |
| A-22 ✖ (hoãn; xem WP-3.7 §3) | `UX-MODE-31` (còn lại) | `WP-2.6` | Placement: câu mẫu chữ cho A0, picker CEFR tự chọn | Hoãn | `WP-3.5` |
| A-23 ✖ (không làm; xem WP-3.7 §3) | Reflex/Shadowing/Pronunciation (§0.5 #14) | `WP-2.4`, `2.6` | `drillTimeExtension` chưa áp cho Reflex (giới hạn do người dùng chọn), Shadowing, Pronunciation; `durationLimitSec` lưu vẫn là giá trị danh nghĩa (schema chỉ `180/120/90`) | Không có đồng hồ để giãn | `WP-3.5` |
| A-24 ✅ | `UX-BM-14`, `UX-AV-02` | `WP-2.4`, `3.3` | **Thêm điều khiển Cài đặt** cho `celebrationsEnabled` (*"Ghi nhận khi có tiến bộ"*) và `correctionLevel` (hiện chỉ schema/mặc định; tắt qua dữ liệu/sao lưu); cân nhắc đọc `weeklyGoalMinutes`/`onboarding` hoặc bỏ khỏi schema (hiện không có người đọc) | `AccessibilitySection` thuộc `WP-2.4` | `WP-3.5` |
| A-25 ◐ (WP-3.7: có nav nhóm; không làm ô lọc) | `UX-NAV-49` | `WP-2.4` | Cài đặt: bố cục trang con, sidebar nhóm, ô lọc khi `> 25` mục (hiện 1 trang cuộn 8 nhóm) | Hoãn | `WP-3.5` |
| A-26 ✅ | `UX-XC-44`, `UX-BM-10` | `WP-2.1`, `3.4` | `src/state/haptics.ts` (`vibrateShort` mở/đóng mic) chuyển sang `lightImpact` để iOS/native cũng được cue | Giữ nguyên có chủ đích | `WP-3.5` |
| A-27 ✖ (chờ B-47; xem WP-3.7 §3) | `UX-STG-26` | `WP-3.4` | `NativeCapacitorAudioEngine.getOutputLevel` (hiện `null` → sóng AI dùng animation cố định); Slow Mode `0.85x` (HTML-audio) cũng rơi về animation cố định | Cần thêm API plugin native | `WP-3.5` (mock) → `B-47` |
| A-28 ◐ (WP-3.7: còn "Chọn bài" từ Khám phá) | `UX-NAV-25` | `WP-2.8` | Sheet *Đối tác AI* riêng (hiện dòng tóm tắt + `SpeakingPartnerBar` mở rộng tại chỗ); `Debate` trong sheet ghi thẳng `debateDraft` (không theo *Hủy*); hero *"Bài đang chọn"* chưa nhận bài chọn từ Khám phá khi không bấm *Nói* (Kho chỉ có *Nói ngay*; nếu thêm *Chọn bài* thì hero phải đọc `selectedScenarioId`) | Hoãn | `WP-3.5` |
| A-29 ◐ (WP-3.7: còn nhóm theo cấp, sắp xếp, ô nhảy trang, FAB) | `UX-NAV-34`, `UX-NAV-27` (còn lại), `UX-NAV-04` | `WP-2.7` | Sheet *"Tạo thêm bằng AI"* (hiện hàng inline + `+10`); gom kết quả tìm theo cấp (tiêu đề nhóm), sắp xếp Đề xuất/Số thứ tự/Chưa nói trước, ô nhảy trang; FAB *Nói ngay* (tùy chọn); `AiExamGeneratorModal` còn bảng `DEFAULT_BAND_BY_EXAM_TYPE` riêng (đã có bản dùng chung ở `catalogDisplay.ts`) | Hoãn | `WP-3.5` |
| A-30 ✅ | `UX-NAV-40` | `WP-2.7`, `3.3` | Gỡ sub-tab *"Lộ trình 15 bài"* khỏi tab Tiến độ (đã có ở Khám phá) + sửa `DebriefAndLibrary`/`M4SpeakingModes` và E2E `m3`/`m4` (`getByRole('button', {name: /Lộ trình 15 bài/})`); sub-tab `radar` của `openLibraryTab` | Giữ để không sửa test | `WP-3.5` |
| A-31 ◐ (WP-3.7: còn bảng điều kiện/biểu đồ so sánh) | `UX-DBF-05/08`, `UX-BM-05` | `WP-2.3`, `3.2` | *Cách tính* đầy đủ (biểu đồ so sánh, bảng điều kiện, gom cảnh báo thay vì hạ vào *Cách tính*); **trích dẫn bằng chứng theo từng tiêu chí + nút ▶ nghe đúng câu** (A/B theo `turnIndex` đã có) | Mức tối thiểu | `WP-3.5` |
| A-32 ✅ | §0.5 #10 (`plan_primary`) | `WP-2.3`, `3.3` | Next Best Action: Study Path chưa nạp ở Debrief nên `plan_primary` luôn `null`; retry drill cố định `mode: 'pronunciation'` (nên theo mode phiên); `debriefActions.launchRetryDrill` nên ủy quyền cho `retryDrill.launchRetryDrill` (một hàm) | Nằm ở file `WP-3.2` | `WP-3.5` |
| A-33 ◐ (WP-3.7: còn chia sẻ dạng ảnh (C-12)) | `UX-DBF-32/40/41/45` | `WP-3.3` | Vòng ngoài radar mờ Δ `5` phiên trước; so sánh 2 phiên trong Lịch sử; nút *"Audio đã dọn"* khi blob bị FIFO (`BR-25`); chia sẻ dạng ảnh/menu chia sẻ đầy đủ (hiện chỉ văn bản) — xem `C-12`; "Nói lại" từ Lịch sử giữ **đúng** twist cũ (hiện xoay twist kế) cần hàm ở `debriefActions.ts` | Mức tối thiểu | `WP-3.5` |
| A-34 ◐ (WP-3.7: còn nhập `usable` từ phiên nói thật) | `UX-BM-13`, `UX-BM-06` | `WP-3.2` | Cụm câu: tô màu trạng thái trong `TranscriptPane`, lọc theo trạng thái, nhập `usable` từ phiên nói thật; `appStore` thêm action `setMistakeDismissed`/`setPhraseMastery` gọi `scheduleAutoGoogleSync` (hiện thay đổi đi theo lần đồng bộ kế); `sessionStore.resolveInjectedMistakes` nhánh `targetMistakeIds` thêm `&& !dismissedAt`; `speakSampleWithBrowserTts` báo thiếu giọng (đổi sang `debrief/playback/tts.speakSample`) | Ngoài file sở hữu | `WP-3.5` |
| A-35 ◐ (WP-3.7: còn `WarmupCard` thuộc tính cứng ngoài lint) | `UX-BM-02`, `UX-STG-32` | `WP-3.1` | Trial: thông báo *"thiết bị chưa có giọng"* khi `speechSynthesis` thiếu `ja/ko/zh` (hiện phát im lặng); bảng *"1 phiên 10 phút ≈ N token"* ở Cài đặt (mới có dòng ở KeyVault, `UX-BM-07`); chuyển chuỗi cứng còn lại của `WarmupCard` | Hoãn | `WP-3.5` |
| A-36 ✖ (hoãn/C-11; xem WP-3.7 §3) | `UX-BM-10` (earcon), `UX-XC-46` | `WP-3.4` | Earcon tùy chọn (cần khóa `uxSettings` mới + chặn khi `isMicGateOpen()`) — xem `C-13`; Cài đặt đổi phím hotkey Tauri; cảnh báo Bluetooth native qua `LingoAudioPlugin` (`FR-18`) | Cần khóa schema / plugin native | `WP-3.5` / sau `Gate M3-Device` |
| A-37 ✖ (không làm; xem WP-3.7 §3) | `UX-XC-45` | `WP-1.4`, `3.4` | Mô tả tinh chỉnh thẻ cài PWA trên Edge/Firefox (`beforeinstallprompt` không có) — chỉ hướng dẫn iOS hiện có | Hoãn | `WP-3.5` |
| A-38 ✅ | TC | `WP-2.5` | Viết `tests/e2e/ux-v2-exam-mobile.spec.ts` (`TC-UX-EXAM-05`: đồng hồ + đề trong màn đầu `360×740` mọi pha; reconnect giữa `speak`) | Môi trường lúc đó không có trình duyệt Playwright | `WP-3.5` |
| A-39 ✅ | `UX-AV-07` (kiểm tra) | `WP-3.1` | `grep` `"100% riêng tư"`/`"100% trên máy"` trong `src`, `index.html`, `vite.config.ts` = `0` (đã đúng); **thêm test chặn tái xuất hiện** và rà `README.md`, `docs/02`, `docs/07`, `docs/superpowers/**` còn câu cũ | Chưa có test | `WP-3.5` |

---

## B. Cần thiết bị thật / CI WebKit / môi trường native

> Tất cả mục dưới đây **chưa xác minh**. `mobile-webkit` (iPhone 14) mới chỉ được cấu hình, **chưa chạy cục bộ** (thiếu thư viện hệ thống); CI cần chạy lần đầu cho toàn bộ `ux-v2-*.spec.ts`. Mục `B-01..B-30` là danh sách §6 của kế hoạch (số §6 trong ngoặc). Các mục `GATE M3-DEVICE` **không** được đóng bởi `M5`.

### B.1. Danh sách §6 của kế hoạch

| ID | ID audit | Gói gốc | Cần xác minh | Nền tảng | Đề xuất xử lý |
| :-- | :-- | :-- | :-- | :-- | :-- |
| B-01 (§6.1) | `UX-DS-17/30`, `UX-XC-42` | `WP-1.4` | Header/safe-area dưới notch/Dynamic Island dọc + ngang; `apple-mobile-web-app-status-bar-style` (`black` trên nền sáng sẽ thấy thanh đen) | iOS Safari/PWA/Capacitor | Người có iPhone |
| B-02 (§6.2) | `UX-STG-04/06/07`, `UX-DS-08`, `UX-XC-43`, `UX-NAV-12` | `WP-1.2`, `2.2` | Dock mic `100dvh` khi thanh URL co giãn và khi bàn phím ảo mở; Hint/BYO/KeyVault không bị che, không auto-zoom | iOS | Người có iPhone |
| B-03 (§6.3) | `UX-DS-06` | `WP-1.2` | Modal khóa cuộn, không cuộn xuyên nền (`overflow:hidden` trên `<html>` có đủ hay cần `position:fixed`) | iOS Safari | Người có iPhone |
| B-04 (§6.4) | `ADR-002` | `WP-2.8`, `3.1`, `2.6` | `AudioContext` khởi tạo trong click ở: *Nói ngay* (Home v2), *Tiếp tục* sau lưu key, *Nói thử*, *Bắt đầu nói* (Diary/4-3-2), CTA Debrief | iOS Safari/WKWebView | Người có iPhone |
| B-05 (§6.5) | `UX-DBF-20` | `WP-3.2` | A/B: `new Audio(blobURL)` rồi `speechSynthesis` có bị chặn autoplay; có giọng `ja-JP/ko-KR/zh-CN` không | iOS | Người có iPhone |
| B-06 (§6.6) | `UX-XC-41` | `WP-3.4` | Wake lock khi Auto-Lock `30s` trong Prep `60s`/4-3-2 `180s`; chế độ Tiết kiệm pin (từ chối → toast); WKWebView có `navigator.wakeLock` | iOS | Người có iPhone |
| B-07 (§6.7) | `UX-XC-49`, `UX-DS-15`, `UX-DBF-44` | `WP-1.1` | Dynamic Type XXL; cỡ `rt` furigana ở chữ nhỏ (`max(0.6875em, 0.6875rem)`) | iOS | Người có iPhone |
| B-08 (§6.8) | `UX-XC-25/28` | `WP-3.4` | Từ chối quyền mic → hướng dẫn *Cài đặt › LingoLive › Micro*; hộp thoại quyền tiếng Việt (`InfoPlist.strings` phải thêm vào target Xcode; `knownRegions` chưa có `vi`) | iOS | Người có iPhone + Xcode |
| B-09 (§6.9) | `UX-NAV-01`, `UX-XC-40` | `WP-2.7` | Back phần cứng/cử chỉ ở Nói, Khám phá, modal, Hint sheet, Stage (mở hộp thoại, không mất phiên); Back ở *Nói* thoát app; `npx cap sync android` | Android 12–15 | Người có Android |
| B-10 (§6.10) | `UX-XC-42` | `WP-3.4` | Edge-to-edge Android 15: header/bottom bar không chui dưới status/navigation bar, không bị đẩy đôi (`adjustMarginsForEdgeToEdge: 'auto'` + `env(safe-area-inset-*)`) | Android 15 | Người có Android |
| B-11 (§6.11) | `UX-DS-16`, `UX-XC-49` | `WP-1.1` | Text zoom hệ thống `1,3–2,0` | Android | Người có Android |
| B-12 (§6.12) | `UX-XC-44`, `UX-BM-10` | `WP-3.4` | Rung PTT qua `@capacitor/haptics` và web `vibrate`; nhịp thị giác ở iOS | Android/iOS | Người có thiết bị |
| B-13 (§6.13) | `UX-DS-19`, `UX-STG-15`, `UX-XC-35/36`, `UX-NAV-31` | `WP-2.1`, `2.2`, `2.7` | `backdrop-blur`, re-render Stage, `content-visibility` khi nói liên tục `60s` với `30+` lượt ZH/JA, parse catalog `~0,45 MB` trên máy tầm thấp (Snapdragon 6xx) | Android tầm thấp | Người có Android thấp |
| B-14 (§6.14) | `UX-XC-45`, `BR-31` | `WP-1.1`, `1.4`, `3.4` | Icon maskable không bị crop (maskable.app), cài PWA (`beforeinstallprompt`, thẻ *Cài ứng dụng*), banner cập nhật chờ khi đang trong phiên, `theme-color` khi đổi theme OS | Android Chrome | Người có Android |
| B-15 (§6.15) | `UX-STG-08`, `UX-MODE-19` | `WP-2.2` | TTS mẫu (Hint/Guided/Coach/WordLookup/Debate) qua loa ngoài ở Hands-Free: không kích `UserSpeaking`, không vào Turn WAV | Mọi nền tảng | Người có thiết bị |
| B-16 (§6.16) | `UX-MODE-02` | `WP-2.5` | Bíp Exam **không** có trong WAV, mic mở ngay sau bíp (không mất âm đầu câu) | iOS + Android | Người có thiết bị |
| B-17 (§6.17) | `UX-STG-11`, `UX-BM-11` | `WP-2.1`, `3.4` | Rút tai nghe/đổi Bluetooth giữa phiên → *Bật lại micro* khôi phục; banner cảnh báo HFP (heuristic nhãn thiết bị) xuất hiện đúng; nhãn `enumerateDevices` của AirPods/HFP | Bluetooth (`Gate M3-Device`) | Người có tai nghe BT |
| B-18 (§6.18) | `LL-AUD-306` | `WP-2.1` | Cuộc gọi đến giữa phiên → copy `LL-AUD-306` dễ hiểu, *Tiếp tục phiên* hoạt động | Android/iOS (`Gate M3-Device`) | Người có thiết bị |
| B-19 (§6.19) | `UX-MODE-07` | `WP-2.5` | Tắt Wi-Fi `5–10s` giữa pha `speak`: đồng hồ dừng, không nhảy câu, resume đúng, announcer *Tiếp tục câu N · còn M:SS* | Mọi nền tảng | Người có thiết bị |
| B-20 (§6.20) | `UX-MODE-18` | `WP-2.6` | Pronunciation + A0: nghe audio AI **không** có câu tiếng Việt | Mọi nền tảng | Người có thiết bị |
| B-21 (§6.21) | `UX-MODE-20` | `WP-2.6` | Diary/4-3-2 với pha `ready`: không thu tiếng ồn đầu buổi | Mọi nền tảng | Người có thiết bị |
| B-22 (§6.22) | `UX-DS-03`, `UX-XC-04` | `WP-1.2` | `SelectField`: double-tap có mở `2` picker; ↑/↓ có đọc option (`aria-activedescendant` trên `<select>`) | VoiceOver/TalkBack/NVDA | Người dùng SR |
| B-23 (§6.23) | `UX-XC-01/15`, `UX-MODE-03` | `WP-2.1`, `2.2`, `2.5` | Transcript `role="log"` chỉ đọc lượt đã chốt, Turn Pill, mốc giờ Exam/Drill đọc đúng lúc, không chồng tiếng AI; mũi tên chọn từ; nhãn `⋯`; cột biểu đồ + tooltip `role="status"` | VoiceOver/TalkBack | Người dùng SR |
| B-24 (§6.24) | `R3` audit 06 | `WP-2.1` | Giọng SR đọc qua loa có lọt mic ở Hands-Free | SR + loa ngoài | Người dùng SR |
| B-25 (§6.25) | `UX-DS-14/15` | `WP-1.1` | Ruby furigana/pinyin đọc thế nào sau khi thêm `<rp>`; `lang="zh-Latn-pinyin"` | SR | Người dùng SR |
| B-26 (§6.26) | `UX-XC-46` | `WP-3.4` | Hotkey `Ctrl/Cmd+Shift+Space` bị app khác chiếm → toast; menu Edit cho `Cmd+C/V` trong ô key (menu Rust **hoãn** sau `Gate M3-Device`) | Tauri Win/macOS/Linux | Người có máy desktop |
| B-27 (§6.27) | `UX-STG-09` | `WP-2.1` | `Space` sau khi click chuột nút khác trên Chrome/Firefox/Safari/Tauri | Desktop | Người có máy desktop |
| B-28 (§6.28) | `UX-DS-04/20` | `WP-1.1`, `1.2` | Windows High Contrast/`forced-colors`: focus ring, `SegmentedControl` active, `.ll-btn` còn phân biệt được | Windows | Người có Windows |
| B-29 (§6.29) | `UX-XC-48` | `WP-2.4` | Đăng nhập Google trên Capacitor/Tauri: copy *"chỉ khả dụng trên Web"* rõ ràng | Native | Người có thiết bị |
| B-30 (§6.30) | `UX-NAV-11`, `D-1` | `WP-2.4` | Đồng bộ key qua Google: máy thứ hai giải mã được key không cần passphrase (xác nhận cơ chế `vaultKey` để chốt copy) | 2 thiết bị | Người có 2 máy + chủ sản phẩm |

### B.2. Bổ sung từ các delta (không có trong §6)

| ID | ID audit | Gói gốc | Cần xác minh | Nền tảng | Đề xuất xử lý |
| :-- | :-- | :-- | :-- | :-- | :-- |
| B-31 | `UX-XC-50` | `WP-1.0` | `mobile-webkit` (iPhone 14) chạy toàn bộ `ux-v2-*.spec.ts` (đặc biệt `ux-v2-a11y-smoke`) và so baseline axe với Chromium; `webkit` desktop; Lighthouse `3` route trên bản deploy thật; `suspendMicGate` với `AudioWorklet` thật khi lớp phủ mở lúc đang bắt âm | CI WebKit + deploy | Người có CI/Cloudflare |
| B-32 | `UX-DS-01/05` | `WP-1.1` | Thẩm mỹ viền input đậm hơn (`3,3:1`) ở `QuickSetup`/KeyVault/Cài đặt (rủi ro `R6` audit 06); CJK `:lang(ja)` `line-height 1,8`, `zh 1,75`, `font-synthesis: none`; `@layer components`/`:lang()` danh sách/`scroll-padding calc` trên Chrome/Safari/WebView tối thiểu | Trình duyệt + máy thật | Người thiết kế |
| B-33 | `UX-DS-06/07` | `WP-1.2` | Bàn phím ảo iOS/Android: `scrollIntoView` + `visualViewport` trong `Sheet`/ByoContent/KeyVault/ô *Bí từ?* (mic thật sự im, chip hiện đúng) | iOS + Android | Người có thiết bị |
| B-34 | `UX-XC-34` | `WP-1.4` | Header dưới tai thỏ (iOS PWA, Capacitor, Android 15); `theme-color` khi đổi theme OS lúc đang mở app; toast *offline-ready* ở lần cài đầu; đọc của VoiceOver/TalkBack cho vùng `polite` trong phiên | iOS + Android | Người có thiết bị |
| B-35 | `UX-STG-01/35` | `WP-2.1` | PTT/chen lời giữ `300ms` trên cảm ứng; `navigator.permissions.query('microphone') = denied` hiện đúng hướng dẫn; đổi Rảnh tay↔PTT giữa phiên (thời gian reconnect thực, không mất lượt); layout `360×640`: Pill + mic trong màn đầu ở roleplay/coach/exam (header `2` hàng + dock ≈ `215px`) | iOS + Android | Người có thiết bị |
| B-36 | `UX-DBF-10/13` | `WP-2.3` | Debrief `360×640` ở trạng thái **ước lượng từ chữ**: CTA còn bị thanh tab che ≈ `28px` (xem `C-08`); banner dự phòng (`debrief-fallback-notice`) chưa có biến thể gọn; đo ở `mobile-webkit` | iOS + Android | Người có thiết bị |
| B-37 | `UX-MODE-01/10` | `WP-2.5` | Đồng hồ + đề trong màn đầu `360×740` ở mọi pha với bàn phím ảo của Giấy nháp mở (thanh sticky có bị che); `prefers-reduced-motion` (không nháy viền, thanh indeterminate đứng); offline lần đầu (xem `A-08`) | iOS + Android | Người có thiết bị |
| B-38 | `UX-MODE-20/22` | `WP-2.6` | *Bắt đầu nói* mở mic ngay ở Diary/4-3-2 trên iOS (không trễ do `import()`); mốc `60/90s` Retell và `drillTimeExtension ×1,5/×2`; `PhaseAnnouncer` ở mốc `30/10/0` không chồng tiếng AI | iOS + SR | Người có thiết bị |
| B-39 | `UX-NAV-01` | `WP-2.7` | Chrome Android PWA đã cài: vuốt Back khớp ngăn xếp, `shortcuts` hiện ở menu giữ icon; iOS Safari vuốt cạnh trái khi đang phiên; thanh dọc `>= lg` và `inert` khi mở KeyVault | Android + iOS | Người có thiết bị |
| B-40 | `UX-NAV-17/50` | `WP-2.8` | `360×640`: *Nói ngay* trong màn đầu, không bị bottom bar che; sheet cấu hình không bị bàn phím ảo che `SelectField`; sheet `LL-AUD-301` (`http://` ngoài `localhost`) và offline thật (chế độ máy bay); VoiceOver đọc tiêu đề sheet và trả focus | iOS + Android | Người có thiết bị |
| B-41 | `UX-BM-02`, `UX-NAV-08` | `WP-3.1` | `navigator.clipboard.readText()` (iOS hỏi quyền; Firefox không hỗ trợ → gợi ý dán thủ công); chất lượng thu/nghe lại *Nói thử* trên loa ngoài (echo khi nghe lại ngay sau khi thu); `speechSynthesis` thiếu giọng `ja/ko/zh`; E2E wizard `<= 5` chạm trên `mobile-webkit` | iOS + Android | Người có thiết bị |
| B-42 | `UX-DBF-19/20` | `WP-3.2` | **Độ chính xác nhãn `turnIndex` của Gemini** chưa đo (khi sai/thiếu A/B ẩn thay vì phát nhầm); A/B `A→B` trên iOS Safari (phát WAV rồi TTS liên tiếp, `AudioContext` đã mở); kéo slider bằng ngón tay | iOS + Android + API thật | Người có key |
| B-43 | `UX-DBF-31..41` | `WP-3.3` | `navigator.share` iOS/Android (hủy = `AbortError` không báo lỗi); tải `.txt` trên iOS Safari; chạm cột biểu đồ `>= 24px`; đọc cột/tooltip bằng VoiceOver/TalkBack | iOS + Android | Người có thiết bị |
| B-44 | `UX-XC-42/25/28` | `WP-3.4` | **Biên dịch** `LingoAudioPlugin.kt` (`openAppSettings`: `Intent`/`Uri`/`Settings`) bằng Gradle và `LingoAudioPlugin.swift` bằng Xcode (chưa build); `openAppSettings` mở đúng *Thông tin ứng dụng*/*Cài đặt › LingoLive*; keep-awake native; haptics Light so với web `vibrate` | Android + iOS | Người có Gradle/Xcode |
| B-45 | `UX-STG-26` | `WP-3.4` | Hình dạng thanh sóng AI theo giọng thật trên Safari (`AnalyserNode` sau `AudioContext` tạo trong click); Slow Mode `0.85x` rơi về animation cố định | iOS Safari | Người có iPhone |
| B-46 | `UX-XC-46` (Rust) | `WP-3.4` | Menu Edit/Quit/About trong `src-tauri/src/**` (macOS cần để `Cmd+C/V` hoạt động trong ô key) — **chưa viết**, hoãn sau `Gate M3-Device`; `navigator.wakeLock` trong WebKitGTK | Tauri | Sau `Gate M3-Device` |
| B-47 | `UX-STG-26`, `UX-BM-11` | `WP-3.4` | Cảnh báo Bluetooth native qua `LingoAudioPlugin` (`FR-18`) và `getOutputLevel` native — cần máy thật mới thiết kế/kiểm | Android + iOS | Sau `Gate M3-Device` |

---

## C. Cần quyết định của chủ sản phẩm (hoặc pháp lý/bảo mật)

| ID | ID audit | Gói gốc | Quyết định cần chốt | Hiện trạng / giá trị đang giả định | Đề xuất người xử lý |
| :-- | :-- | :-- | :-- | :-- | :-- |
| C-01 (= `D-1`, `OD-07`) | `OD-07`, `UX-NAV-11` | `WP-2.4` | Mô hình mật mã đồng bộ API key: **P1** giữ `vaultKey` do server cấp + nói thật (đang áp dụng), **P2** passphrase E2EE đúng `ADR-005` (migration giải mã gói cũ rồi mã hóa lại, review bảo mật), **P3** bọc khóa lai, **P4** ngừng đồng bộ key | **ĐÃ GIẢI QUYẾT (2026-12-10): chọn `P2`** — passphrase E2EE đúng `ADR-005`, passphrase chỉ ở RAM, tạo/nhập/nâng cấp gói cũ/tắt; xem `ADR-005` §4.2. Còn lại: review bảo mật độc lập | Chủ sản phẩm + người review bảo mật |
| C-02 (= `D-2`) | `UX-NAV-11` | `WP-2.4` | Thêm công tắc *"Đồng bộ API key qua tài khoản Google"* **mặc định tắt**? (đổi hành vi bảo mật: người dùng hiện tại có thể "mất" key ở máy thứ hai) | **ĐÃ GIẢI QUYẾT (2026-12-10):** đồng bộ key là opt-in, **mặc định tắt** (bật qua *Bật đồng bộ API key* + đặt cụm mật khẩu) | Chủ sản phẩm |
| C-03 (= `D-3`) | `UX-STG-34` | `WP-2.8`, `3.8` | **Đã giải quyết**: không phân phối clip tĩnh; nút *Nghe thử* phát thử on-device bằng key của chính người dùng (phiên Live ngắn, cache trong bộ nhớ). Xem `WP-3.8.md`. Còn lại: kiểm tra trên thiết bị thật (iOS Safari `AudioContext`, Bluetooth) và chất lượng giọng `zh/ja/ko`. | — | — | — |
| C-04 (= `D-4`) | `UX-BM-08`, `UX-AV-07` | `WP-2.4`, `3.1` | **Duyệt câu chữ 3 dòng** về dữ liệu ở free tier Gemini (Google có thể dùng nội dung để cải thiện sản phẩm, có thể có người duyệt; EEA/CH/UK áp như trả phí) — audit tự ghi "cần đọc lại điều khoản hiện hành" | Câu chữ đã vào `DataWhereBlock`/Cài đặt/`docs/01` nhưng **chưa được duyệt** | Chủ sản phẩm / pháp lý — **chặn phát hành** |
| C-05 (= `D-5`) ✅ | `UX-XC-20` | `WP-1.0`, `WP-3.9` | **Đã giải quyết (`D-5` = làm)**: bản dịch tiếng Anh đầy đủ (`src/locales/en/`, ~1.750 khóa) chọn được ở Cài đặt › Giao diện, nạp trễ (0 byte `en` trong entry), lưu ở `AppSettings.uiLanguage`. Xem `WP-3.9-en-locale.md`. Còn lại: người bản ngữ duyệt văn phong; dịch nội dung gói bài/nhãn `*Vi` (ngoài phạm vi, giữ tiếng Việt) | — | Chủ sản phẩm (duyệt văn phong `en`) |
| C-06 (= `D-6`) | — | nhiều gói | Xác nhận các giá trị mặc định đã giả định: `examStrictnessDefault = 'practice'` (`beginner` luôn `practice`), `confirmEndSession = true`, `correctionLevel = 'light'`, gợi ý cài PWA sau `2` phiên, ngưỡng *Xem bản nhanh từ chữ* `20s`, mục tiêu tuần = mục tiêu ngày × `5` | Đã triển khai theo giá trị này; đổi không cần sửa kế hoạch | Chủ sản phẩm |
| C-07 | `UX-BM-07` | `WP-3.1` | Hằng `AUDIO_TOKENS_PER_SECOND` là `25` hay `32` (tài liệu Gemini từng ghi cả hai; `speakingCost.ts` ghi nguồn + ngày `2026-12-09`) — ảnh hưởng *"≈ X phút nói"* và *"10 phút ≈ 15.000 token"* | Đang dùng `25`; **cần xác minh lại bản hiện hành trước khi phát hành** | Chủ sản phẩm / người đọc tài liệu Gemini |
| C-08 | `UX-DBF-10/13` | `WP-2.3` | Debrief `360×640` ở trạng thái ước lượng từ chữ: CTA bị thanh tab che `~28px` — rút đoạn mô tả `estimatedDesc` hoặc đưa nhãn tin cậy gọn hơn (thay đổi **nội dung**) | Chưa đạt tiêu chí "CTA trên thanh tab" ở trạng thái này | Chủ sản phẩm + thiết kế |
| C-09 | §0.5 #11 | `WP-2.6` | Chính sách chặn `resetToIdle` khi `Evaluating` (hiện **cố ý chưa chặn**: là đường hủy chấm và lối thoát của `AppErrorBoundary`): chặn hẳn + thêm đường hủy riêng, hay chỉ kiểm ở từng nút (`A-14`)? | Mới chặn `startSession`/`viewPastSession` | Chủ sản phẩm + tech lead (người tích hợp quyết định ở `WP-3.5`) |
| C-10 | `UX-NAV-08` | `WP-3.1` | Wizard thiết lập nhanh có **tự mở** dạng modal ở lần chạy đầu không? (hiện chỉ là thẻ first-run có nút mở, vì nhiều spec E2E khởi động ở Home trống key) | Thẻ first-run, không tự mở | Chủ sản phẩm |
| C-11 | `UX-BM-10` | `WP-3.4` | Có thêm **earcon** tùy chọn (cần khóa `uxSettings` mới, chặn khi `isMicGateOpen()`, không vào Turn WAV)? | Không có earcon; chỉ rung/nhịp thị giác | Chủ sản phẩm |
| C-12 | `UX-DBF-41` | `WP-3.3` | Phạm vi *Chia sẻ*: có thêm dạng **ảnh**/menu chia sẻ đầy đủ không (ảnh có thể lộ điểm/ngữ cảnh học; hiện chỉ văn bản, không transcript mặc định) | Văn bản client-side | Chủ sản phẩm |
| C-13 | `UX-DS-10/30` | `WP-1.1` | Glyph icon chưa được **vẽ lại** cho `maskable`/`apple-touch-icon` (chỉ phủ nền full-bleed từ pixel góc `icon-512.png`); có cần thiết kế lại icon? | Glyph xa nhất ≈ `62%` bán kính, trong vùng an toàn `80%` | Thiết kế |
| C-14 | — | `SPEC-UX-V2` | Duyệt `SPEC-UX-V2` §9 để chuyển `DRAFT → APPROVED`; đóng `M5` (`GATE_REVIEW → COMPLETED`) chỉ sau khi `B` xong và `C-04` được duyệt | `DRAFT`/`GATE_REVIEW` | Chủ sản phẩm |

---

## D. Đã đóng từ §0.5 của kế hoạch (để đối chiếu — không còn tồn đọng)

| §0.5 | Mục | Trạng thái |
| :-: | :-- | :-- |
| #1 | `UX-STG-26` (web) | Xong ở `WP-3.4` (`getOutputLevel` web); native → `A-27`/`B-47` |
| #2 | Toast đổi thiết bị web | Xong (`WebAudioEngine` gộp `devicechange` `500ms` → `onRouteChange`; `ux-v2-devicechange.test.ts`) |
| #3 | `aria-label` mic | Còn → `A-17` |
| #4 | Pinyin `<ruby>`/header pane | Còn → `A-18` |
| #5 | `UX-BM-12` mức transcript theo band | **Một phần**: `SetupSheet` đặt `transcriptLevel` khi band qua ranh `A2/B1` (`WP-2.8`); chưa xử lý các đường đổi band khác (Placement/Khám phá) → ghi vào `A-28` |
| #6 | `UX-XC-01` | Còn → `A-16` |
| #7 | `StageContextRail` + `CoachRecastSpotlight` 2 lần | Xong (`WP-2.5`: rail gắn, Coach recast gắn `1` lần có test rào chắn) |
| #8, #9, #10 | *Cách tính*, bằng chứng + ▶, `plan_primary` | Còn → `A-31`, `A-32` |
| #11 | Race `Evaluating` ↔ phiên mới | **Một phần** → `A-14`, `C-09` |
| #12 | Chunk Retell đến muộn | **Một phần** → `A-15` |
| #13 | `UX-NAV-49`, `UX-NAV-11` | Còn → `A-25`, `C-02` |
| #14 | `hapticsEnabled`, `motionPreference`, `drillTimeExtension` | Xong phần đọc (`WP-2.4`, `3.4`); còn phần → `A-23`, `A-24`, `A-26` |
| #15 | Test đỏ do hành vi mới của gói khác | Đã xử lý ở cổng tích hợp (cổng tự động xanh); không nới assertion |
| #16 | Dọn khóa locale/chuỗi cứng | Còn → `A-01`, `A-02` |
| #17 | E2E mobile mới chưa chạy | Đã chạy ở `chromium` + `mobile-chromium`; `mobile-webkit` → `B-31` |
| #18 | Thiết bị thật | → mục `B` |

## E. Thứ tự đề xuất cho `WP-3.5`

1. `A-01`, `A-02`, `A-03`, `A-04` (dọn lint/locale/legacy) → nâng ESLint i18n lên `error`, `TC-90` đủ.
2. `A-13`, `A-14`, `A-08` (dữ liệu `reconnectPausedSec`, race `Evaluating`, precache bíp) — sửa lệch hành vi đã ghi trong tài liệu.
3. `A-05`, `A-06`, `A-11` (token/ratchet axe).
4. `A-24`, `A-25`, `A-31`, `A-32`, `A-33`, `A-34` (hoàn thiện Cài đặt/Debrief/Ôn tập).
5. Song song, ngoài code: chạy `B-31` (CI WebKit) và gửi danh sách `B` cho người có thiết bị; xin quyết định `C-01..C-14` (ưu tiên `C-04` vì chặn phát hành, `C-07`, `C-09`).
