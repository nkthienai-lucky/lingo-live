# UI/UX Audit 01 — Design System & Nền tảng (Foundations)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Phạm vi** | `src/ui/styles/tokens.css`, `index.html`, `src/main.tsx`, `src/App.tsx` (theme sync), `src/ui/components/ModalShell.tsx`, `src/ui/components/ui/*`, `RubyText.tsx`, `AppErrorBoundary.tsx`, `PwaUpdateBanner.tsx`, `src/ui/hooks/useDialogFocus.ts` + grep toàn bộ 61 file `.tsx` (không tính test) |
| **Phương pháp** | Audit **tĩnh** (đọc code + grep + tính tương phản WCAG bằng công thức relative luminance). Không chạy dev server, không sửa source. |
| **Commit tham chiếu** | `c9dbda5` (`main`, 2026-12-09) |
| **Đối chiếu** | `AGENTS.md`, `docs/PROJECT_STATE.md` (`M3 = GATE_REVIEW`), `SPEC-UX-01 v1.2`, `DOC-03 v1.2` |

---

## 1. Tóm tắt điều hành

1. **Đính chính tiền đề:** dự án **đang dùng Tailwind CSS v4** (`tokens.css:1` `@import 'tailwindcss'`, `vite.config.ts` plugin `@tailwindcss/vite`), không phải "CSS tokens thuần". Token là CSS custom properties, được tiêu thụ qua ~2.700 lớp arbitrary `text-[var(--…)]`.
2. Bảng màu **văn bản** đạt AA khá tốt (dark/light đều ≥ 4,7:1 cho các cặp chính) — trừ **chữ trắng trên `--state-success` ở dark = 1,92:1** (nút "Hoàn tất & Bắt đầu" của KeyVault) → **P0**.
3. **Focus bị mất hoàn toàn trên `SelectField`** khi đóng (ring nằm trên `<select>` có `opacity: 0.01`) → P1, ảnh hưởng mọi bộ chọn ở QuickSetup.
4. Viền control chỉ **1,5:1** (cần 3:1 theo WCAG 1.4.11), focus ring dựng bằng `box-shadow` → **biến mất ở Forced Colors / High Contrast**.
5. Modal: có focus trap/Esc/restore focus tốt, nhưng **không scroll-lock, không portal, `90vh` thay vì `dvh`, backdrop đóng nhầm khi kéo-thả**, và 1 modal (`ConfirmEndExamModal`) tự nhân bản layout.
6. Thiếu hẳn thang token **typography / spacing / radius / z-index / motion-duration**; 73 lần `text-[11px]`, 57 lần lặp class nút primary → thiếu primitive `Button`, `IconButton`, `Input`, `Badge`, `Card`, `Toast`, `Tabs`.
7. Lệch SPEC-UX-01 ↔ code: **8/10 giá trị màu trong spec khác code**, 3 nguồn `theme-color` khác nhau, spec không mô tả tint/shadow/ring.
8. Đề xuất DS v2 dùng `@theme inline` của Tailwind v4 + 8–10 primitive React nhỏ: **ước tính giảm** (không tăng) JS entry vì class string ngắn hơn và hết lặp.

---

## 2. Hiện trạng

### 2.1 Kiến trúc style
- **Engine:** Tailwind v4 (`package.json`: `tailwindcss ^4.3.5`, `@tailwindcss/vite`), không có `@theme`, `@utility`, `@custom-variant` nào (`tokens.css` chỉ có `@layer base` ở dòng 135). Mọi màu đi qua arbitrary value `bg-[var(--bg-surface)]` (204 lần), `text-[var(--text-secondary)]` (319), `text-[var(--text-primary)]` (304)…
- **Token hiện có** (`tokens.css:3-133`): 13 nhóm màu nền/chữ/trạng thái, 5 tint, 4 border, 6 shadow, 2 ring, 1 easing (`--ease-spring`). **Không có** token: font-size, line-height, spacing, radius, z-index, duration, breakpoint.
- **Theme:** dark mặc định (`:root, [data-theme='dark']`), light qua `prefers-color-scheme` **và** `[data-theme='light']` — khối light bị **sao chép nguyên văn 2 lần** (`tokens.css:45-89` và `91-133`). `App.tsx:122-138` set `data-theme` + đồng bộ `<meta name="theme-color">`.
- **CSS output** (dist hiện có, build 2026-12-09, có thể không khớp chính xác HEAD): `index-*.css` 95,6 KB raw / **15,1 KB gzip**; entry JS `index-*.js` **≈142 KB gzip-9** (ngân sách 180 KiB, `scripts/check-bundle.mjs:15`) → còn ~38 KB headroom.
- **Utility class tự viết:** `.lingo-field`, `.lingo-focusable`, `.lingo-press`, `.lingo-card-hover`, `.lingo-collapse`, `.lingo-shimmer`, 13 keyframes, `.thumb-zone-safe` (chỉ dùng 1 lần — `WarmupCard.tsx:1064`).
- **Primitive hiện có:** `ModalShell`, `SegmentedControl`, `SelectField`, `RubyText`, `AppErrorBoundary`, `PwaUpdateBanner`. Tabs được viết inline trong `LibraryScreen.tsx:188-262` (đúng ARIA, roving tabindex) nhưng chưa tách primitive.

### 2.2 Tương phản thực tế (WCAG 2.x, tính từ hex trong `tokens.css`)

