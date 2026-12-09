# Audit UI/UX 06 — Vấn đề xuyên suốt: A11y, i18n, Error UX, Hiệu năng cảm nhận, Đa nền tảng, Kiểm thử UI

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `AUDIT-UX-06` |
| **Phạm vi** | `src/ui/**`, `src/App.tsx`, `src/main.tsx`, `src/locales/*`, `src/core/errors/AppError.ts`, `public/_headers`, `vite.config.ts`, `index.html`, `capacitor.config.ts`, `src-tauri/tauri.conf.json`, `android/`, `ios/`, `tests/ui`, `tests/e2e`, `playwright.config.ts`, `scripts/check-bundle.mjs`, `.github/workflows/*` |
| **Phương pháp** | Audit **tĩnh** (đọc code + grep + tính contrast bằng công thức WCAG + đo gzip `dist/` có sẵn ngày `2026-12-09`). Không chạy dev server, không sửa source. |
| **Đối chiếu** | `SPEC-UX-01 v1.2`, `SPEC-ERR-01 v1.2`, `SPEC-QA-01 v1.2`, `STATE-01 v1.4`, `AGENTS.md` |
| **Ngày** | `2026-12-09` |

---

## 1. Tóm tắt điều hành

1. **P0 — Ngõ cụt khôi phục lỗi:** CTA `EXPORT_BACKUP` (LL-DB-603/605/607, LL-AUTH-103) dẫn sang Settings nhưng UI Sao lưu/Khôi phục/Xuất chẩn đoán đã bị gỡ (commit `62d5fc9`); `appStore.exportBackup/importBackup/exportDiagnostics` không còn nơi gọi trong `src/ui` dù `FR-14` vẫn ghi `DONE`.
2. **i18n mới đạt khoảng 57%:** khoảng 442 dòng chuỗi tiếng Việt hardcode trong 47 file TSX, so với 577 lời gọi `t()`. `messageKey` (`err.*`) của AppError gần như không có trong `vi.json`, nên chưa thể thêm `en.json`.
3. **A11y mức trung bình khá:** focus ring, `lang=` và modal focus-trap tốt. Còn trượt **2.1.4** (phím tắt 1 ký tự H/R/T/Space không tắt được), **1.4.11** (viền control chỉ đạt 1.52:1) và **4.1.2** (SelectField lai native với custom). Transcript không có live region và không cuộn được bằng bàn phím.
4. **Error UX phân mảnh:** 29 khối `role="alert"` tự dựng trong 20 file, không có toast hay ErrorSurface chung. Banner lỗi toàn cục tô đỏ mọi severity và không có CTA. Hướng dẫn quyền micro dùng chung cho mọi nền tảng.
5. **Đa nền tảng còn hổng:** thiếu xử lý nút Back Android, thiếu Wake Lock, thiếu `safe-area-inset-top` (targetSdk 35 bị ép edge-to-edge), haptics không chạy trên iOS, hotkey Tauri không hiển thị trên UI.
6. **Hiệu năng:** entry `145,730 B` gzip trên ngân sách `184,320 B` (đã dùng 79%). `StageScreen` re-render khoảng 10 Hz khi nói vì `activeSpeakingSec` cập nhật mỗi frame 100 ms, và toàn repo không có `React.memo`.
7. **Kiểm thử UI:** không có axe, không có project viewport mobile, không có visual regression. Lighthouse a11y chỉ quét trang Home sau khi deploy.

---

## 2. Checklist WCAG 2.2 AA (A + AA)

Ký hiệu: ✅ Đạt · ⚠️ Đạt một phần · ❌ Trượt · ❓ Không rõ (cần thiết bị/runtime) · — Không áp dụng

| SC | Tiêu chí | KQ | Bằng chứng / ghi chú |
| :--- | :--- | :---: | :--- |
| 1.1.1 | Non-text Content | ⚠️ | 386 `aria-hidden` cho icon; `ExamVisualStimulus.tsx:156` có `alt`; Waveform `aria-hidden` kèm text trạng thái (`WaveformStage.tsx:255,334`). Biểu đồ cột 14 ngày chỉ có `aria-label` tổng, thiếu dữ liệu (`SpeakingProgressChart.tsx:302-305`). |
| 1.2.1 | Audio-only (prerecorded) | ❓ | Clip mẫu `.m4a` HSKK/TOPIK: chưa xác minh có bản text đi kèm. |
| 1.2.2 / 1.2.3 / 1.2.5 | Captions / AD (prerecorded) | — | Không có video. |
| 1.2.4 | Captions (Live) | ✅ | Transcript realtime 4 mức (`TranscriptPane.tsx:303-317`), mặc định mức 2 (`appStore.ts:508`). |
| 1.3.1 | Info & Relationships | ⚠️ | Label input phần lớn ổn (label ngầm/`htmlFor`). `aria-invalid` = 0 và `aria-describedby` = 0 trong toàn `src/ui`. SelectField lai (§3 UX-XC-04). |
| 1.3.2 | Meaningful Sequence | ❓ | Có đảo thứ tự bằng CSS: `order-1..3` (`App.tsx:246,272,323`), `lg:order-last` (`StageScreen.tsx:480`). Cần kiểm tra bằng SR. |
| 1.3.3 | Sensory Characteristics | ❓ | Chưa thấy hướng dẫn chỉ dựa vào màu hay vị trí; cần rà copy. |
| 1.3.4 | Orientation | ✅ | Không khóa hướng (`Info.plist:42-46`; Android `configChanges`). |
| 1.3.5 | Identify Input Purpose | — | Không có trường dữ liệu cá nhân. |
| 1.4.1 | Use of Color | ⚠️ | Cột “đạt mục tiêu” chỉ khác màu xanh lá/xanh dương (`SpeakingProgressChart.tsx:365`). BYO vượt 4.000 ký tự chỉ báo bằng viền đỏ (`ByoContentModal.tsx:217-219`). |
| 1.4.2 | Audio Control | ❓ | AI phát âm tự động sau khi user bấm bắt đầu; không có nút tắt hoặc giảm âm AI riêng ngoài “Ngắt lời”. |
| 1.4.3 | Contrast (Minimum) | ⚠️ | Token gốc đạt (text-secondary/surface 7.18:1). Opacity chồng nhau ở transcript cũ làm chữ phụ còn **2.40:1** (dark) và **2.05:1** (light) (`TranscriptPane.tsx:409-412,431-436`). |
| 1.4.4 | Resize Text | ✅ | Viewport không chặn zoom (`index.html:5`). Lưu ý: 77 chỗ `text-[10px]/[11px]` cố định px. |
| 1.4.5 | Images of Text | ✅ | Không phát hiện. |
| 1.4.10 | Reflow | ❓ | Cần test 320 CSS px: header sticky + bottom nav fixed (`App.tsx:239,271`), 33 `whitespace-nowrap`. |
| 1.4.11 | Non-text Contrast | ❌ | `--border-control` .24α ≈ **1.52:1** (dark) và .18α ≈ **1.47:1** (light) (`tokens.css:26,68`). Viền input/select là chỉ báo duy nhất của control. |
| 1.4.12 | Text Spacing | ❓ | 22 `truncate` (vd. `PwaUpdateBanner.tsx:42`, `MicPttControl.tsx:292`) có thể cắt chữ. |
| 1.4.13 | Content on Hover/Focus | ⚠️ | Tooltip biểu đồ cột chỉ hiện khi rê chuột (`SpeakingProgressChart.tsx:366-367`), không đóng được bằng Esc, không có trên chạm. |
| 2.1.1 | Keyboard | ⚠️ | Vùng cuộn transcript không có `tabIndex` (`TranscriptPane.tsx:338-342`). Cột biểu đồ không focus được. PTT qua `Space` ổn (`useStageShortcuts.ts:154-237`). |
| 2.1.2 | No Keyboard Trap | ✅ | Modal có Esc và trả focus (`useDialogFocus.ts:63-116`). |
| 2.1.4 | Character Key Shortcuts | ❌ | `H`/`R`/`T`/`Space` toàn cục trên Stage, không có cài đặt tắt hay đổi (grep `shortcutsEnabled` = 0). |
| 2.2.1 | Timing Adjustable | ⚠️ | Exam được miễn (essential). Diary/4-3-2/Retell không có tùy chọn gia hạn (`DiaryTimerBar.tsx`, `Drill432Panel.tsx`, `RetellPhaseBar.tsx`: grep “pause” = 0). |
| 2.2.2 | Pause, Stop, Hide | ⚠️ | Animation vô hạn (`lingo-wave`, `lingo-breathe`) chỉ tắt theo OS `prefers-reduced-motion` (`tokens.css:517-547`), không có tùy chọn trong app. |
| 2.3.1 | Three Flashes | ✅ | Không thấy hiệu ứng nhấp nháy nhanh. |
| 2.4.1 | Bypass Blocks | ⚠️ | Có `<main>`/`<nav>`/`<header>` nhưng không có skip link. |
| 2.4.2 | Page Titled | ⚠️ | `document.title` không đổi theo màn (grep = 0), luôn là “LingoLive”. |
| 2.4.3 | Focus Order | ⚠️ | Đổi màn thì focus nhảy tới `h1` (`App.tsx:152-196`), tốt. Rủi ro đến từ `order-*`. |
| 2.4.4 | Link Purpose (in context) | ⚠️ | Nhãn lặp y hệt ở mọi lượt: “Phát lượt AI 1.0x”, “Dịch lượt AI sang tiếng Việt” (`TranscriptPane.tsx:463,482,499`). |
| 2.4.5 | Multiple Ways | — | SPA, có nav chính. |
| 2.4.6 | Headings & Labels | ⚠️ | `nav` và nút brand cùng tên “LingoLive” (`App.tsx:243,267`). |
| 2.4.7 | Focus Visible | ⚠️ | 222/226 nút có ring focus. Điểm SVG biểu đồ dùng `outline-none` và không có ring (`SpeakingProgressChart.tsx:503`). |
| 2.4.11 | Focus Not Obscured (Min) | ❓ | Header sticky + bottom nav fixed, không có `scroll-padding` (grep = 0). |
| 2.5.1 | Pointer Gestures | ✅ | Không có gesture đường đi hay đa điểm. |
| 2.5.2 | Pointer Cancellation | ✅ | PTT giữ là essential, có `pointercancel` và chế độ Tap-to-Toggle (`MicPttControl.tsx:256-261`). |
| 2.5.3 | Label in Name | ⚠️ | Nút hiển thị “Dịch VI”/“Đang dịch...” nhưng `aria-label` ghi “Dịch lượt AI sang tiếng Việt” (`TranscriptPane.tsx:499,507`). |
| 2.5.4 | Motion Actuation | — | |
| 2.5.7 | Dragging Movements | ✅ | `draggable={false}` cho mic. |
| 2.5.8 | Target Size (Min) | ✅ | Nhỏ nhất 28px (`SelectField.tsx:370`), vẫn ≥ 24px. Chưa đạt chuẩn nội bộ 44px (xem UX-XC-17). |
| 3.1.1 | Language of Page | ✅ | `<html lang="vi">` (`index.html:2`). |
| 3.1.2 | Language of Parts | ✅ | 121 thuộc tính `lang=` cho nội dung ngoại ngữ và phiên âm. |
| 3.2.1 / 3.2.2 | On Focus / On Input | ✅ | Không thấy đổi ngữ cảnh bất ngờ. |
| 3.2.3 | Consistent Navigation | ✅ | Nav ổn định, ẩn khi đang trong phiên (`App.tsx:225-226`). |
| 3.2.4 | Consistent Identification | ⚠️ | Thuật ngữ lẫn lộn (UX-XC-21). |
| 3.2.6 | Consistent Help | — | Chưa có cơ chế trợ giúp. |
| 3.3.1 | Error Identification | ⚠️ | Có text lỗi nhưng không gắn vào field (`aria-describedby` = 0). |
| 3.3.2 | Labels or Instructions | ✅ | Phần lớn có label hoặc placeholder kèm label. |
| 3.3.3 | Error Suggestion | ⚠️ | Hướng dẫn quyền micro chung chung (`vi.json:219`). CTA sao lưu dẫn vào ngõ cụt (UX-XC-26). |
| 3.3.4 | Error Prevention | ✅ | Xóa có xác nhận 2 bước (`MistakeBankPanel.tsx:488-491`). |
| 3.3.7 | Redundant Entry | — | |
| 3.3.8 | Accessible Authentication | ✅ | Cho dán API key; Google OAuth. |
| 4.1.2 | Name, Role, Value | ❌ | SelectField: `<select>` opacity 0.01 + `role="listbox"` không có `aria-activedescendant`/`aria-expanded` (`SelectField.tsx:321-356`). Phần tử con focus được nằm trong `role="img"` (`SpeakingProgressChart.tsx:445,491`). |
| 4.1.3 | Status Messages | ⚠️ | Đã có 19 `role="status"` và 15 `aria-live`. Transcript và timer drill không có. |

