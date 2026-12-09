# Delta WP-1.1 — Design tokens v2 & nền CSS (UX v2)

Nhánh `feat/ux-1-foundations`, chưa commit. Người tích hợp gộp vào tài liệu thật ở cổng 1. Không chạy trình duyệt nên không có ảnh before/after; bảng token trước/sau ở mục 3 thay thế.

## 1. Hành vi đổi

- **Tương phản (WCAG 1.4.11, `UX-DS-05`/`UX-XC-06`):** token mới `--border-control-strong` (+ `-hover`), đạt ≥ 3:1 trên mọi bề mặt. Áp **tự động** cho mọi phần tử có `.lingo-field` (override border trong `tokens.css` không layer nên thắng utility `border-[var(--border-control)]`) và `.ll-input`. `--border-control` giữ nguyên (viền trang trí/đường kẻ). Các control **không** dùng `.lingo-field` (SegmentedControl, SelectField, checkbox…) vẫn còn viền 1,5:1 cho tới khi được chuyển sang `border-control-strong` (xem mục 7).
- **Cặp `--on-*`:** `--on-accent`, `--on-success`, `--on-danger`, `--state-success-solid(-hover)`, `--state-danger-solid(-hover)` nằm ở khối `:root` dùng chung (không lặp theo theme). `StudyPathPanel.tsx` icon bài đã xong dùng `--state-success-solid` + `--on-success` (tồn đọng (e): 1,92:1 → 5,48:1).
- **Khối token:** `:root {}` dùng chung (on-*, layer, dur, safe, hit, focus, ease) → khối dark → 2 khối light. **Không gộp được khối light về 1** nếu không dùng `light-dark()` (media query không OR được với selector); thay vào đó test khóa **2 khối light đồng nhất từng dòng** (chống lệch) và không token nào trùng giữa khối chung và khối theme. Lỗi tiềm ẩn đã sửa kèm: `--ease-spring` trước chỉ khai ở dark nên light không có easing (animation rơi về mặc định).
- **Token mới:** thang `--layer-sticky|nav|modal|popover|toast` (30/40/50/60/70), `--dur-instant|fast|base|slow` (100/140/180/240ms; = 0ms dưới `prefers-reduced-motion`, wildcard 0,01ms `!important` giữ nguyên), `--ease-out`, `--safe-top|right|bottom|left`, `--hit-min: 44px`, `--focus-width/offset`, `--scrim` (dark `rgb(2 6 23/.7)`, light `rgb(15 23 42/.45)`), `--ring-inset-highlight`. Xóa `--accent-amber` (0 lượt dùng; light 3,19:1).
- **`@theme inline` (Tailwind v4):** `bg-canvas|surface|elevated|recessed`, `text-fg|fg-muted|accent`, `bg-accent-solid`, `text-on-accent`, `bg-success-solid`, `text-on-success`, `bg-danger-solid`, `text-on-danger`, `border-control-strong`, `text-2xs` (0,75rem, line-height 1,1rem), `rounded-control` (0,75rem), `rounded-card` (1rem), `z-sticky|nav|modal|popover|toast` (namespace Tailwind là `--z-index-*`, không phải `--z-*`). Chỉ phát CSS khi được dùng. Test biên dịch `tokens.css` thật bằng `@tailwindcss/node` để chắc utility tồn tại.
- **Lớp component** (`@layer components`, hợp đồng với `WP-1.3`, đã khớp tên lớp trong `WP-1.3.md`): `.ll-btn` + `--primary|secondary|ghost|danger|success` + `--sm|md|lg`, `.ll-icon-btn`, `.ll-input`, `.ll-badge` + `--info|success|warning|danger|neutral`, `.ll-card` (+ `--interactive`), `.lingo-hit` (vùng chạm mở rộng tới `--hit-min` bằng `::after`, không đổi kích thước nhìn thấy). Dưới `max-width: 639.98px` hoặc `pointer: coarse`: nút/icon ≥ 44px, `.ll-input` 16px.
- **Focus (`UX-DS-04`):** `outline: 2px solid transparent` + `outline-offset` thay cho `outline: none`; `@media (forced-colors: active)` đặt `outline: 2px solid CanvasText` cho `.lingo-focusable`, `.lingo-field`, `.ll-*`. Vòng box-shadow ở chế độ bàn phím giữ nguyên. Chưa đổi 63 `focus-visible:outline-none` + 13 `focus:outline-none` trong `.tsx` (không thuộc gói).
- **Nền:** `html { font-size: 100% }` (bỏ 16px, `UX-DS-16`); `scroll-padding-top: calc(4rem + safe-top)` / `bottom: calc(4.5rem + safe-bottom)` (`UX-XC-14`); `.thumb-zone-safe` dùng `--safe-bottom`; tiện ích `.min-h-app` / `.h-app` (`100vh` rồi `100dvh`).
- **CJK (`UX-DS-14`):** `[lang='zh'|'ja'|'ko']` → `:lang()` (phủ `zh-TW`, `zh-Hant`, ngôn ngữ custom); thêm **tên** font hệ thống (Noto Sans SC/JP/KR/TC, Source Han Sans, Microsoft JhengHei, PingFang TC) — không `@font-face`; `ja` line-height 1,8; `zh` 1,85 → 1,75; `font-synthesis: none` cho CJK; `ruby` Nhật giữ line-height 2,1. Selector chết `[data-phonetics-mode='ruby_ast']` đã xóa.
- **Ruby (`UX-DS-15`, `UX-DBF-44`):** `RubyText` thêm `<rp>(</rp>`/`<rp>)</rp>` quanh `<rt>` (React thuần); bỏ class inline `text-[0.7em]`; `rt { font-size: max(0.6875em, 0.6875rem) }` (sàn 11px theo rem, đúng spec 0,6875em).
- **`index.html`:** 2 thẻ `theme-color` theo `media` (dark `#090b10`, light `#f6f7fa` = `--bg-canvas`; thẻ dark đứng trước); `viewport` thêm `interactive-widget=resizes-content`; `apple-mobile-web-app-status-bar-style=black`, `apple-mobile-web-app-title`; `apple-touch-icon` 180×180; boot skeleton dùng đúng token (dark `#11141c`, light `#f6f7fa`/`#fff`…), tôn trọng `[data-theme]`, `100dvh`, `env(safe-area-inset-top)`.
- **Script theme trước paint — lệch kế hoạch:** kế hoạch ghi "script inline". CSP `script-src 'self'` và `scripts/check-bundle.mjs` (`assertZeroInlineScripts`) **cấm** script inline, nên dùng file tĩnh `public/theme-boot.js` (`<script src="/theme-boot.js">`, chặn render, ~430 B gzip). Đọc `localStorage['lingo.theme.v1']` (khóa `WP-1.4` đã ghi trong `App.tsx`); `dark|light` → set `data-theme` + cả 2 thẻ `theme-color`; `system`/rỗng/lỗi storage → giữ ưu tiên OS. `check-bundle` coi file này là 1 "entry JS" nên số entry là 2 (428 B).
- **Manifest (`vite.config.ts`, `UX-XC-45`):** `theme_color`/`background_color` `#0B0F17` → `#090b10`; icon `any` 192/512 và `maskable` 192/512 **tách riêng** (trước gộp `any maskable`). PNG mới: `public/icons/apple-touch-icon-180.png`, `icon-maskable-192.png`, `icon-maskable-512.png` do `scripts/dev/make-apple-icon.mjs` (Playwright Chromium vẽ canvas lên nền đặc lấy từ pixel góc của `icon-512.png`; glyph xa nhất ≈ 62% bán kính, trong vùng an toàn 80%). Glyph chưa vẽ lại, chỉ phủ nền full-bleed.
- 0 thay đổi JS hành vi (chỉ `RubyText` thêm 2 phần tử `<rp>`).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` §1 (bảng token): "code là nguồn chân lý" cho giá trị hex (canvas `#090b10`, surface `#11141c`, elevated `#171c28`, text `#f8fafc`, light canvas `#f6f7fa`…); thêm bảng token v2 (mục 3), quy tắc "mọi nền solid có `--on-*`", cặp kiểm trong `scripts/contrast-pairs.json`; ghi `theme_color`/meta = `--bg-canvas`; ghi viền control ≥ 3:1 (`--border-control-strong`).
- `SPEC-UX-01` §4 / `DOC-03`: danh sách lớp `.ll-*`, `.lingo-hit`, `.min-h-app`, thang `--layer-*`, `--dur-*`, `--safe-*`; quy tắc vùng chạm 44px; focus ring (outline trong suốt + `forced-colors`).
- `SPEC-UX-01` về ngôn ngữ đích: `:lang()` thay `[lang]`; phiên âm Latin nên gắn `lang="zh-Latn-pinyin"`/`"ko-Latn"`; `rt` ≥ `0.6875em`/11px rem; bắt buộc `<rp>`.
- `DOC-05`/`SPEC-OPS-01`: manifest tách icon, thêm bước dev `scripts/dev/make-apple-icon.mjs`; `theme-boot.js` là tài sản tĩnh phục vụ `'self'`.
- Kiểm tra `ADR-004`: chỉ thêm tên font hệ thống, không `@font-face` (không cần sửa ADR).