| Cặp (fg / bg) | Dark | Light | Kết luận |
| :--- | ---: | ---: | :--- |
| `--text-primary` / `--bg-surface` | 17,60 | 17,85 | AAA |
| `--text-secondary` / `--bg-canvas` | 7,68 | 7,07 | AA |
| `--text-secondary` / `--bg-elevated` | 6,64 | 6,69 | AA |
| `--text-secondary` / `--bg-recessed` | 7,47 | 6,34 | AA |
| `--accent-text` / `--bg-surface` | 7,24 | 6,70 | AA |
| `--accent-text` / `--tint-brand-bg` | 5,99 | 5,49 | AA |
| `--state-recording` / `--tint-rec-bg` | 6,06 | 5,30 | AA |
| `--state-ai-speaking` / `--tint-ai-bg` | 6,62 | 5,17 | AA |
| `--state-waiting` / `--tint-wait-bg` | 9,46 | 6,37 | AA |
| `--state-success` / `--tint-success-bg` | 7,57 | 5,68 | AA |
| `--accent-coral` / `--bg-surface` | 6,84 | 4,70 | AA (light sát ngưỡng) |
| `--accent-amber` / `--bg-surface` | 8,57 | **3,19** | Light **fail** (token hiện **không được dùng** ở `.tsx`) |
| trắng / `--accent-solid-bg` | 5,17 | 6,70 | AA |
| trắng / `--state-recording-btn` (`#dc2626`) | 4,83 | 4,83 | AA (sát ngưỡng) |
| **trắng / `--state-success`** | **1,92** | 6,44 | **Dark fail nặng** |
| trắng / `--state-ai-speaking` | 2,14 | 5,93 | Dark fail (hiện chưa thấy dùng làm nền chữ) |
| `--border-control` (α .24/.18) / `--surface-control` | **1,54** | **1,46** | Fail 1.4.11 (cần ≥ 3:1 nếu viền là chỉ báo duy nhất) |
| `--border-subtle` (α .14/.10) / `--bg-surface` | 1,25 | 1,23 | Trang trí — chấp nhận được |
| Focus ring `--ring-focus` / `--bg-surface` | 8,59 | 5,93 | Đạt 3:1 (2.4.11/2.4.13) |

> Ghi chú: phép tính bỏ qua `--bg-ambient` gradient và các biến thể `/85`, `/45` (alpha) của Tailwind; các nền alpha cần đo bằng mắt.

---

## 3. Bảng phát hiện

Mức: **P0** = lỗi chặn A11y/chức năng; **P1** = ảnh hưởng rõ trải nghiệm/A11y; **P2** = nợ thiết kế đáng xử lý; **P3** = đánh bóng. Công sức S ≤ 0,5 ngày, M ≤ 2 ngày, L > 2 ngày.