---

## 3. Bảng phát hiện

Mức: **P0** chặn hoặc hỏng chức năng · **P1** ảnh hưởng lớn, nên sửa trong UI v2 · **P2** nên sửa · **P3** cải thiện. Công sức: **S** ≤ 1 ngày · **M** 2–4 ngày · **L** ≥ 1 tuần.

| ID | Trục | Mức | Bằng chứng `file:dòng` | Vấn đề | Đề xuất cụ thể | CS |
| :--- | :---: | :---: | :--- | :--- | :--- | :---: |
| UX-XC-01 | A | P1 | `TranscriptPane.tsx:291-342` (không có `aria-live`/`role="log"`; grep `aria-live` toàn repo không có Transcript) | Người dùng SR (và người khiếm thính dùng braille) không được thông báo lượt hội thoại mới. | `role="log" aria-live="polite" aria-relevant="additions"` **chỉ cho lượt đã chốt** (không cho interim). Thêm tùy chọn “Đọc lượt hội thoại” trong Trợ năng; mặc định chỉ đọc khi AI audio không phát, để tránh chồng tiếng. | M |
| UX-XC-02 | A | P1 | `TranscriptPane.tsx:338-342` (div cuộn không có `tabIndex`); mỗi từ là một `<button>` ở mức 3 (`:73,:106,:553,:562,:573,:589`) | Không cuộn transcript được bằng bàn phím. Ở mức “Chạm từ”, mỗi từ thành một tab stop nên một phiên có thể có hàng trăm điểm dừng. | Vùng cuộn `tabIndex=0` + `aria-label`. Áp roving tabindex: mỗi lượt 1 tab stop, mũi tên ←/→ để chọn từ, Enter để tra. Các nút từ dùng `tabIndex=-1`. | M |
| UX-XC-03 | A | P1 | `useStageShortcuts.ts:154-237`; `vi.json:590-597`; không có setting (grep `shortcutsEnabled` = 0) | Trượt **WCAG 2.1.4**: phím 1 ký tự hoạt động toàn cục, dễ kích hoạt nhầm khi dùng voice control hoặc SR. | Thêm cài đặt “Phím tắt một phím” (Bật/Tắt) và cho phép đổi phím. Khi tắt thì dùng tổ hợp `Alt+H/R/T`. Giữ nguyên quy tắc bỏ qua khi đang gõ. | S |
| UX-XC-04 | A | P1 | `SelectField.tsx:321-339` (native `<select>` opacity 0.01), `:352-356` (`role="listbox"` không có `aria-activedescendant`), `:393-398` (`role="option"` là `<button>`), `:370` (nút đóng 28px) | Ngữ nghĩa kép: SR đọc `<select>` gốc trong khi mắt thấy listbox tự vẽ. Trên iOS VoiceOver/TalkBack, double-tap có thể mở picker hệ thống chồng lên popover. | Chọn một trong hai: (a) trên thiết bị cảm ứng dùng hẳn `<select>` native, chỉ style lại mặt hiển thị; (b) dùng đủ pattern APG “select-only combobox” (`aria-expanded`, `aria-controls`, `aria-activedescendant`), bỏ `<select>` ẩn. Nút đóng ≥ 44px. | M |
| UX-XC-05 | A | P1 | `TranscriptPane.tsx:409-412` (`opacity-75`) × `:431-436` (`opacity-60`); kết quả tính contrast | Chữ phụ trên nút ở lượt cũ còn **2.40:1** (dark) và **2.05:1** (light), dưới 4.5:1. | Bỏ opacity lồng nhau. Phân biệt lượt cũ bằng border hoặc nền token, giữ màu chữ đạt ≥ 4.5:1. Thêm lint cấm `opacity-*` trên phần tử chứa chữ. | S |
| UX-XC-06 | A | P1 | `tokens.css:24-27,66-69` (`--border-subtle` 1.25:1, `--border-control` 1.52:1 dark / 1.47:1 light) | Trượt **1.4.11**: viền input/select/segmented chỉ đạt khoảng 1.5:1. | Thêm token `--border-control-strong` đạt ≥ 3:1 (dark ≈ `rgb(148 163 184/.55)`, light ≈ `rgb(15 23 42/.45)`) cho control tương tác; giữ `--border-subtle` cho thẻ trang trí. | S |
| UX-XC-07 | A | P2 | `SpeakingProgressChart.tsx:302-305,359-373` (rect chỉ có `onMouseEnter`), `:445,491-503` (circle `tabIndex=0` + `outline-none` trong `role="img"`), `:517` (chỉ biểu đồ tốc độ có bảng) | Biểu đồ 14 ngày không truy cập được bằng bàn phím hay chạm. Phần tử con focus được trong `role="img"` bị coi là trang trí. Không có focus ring. Đạt mục tiêu chỉ thể hiện bằng màu. | Đổi SVG thành `role="group"` + `<title>`. Thêm bảng sr-only (hoặc `<details>` “Xem dạng bảng”) cho 14 ngày. Ring focus dùng token. Đánh dấu ✓ hoặc pattern cho cột đạt mục tiêu. Tooltip mở bằng chạm/focus và đóng bằng Esc. | M |
| UX-XC-08 | A | P2 | `DiaryTimerBar.tsx`, `Drill432Panel.tsx`, `RetellPhaseBar.tsx` (grep `aria-live`/`role=status` = 0) so với `ExamControlHeader.tsx:205-219` | Timer drill không thông báo mốc thời gian cho SR, không nhất quán với Exam. Không có tùy chọn gia hạn ngoài chế độ thi. | Tách hook `useTimerAnnouncer` (mốc 30s/10s/0s) dùng chung. Thêm tùy chọn Trợ năng “Gia hạn thời gian luyện ×1.5/×2” (không áp dụng Exam Sim). | S |
| UX-XC-09 | A | P2 | grep `aria-invalid` = 0, `aria-describedby` = 0; `ByoContentModal.tsx:217-219`; `GeminiApiKeyPanel.tsx:108-113` | Lỗi form không gắn với field, chỉ báo bằng màu. | Tạo primitive `<Field>` tự gắn `id` lỗi, `aria-invalid` và `aria-describedby`; icon kèm text khi lỗi. | S |
| UX-XC-10 | A/B | P2 | `ByoContentModal.tsx:196-204` (`aria-live="polite"` trên bộ đếm), `:48,:204` (`toLocaleString('en-US')`) | SR đọc bộ đếm sau mỗi phím. UI tiếng Việt hiển thị “4,000” thay vì “4.000”. | Chỉ thông báo ở ngưỡng 90%/100% qua live region riêng; định dạng theo locale đang dùng. | S |
| UX-XC-11 | A | P2 | `TranscriptPane.tsx:463,482,499,507` | Nhãn trùng nhau ở mọi lượt. `aria-label` ghi đè chữ hiển thị “Dịch VI/Đang dịch...” (2.5.3) và che mất trạng thái đang xử lý. Chuỗi bị hardcode. | Nhãn dạng “Phát lại lượt AI {{n}} (1.0x)”. Đưa chữ hiển thị vào tên (`aria-label` bắt đầu bằng “Dịch VI”). Dùng `aria-busy` khi đang dịch. Chuyển chuỗi vào locale. | S |
| UX-XC-12 | A | P2 | `App.tsx:238` (chỉ KeyVault đặt `inert`); `useDialogFocus.ts:75-108` (trap bằng keydown); `HintRescueSheet.tsx:236-247` (sheet `fixed` trên mobile, không phải dialog) | Với 7 modal còn lại, VoiceOver iOS vẫn vuốt ra được nền. Hint sheet trên mobile nổi đè nội dung nhưng không có ngữ nghĩa dialog, không quản lý focus. | `ModalShell` dùng `<dialog>.showModal()` (inert native), hoặc thêm context `ModalStack` đặt `inert` lên root. Hint sheet trên mobile chuyển thành bottom-sheet `role="dialog"`, có Esc/Back và trả focus. | M |
| UX-XC-13 | A | P2 | `App.tsx:243,267` (cùng nhãn `app.name`); grep `document.title` = 0; không có skip link | Landmark nav tên “LingoLive” mơ hồ. Tiêu đề tab không đổi giữa các màn. | `nav aria-label="Điều hướng chính"`. Thêm `useDocumentTitle(t('screens.x.title') + ' · LingoLive')`. Thêm skip link “Bỏ qua tới nội dung chính”. | S |
| UX-XC-14 | A | P2 | `App.tsx:239` (sticky), `App.tsx:271` (bottom nav fixed); grep `scroll-padding` = 0 | Rủi ro **2.4.11**: phần tử đang focus bị header hoặc bottom nav che khi Tab. | `html{scroll-padding-top:4rem;scroll-padding-bottom:calc(4.5rem + env(safe-area-inset-bottom))}`. | S |
| UX-XC-15 | A | P2 | `WaveformStage.tsx:250` (`aria-label` = trạng thái động), `:334-347` (`aria-live="polite"`) | SR đọc “AI đang nói…” đúng lúc AI phát âm. Hai luồng âm chồng nhau, và giọng SR có thể lọt vào mic ở Hands-Free (xem Rủi ro R3). | Bỏ `aria-label` động trên section. Debounce live text 400ms. Thêm tùy chọn “Thông báo trạng thái lượt: Tắt/Ngắn/Đầy đủ”. Ở Hands-Free, gợi ý dùng PTT khi phát hiện SR (không phát hiện trực tiếp được nên đưa vào hướng dẫn onboarding). | S |
| UX-XC-16 | A | P3 | grep `text-[11px]` = 73, `text-[10px]` = 4 | Cỡ chữ px cố định, không theo cỡ chữ người dùng chọn trong trình duyệt. 10–11px khó đọc trên mobile. | Token typographic bằng `rem` (tối thiểu `0.75rem`); thêm lint cấm `text-[Npx]` dưới 12. | S |
| UX-XC-17 | A/E | P3 | grep `min-h-9` = 38, `min-h-8` = 3; `MicPttControl.tsx:340` (`[&_button]:min-h-8`); `SelectField.tsx:370` (`h-7 w-7`) | Đạt 2.5.8 (≥ 24px) nhưng trái chuẩn nội bộ `SPEC-UX-01 §3` (thao tác chạm mobile cần ≥ 44px). | Quy định `max-sm:min-h-11` cho mọi control. Riêng pill chế độ mic dùng ≥ 40px. | S |
| UX-XC-18 | B | P1 | ~442 dòng chuỗi VI trong 47 file (top: `QuickSetupBar.tsx` 63, `DebateStagePanel.tsx` 39, `CatalogBrowser.tsx` 35, `SpeakingPartnerBar.tsx` 33, `WarmupCard.tsx` 31, `HomeSpeakingHub.tsx` 30); 577 lời gọi `t()` | Khoảng 43% chuỗi UI nằm ngoài locale, nên không thể bật EN như `SPEC-UX-01 §5` cam kết. Ví dụ: `GeminiApiKeyPanel.tsx:125-190`, `CloudSyncSettingsPanel.tsx:82-228`, `MicPttControl.tsx:98-129,211-223,312,324,332`, `HomeSpeakingHub.tsx:25-28`. | Codemod tách chuỗi theo namespace của component. Bật ESLint `i18next/no-literal-string` (cho phép `data-testid`, className). CI fail khi có literal mới. | L |
| UX-XC-19 | B/C | P1 | `AppError.ts:97-470` (`userMessageVi` hardcode; `messageKey` `err.*` có 50 mã); `vi.json:619-623` (chỉ có `err.cnt.ai_generation_schema_mismatch`); `formatUiError.ts:11` | `messageKey` không được resolve, nên thông điệp lỗi không dịch được và không sửa copy được ở một chỗ. | Đưa 50 thông điệp vào `vi.json → err.*`. `formatUiError` dùng `t(err.messageKey) ?? userMessageVi`. Test bảo đảm mỗi `LingoErrorCode` có key. | M |
| UX-XC-20 | B/D | P2 | `locales/index.ts:1` (import tĩnh); `vi.json` 30,725 B raw / 10,016 B gzip | Locale nằm trong entry. Nếu thêm `en.json` theo cùng cách sẽ cộng khoảng 10KB gzip vào entry vốn chỉ còn dư 38.6KB. | Giữ `vi` tĩnh làm fallback, nạp `en` bằng `import()` theo cài đặt. `t()` đọc từ store locale. Type key vẫn sinh từ `vi.json`. | M |
| UX-XC-21 | B | P2 | `vi.json:195` “Mất kết nối WebSocket”; `:263` “Lưu lượng phiên (TPM)”; `:331` “WAV 16kHz”; `:360` “dự phòng 429/503”; `:366` “Sổ lỗi sai (Mistake Bank)”; `:395` “Sổ tay cụm câu (Phrasebook)” và `:172` “Ghim vào Phrasebook”; `:79` “Mở Key Vault” và `nav.keyVault` “API Key”; “Micro/micro/Mic” | Thuật ngữ không nhất quán, lẫn Anh-Việt, lộ jargon kỹ thuật trong tiêu đề hướng tới người học. | Lập **UI Glossary** (bổ sung `DOC-00`): Phrasebook → “Sổ cụm từ”, Mistake Bank → “Sổ lỗi”, Debrief → “Tổng kết”, Transcript → “Lời thoại”, Micro (viết hoa thống nhất), Hands-Free → “Rảnh tay”. Ẩn TPM/WAV/429 vào phần “Chi tiết kỹ thuật”. | M |
| UX-XC-22 | B | P2 | 76/516 key không được tham chiếu, vd. `screens.library.settingsPanel.backup*`, `diagnostics*`, `a11yTapToToggleLabel`, `vadSilenceLabel`, `customLang*`, `nav.keyVault` | Key chết, dấu hiệu chức năng bị gỡ mà không cập nhật spec (xem UX-XC-26, UX-XC-47). | Script CI `check-locales`: key thiếu, key thừa, placeholder `{{var}}` lệch giữa các locale. | S |
| UX-XC-23 | B | P2 | `'vi-VN'` hardcode: `GeminiApiKeyPanel.tsx:20`, `CloudSyncSettingsPanel.tsx:12`, `LibraryHistoryPanel.tsx:176`, `SpeakingProgressChart.tsx:195`; `'en-US'`: `ByoContentModal.tsx:48,204`; locale máy: `TpmGuardMeter.tsx:40-41` | Định dạng ngày/số không thống nhất và không theo locale UI. | `ui/utils/format.ts` với các `Intl.DateTimeFormat/NumberFormat/RelativeTimeFormat` được cache theo locale đang dùng. Quy ước band (`7.5`) giữ dấu chấm vì là chuẩn đề thi. | S |
| UX-XC-24 | B | P3 | `locales/index.ts:37-46` (chỉ có `{{var}}`) | Chưa hỗ trợ số nhiều; EN sẽ ra “1 sessions”. | Hỗ trợ hậu tố `_one/_other` qua `Intl.PluralRules`. | S |
| UX-XC-25 | B/E | P3 | `ios/App/App/Info.plist:32-33` (EN); không có `*.lproj` tiếng Việt; Android chỉ có `values/strings.xml` | Hộp thoại xin quyền micro hiện bằng tiếng Anh trong app tiếng Việt. | Thêm `vi.lproj/InfoPlist.strings` và `values-vi/strings.xml`. | S |
| UX-XC-26 | C | **P0** | `WaveformStage.tsx:169-179` (CTA `EXPORT_BACKUP` → `setActiveScreen('settings')`); `appStore.ts:236-241,2177,2213` (không có caller trong `src/ui`); commit `62d5fc9` gỡ UI; `STATE-01:99` ghi `FR-14 DONE` | Ngõ cụt: LL-DB-603 (đầy bộ nhớ), LL-DB-605, LL-DB-607 (chặn chạy), LL-AUTH-103 yêu cầu “Xuất sao lưu” nhưng Settings không có chức năng này. Người dùng có nguy cơ mất dữ liệu. TC-34/TC-40 không còn kiểm được qua UI. | Khôi phục thẻ **“Sao lưu & Khôi phục”** (Export mặc định bỏ key theo `BR-22`, tùy chọn mã hóa, Import có xác nhận) và **“Xuất chẩn đoán”** trong Settings. CTA lỗi deep-link tới đúng thẻ và focus vào nút. Cập nhật `STATE-01` nếu thay đổi phạm vi. | M |
| UX-XC-27 | C | P1 | `App.tsx:378-401` (một style đỏ, không có CTA); `App.tsx:106-111` (mọi lỗi khởi tạo adapter → `LL-DB-606`); `AppError.ts:367-380` (606 ghi “SQLite trên thiết bị di động”); `appStore.ts:1034-1035` (LL-DB-601 DEGRADED cũng vào banner đỏ) | Banner toàn cục bỏ qua severity: LL-DB-601 (đã khôi phục thành công) hiện như lỗi đỏ. FATAL (607/606) chỉ là banner bấm đóng được, trái `SPEC-ERR-01 §2`. Trên web hiện câu “SQLite di động” sai ngữ cảnh. | Component `ErrorSurface` map theo severity: FATAL → màn chặn + CTA; RECOVERABLE → banner + CTA theo `recoveryAction`; DEGRADED → banner vàng; INFO → pill tự ẩn 5s. Mã fallback khởi tạo chọn theo target (web → LL-DB-607 hoặc mã mới). | M |
| UX-XC-28 | C/E | P1 | `vi.json:219` “…cấp quyền trong cài đặt trình duyệt”; `MicPttControl.tsx:356-365` (CTA “Cấp quyền Micro” chỉ gọi `reconnectSession()`) | Khi quyền đã bị từ chối, trình duyệt và OS không hỏi lại, nên bấm CTA chỉ lặp lại lỗi. Hướng dẫn không đúng với Capacitor/Tauri. | Kiểm `navigator.permissions.query({name:'microphone'})`. Hướng dẫn riêng từng nền tảng: iOS “Cài đặt › LingoLive › Micro”, Android “Thông tin ứng dụng › Quyền”, Chrome “biểu tượng ổ khóa”, Safari “Cài đặt cho trang”. Capacitor thêm nút mở trang cài đặt app. | M |
| UX-XC-29 | C | P1 | 29 `role="alert"` trong 20 file; grep `toast` = 0; `formatUiError.ts:11` (`"${code}: ${msg}"`), `:13-14` (trả `err.message` thô) | Bề mặt lỗi phân mảnh, style và hành vi khác nhau. Mã lỗi đứng đầu câu gây khó chịu. Lỗi không phải AppError có thể lộ message kỹ thuật tiếng Anh (vd. “Failed to fetch”). | Primitive `ErrorNotice` (inline) + `ToastRegion` (một `aria-live` toàn cục). Định dạng: thông điệp trước, sau đó “Mã: LL-…” nhỏ, có nút sao chép. Không bao giờ hiện `err.message` thô mà map sang `errors.generic`. | M |
| UX-XC-30 | C/B | P2 | `AppError.ts:141-153` (WebSocket, goAway), `:257-270` (TPM), `:434-440` (SYNC_TOKEN, đã lỗi thời sau khi chuyển sang Google sign-in), `:448-461` (LWW, D1), `:374-380` (IndexedDB) | Copy lỗi dùng jargon nội bộ. | Viết lại theo mẫu “Chuyện gì xảy ra + Dữ liệu có an toàn không + Bạn làm gì”, xem §4. | S |
| UX-XC-31 | C | P2 | `DebriefScoreCard.tsx:146-255` (chỉ có nút “Chấm lại”) | Không phân biệt EVAL-503 (429, cần `SWITCH_KEY`) với EVAL-506 (503/timeout, cần `RETRY`). Bấm “Chấm lại” ngay sau 429 sẽ lại gặp 429. | Với 503: CTA chính “Đổi API key”, CTA phụ “Thử lại sau {{s}}s” (backoff). Với 506: “Chấm lại”. | S |
| UX-XC-32 | C | P2 | `StageScreen.tsx:300-339` (INFO dùng `role=status` nhưng vẫn là banner có nút đóng) | Mã INFO (LL-AUD-307/308, LL-EVAL-501, LL-DB-604, LL-SYNC-803) chiếm chỗ trên Stage. | Pill INFO tự ẩn 4–5s, không chiếm layout (dùng overlay vào vùng `aria-live`). | S |
| UX-XC-33 | C/E | P2 | grep listener `'online'/'offline'` = 0; chỉ kiểm `navigator.onLine` cục bộ (`WordLookupModal.tsx:263`) | Không có chỉ báo offline toàn cục. Người dùng bấm “Bắt đầu” rồi mới nhận lỗi. | `useOnlineStatus` + pill “Ngoại tuyến” ở header. Nút Bắt đầu bị disable kèm lý do (LL-NET-201). Các chế độ offline được (Diary offline, Thư viện) vẫn mở. | S |
| UX-XC-34 | C/D | P2 | grep `vite:preloadError` = 0; `AppErrorBoundary.tsx:25-55` (thông báo chung + reload) | Sau deploy hoặc khi mất mạng, chunk lazy tải lỗi và chỉ hiện “Đã xảy ra sự cố”. Nút reload không xét BR-31. | Bắt `vite:preloadError`: nếu `Idle/Debrief` thì đề nghị tải lại, nếu đang trong phiên thì giữ phiên và báo panel phụ không khả dụng. | S |
| UX-XC-35 | D | P1 | `liveEventHandler.ts:619-622` (set `activeSpeakingSec` 2 chữ số thập phân mỗi frame); `public/worklets/pcm-processor.js:4` (`FRAME_SIZE=1600` @16kHz = 100ms); `StageScreen.tsx:58` subscribe; grep `memo(` = 0 | Toàn cây Stage re-render khoảng 10 lần/giây khi user nói (gồm Transcript và các panel), dễ giật trên Android tầm trung. | Tách `<ActiveClock/>` subscribe `Math.floor(activeSpeakingSec)`. `React.memo` cho `TranscriptPane`, `MicPttControl`, panel mode. Cân nhắc `useSyncExternalStore` + throttle 4 Hz cho `rmsEnergy`. | M |
| UX-XC-36 | D | P2 | `TranscriptPane.tsx:136-137` (subscribe `interimUserText`, `aiDraftText`); `:66` (`new Intl.Segmenter` mỗi lần render); `:369,:377` (`segmentSentenceWords` trong map) | Mỗi chunk interim render lại và tách từ lại cho toàn bộ lượt. Phiên dài (Interpret, Debate) sẽ chậm dần. | Tách `TurnItem` memo theo `(id,text,level)`; component `InterimBubble` riêng; cache Segmenter theo ngôn ngữ; `content-visibility:auto` cho lượt cũ; cân nhắc windowing khi > 80 lượt. | M |
| UX-XC-37 | D | P2 | `Suspense fallback={null}`: `QuickSetupBar.tsx:616,987`, `HomeScreen.tsx:194`, `LibraryScreen.tsx:336`, `WarmupCard.tsx:1104`, `App.tsx:441`; grep prefetch/`requestIdleCallback` trong UI = 0 | Bấm mở modal BYO/Placement/KeyVault/AI Exam trên mạng chậm không có phản hồi gì. | Prefetch chunk khi idle sau first paint và khi hover/focus nút. Hiện spinner trên chính nút bấm trong lúc chờ. | S |
| UX-XC-38 | D | P3 | `dist/assets/index-CITf48Si.js` = 145,730 B gzip; ngân sách `MAX_ENTRY_JS_GZIP_BYTES=184_320` (`check-bundle.mjs:13`); `StageScreen` chunk 24,034 B; CSS 15,112 B | Còn 38.6KB dư. `check-bundle` chỉ kiểm entry, không chặn chunk Stage hay CSS phình. | Thêm ngân sách cho từng chunk: Stage ≤ 30KB, CSS ≤ 20KB, mỗi modal ≤ 10KB. Báo cáo diff kích thước trong PR. | S |
| UX-XC-39 | D | P3 | `index.html:120-127` (boot shell có h1 + card 88px); `App.tsx:407-414` (fallback chỉ là text “Đang tải”) | Rủi ro CLS khi Home thật thay boot shell. Fallback giữa các màn không có skeleton. | Skeleton có kích thước khớp layout thật của từng màn. Theo dõi CLS bằng Lighthouse trên nhiều màn (xem §5). | S |
| UX-XC-40 | E | P1 | `package.json` không có `@capacitor/app`; grep `backButton`/`popstate` = 0; điều hướng theo state (`App.tsx:205-211`) | Back phần cứng trên Android sẽ thoát hoặc thu nhỏ app ngay cả khi đang trong phiên hay đang mở modal, gây mất phiên. | `App.addListener('backButton')` với stack ưu tiên: đóng popover/modal → đóng sheet → hỏi xác nhận kết thúc phiên (BR-31-safe) → về Home → thoát. Web/PWA đồng bộ thêm `history.pushState` cho modal. | M |
| UX-XC-41 | E | P1 | grep `wakeLock`/`keep-awake` = 0 | Màn hình tự khóa trong lúc nghe, chuẩn bị hay độc thoại (Prep 60s, 4-3-2 180s, Diary 120s), làm ngắt mic/WS (LL-AUD-306/LL-NET-202). | `navigator.wakeLock.request('screen')` khi `SessionState ∈ {Connecting..Ready}`, nhả khi Idle/Debrief/hidden. Capacitor dùng `@capacitor-community/keep-awake`. | S |
| UX-XC-42 | E | P1 | `index.html:5` (`viewport-fit=cover`); `App.tsx:239` (header không có `safe-area-inset-top`); `android/variables.gradle:4` (`targetSdkVersion = 35`, Android 15 ép edge-to-edge); `Info.plist:42-46` (cho xoay ngang); grep `safe-area` = 3 | Header có thể nằm dưới tai thỏ hoặc status bar (iOS PWA/Capacitor, Android 15). Không xử lý inset trái/phải khi xoay ngang. | Header `pt-[env(safe-area-inset-top)]`; container `px-[max(1rem,env(safe-area-inset-left/right))]`; Capacitor 7 bật `adjustMarginsForEdgeToEdge` hoặc tự xử lý; meta `apple-mobile-web-app-status-bar-style`. | S |
| UX-XC-43 | E | P2 | `StageScreen.tsx:255` (`100vh`), `ModalShell.tsx:74` (`max-h-[90vh]`), `HintRescueSheet.tsx:236` (`44vh` + `bottom-24 mb-36`), `SelectField.tsx:356` (`54vh`); grep `visualViewport`/`interactive-widget` = 0 | `vh` trên mobile tính cả thanh địa chỉ nên Stage bị tràn. Bàn phím ảo che input trong modal và Hint sheet (iOS). | Dùng `dvh/svh`; meta `interactive-widget=resizes-content`; khi focus input trong sheet thì `scrollIntoView({block:'nearest'})`; bỏ offset cố định bằng số. | M |
| UX-XC-44 | E | P2 | `useHoldPttPointer.ts:9-12` (`navigator.vibrate(15)` duy nhất) | iOS Safari/WKWebView không hỗ trợ `vibrate`, nên mất phản hồi xúc giác 15ms mà `SPEC-UX-01 §4` yêu cầu. Không có tùy chọn tắt. | Adapter `haptics` (Capacitor `@capacitor/haptics` impact light; web dùng `vibrate`; Tauri no-op), kèm cài đặt Bật/Tắt. | S |
| UX-XC-45 | E | P2 | `main.tsx:45-51` (không có `onOfflineReady`); grep `beforeinstallprompt` = 0; `PwaUpdateBanner.tsx:32-62` (không đóng được, `truncate` `:42`); `vite.config.ts:69,75` (`purpose:'any maskable'`); `theme_color #0B0F17` so với meta `#090d16` (`index.html:9`) | Không có gợi ý cài PWA hay hướng dẫn “Thêm vào MH chính” cho iOS. Không báo “Sẵn sàng offline”. Banner cập nhật không có “Để sau”. Manifest gộp `maskable` dễ làm icon bị crop. | Thêm prompt cài đặt (sau 2 phiên hoàn tất, không hiện trong phiên); toast offline-ready; nút “Để sau” (nhớ theo phiên); tách icon `maskable` riêng; thống nhất màu theme. Giữ nguyên guard BR-31. | S |
| UX-XC-46 | E | P2 | `TauriHotkeyAdapter.ts:3` (`CommandOrControl+Shift+Space`); `StageScreen.tsx:493-514` (footer chỉ có Space/H/R/T/Esc); `useStageShortcuts.ts:329` (`.catch(() => undefined)`); `src-tauri/src` không có Menu | Hotkey toàn cục không được nhắc trên UI, không đổi được, đăng ký lỗi (xung đột với app khác) thì im lặng. Desktop không có menu chuẩn (Edit/Copy, Quit, About). | Footer hiển thị hotkey khi `VITE_TARGET=tauri`. Settings cho đổi phím. Hiện toast khi đăng ký thất bại. Thêm menu tối thiểu (macOS bắt buộc Edit để Cmd+C/V hoạt động trong input). | M |
| UX-XC-47 | E/A | P2 | `LibrarySettingsPanel.tsx:85-102` (chỉ có `hands_free`/`push_to_talk`); key `a11yTapToToggleLabel` không được dùng; `SPEC-UX-01 §5` yêu cầu toggle trong Settings | Tap-to-Toggle PTT chỉ đổi được trên pill ở Stage, không đặt được làm mặc định. Không có nhóm cài đặt Trợ năng. | Thêm nhóm **“Trợ năng”**: Tap-to-Toggle, Phím tắt một phím (UX-XC-03), Giảm chuyển động (ghi đè OS), Cỡ chữ lời thoại, Rung, Thông báo SR (UX-XC-15), Gia hạn thời gian (UX-XC-08). | M |
| UX-XC-48 | E | P3 | `appStore.ts:2436-2437` (`location.assign('/api/auth/google/start…')` tương đối); spec yêu cầu khóa URL tương đối trên non-web (`SPEC-UX-01 §4` CloudSync) | Trên Capacitor/Tauri, URL tương đối trỏ vào scheme cục bộ. Google cũng chặn OAuth trong webview nhúng. | Ẩn nút đăng nhập trên native cho tới khi có luồng System Browser + deep link; hiện giải thích “Đồng bộ chỉ khả dụng trên bản Web”. | S |
| UX-XC-49 | E/A | P3 | 77 `text-[Npx]`; WKWebView không theo Dynamic Type | Cỡ chữ không theo Dynamic Type trên iOS hay Font size của Android (cần đo). | Khảo sát trên thiết bị. Nếu cần, dùng `font: -apple-system-body` ở root cho iOS và `rem` toàn bộ. | S |
| UX-XC-50 | F | P1 | `package.json` không có `axe-core`/`@axe-core/playwright`/`vitest-axe`; grep `AxeBuilder` = 0; `deploy-web.yml:200-221` (Lighthouse a11y ≥ 0.90 chỉ cho URL gốc); grep `toBeFocused` = 0 | Không có cổng a11y tự động cho Stage, Debrief, modal. Thứ tự focus không được kiểm. | Xem §5: axe trên mọi màn và trạng thái, test hành trình bằng bàn phím, Lighthouse đa route. | M |
| UX-XC-51 | F | P1 | `playwright.config.ts:23-40` (chỉ có `Desktop Chrome`, `Desktop Safari`) | Không có test viewport mobile hay touch, trong khi phần lớn quy tắc layout là `max-sm:*` (bottom nav, sheet, popover). | Thêm project `Pixel 7` và `iPhone 14` (`hasTouch`), cùng `reducedMotion`, `colorScheme` light/dark. | S |
| UX-XC-52 | F | P2 | grep `toHaveScreenshot` = 0 | Không có visual regression; refactor token hay contrast dễ gây vỡ giao diện mà không ai biết. | Ảnh chụp Playwright cho khoảng 25 trạng thái chính × 2 theme × 2 viewport, mask phần động (waveform, đồng hồ). | M |
| UX-XC-53 | F | P2 | Không thấy tên trong `tests/ui` lẫn `tests/e2e`: `SelectField`, `GeminiApiKeyPanel`, `LibrarySettingsPanel`, `LibraryHistoryPanel`, `DebriefDiagnosticsGrid`, `DebriefCoachingSection`, `DebriefModeSummary`, `WeaknessRadarSvg`, `Drill432Panel`, `DiaryTimerBar`, `InterpretControls`, `DebateSetupBar`, `DebateStagePanel`, `CoachRecastSpotlight`, `ExamVisualStimulus` | 15 component không có test tham chiếu trực tiếp (có thể được phủ gián tiếp). SelectField là primitive dùng rộng nhưng không có unit test. | Unit test cho primitive (`SelectField`, `SegmentedControl`, `ModalShell`) kèm axe và bàn phím; test trạng thái theo ma trận `SPEC-UX-01 §4`. | M |
| UX-XC-54 | F | P2 | `SPEC-UX-01` v1.2 (`2026-12-04`) chỉ có 18 component; `SPEC-QA-01` không có TC a11y riêng | Spec trễ so với M4 (`CatalogBrowser`, `HomeSpeakingHub`, `SpeakingProgressChart`, `GeminiApiKeyPanel` một key…). Không có TC kiểm WCAG. | Cập nhật `SPEC-UX-01` (thêm component M4, mục Trợ năng) và `SPEC-QA-01` (nhóm TC a11y/i18n/mobile). Ghi `CHANGELOG`. | S |

