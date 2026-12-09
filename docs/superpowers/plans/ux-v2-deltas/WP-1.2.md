# Delta WP-1.2 — Overlay, Select & Segmented (UX v2)

Nhánh `feat/ux-1-foundations`, chưa commit. Người tích hợp gộp vào tài liệu thật ở cổng 1.

## 1. Hành vi đổi

- **`ModalShell`** (`UX-DS-06/19`, `UX-XC-12/43`): render qua `createPortal(…, document.body)`; khóa cuộn bằng `documentElement.style.overflow='hidden'` (khôi phục đúng giá trị cũ); `max-h-[min(90dvh,calc(100dvh-2rem-env(safe-area-inset-*)))]`; backdrop chỉ đóng khi **cả `pointerdown` lẫn `click` đều ở backdrop** (kéo bôi chữ rồi thả ra ngoài không đóng); thân modal `overscroll-contain`; `backdrop-blur` tắt ở `max-sm`. Prop mới (đều tùy chọn): `role` (`dialog`|`alertdialog`), `descriptionId` (→ `aria-describedby`), `closeOnBackdrop` (mặc định `true`), `hideCloseButton`, `placement` (`center`|`sheet`). Nhãn nút đóng mặc định qua `t('uxOverlay.modal.close')`.
- **`useDialogFocus`** (`UX-DS-07/29`, `UX-XC-12/43`): stack dialog cấp module — chỉ dialog trên cùng xử lý Esc/Tab; đăng ký dialog thì khóa cuộn và đặt `inert` lên **mọi con trực tiếp của `<body>` trừ lớp chứa dialog trên cùng** (phần tử vốn đã `inert`, ví dụ mặt nạ của `App`, không bị đụng và giữ nguyên khi đóng); dialog lồng nhau thì dialog dưới cũng `inert`. Selector focusable mở rộng (`a[href]`, `area[href]`, `summary`, `audio/video[controls]`, `[contenteditable]`, bỏ `input[type=hidden]`) và lọc `checkVisibility()` khi trình duyệt có. Focus vào `input/textarea/select/[contenteditable]` trong dialog → `scrollIntoView({block:'nearest'})`, lặp lại khi `visualViewport` đổi kích thước (bàn phím ảo). Export mới `closeTopDialog(): boolean` để `WP-2.7` (`NavHistory`, nút Back) đóng dialog trên cùng.
- **`ui/Sheet`** (mới): bottom sheet ở mobile (`items-end`, bo góc trên, đệm safe-area đáy), căn giữa từ `sm`; là `ModalShell placement="sheet"` nên dùng chung toàn bộ hợp đồng trên. Chưa có chỗ dùng (Hint sheet chuyển sang ở gói Stage đợt 2).
- **`ConfirmEndExamModal`**: dựng trên `ModalShell` với `role="alertdialog"`, `aria-describedby` trỏ đoạn cảnh báo, focus đầu vào nút "Tiếp tục làm bài", `closeOnBackdrop={false}`, `hideCloseButton` (như bản cũ không có X/không đóng bằng backdrop); Esc vẫn gọi `onCancel`.
- **`SelectField`** (`UX-DS-02/03`, `UX-XC-04`): vẫn là `<select>` thật. Thêm `data-focus-visible` trên wrapper (set khi focus bằng bàn phím, đọc `:focus-visible` có fallback) + lớp `group-data-[focus-visible=true]:` hiện viền/ring trên mặt giả khi đóng; `<select>` có `aria-expanded`, `aria-controls` (khi mở), `aria-activedescendant` (id option đang highlight, đổi theo ↑/↓/Home/End); option có `id`; `role="listbox"` chỉ bọc các option (tiêu đề nhóm `role="presentation"`, tiêu đề mobile nằm ngoài listbox — sửa `aria-required-children`); Esc khi popover mở chỉ đóng popover (`stopPropagation` ở capture) nên không đóng luôn `ModalShell`/Stage; option và nút đóng `min-h-11` (nút đóng `min-w-11`) trên mobile; scrim `var(--scrim, …)`; `54vh`→`54dvh`; chuỗi "Đóng danh sách"/"Tùy chọn" qua `t()`.
- **`SegmentedControl`** (`UX-DS-20`): prop `semantics?: 'group' | 'radio'`. Mặc định `group` giữ nguyên (`role="group"` + `aria-pressed`). `radio`: `radiogroup`/`radio`/`aria-checked`, roving tabindex (radio đang chọn là điểm dừng Tab duy nhất), ←/→/↑/↓ chuyển + chọn (vòng, bỏ qua `disabled`), Home/End.
- i18n: fragment `uxOverlay` (`modal.close`, `select.closeList`, `select.options`).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` §5: hợp đồng overlay (portal, khóa cuộn, `inert` nền, stack Esc, đóng backdrop theo cặp pointerdown+click, `alertdialog` cho xác nhận hủy bỏ không thể hoàn tác), `Sheet`, `SelectField` (ARIA combobox + focus indicator), `SegmentedControl semantics="radio"`.
- `SPEC-QA-01`: thêm TC dưới đây.

## 3. Dòng CHANGELOG đề xuất

- `fix: ModalShell portal, khóa cuộn, dvh, đóng backdrop đúng và Esc theo stack (UX-DS-06/07, UX-XC-12/43)`
- `fix: SelectField có chỉ báo focus khi đóng và ARIA combobox đầy đủ; mục chạm ≥ 44px (UX-DS-02/03, UX-XC-04)`
- `feat: ui/Sheet bottom sheet; SegmentedControl semantics="radio" (UX-DS-20)`
- `fix: ConfirmEndExamModal là alertdialog dựa trên ModalShell (UX-DS-06)`

## 4. TC mới (đề xuất)

| Đề xuất | Test                                   | Nội dung                                                                                                                                                                                              |
| :------ | :------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-58` | `tests/ui/ux-v2-modal-shell.test.tsx`  | Portal, khóa cuộn, backdrop pointerdown+click, Esc lồng nhau, `closeTopDialog`, `inert` nền (khôi phục, giữ `inert` có sẵn), Tab qua `summary`, `aria-describedby`, `dvh`, `alertdialog` Confirm, axe |
| `TC-59` | `tests/ui/ux-v2-sheet.test.tsx`        | Sheet đáy, đóng, `scrollIntoView` khi focus input, axe                                                                                                                                                |
| `TC-60` | `tests/ui/ux-v2-select-field.test.tsx` | `<select>` thật, focus-visible, ARIA combobox ↑/↓, focus giữ ở `<select>` khi mở, Esc chỉ đóng popover, mục ≥ 44px, `optgroup`, axe                                                                   |
| `TC-61` | `tests/ui/ux-v2-segmented.test.tsx`    | `group` mặc định, `radio`: role/aria-checked/tabindex, ←/→/Home/End, axe                                                                                                                              |