| ID | Mức | Bằng chứng `file:dòng` | Vấn đề | Đề xuất cụ thể | Công sức | Ảnh hưởng bundle |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-DS-01` | **P0** | `KeyVaultModal.tsx:53`; `tokens.css:23` (`--state-success: #34d399`) ; `m3/StudyPathPanel.tsx:412` (icon) | Chữ `text-white` trên `bg-[var(--state-success)]` ở **dark (theme mặc định)** chỉ **1,92:1** (cần 4,5:1). Đây là CTA chính sau khi lưu API key. Icon tick ở StudyPath cũng fail non-text 3:1. | Thêm token cặp "on-color": `--state-success-solid: #047857` (dark & light) + `--on-success: #ffffff` (≈5,5:1), hoặc giữ nền `#34d399` và đổi chữ sang `--on-success: #052e1f` (≈10:1). Quy tắc DS v2: **mọi nền solid đi kèm token `--on-*`**. | S | 0 |
| `UX-DS-02` | **P1** | `ui/SelectField.tsx:336` (`opacity-[0.01]` + `lingo-focusable`); `:300-305` (face chỉ có ring khi `isOpen`) | Khi focus bằng bàn phím vào select **đã đóng**, ring `box-shadow` nằm trên phần tử có opacity 1% → **không có chỉ báo focus** (WCAG 2.4.7). Ảnh hưởng mọi `SelectField` (QuickSetupBar…). | Thêm `group-has-[select:focus-visible]:` hoặc `:focus-within` trên wrapper: `.lingo-select:has(select:focus-visible) > .face { border-color: var(--accent-text); box-shadow: 0 0 0 2px var(--bg-surface), 0 0 0 4px var(--ring-focus); }`. | S | 0 (CSS) |
| `UX-DS-03` | **P1** | `ui/SelectField.tsx:238-288`, `:352-358`, `:393-398` | Popover listbox custom không nối với `<select>` đang focus: thiếu `aria-expanded`, `aria-controls`, `aria-activedescendant`; option là `<button role="option">` nhưng focus vẫn ở `<select>` → khi mở popover, ArrowUp/Down đổi highlight **không được đọc** bởi screen reader. Trên mobile, nút đóng `h-7 w-7` (28px) `:370` và option `py-2 text-sm` (~36px) < 44px. | (a) Thêm `aria-expanded={isOpen}`, `aria-controls={listboxId}`, `aria-activedescendant={optionId(highlightedIndex)}` lên `<select>` *hoặc* chuyển hẳn sang pattern combobox (`<button aria-haspopup="listbox">`) và giữ `<select>` ẩn cho test; (b) option `min-h-11` trên `max-sm`, nút đóng `min-h-11 min-w-11`. Cần kiểm tra VoiceOver/TalkBack (xem §6). | M | +0,3 KB gz |
| `UX-DS-04` | **P1** | `tokens.css:213-230`; `PwaUpdateBanner.tsx:57`; 63× `focus-visible:outline-none` + 13× `focus:outline-none` | Focus ring dựng **chỉ bằng `box-shadow`** sau khi `outline: none`. Ở Windows High Contrast / `forced-colors: active` box-shadow bị bỏ → **mất focus**. Đồng thời tồn tại 2 hệ focus song song (`.lingo-focusable` 169 lần vs `focus-visible:ring-2` 63 lần) → không nhất quán độ dày/offset. | Chuẩn hóa 1 quy tắc: `outline: 2px solid transparent; outline-offset: 2px;` + box-shadow ring (outline trong suốt sẽ hiện ở forced-colors), thêm `@media (forced-colors: active){ .lingo-focusable:focus-visible{ outline: 2px solid CanvasText; } }`. Thay toàn bộ `focus-visible:ring-*` bằng `.lingo-focusable`. | M | ~0 (giảm class string) |
| `UX-DS-05` | **P1** | `tokens.css:26` (`--border-control` α .24), `:68` (α .18); dùng 116× `border-[var(--border-control)]` | Viền input/select/control chỉ **1,54:1 (dark) / 1,46:1 (light)**; input không có nền khác biệt mạnh → ranh giới control không đạt WCAG 1.4.11 (3:1). | Tăng `--border-control` dark → `rgb(148 163 184 / 0.48)` (≈2,5:1) + nền `--surface-control` đủ khác `--bg-surface`; hoặc token mới `--border-strong` ≈ `#5b6678` dark / `#8391a7` light (≥ 3:1) dành riêng cho input/checkbox/radio. Đo lại bằng mắt vì ảnh hưởng thẩm mỹ. | S | 0 |
| `UX-DS-06` | **P1** | `ModalShell.tsx:59-66`, `:74` (`max-h-[90vh]`); `ConfirmEndExamModal.tsx:41-48` | Modal: (a) **không khóa cuộn nền** (không có `overflow:hidden`/`overscroll-behavior` — grep không thấy) → iOS cuộn xuyên nền; (b) **không portal**, render tại chỗ → nếu tổ tiên có `transform` (vd `.lingo-card-hover:hover`, `.lingo-panel-in` khi đang animate) thì `position: fixed` bị neo theo tổ tiên (chưa xác minh trường hợp cụ thể); (c) `90vh` sai trên iOS Safari khi có thanh URL; (d) backdrop `onClick` với `target === currentTarget` → **kéo bôi chữ trong modal rồi thả ra ngoài sẽ đóng modal** (mất dữ liệu nhập ở ByoContent/KeyVault); (e) không `aria-describedby`. | `createPortal(…, document.body)` (có sẵn trong `react-dom`, 0 KB); khóa cuộn: `document.documentElement.style.overflow='hidden'` + `overscroll-behavior: contain` trên body modal; `max-h-[min(90dvh,calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom)))]`; đóng backdrop chỉ khi cả `pointerdown` và `click` đều trên backdrop; prop `descriptionId`. Cho `ConfirmEndExamModal` dùng `ModalShell` với `role="alertdialog"`. | M | +0,2 KB gz |
| `UX-DS-07` | **P1** | `useDialogFocus.ts:60-67`, `:104-105` | Esc được xử lý bằng listener trên `document` **và** `window`, dùng `WeakSet` để chỉ xử lý 1 lần → listener đăng ký **sớm nhất** (modal ngoài) thắng. Nếu có modal lồng nhau (vd mở KeyVault từ một modal khác), Esc sẽ đóng **modal ngoài** trước. Chưa xác minh luồng lồng nhau nào thực sự tồn tại. | Duy trì stack dialog toàn cục (mảng module-level); chỉ dialog trên đỉnh stack xử lý Esc/Tab. ~20 dòng. | S | +0,1 KB |
| `UX-DS-08` | **P1** | Inputs: `HintRescueSheet.tsx:310` (`text-xs`), `PhrasebookPanel.tsx:287`, `ByoContentModal.tsx:218`, `m3/DebateSetupBar.tsx:70`, `m4/CatalogBrowser.tsx:404/446`, `Scratchpad.tsx:76` (`text-sm`) | `<input>/<textarea>` cỡ chữ 12–14px → **iOS Safari/WKWebView tự zoom khi focus** (ngưỡng < 16px), gây giật layout trong phiên luyện nói (Scratchpad ở Exam Prep). | Primitive `Input`/`Textarea` với `text-base sm:text-sm` (16px trên mobile). Không thêm `maximum-scale=1` (chặn zoom = vi phạm 1.4.4). | S | 0 |
| `UX-DS-09` | **P1** | Touch target < 44px: `ui/SegmentedControl.tsx:116` (`size='sm'` → `min-h-9`=36px, áp dụng cả mobile); `MicPttControl.tsx:340` (`[&_button]:min-h-8`=32px); `PhrasebookPanel.tsx:294`, `GeminiApiKeyPanel.tsx:154` (`h-8 w-8` icon button); `HintRescueSheet.tsx:245`, `debrief/DebriefDiagnosticsGrid.tsx:308,386` (`min-h-9`/`h-9 w-9`); `MistakeBankPanel.tsx:234,250`; `debrief/DebriefCoachingSection.tsx:95-158`; `debrief/DebriefModeSummary.tsx:360-437`; `TranscriptPane.tsx:443-534` (`max-sm:min-h-10`=40px), `:779` | ~41 lần `min-h-9` + nhiều icon 32px trên mobile. WCAG 2.5.8 (AA) cho phép 24px nhưng brief và iOS HIG/Material yêu cầu **≥ 44/48px**; vùng chạm nhỏ trong Transcript/Mic là nơi dùng nhiều nhất khi đang nói. | Token `--hit-min: 44px`; quy tắc DS: mọi control tương tác `max-sm:min-h-11 max-sm:min-w-11`; icon nhỏ giữ kích thước hình nhưng mở rộng vùng chạm bằng pseudo-element (`.lingo-hit::after{content:'';position:absolute;inset:-6px}`). | M | ~0 |
| `UX-DS-10` | **P1** | `index.html:9` (`#090d16`), `App.tsx:136` (`#f5f7fb`/`#090d16`), `vite.config.ts` manifest (`#0B0F17`), `tokens.css:5` (`--bg-canvas: #090b10`), SPEC-UX-01 §1 (`#0B0F17`) | **3–4 giá trị "màu nền" khác nhau** cho cùng một khái niệm → thanh trạng thái/splash lệch màu nền app. `App.tsx:129-137` chỉ đọc `matchMedia` khi `theme` đổi, **không lắng nghe** OS đổi dark↔light khi `theme='system'`. Boot skeleton (`index.html:18-37`) dùng palette riêng (`--ll-surface #111827` ≠ `#11141c`, light `#f5f7fb` ≠ `#f6f7fa`) và **bỏ qua theme người dùng đã lưu** → nháy màu (FOUC) khi user chọn light nhưng OS dark. | Một nguồn duy nhất: `--bg-canvas`. Thêm 2 thẻ `<meta name="theme-color" media="(prefers-color-scheme: light|dark)">`; inline script 3 dòng trong `index.html` đọc theme đã lưu (nếu lưu ở `localStorage`; nếu ở IndexedDB thì cache bản sao nhẹ vào `localStorage`) để set `data-theme` trước paint; thêm listener `matchMedia('change')`. Cập nhật spec + manifest. | S | +0,1 KB (inline HTML, không phải JS bundle) |
| `UX-DS-11` | **P2** | `tokens.css:45-133` | Khối token light lặp 2 lần (89 dòng trùng) → dễ lệch khi sửa 1 chỗ. | Dùng `light-dark()` (Baseline 2024; Safari 17.5+) hoặc 1 khối light duy nhất với selector `:root[data-theme='light'], :root:not([data-theme]) ` trong `@media (prefers-color-scheme: light)` + `[data-theme='light']` gộp bằng `@custom-media`/`:is()`. Cần xác nhận WebView tối thiểu trước khi dùng `light-dark()`. | S | −0,3 KB CSS gz |
| `UX-DS-12` | **P2** | `tokens.css:1-133` (không có thang); 73× `text-[11px]`, 4× `text-[10px]`, 5× `text-[15px]`; 6 mức radius (`rounded-md/lg/xl/2xl/full/…`); z-index rời rạc `z-10/30/40/50/[55]/[60]` (`SelectField.tsx:350,356`) | **Thiếu token** typography, radius, z-index, duration → mỗi component tự chọn; chữ 10–11px cho tiếng Việt có dấu chồng (ẩ, ỗ) và phiên âm là quá nhỏ. Z-index popover SelectField (`z-[60]`) có thể nằm **trên** modal (`z-50`) — đúng ý khi select trong modal, nhưng không có quy ước. | Định nghĩa thang (xem §4.1): `--text-2xs: 0.75rem` (sàn 12px), `--radius-sm/md/lg/xl`, `--z-header:30 --z-nav:40 --z-modal:50 --z-popover:60 --z-toast:70`, `--dur-fast:140ms --dur-base:180ms --dur-slow:240ms`. Thay `text-[11px]` → `text-2xs` (12px). | M | ~0 / giảm nhẹ |
| `UX-DS-13` | **P2** | 57× `bg-[var(--accent-solid-bg)]`, 40× `hover:bg-[var(--accent-solid-hover)]`, 66× `text-white`; ví dụ class nút dài ~300 ký tự `PwaUpdateBanner.tsx:57`, `AppErrorBoundary.tsx:52` | **Không có primitive `Button`/`IconButton`**: chuỗi class lặp lại hàng chục lần trong JS (Tailwind class sống trong chunk JS) → vừa lệch style (min-h-10 vs 11, rounded-lg vs xl), vừa phình JS. | Tạo `ui/Button.tsx` (variant `primary/secondary/ghost/danger/success`, size `sm/md/lg`, `iconOnly`, `loading`) dựa trên class CSS ngắn `.ll-btn .ll-btn--primary` định nghĩa trong `tokens.css` (`@layer components`). | M | **Giảm** JS (ước tính 2–5 KB gz khi migrate dần) |
| `UX-DS-14` | **P2** | `tokens.css:163-190`; `ui/utils/languageHelpers.ts:82-94`; `LanguageRegistry.ts:438` (`bcp47: 'cmn-CN'`) | (a) Selector `[lang='zh']` là so khớp **chính xác** → không áp cho `zh-TW`, `zh-Hant`, hay ngôn ngữ custom (`CustomLanguageModal`); (b) `[lang='ja']` **không đặt line-height** (chỉ đặt cho `ruby`); (c) `zh` line-height 1.85 áp **mọi lúc**, spec chỉ yêu cầu khi bật Pinyin; (d) chuỗi **Pinyin/Romanization (Latin)** được gắn `lang="zh"`/`"ko"` → SR đọc phiên âm Latin bằng giọng Trung/Hàn, và nhận font CJK + line-height 1.85. | Dùng `:lang(zh)`, `:lang(ja)`, `:lang(ko)` (khớp cả subtag); `:lang(ja){line-height:1.8}`; gắn `lang="zh-Latn-pinyin"` / `"ko-Latn"` cho phiên âm; thêm `'Noto Sans SC'`, `'Source Han Sans SC'`, `'Microsoft JhengHei'`(TW) vào stack; thêm `font-synthesis: none` cho CJK để tránh bold giả. | S | 0 |
| `UX-DS-15` | **P2** | `RubyText.tsx:20-23`; `tokens.css:173-185` | (a) `<rt className="text-[0.7em]">` — ngoài ngữ cảnh `[lang='ja']`, cỡ rt = 0,7em không có sàn 11px (vd base `text-xs` 12px → rt **8,4px**); (b) không có `<rp>` fallback cho trình duyệt/SR không hỗ trợ ruby (SR đọc liền "漢字かんじ"); (c) selector `[data-phonetics-mode='ruby_ast']` **không có nơi nào set** (grep 0 kết quả ngoài CSS) → CSS chết; (d) spec ghi `0.6875em`, code `0.7em` / `max(0.7em,11px)` (lệch nhỏ). | `rt{font-size:max(0.6875em,11px)}` trên mọi `ruby` (bỏ class inline); thêm `<rp>(</rp>…<rp>)</rp>` (vẫn React thuần, không `dangerouslySetInnerHTML`); xóa selector chết hoặc set `data-phonetics-mode` ở container; cân nhắc `ruby-align: center`. | S | ~0 |
| `UX-DS-16` | **P2** | `tokens.css:146` (`font-size: 16px` trên `html`) | Đặt cỡ chữ gốc bằng `px` ghi đè thiết lập "cỡ chữ mặc định" của người dùng trên trình duyệt (rem không còn co giãn theo user). | `font-size: 100%`. Kiểm tra lại Android WebView text-zoom & Capacitor `TextZoom`. | S | 0 |
| `UX-DS-17` | **P2** | `App.tsx:239` (header `sticky top-0` không có inset top); `App.tsx:271` & `SelectField.tsx:356` (chỉ inset bottom); `index.html:5` (`viewport-fit=cover`) | `viewport-fit=cover` được bật nhưng **chỉ xử lý `safe-area-inset-bottom`**; không xử lý `top` (Capacitor iOS nếu StatusBar overlay) và `left/right` (iPhone ngang, notch). `SelectField` sheet: `bottom-[max(4.75rem, env(...))]` — khi inset > 4.75rem không cộng dồn với bottom nav. | Token `--safe-top/--safe-bottom/--safe-left/--safe-right: env(safe-area-inset-*, 0px)`; header `padding-top: var(--safe-top)`; container ngang `padding-inline: max(1rem, var(--safe-left))`; sheet `bottom: calc(4.75rem + var(--safe-bottom))`. Xác minh trên thiết bị (§6). | S | 0 |
| `UX-DS-18` | **P2** | `App.tsx:237` (`min-h-screen` = 100vh); `index.html:52`; `max-h-[42vh]`, `[44vh]`, `[54vh]`, `[58vh]`, `[90vh]` | Dùng `vh` thay vì `dvh/svh` → trên iOS/Android có thanh địa chỉ động, sheet/modal bị che đáy hoặc nhảy chiều cao khi cuộn. | `min-h-dvh` (Tailwind v4 có sẵn), `max-h-[54dvh]`…; fallback `vh` tự động vì trình duyệt cũ bỏ qua giá trị không hiểu nếu viết 2 khai báo. | S | 0 |
| `UX-DS-19` | **P2** | `ModalShell.tsx:65,74`; `App.tsx:239,271`; `ConfirmEndExamModal.tsx:41`; `ring-white/10` (3 lần), `bg-black/70`, `bg-black/55` | Màu scrim/viền sáng hardcode (`black/70`, `white/10`) không theo theme: ở **light**, `ring-white/10` vô hình, scrim đen 70% quá nặng. `backdrop-blur` trên overlay toàn màn hình + header + bottom nav tốn GPU trên Android tầm thấp. | Token `--scrim: rgb(2 6 23 / .7)` (dark) / `rgb(15 23 42 / .45)` (light), `--ring-inset-highlight`. Tắt `backdrop-blur` khi `prefers-reduced-transparency` hoặc trên `max-sm` (header đã làm vậy ở `App.tsx:239`). | S | 0 |
| `UX-DS-20` | **P2** | `ui/SegmentedControl.tsx:129,167` | Dùng `role="group"` + `aria-pressed` cho lựa chọn **loại trừ lẫn nhau** → SR đọc "nút bật/tắt" thay vì "1 trong N"; không có điều hướng phím mũi tên. Chấp nhận được (APG cho phép toggle buttons) nhưng kém hơn `radiogroup`. | Thêm prop `semantics="radio"`: `role="radiogroup"` + `role="radio"` + `aria-checked` + roving tabindex + ←/→. Giữ `aria-pressed` cho trường hợp đa chọn. | S | +0,3 KB |
| `UX-DS-21` | **P2** | `tokens.css:517-548` | `prefers-reduced-motion` đã tốt (danh sách class + wildcard 0,01ms). Tuy nhiên wildcard ép `animation-iteration-count: 1` cho **mọi** animation → spinner `animate-spin` (`WaveformStage.tsx:309` có `motion-reduce:animate-none` nên ổn) nhưng các spinner khác nếu không có `motion-reduce:` sẽ **đứng hình** mà không có chỉ báo thay thế. Chưa có token duration để tắt tập trung. | Quy tắc DS: mọi indicator loading phải có biến thể tĩnh (text "Đang tải…" / thanh tiến độ) khi reduce; đặt `--dur-*` = `0ms` trong media reduce thay vì wildcard `!important`. | S | 0 |
| `UX-DS-22` | **P2** | Không tìm thấy `Toast`/`toast` (0 kết quả); 29× `role="alert"` + 19× `role="status"` rải rác inline | **Thiếu hệ thông báo thống nhất (Toast/Inline Alert)**: mỗi component tự render alert → vị trí/kiểu/thời lượng khác nhau; nhiều `role="alert"` cùng lúc gây SR đọc chồng tiếng AI (spec §5 yêu cầu hạn chế assertive). | Primitive `InlineAlert` (tone `info/success/warning/danger`, dùng tint tokens) + `Toast` region duy nhất (`aria-live="polite"`, 1 live region gắn ở `App`), ưu tiên polite trong phiên nói. Zustand slice nhỏ. | M | +1–1,5 KB gz |
| `UX-DS-23` | **P2** | SPEC-UX-01 §1 vs `tokens.css:5-23, 47-65` | **Lệch spec ↔ code**: canvas `#0B0F17`→`#090b10`; surface `#131A26`→`#11141c`; elevated `#1C2536`→`#171c28`; text-primary `#F1F5F9`→`#f8fafc`; light canvas `#F8FAFC`→`#f6f7fa`; light elevated `#F1F5F9`→`#eef1f6`; waiting light `#B45309`→`#92400e`; success light `#047857`→`#046c4e`; border-subtle `#243044`(đặc)→`rgba(.14)`. Spec thiếu toàn bộ token tint/accent/shadow/ring/control; spec §4 ghi "18 components" nhưng code đã có thêm `m4/*`, `debrief/*`, `library/*`. | Đưa spec về **"code là nguồn chân lý"** cho giá trị, spec giữ vai trò định nghĩa ngữ nghĩa + tỷ lệ tương phản đã kiểm; thêm bảng token v2 (§4) + script kiểm tương phản tự động (Vitest đọc `tokens.css`, ~60 dòng) vào CI. | M | 0 (dev-only) |
| `UX-DS-24` | **P2** | `LibraryScreen.tsx:188-262` | Tabs ARIA được làm đúng (roving tabindex, `aria-controls`, `tabpanel`) nhưng **inline**, badge đếm `aria-hidden` → SR không biết số mục. | Tách `ui/Tabs.tsx` tái sử dụng; badge dùng `<span className="sr-only">` hoặc đưa vào `aria-label` của tab. | S | ~0 |
| `UX-DS-25` | **P3** | `App.tsx:265-266` | `<nav aria-label={t('app.name')}>` trùng nhãn với nút logo (`App.tsx:243`) → SR nghe "LingoLive, điều hướng" khó phân biệt. | `aria-label="Điều hướng chính"` (thêm key `vi.json`). | S | 0 |
| `UX-DS-26` | **P3** | `AppErrorBoundary.tsx:42-56` | Màn lỗi dùng nút **đỏ** (`--state-recording-btn`) cho hành động khôi phục (Tải lại) → ngữ nghĩa "nguy hiểm" sai; không có lối thoát phụ (vd "Xuất sao lưu"/"Về trang chủ"); `<main>` có thể bị lồng nếu boundary đặt trong `<main>` khác (chưa xác minh vị trí mount). | Nút `primary` + viền/biểu tượng cảnh báo; thêm nút phụ "Về trang chủ"; đổi `<main>` → `<div role="alert">` nếu đã có landmark main bên ngoài. | S | 0 |
| `UX-DS-27` | **P3** | `PwaUpdateBanner.tsx:35,42,46` | `role="status"` bọc toàn bộ banner kèm nút; message `truncate` → bị cắt trên màn nhỏ; lỗi `text-[11px]`. | `role="status"` chỉ trên phần text; bỏ `truncate` (cho xuống dòng `line-clamp-2`); lỗi ≥ 12px. | S | 0 |
| `UX-DS-28` | **P3** | `tokens.css:21` (`--accent-amber` 0 lượt dùng), `:174,180` (selector chết), `.thumb-zone-safe` (1 lượt) | Token/CSS chết hoặc gần chết; `--accent-amber` light 3,19:1 sẽ fail nếu có người dùng sau này. | Xóa hoặc sửa light → `#b45309` (≈5,0:1). Thêm lint đơn giản (script grep token không dùng). | S | −~0,1 KB CSS |
| `UX-DS-29` | **P3** | `useDialogFocus.ts:3-10` | Selector focusable thiếu `[contenteditable]`, `audio[controls]`, `video[controls]`, `summary`, `iframe`; `[href]` khớp cả `<link>`/`<area>` không focusable. | Mở rộng selector: `a[href], area[href], summary, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"])`, lọc thêm `el.offsetParent !== null` hoặc `checkVisibility()`. | S | ~0 |
| `UX-DS-30` | **P3** | `index.html:6-7` | Có `apple-mobile-web-app-capable` nhưng không có `apple-mobile-web-app-status-bar-style`, không `apple-mobile-web-app-title`; icon iOS chỉ 192px (khuyến nghị 180×180). | Thêm meta status-bar-style (`black-translucent` nếu muốn tràn — khi đó **bắt buộc** xử lý `--safe-top`, xem `UX-DS-17`), icon 180px. | S | 0 |