## 3. Bảng giá trị token trước → sau (tỉ lệ WCAG tính bằng công thức, không đoán)

| Token / cặp                        | Trước                                          | Sau                                                                                                 |
| :--------------------------------- | :--------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| viền control, dark (trên surface)  | `--border-control` α .24 = 1,52:1              | `--border-control-strong` α .6 = **3,37:1** (canvas 3,39 · elevated 3,25 · control 3,27)            |
| viền control, light                | α .18 = 1,47:1                                 | `--border-control-strong` α .5 = **3,41:1** (canvas 3,35 · elevated 3,31 · control 3,36)            |
| viền control hover                 | dark α .42 (2,27:1) / light α .32              | `--border-control-strong-hover` dark α .78 = 4,84:1 · light α .7 = 6,61:1                           |
| chữ trắng trên success (StudyPath) | `#fff` / `#34d399` = 1,92:1                    | `#fff` / `#047857` = **5,48:1** (hover `#065f46` 7,68)                                              |
| `--on-accent`                      | (chưa có; class `text-white`)                  | `#fff` / `#2563eb` 5,17 · `#1d4ed8` 6,70 · light hover `#1e40af` 8,72                               |
| `--on-danger`                      | (chưa có)                                      | `#fff` / `--state-danger-solid #b91c1c` 6,47 (hover `#991b1b` 8,31); `#dc2626` (recording btn) 4,83 |
| `--accent-amber` light             | `#d97706` = 3,19:1 (0 lượt dùng)               | **xóa**                                                                                             |
| `--scrim`                          | hardcode `bg-black/70`, `/55`                  | dark `rgb(2 6 23/.7)` · light `rgb(15 23 42/.45)` (`WP-1.2` dùng)                                   |
| cỡ gốc                             | `16px`                                         | `100%`                                                                                              |
| `theme_color` manifest             | `#0B0F17` (≠ meta `#090d16` ≠ token `#090b10`) | `#090b10` = `--bg-canvas`; meta light `#f6f7fa`                                                     |
| `rt`                               | `0.7em` (không sàn)                            | `max(0.6875em, 0.6875rem)`                                                                          |
| boot skeleton                      | `#111827` / `#f5f7fb`                          | khớp token (`#11141c` / `#f6f7fa`)                                                                  |