---

## 4. Ánh xạ mã lỗi `LL-*` → UX đề xuất (chỉ các mã người dùng nhìn thấy)

Bề mặt: **Chặn** = màn hoặc modal chặn · **Banner** = banner trong luồng có CTA · **Vàng** = banner DEGRADED không chặn · **Pill** = thông báo nhẹ tự ẩn · **Inline** = gắn tại field hoặc panel. Mã kỹ thuật thuần nội bộ (`LL-LIVE-405`, `LL-LIVE-406`, `LL-CNT-705`) **không hiện**, chỉ ghi vào ring log.

| Mã | Sev | Hiện tại (bằng chứng) | Bề mặt đề xuất | Copy đề xuất (VI) | CTA chính / phụ |
| :--- | :---: | :--- | :--- | :--- | :--- |
| LL-AUTH-101 | REC | Waveform `isKeyOrModelRecovery` (`WaveformStage.tsx:103-157`); WordLookup (`:186,221`) | Banner (Home/Stage) | “Bạn chưa thêm Gemini API key. Thêm key miễn phí để bắt đầu luyện nói.” | **Thêm API key** / Hướng dẫn lấy key |
| LL-AUTH-102 | REC | Như trên | Banner | “API key không hợp lệ hoặc đã bị thu hồi.” | **Đổi API key** / Kiểm tra trên AI Studio |
| LL-AUTH-103 | FATAL | Banner toàn cục (`App.tsx:382-400`) | Chặn | “Trình duyệt không giải mã được key đã lưu. Hãy sao lưu dữ liệu học tập rồi nhập lại key.” | **Sao lưu ngay** (cần khôi phục UI, UX-XC-26) / Nhập lại key |
| LL-AUTH-104 | REC | — | Banner | “Không đọc được kho khóa bảo mật của thiết bị.” | **Thử lại** / Nhập lại key |
| LL-AUTH-105 | REC | — (Import UI đã bị gỡ) | Inline (field mật khẩu) | “Mật khẩu sao lưu không đúng.” | **Nhập lại** |
| LL-NET-201 | REC | WordLookup (`:263-264`) | Pill offline toàn cục + Banner khi bấm Bắt đầu | “Bạn đang ngoại tuyến. Lịch sử và thư viện vẫn dùng được.” | **Thử lại** (tự động khi có mạng) |
| LL-NET-202 | REC | Waveform “Mất kết nối WebSocket” (`vi.json:195`) | Banner trên Stage | “Mất kết nối với AI. Lời thoại đã được giữ lại.” | **Nối lại** / Kết thúc & chấm điểm |
| LL-NET-203 | REC | Waveform | Banner | “Nối lại phiên quá lâu. Lời thoại đã được giữ lại.” | **Nối lại** / Kết thúc & chấm điểm |
| LL-NET-204 | REC | Inline từng panel | Inline | “Máy chủ phản hồi chậm.” | **Thử lại** |
| LL-NET-205 | DEG | Banner Stage (`StageScreen.tsx:300-339`) | Vàng | “Đang chạm giới hạn lượt gọi của key (429). Đợi khoảng 1 phút hoặc đổi key.” | **Đổi API key** / Đợi {{s}}s |
| LL-NET-206 | REC | — | Banner | “Máy chủ Google đang quá tải.” | **Thử lại** (backoff) |
| LL-NET-207 | REC | Waveform `SELECT_MODEL` | Banner | “Model AI đã chọn không còn khả dụng.” | **Chọn model khác** (mở KeyVault, tự dò lại model) |
| LL-AUD-301 | FATAL | Waveform `OPEN_HTTPS`; `StudyPathPanel.tsx:195` (hardcode) | Chặn | “Micro chỉ hoạt động qua kết nối an toàn (HTTPS).” | **Mở bản HTTPS** (link chuẩn) |
| LL-AUD-302 | REC | `MicPttControl.tsx:343-367` (hướng dẫn chung) | Banner + hướng dẫn theo nền tảng | “LingoLive chưa được dùng micro.” + các bước iOS/Android/Chrome/Safari (UX-XC-28) | **Mở cài đặt** (native) / Tôi đã cấp quyền, thử lại |
| LL-AUD-303 | REC | Như trên | Banner | “Không tìm thấy micro. Hãy cắm tai nghe có mic hoặc kiểm tra thiết bị.” | **Thử lại** |
| LL-AUD-304 | REC | Waveform RETRY | Banner (iOS) | “Âm thanh đang bị tạm dừng.” | **Chạm để tiếp tục** (resume trong user gesture) |
| LL-AUD-305 | FATAL | Waveform `RELOAD_PWA` | Chặn | “Không tải được bộ xử lý âm thanh.” | **Tải lại ứng dụng** (chỉ khi Idle, BR-31) |
| LL-AUD-306 | REC | Waveform RETRY | Banner | “Âm thanh bị gián đoạn bởi cuộc gọi hoặc ứng dụng khác.” | **Tiếp tục phiên** |
| LL-AUD-307 | INFO | `inlineReadyError` (status) | Pill | “Chưa nghe rõ tiếng bạn, hãy nói gần micro hơn.” | — |
| LL-AUD-308 | INFO | Như trên | Pill | “Lượt nói dài quá 3 phút nên đã tự chốt.” | — |
| LL-LIVE-401 | REC | Waveform | Banner | “AI chưa sẵn sàng sau 10 giây.” | **Thử lại** / Chọn model khác |
| LL-LIVE-402 | INFO | `SilenceNudgeBanner` | Banner nhẹ (đã có) | Giữ nguyên | **Nhắc AI trả lời** |
| LL-LIVE-403 | INFO | `TpmGuardMeter` (“TPM”) | Pill vàng | “Phiên đã dùng 75% hạn mức. Nên kết thúc trong vài phút để giữ kết quả chấm.” | Kết thúc & chấm điểm |
| LL-LIVE-404 | REC | Banner | Banner | “Đã hết hạn mức của phiên này.” | **Kết thúc & chấm điểm** / Đổi API key |
| LL-EVAL-501 | INFO | — | Ghi chú nhỏ trong Debrief | “Một số đoạn ghi âm dài đã được rút gọn khi chấm.” | — |
| LL-EVAL-502 | DEG | WordLookup hardcode (`:267,:420`) | Vàng (Debrief) / Inline (WordLookup) | “Kết quả chấm âm thanh bị lỗi định dạng, đã chấm theo lời thoại.” | **Chấm lại** |
| LL-EVAL-503 | DEG | `DebriefScoreCard.tsx:214-255` (chỉ có “Chấm lại”) | Vàng | “Key đang bị giới hạn lượt gọi nên đã chấm theo lời thoại. Bản ghi âm vẫn được giữ.” | **Đổi API key** / Chấm lại sau {{s}}s |
| LL-EVAL-504 | REC | — | Banner (Debrief) | “Model chấm điểm không nhận âm thanh.” | **Chọn model Flash** |
| LL-EVAL-505 | INFO | — | Trạng thái rỗng trong Debrief | “Phiên chưa có lượt nói nào để chấm.” | Luyện lại |
| LL-EVAL-506 | DEG | `DebriefScoreCard.tsx:214-255` | Vàng | “Máy chủ chấm điểm đang bận nên đã chấm theo lời thoại. Bản ghi âm vẫn được giữ.” | **Chấm lại** |
| LL-DB-601 | DEG | Banner đỏ toàn cục (`App.tsx:382`, `appStore.ts:1035`) — sai mức | Pill (một lần) | “Đã mở dữ liệu ở chế độ tương thích.” | — |
| LL-DB-602 | REC | Banner toàn cục | Chặn nhẹ | “LingoLive đang mở ở tab khác. Đóng tab đó để tiếp tục.” | **Thử lại** |
| LL-DB-603 | REC | Waveform `EXPORT_BACKUP` → Settings (ngõ cụt) | Banner | “Bộ nhớ thiết bị đã đầy.” | **Dọn bản ghi âm cũ** / Sao lưu (UX-XC-26) |
| LL-DB-604 | INFO | — | Pill | “Đã dọn bớt bản ghi âm cũ để tiết kiệm dung lượng.” | — |
| LL-DB-605 | REC | — (Import UI đã bị gỡ) | Inline (Import) | “Tệp sao lưu không hợp lệ hoặc từ phiên bản không tương thích.” | Chọn tệp khác |
| LL-DB-606 | FATAL | Fallback cho mọi lỗi khởi tạo (`App.tsx:109`) | Chặn (chỉ dùng cho native) | “Không mở được dữ liệu trên máy.” | **Thử lại** / Gửi chẩn đoán |
| LL-DB-607 | FATAL | Banner đóng được (`App.tsx:382`) | **Chặn** | “Dữ liệu cục bộ thiếu thành phần quan trọng. Hãy sao lưu trước khi tiếp tục.” | **Sao lưu ngay** (UX-XC-26) |
| LL-CNT-701 | REC | Banner toàn cục (`appStore.ts:1039-1040`) | Banner | “Không tải được bài luyện. Kiểm tra mạng.” | **Thử lại** |
| LL-CNT-702 | FATAL | — | Inline tại thẻ bài | “Bài luyện này bị lỗi dữ liệu.” | Chọn bài khác |
| LL-CNT-703 | DEG | `ExamVisualStimulus` | Inline vàng | “Thiếu ảnh hoặc âm thanh đề.” | **Tải lại tài nguyên** / Tiếp tục không có ảnh |
| LL-CNT-704 | REC | `ByoContentModal` | Inline (gắn field, UX-XC-09) | “Nội dung dài quá {{max}} ký tự.” | — |
| LL-CNT-706 | DEG | `PwaUpdateBanner.tsx:47-51` | Vàng (chỉ khi Idle) | “Không cập nhật được ứng dụng.” | **Tải lại** (BR-31) |
| LL-CNT-707 | REC | Inline (CatalogBrowser, AI Exam) | Inline | “AI tạo nội dung chưa hợp lệ nên đã giữ kho bài có sẵn.” | **Tạo lại** |
| LL-SYNC-801 | REC | `CloudSyncSettingsPanel.tsx:76` | Banner (Settings) | “Phiên đăng nhập đồng bộ đã hết hạn.” (bỏ “SYNC_TOKEN”) | **Đăng nhập lại Google** |
| LL-SYNC-802 | DEG | `CloudSyncSettingsPanel.tsx:72` | Pill vàng | “Chưa đồng bộ được. Dữ liệu vẫn an toàn trên máy.” | Đồng bộ lại |
| LL-SYNC-803 | INFO | — | Pill | “Đã hợp nhất thay đổi từ thiết bị khác.” (bỏ “LWW”) | — |
| LL-SYNC-804 | REC | — | Inline (field mật khẩu) | “Mật khẩu đồng bộ không đúng.” (bỏ “D1”) | **Nhập lại** |
| LL-SYNC-805 | REC | — | Banner (Settings) | “Dữ liệu đồng bộ không hợp lệ nên đã bỏ qua lần này.” | Gửi chẩn đoán |