---

## 4. Đề xuất Design System v2 (không phá ngân sách bundle)

### 4.1 Nguyên tắc
1. **CSS-first, zero-runtime:** mọi token là CSS custom property; Tailwind v4 `@theme inline` ánh xạ token → utility ngắn (`text-fg`, `bg-surface`) để **giảm độ dài class trong JS** (hiện `text-[var(--text-secondary)]` = 30 ký tự × 319 lần).
2. **3 tầng token:** *primitive* (palette hex) → *semantic* (`--bg-*`, `--fg-*`, `--state-*`, `--on-*`) → *component* (chỉ khi thật cần, vd `--btn-primary-bg`).
3. **Mỗi nền solid có cặp `--on-*`** và cặp đó được kiểm tương phản tự động trong CI.
4. **Một nguồn màu nền:** `--bg-canvas` sinh ra `theme-color`, manifest, boot skeleton (copy giá trị bằng script build hoặc kiểm bằng test).
5. Primitive React **≤ 60 dòng mỗi cái**, không thư viện ngoài (không Radix/Headless UI) — ngân sách còn ~38 KB nhưng nên giữ.

### 4.2 Token mới (bổ sung vào `tokens.css`)

```css
@theme inline {
  /* map semantic → utility ngắn: text-fg, text-fg-muted, bg-surface, border-control… */
  --color-canvas: var(--bg-canvas);
  --color-surface: var(--bg-surface);
  --color-elevated: var(--bg-elevated);
  --color-recessed: var(--bg-recessed);
  --color-fg: var(--text-primary);
  --color-fg-muted: var(--text-secondary);
  --color-accent: var(--accent-text);
  --color-accent-solid: var(--accent-solid-bg);
  --color-on-accent: var(--on-accent);
  --color-success: var(--state-success);
  --color-success-solid: var(--state-success-solid);
  --color-on-success: var(--on-success);
  /* … waiting / recording / ai tương tự */
  --text-2xs: 0.75rem;      --text-2xs--line-height: 1.1rem;   /* sàn 12px, thay text-[11px] */
  --radius-control: 0.75rem;  /* = rounded-xl hiện tại */
  --radius-card: 1rem;        /* = rounded-2xl */
}

:root {
  /* on-color pairs (AA ≥ 4.5:1) */
  --on-accent: #ffffff;               /* 5.17 dark / 6.70 light */
  --state-success-solid: #047857;     /* white ≈ 5.5:1 cả 2 theme */
  --on-success: #ffffff;
  --state-danger-solid: #b91c1c;      /* white ≈ 6.5:1, thay #dc2626 (4.83 sát ngưỡng) cho chữ nhỏ */
  --on-danger: #ffffff;
  --border-strong: rgb(148 163 184 / 0.55); /* input/checkbox, mục tiêu ≥ 3:1 — đo lại */
  --scrim: rgb(2 6 23 / 0.7);

  /* layout & a11y */
  --hit-min: 44px;
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-right: env(safe-area-inset-right, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left: env(safe-area-inset-left, 0px);

  /* elevation / layering */
  --z-sticky: 30; --z-nav: 40; --z-modal: 50; --z-popover: 60; --z-toast: 70;

  /* motion */
  --dur-instant: 100ms; --dur-fast: 140ms; --dur-base: 180ms; --dur-slow: 240ms;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  /* --ease-spring giữ nguyên */

  /* focus */
  --focus-width: 2px; --focus-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  :root { --dur-fast: 0ms; --dur-base: 0ms; --dur-slow: 0ms; }
}
@media (forced-colors: active) {
  .lingo-focusable:focus-visible, .lingo-field:focus-visible { outline: 2px solid CanvasText; }
}
```