Mọi cặp văn bản còn lại trong `contrast-pairs.json` (42 cặp × 3 theme-block) đều ≥ 4,5:1 / ≥ 3:1 từ trước; nay được kiểm tự động.

## 4. Dòng CHANGELOG đề xuất

- `feat: token v2 (--border-control-strong, --on-*, --scrim, thang layer/dur/safe, @theme inline) và lớp .ll-* (UX-DS-01/05/09/12/19, UX-XC-06)`
- `fix: focus ring sống sót ở Forced Colors, root font-size 100%, scroll-padding theo safe-area/dvh (UX-DS-04/16/18, UX-XC-14)`
- `fix: icon bài đã xong ở StudyPath đạt 4,5:1 (UX-DS-01)`
- `fix: theme-color/manifest/boot skeleton đồng bộ --bg-canvas, tách icon maskable, icon iOS 180px (UX-DS-10/30, UX-XC-45)`
- `feat: :lang() cho zh/ja/ko, <rp> fallback và sàn cỡ rt (UX-DS-14/15, UX-DBF-44)`
- `perf: tokens.css gộp token dùng chung, bỏ token/selector chết (UX-DS-11/28)`

## 5. TC mới (đề xuất; ID tạm vì các delta đang đánh số chồng nhau, người tích hợp đánh lại)