## 5. Bundle (entry JS web, gzip-9; đo cô lập: HEAD `cab7555` rồi chỉ chép file của gói này)

Trước `148.611 B` → sau `149.290 B` (**+679 B ≈ +0,66 KiB**, vượt hạn mức +0,5 KiB khoảng 0,16 KiB; còn dưới trần `159.970 B`). Chunk `StageScreen` −192 B (mã modal chung chuyển lên entry), CSS +235 B (lớp Tailwind mới của `SelectField`/`ModalShell`; tăng này tính vào ngân sách CSS ≤ 20 KB, vẫn 15,7 KB). Phần lớn là stack dialog + `inert` + bàn phím radio; cần người tích hợp duyệt khoản vượt (WP-2.8 bù −2 KiB).

## 6. Lệch kế hoạch / việc chuyển gói khác

- Phải **sửa test có sẵn của gói khác** vì hành vi bắt buộc của kế hoạch làm chúng đỏ (không nới lỏng, chỉ chuyển theo hành vi mới): `tests/ui/StageScreen.test.tsx` (6 chỗ `getByRole/queryByRole('dialog')` của `ConfirmEndExamModal` → `'alertdialog'`); `tests/ui/HomeAndVault.test.tsx` (test backdrop `ModalShell` dùng `screen.getByRole('dialog').parentElement` + `pointerDown`/`click` thay cho `container.firstElementChild`; hai assert "không lộ key" đổi `container.textContent` → `document.body.textContent` vì modal nay ở portal — nếu giữ `container` thì assert luôn đúng vô nghĩa). Người tích hợp lưu ý khi gộp `WP-2.1`/`WP-2.8`.
- `tests/locales/ux-v2-fragments.test.ts` (WP-1.0) khẳng định fragment dành riêng **rỗng** và `flatten(viDictionary)` **bằng đúng** snapshot 573 khóa: sẽ đỏ ngay khi bất kỳ gói nào thêm khóa (trong đó `uxOverlay`). Cần nới thành "mọi khóa snapshot vẫn có, giá trị giữ nguyên" và bỏ yêu cầu rỗng — việc của người tích hợp/`WP-3.5`.
- Icon của `ConfirmEndExamModal` dùng khung icon trung tính của `ModalShell` (bản cũ có viền/nền cảnh báo `--tint-wait-bg`); thẩm mỹ chênh nhẹ.
- Lớp/token cần `WP-1.1` định nghĩa (đang dùng fallback `var(--x, …)`): `--scrim` (dark `rgb(2 6 23/.7)`, light `rgb(15 23 42/.45)`), `--ring-inset-highlight` (light cần màu tối nhẹ vì `white/10` vô hình), `--ring-focus`. Sau khi có, bỏ fallback.
- `inert` đặt lên **mọi** con trực tiếp của `<body>` ngoài lớp dialog: nếu `WP-1.4` đặt `ToastRegion`/vùng `aria-live` trong `#root` thì thông báo sẽ không được đọc khi modal mở. Hoặc mount vùng live đó bằng portal riêng ngoài `#root` và thêm ngoại lệ trong `syncPageLock` (chưa làm, chưa có nhu cầu), hoặc chấp nhận (modal đang chặn tương tác).
- Chưa làm: chuyển `HintRescueSheet` sang `Sheet` (thuộc gói Stage đợt 2); chưa thay `App.tsx:238` (`inert` riêng của KeyVault vẫn còn, vô hại vì ta bỏ qua phần tử đã `inert`).