> Giá trị `--border-strong` và màu light tương ứng cần kiểm bằng script tương phản trước khi chốt.

### 4.3 Primitive mới (thư mục `src/ui/components/ui/`)

| Primitive | API tối thiểu | Ghi chú A11y | Chi phí ước tính |
| :--- | :--- | :--- | :--- |
| `Button` / `IconButton` | `variant`, `size`, `loading`, `iconOnly` (bắt buộc `aria-label`) | `min-h: var(--hit-min)` trên mobile; `aria-busy` khi loading | ~0,6 KB gz, **tiết kiệm** nhiều hơn khi migrate |
| `Input` / `Textarea` / `Field` | `label`, `hint`, `error`, `counter` | `aria-describedby` tự nối hint/error; 16px trên mobile | ~0,5 KB |
| `Badge` / `Chip` | `tone`, `size` | không dùng màu là kênh duy nhất (kèm icon/text) | ~0,2 KB |
| `Card` / `Surface` | `elevation: flat/raised/overlay`, `interactive` | `interactive` → render `<button>`/`<a>` thật | ~0,2 KB |
| `InlineAlert` + `Toast` | `tone`, `title`, `action` | 1 live region polite toàn app; assertive chỉ cho lỗi chặn | ~1,2 KB |
| `Tabs` | tách từ `LibraryScreen` | roving tabindex, Home/End | ~0,4 KB |
| `Sheet` (bottom sheet) | dựa trên `ModalShell` + `placement="bottom"` | safe-area bottom, drag-handle chỉ trang trí | ~0,4 KB |
| `Skeleton` | `lines`, `shape` | dựa trên `.lingo-shimmer` đã có; `aria-hidden` + text `sr-only` "Đang tải" | ~0,1 KB |
| `EmptyState` | `icon`, `title`, `description`, `action` | heading đúng cấp | ~0,2 KB |
| `Tooltip` (tùy chọn) | chỉ desktop/keyboard, **không** thay `aria-label` | thay 16 lượt `title=` khi cần | ~0,5 KB — có thể hoãn |