**Quy tắc chung cho `ErrorSurface`:** (1) copy theo mẫu *Chuyện gì xảy ra → Dữ liệu có an toàn không → Làm gì*; (2) mã `LL-*` hiện nhỏ, có thể sao chép; (3) CTA map 1-1 với `recoveryAction` (`SWITCH_KEY` → KeyVault, `SELECT_MODEL` → KeyVault tab model, `REQUEST_MIC` → hướng dẫn nền tảng, `EXPORT_BACKUP` → Settings#backup, `CONFIGURE_SYNC` → Settings#sync, `RELOAD_PWA` → reload chỉ khi `Idle/Debrief`, `OPEN_HTTPS` → link HTTPS); (4) một vùng `aria-live` toàn cục: `assertive` cho FATAL/REC, `polite` cho DEG/INFO.

---

## 5. Chiến lược kiểm thử UI v2

| Tầng | Công cụ | Phạm vi & tiêu chí đạt | Gắn với |
| :--- | :--- | :--- | :--- |
| **T1. Primitive a11y unit** | Vitest + RTL + `vitest-axe` (axe-core, lazy trong test) | `SelectField`, `SegmentedControl`, `ModalShell`, `ErrorSurface`, `Field`: role/name/value, bàn phím (Arrow/Home/End/Esc/Tab), trả focus. **0 vi phạm axe `serious/critical`.** | UX-XC-04, 09, 12, 29 |
| **T2. Ma trận trạng thái component** | Vitest, test table-driven theo `SPEC-UX-01 §4` | Mỗi component × {Empty, Loading, Active, Disabled, Error} render đúng copy (qua `t()`) + axe. | UX-XC-53, 54 |
| **T3. E2E đa viewport** | Playwright projects: `chromium-desktop`, `webkit-desktop`, `pixel7` (hasTouch), `iphone14` (WebKit), `chromium-reduced-motion`, `chromium-light` | Hành trình: Onboarding key → Warmup → Stage (PTT giữ, Tap-to-Toggle, Hands-Free qua `mockGemini`) → Debrief → Library → Settings. Kiểm bottom nav, sheet, popover, safe-area (inset giả lập bằng CSS env override). | UX-XC-42, 43, 51 |
| **T4. Quét axe E2E** | `@axe-core/playwright` | Quét **mọi màn và mọi modal** (Home, Warmup, Stage theo 8 mode, Debrief text_fallback, Library tabs, Settings, 7 modal), ở cả 2 theme. Gate CI: 0 `serious/critical`; `moderate` có baseline và không được tăng. | UX-XC-50 |
| **T5. Bàn phím & focus** | Playwright `keyboard` + `toBeFocused` | Tab order từng màn (snapshot thứ tự), focus vào `h1` khi đổi màn, trap/restore modal, phím tắt tắt được (UX-XC-03), focus không bị header/bottom nav che (`boundingBox` so với viewport). | UX-XC-02, 03, 13, 14 |
| **T6. Visual regression** | Playwright `toHaveScreenshot` (Chromium cố định font) | Khoảng 25 trạng thái × dark/light × desktop/mobile; mask waveform, đồng hồ, avatar. Ngưỡng `maxDiffPixelRatio 0.01`. | UX-XC-05, 06, 52 |
| **T7. Zoom/Reflow/Text spacing** | Playwright viewport 320×568 + CSS bookmarklet text-spacing + `page.emulateMedia` | Không cuộn ngang ở 320px; không cắt chữ với text-spacing WCAG 1.4.12; zoom 200% ở 1280px. | 1.4.10, 1.4.12 |
| **T8. i18n** | ESLint `i18next/no-literal-string`; script `check-locales`; pseudo-locale `en-XA` (+35% độ dài, dấu ngoặc) | 0 literal mới; key thiếu/thừa = 0; chạy E2E smoke với pseudo-locale để phát hiện `truncate`/overflow. | UX-XC-18..24 |
| **T9. Hiệu năng cảm nhận** | React Profiler trong Vitest (đếm commit), Lighthouse CI đa route (`/?screen=library`, `/?screen=settings`), `check-bundle` theo từng chunk | Stage commit ≤ 2/s khi nói (mock audio 10Hz); LCP/CLS ở 3 route; ngân sách chunk (UX-XC-38). | UX-XC-35..39 |
| **T10. Native smoke** | Emulator workflow sẵn có (`test-native-emulators.yml`) + Appium/Maestro tối thiểu | Back Android theo stack (UX-XC-40); wake lock; safe-area screenshot; hotkey Tauri đăng ký và báo lỗi; quyền mic bị từ chối → hướng dẫn đúng. | UX-XC-40..46 |
| **T11. Thủ công SR (trước mỗi Milestone)** | VoiceOver iOS + Safari, TalkBack + Chrome, NVDA + Firefox/Chrome, VoiceOver macOS | Checklist §2. Đặc biệt: transcript log, đọc ruby/pinyin, SelectField, PTT bằng SR, giọng SR có lọt mic không. | §7 |

**Định nghĩa Done bổ sung cho UI v2:** PR chạm `src/ui/**` phải pass T1/T4/T5/T8 và ngân sách bundle; thay đổi token phải cập nhật baseline T6 kèm ảnh before/after.

---

## 6. Rủi ro

| ID | Rủi ro | Tác động | Giảm thiểu |
| :--- | :--- | :--- | :--- |
| R1 | Ngân sách entry còn 38.6KB (145,730/184,320 B). Thêm `ErrorSurface`, Toast, i18n runtime, hook nền tảng dễ vượt 180KB. | Vỡ gate `ADR-001`/`BR-10` | Lazy-load locale phụ, haptics/keep-awake qua adapter động; ngân sách theo chunk; đo mỗi PR. |
| R2 | Refactor i18n khoảng 440 chuỗi làm vỡ hàng loạt test dựa vào chữ (243 `getByText`) và `getByRole(..., {name})`. | Chậm tiến độ, CI đỏ kéo dài | Codemod theo từng file, giữ nguyên text VI, chạy test từng batch; dùng `t()` trong test thay literal. |
| R3 | Live region mới (transcript, trạng thái lượt) khiến **giọng SR bị mic thu** ở Hands-Free, VAD coi đó là lượt nói của user, làm sai transcript và điểm. | Sai chấm điểm, vòng lặp hội thoại | Mặc định tắt đọc transcript khi Hands-Free; khuyến nghị PTT/tai nghe trong onboarding; xác minh trên thiết bị (§7). |
| R4 | Back handler Android xung đột BR-31 hoặc kết thúc phiên ngoài ý muốn. | Mất phiên | Back trong phiên chỉ mở `ConfirmEnd`, không bao giờ tự kết thúc; có test T10. |
| R5 | Đổi SelectField (native trên touch hoặc combobox ARIA) làm vỡ 16 test `getByRole('option')` và E2E chọn cấu hình. | Hồi quy luồng Home | Giữ API props; thêm adapter test; chạy cả 2 project mobile và desktop. |
| R6 | Tăng contrast viền và bỏ opacity làm thay đổi nhận diện thị giác “studio tối”. | Tranh luận thiết kế | Đi qua token (`01-design-system-foundations.md`) và review visual T6. |
| R7 | Khôi phục UI Backup/Import có thể lộ key nếu sai `BR-22`. | Bảo mật | Export mặc định bỏ key; chỉ kèm key khi tick và có passphrase; dùng lại test TC-34/TC-40 hiện có ở tầng store. |
| R8 | Wake lock giữ màn hình sáng gây tốn pin; iOS có thể từ chối khi chế độ Tiết kiệm pin bật. | Trải nghiệm | Chỉ giữ khi `Ready`, nhả ngay khi `hidden`; báo nhẹ nếu từ chối. |
| R9 | Spec (`SPEC-UX-01`, `SPEC-QA-01`, `STATE-01`) lệch với code (FR-14 `DONE` nhưng UI đã gỡ). | Gate sai, audit sai | Cập nhật `STATE-01` và spec cùng PR khôi phục (AGENTS.md §3). |

---

## 7. Cần xác minh bằng thiết bị thật

| # | Hạng mục | Thiết bị / môi trường | Cách kiểm | Liên quan |
| :---: | :--- | :--- | :--- | :--- |
| D1 | Header có nằm dưới tai thỏ/status bar không, và inset ngang khi xoay | iPhone có Dynamic Island (PWA standalone + Capacitor); Android 15 (Pixel) targetSdk 35 | Chụp màn Home/Stage dọc và ngang | UX-XC-42 |
| D2 | Back phần cứng khi đang ở Stage, khi mở modal, khi mở Hint sheet | Android 12–15 (Capacitor) | Bấm Back hoặc gesture back | UX-XC-40 |
| D3 | Màn hình tự khóa trong Prep 60s hoặc 4-3-2 180s | iOS (Auto-Lock 30s), Android (timeout 30s) | Chạy Exam IELTS Part 2 và Drill 4-3-2 | UX-XC-41 |
| D4 | Bàn phím ảo che input trong ModalShell và Hint sheet | iOS Safari 17/18, Android Chrome, Capacitor | Gõ ở BYO, Hint VI, KeyVault | UX-XC-43 |
| D5 | SelectField với VoiceOver/TalkBack: double-tap có mở 2 picker không, đọc option thế nào | iOS VoiceOver, Android TalkBack | Chọn ngôn ngữ, band, tình huống ở Home | UX-XC-04 |
| D6 | Giọng SR có lọt mic và kích hoạt VAD Hands-Free không | iPhone loa ngoài + VoiceOver; Android + TalkBack | Hands-Free với live region bật | R3, UX-XC-01, 15 |
| D7 | Rung 15ms khi PTT | iPhone (web và Capacitor), Android | Nhấn giữ mic | UX-XC-44 |
| D8 | Cỡ chữ hệ thống lớn (Dynamic Type XXL, Android Font size 1.3–2.0) | iOS, Android | Home, Stage, Debrief | UX-XC-16, 49 |
| D9 | Hướng dẫn quyền mic sau khi từ chối, “mở cài đặt” | iOS Safari PWA, Capacitor iOS/Android, Tauri macOS (TCC) | Từ chối quyền rồi khôi phục | UX-XC-28 |
| D10 | Hotkey Tauri bị app khác chiếm (vd. IME, Raycast, Slack); menu Edit/Copy-Paste trong input | macOS, Windows, Linux (Wayland) | Đăng ký `Ctrl/Cmd+Shift+Space`; Cmd+V trong ô API key | UX-XC-46 |
| D11 | Google sign-in trên Capacitor/Tauri | Android, iOS, desktop | Bấm Đăng nhập | UX-XC-48 |
| D12 | Đọc `<ruby>` furigana và pinyin bằng SR (đọc trùng kanji + kana?) | VoiceOver (ja-JP), TalkBack, NVDA | Transcript JA mức 2/3, WordLookup | 1.1.1, 3.1.2 |
| D13 | Hiệu năng re-render Stage khi nói liên tục | Android tầm trung (Snapdragon 6xx), iPhone SE 2 | Chrome Performance / Safari Timeline 60s | UX-XC-35, 36 |
| D14 | PWA install và cập nhật: banner BR-31, icon maskable bị crop | Android Chrome (A2HS), iOS Safari | Cài PWA, deploy bản mới khi đang trong phiên | UX-XC-45 |
| D15 | Bluetooth HFP: chuyển route audio hiện lỗi gì (LL-AUD-306), copy có dễ hiểu không | Tai nghe BT + cuộc gọi đến (Gate M3-Device) | Gọi đến giữa phiên | §4 LL-AUD-306 |