## 7. Cần xác minh trên thiết bị thật

- VoiceOver/TalkBack với `SelectField` (đọc `aria-activedescendant` trên `<select>`; double-tap không mở picker hệ thống) — `D5`.
- Bàn phím ảo iOS Safari/Android Chrome: `scrollIntoView` + `visualViewport` trong Sheet/ByoContent/KeyVault — `D4`.
- Cuộn nền khi modal mở trên iOS Safari (`overflow:hidden` trên `<html>` có đủ hay cần `position:fixed` body).

## 8. Sửa sau review

- **Vùng live bị `inert` (P2-2):** `ToastRegion` nay render qua portal vào `<div id="ll-live-root" data-ll-live>` là con trực tiếp của `<body>` (có sẵn trong `index.html`, tự tạo nếu thiếu), và `syncPageLock` (`useDialogFocus.ts`) bỏ qua phần tử có `data-ll-live`. Toast vẫn đọc/bấm được khi modal mở; `#root` vẫn `inert` và `[inert] [role="dialog"]` vẫn 0. Toast đổi `z-50` thành `z-[70]` (`--layer-toast`) vì gốc live nằm trước các lớp modal trong DOM. Banner lỗi (`ErrorSurface` trong `App`) giữ nguyên trong `#root`: khi modal mở người học đang ở trong modal.
- **`SelectField` typeahead (P2-4):** khi popover mở, phím ký tự bị `preventDefault` (không để `<select>` thật tự đổi giá trị), gom ký tự trong 500 ms và nhảy highlight tới option bật đầu khớp (cùng một phím lặp lại thì xoay vòng).