Tổng nếu làm hết: **~4–5 KB gz** nhưng được bù bởi việc rút gọn class string lặp (ước tính 3–8 KB gz trong các chunk) → **trung tính hoặc giảm**. Nên lazy-load `Toast`/`Tooltip` nếu không dùng ở màn đầu.

### 4.4 Quy tắc (lint/review checklist)
1. Cấm `text-[Npx]` < 12px và cấm hex/`black/`/`white/` trong `.tsx` (ngoại lệ: logo Google ở `CloudSyncSettingsPanel.tsx:19-31`). Có thể enforce bằng một test grep trong Vitest.
2. Mọi phần tử tương tác dùng `.lingo-focusable` (bỏ `focus-visible:ring-*` riêng lẻ).
3. Mọi overlay qua `ModalShell`/`Sheet` (portal + scroll-lock + stack Esc).
4. Mọi `lang` cho văn bản đích dùng mã BCP-47 có subtag khi cần; phiên âm Latin dùng `-Latn`.
5. Tương phản: script CI parse `tokens.css`, kiểm các cặp khai báo trong 1 file `contrast-pairs.json` (AA 4,5 / 3,0).
6. Animation mới phải được thêm vào danh sách reduce hoặc dùng `--dur-*`.

### 4.5 Lộ trình gợi ý
- **Đợt 1 (S, ~1 ngày):** `UX-DS-01, 02, 05, 08, 10, 16, 18` — chỉ sửa CSS/class, 0 KB.
- **Đợt 2 (M):** `@theme inline` + `Button/IconButton/Input` + `UX-DS-04, 06, 07, 09`.
- **Đợt 3 (M):** `Toast/InlineAlert`, `Tabs`, `Sheet`, cập nhật SPEC-UX-01 v1.3 + test tương phản (`UX-DS-23`).