| ID tạm        | Test                                     | Nội dung                                                                                                                                                                                                                            |
| :------------ | :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-UX1.1-01` | `tests/ui/ContrastTokens.test.tsx`       | mọi cặp `scripts/contrast-pairs.json` ≥ 4,5/3,0 ở dark + 2 light; 2 khối light đồng nhất; `--on-*` ở khối chung; không `--accent-amber`                                                                                             |
| `TC-UX1.1-02` | `tests/ui/ux-v2-tokens-contract.test.ts` | thang token, forced-colors, `:lang()`, lớp `.ll-*`, utility `@theme` biên dịch thật, `index.html` (2 theme-color, không inline script, palette boot = token), `theme-boot.js` chạy trong `vm`, manifest + kích thước PNG, StudyPath |
| `TC-UX1.1-03` | `tests/ui/ux-v2-ruby.test.tsx`           | `<rp>`, không class `text-[0.7em]`, không `dangerouslySetInnerHTML`, `showRuby=false` sạch                                                                                                                                          |

TDD: đã chạy đỏ trước (33 fail đúng lý do: token/khối/file thiếu), rồi xanh (57/57 ba file).

## 6. Bundle / CSS (gzip-9, `npm run build` + `check:bundle`)

- Entry JS: 0 thay đổi từ gói này (`RubyText` thêm vài byte, chỉ nằm trong chunk dùng nó). `theme-boot.js` **428 B** là asset riêng, được `check-bundle` cộng vào tổng entry (155.980 B tổng = 155.552 JS + 428). Số tăng so với `WP-1.0` (148.611 B) đến từ các gói 1.2/1.3/1.4 chạy cùng cây, không đo cô lập được.
- CSS toàn app, đo cuối: `15.453 B` (đầu phiên, cây đã có WP-1.0) → `17.651 B` (+2,2 KB) nhưng **không phải của gói này**: cây gồm lớp Tailwind mới của gói khác. Đo cô lập `tokens.css` (Tailwind compile + lightningcss minify, không utility): **3.785 B → 4.892 B = +1.107 B (+1,08 KB)**, trong hạn mức +1,5 KB. Trần `check-bundle` CSS 20 KB còn dư ~2,3 KB ở cây hiện tại — **người tích hợp cần đo lại sau khi gộp** (nếu vượt 20 KB: bỏ nhóm `.ll-*` nào chưa dùng).

## 7. Việc người/gói khác cần làm (ngoài file sở hữu của `WP-1.1`)

1. **`tests/ui/M2Features.test.tsx` (thuộc `WP-2.6`) sẽ đỏ**: test `RubyText XSS safety` (dòng 203) kỳ vọng `rt` có class `text-[0.7em]` và dòng 205 kỳ vọng `textContent` = `会議かいぎ<img …>` (không có `(`/`)` của `<rp>`). Cần sửa: bỏ dòng 203 (hoặc kiểm `rt` có trong DOM) và đổi dòng 205 thành `会議(かいぎ)<img src=x onerror=alert(1)>`. Không sửa ở gói này vì ngoài danh sách sở hữu; **suite đầy đủ sẽ báo đỏ 1 test này tới khi `WP-2.6`/người tích hợp xử lý**.
2. Migrate `.tsx` sang token mới (thuộc từng gói sở hữu file / `WP-3.5`): `border-[var(--border-control)]` trên SegmentedControl/SelectField/checkbox → `border-control-strong` (`UX-DS-05`); `text-[10px|11px]` (80 lượt) → `text-2xs` (`UX-DS-12`); `bg-black/70`, `ring-white/10` → `--scrim`/`--ring-inset-highlight` (`UX-DS-19`, `WP-1.2`); `min-h-screen`/`vh` → `min-h-app`/`dvh` (`UX-DS-18`); `focus-visible:outline-none` → `.lingo-focusable`; `h-8 w-8`/`min-h-9` → `.ll-icon-btn`/`.lingo-hit` (`UX-DS-09`, `WP-1.3`+).
3. Header `App.tsx` chưa có `padding-top: var(--safe-top)` / inset ngang (`UX-DS-17`/`UX-XC-42`): cần ở `WP-1.4`/`WP-3.4`; bắt buộc nếu sau này chuyển status bar sang `black-translucent`.
4. Gắn `lang="zh-Latn-pinyin"`/`"ko-Latn"` cho chuỗi phiên âm Latin (`UX-DS-14(d)`): các component hiển thị phiên âm, `WP-2.2`.
5. `App.tsx` đã ghi `lingo.theme.v1` và cập nhật cả 2 thẻ `theme-color` bằng `--bg-canvas` (khớp `theme-boot.js`); `CANVAS_FALLBACK` trong `App.tsx` phải bằng `#090b10`/`#f6f7fa` (hiện `index.html`/script/manifest/token đã khớp và có test khóa).
6. Nếu cần quét lệch token ↔ spec lâu dài: thêm `contrast-pairs.json` vào CI (đã có test Vitest; không cần script riêng).

## 8. Cần xác minh trên thiết bị thật

- Windows High Contrast / `forced-colors`: focus ring trên `.lingo-focusable`, `.lingo-field`, `.ll-btn`; trạng thái active của SegmentedControl.
- iOS: PWA standalone có status bar `black` hợp nền tối (light theme sẽ thấy thanh đen); `apple-touch-icon-180` hiển thị đúng; bàn phím ảo với `interactive-widget` (Safari bỏ qua, Chrome Android áp dụng); `100dvh` skeleton khi thanh địa chỉ co giãn.
- Android Chrome: icon `maskable` bị cắt tròn/squircle còn đủ glyph (kiểm bằng maskable.app); `theme-color` đổi khi OS đổi dark↔light; `rt` 11px với cỡ chữ hệ thống lớn.
- Thẩm mỹ light/dark: viền input đậm hơn (3,3:1) có làm form quá nặng; so sánh `QuickSetupBar`, KeyVault, Settings trước/sau (nguy cơ `R6` audit 06).
- CJK: `:lang(ja)` line-height 1,8 khi không furigana, `zh` 1,75 với Pinyin, Hangul; `font-synthesis: none` không làm mất độ đậm cần thiết.
- Chrome/Safari/WebView tối thiểu: `@layer components` + `@media` lồng trong layer, `:lang()` danh sách, `scroll-padding` calc.