---

## 5. Rủi ro & ràng buộc bất biến liên quan

| Bất biến (`AGENTS.md`) | Liên quan tới đề xuất | Cách giữ an toàn |
| :--- | :--- | :--- |
| Entry JS < 180 KB gzip (`ADR-001`, `check-bundle.mjs:15`) | Primitive mới, Toast | Không thêm dependency; primitive thuần React; chạy `check-bundle` sau mỗi đợt. Hiện ~142 KB (dist có thể chưa khớp HEAD). |
| Không bundle CJK webfont / kuromoji (`ADR-004`) | `UX-DS-14` font stack | Chỉ thêm **tên** font hệ thống vào stack; tuyệt đối không `@font-face`. |
| Ruby qua React `<ruby>`, cấm `dangerouslySetInnerHTML` (`BR-10/11`, `TC-24`) | `UX-DS-15` (`<rp>`) | `<rp>` là JSX thuần; giữ test `TC-24`. |
| `AudioContext` tạo đồng bộ trong click handler (iOS) | `Button` primitive bọc `onClick` | `Button` **không** được bọc `onClick` bằng async/`startTransition`/debounce; truyền thẳng handler. Thêm test đơn vị khẳng định handler gọi đồng bộ. |
| Không reload PWA khi phiên chưa Idle/Debrief (`BR-31`) | Toast thay banner cập nhật | Nếu chuyển `PwaUpdateBanner` sang Toast phải giữ điều kiện `sessionState`. |
| Phím tắt bị khóa khi focus trong input (`SPEC-UX-01` §5) | `Input`, `SelectField` combobox | Nếu đổi `SelectField` sang `<button>` combobox, kiểm lại logic phím tắt (Space/H/R) không bắt nhầm khi popover mở. |
| Playwright/Vitest dựa vào `<select>` thật (`SelectField.tsx:111-115`) | `UX-DS-03` | Giữ `<select>` thật cho test; chỉ thêm ARIA hoặc tách nhánh render. |
| `inert` + `aria-hidden` cho nền khi có modal (`App.tsx:238`, các screen) | Portal ở `UX-DS-06` | Portal ra `body` phải nằm **ngoài** cây bị `inert`; kiểm lại `useDialogFocus` filter `[inert]`. |
| Thay đổi hành vi/spec phải cập nhật `docs/specs/*` + `CHANGELOG.md` | Mọi mục | DS v2 → `SPEC-UX-01 v1.3`; nếu đổi trạng thái FR thì cập nhật `PROJECT_STATE.md`. |

---

## 6. Cần xác minh bằng mắt / thiết bị thật

1. **iOS Safari & Capacitor iOS (WKWebView):** header có bị chui dưới notch/Dynamic Island không (`viewport-fit=cover` + cấu hình StatusBar của Capacitor — chưa đọc `capacitor.config`); bottom nav & SelectField sheet với home indicator; zoom khi focus input `text-sm` (`UX-DS-08`); modal `90vh` khi thanh URL thu/giãn; cuộn xuyên nền khi mở modal.
2. **Android Chrome + Capacitor Android:** `backdrop-blur` trên máy tầm thấp (FPS khi mở modal/sheet); text-zoom hệ thống lớn (`UX-DS-16`); TalkBack với `SelectField` (đọc option khi ↑/↓?).
3. **VoiceOver (iOS/macOS):** `SelectField` — chạm đúp có mở picker native thay vì popover custom không (`onMouseDown` + `preventDefault`); `SegmentedControl` đọc "nút bật/tắt" thế nào; ruby không có `<rp>` được đọc ra sao.
4. **Windows High Contrast / `forced-colors`:** focus ring có biến mất không (`UX-DS-04`); trạng thái active của SegmentedControl (thumb là `box-shadow` + nền) còn phân biệt được không.
5. **Tauri desktop (Windows/macOS/Linux):** cửa sổ hẹp ~ 640–1024px (breakpoint `sm`/`lg`) — header/nav có wrap xấu không; font CJK fallback trên Linux (thường chỉ có Noto CJK nếu cài).
6. **Light mode thực tế:** `ring-white/10`, `bg-black/70` scrim, `--border-control` 1,46:1 — đánh giá thẩm mỹ & khả năng nhận diện ranh giới input; meta `theme-color` có khớp nền không khi đổi OS theme lúc đang mở app (`UX-DS-10`).
7. **CJK hiển thị:** line-height JA không furigana (chưa set), Pinyin dưới chữ Hán với 1.85, Hangul + Romanization; kiểm cỡ `rt` trong các ngữ cảnh chữ nhỏ (`text-xs`) — `UX-DS-15`.
8. **Đo lại tương phản** các nền có alpha (`/85`, `/45`, `/95` + `backdrop-blur`) và gradient `--bg-ambient` bằng công cụ (DevTools contrast picker) — tính toán ở §2.2 chỉ dùng màu đặc.
9. **Bundle:** chạy lại `npm run build && node scripts/check-bundle.mjs` trên HEAD để xác nhận con số ~142 KB (số liệu ở đây lấy từ `dist/` có sẵn, không build lại trong audit).
