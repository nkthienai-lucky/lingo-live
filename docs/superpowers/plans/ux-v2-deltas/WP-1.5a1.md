# Delta WP-1.5a1 — Nền thị giác "Sticker ấm": theme sáng mặc định, bảng màu v3, font Nunito, hợp đồng class sticker (UX-1.5)

Nhánh `feat/ux-1.5-visual-foundation`. Gói gồm 4 task (commit `bd9fe00`, `c07a4c8` + `a202eec`, `385832f`, `e3fccaa`). Theo ràng buộc chung, gói **không sửa trực tiếp** `docs/specs/*`, `PROJECT_STATE.md`, `CHANGELOG.md`: các mục ở §2 để Task 12 gộp.

**Không phát hành giữa `WP-1.5a1` và `WP-1.5a2`**: còn 51 dòng `text-white` nằm cùng dòng với nền accent (67 dòng `text-white` trong 39 file `.tsx`) chưa được quét. Với cam `#FF7A45`, chữ trắng chỉ đạt 2.58:1. Phải ship hai gói cùng một đợt.

## 1. Hành vi đổi

### 1.1 Cấu trúc theme đảo sang sáng mặc định + migrate một lần (Task 1, `bd9fe00`)

- **`tokens.css`**:
  - `:root, [data-theme='light']` mang bảng **sáng**, nên trang sáng cả khi JS chưa chạy.
  - `[data-theme='dark']` mang bảng tối.
  - `@media (prefers-color-scheme: dark) { :root[data-theme='system'] }` là bản sao tối, giống từng khai báo; test drift so sánh sau khi chuẩn hóa khoảng trắng.
  - Bỏ khối `prefers-color-scheme: light`.
- **Khởi động**:
  - `index.html` chỉ còn **một** meta `theme-color`, không có `media`.
  - Skeleton `--ll-*` theo cùng cấu trúc, mỗi rule có `color-scheme` (Task 2 thêm).
  - `public/theme-boot.js`:
    - nhận `'system'` và đặt `data-theme='system'`;
    - meta tối khi `'dark'`, hoặc khi `'system'` gặp hệ điều hành tối;
    - không lưu gì hoặc lưu rác thì giữ sáng.
  - `App.tsx`: guard trước bootstrap là `theme === 'light'`, và luôn đặt `data-theme`.
- **Store**:
  - `AppSettings.theme` mặc định `'light'` (`appStore`, và `DEFAULT_APP_SETTINGS` trong `settingsSync.ts`, file nằm ngoài danh sách nhưng bắt buộc sửa: nếu không, cài mới sẽ nhận `'system'` rồi bị "migrate" và hiện toast).
  - `migrateLegacySystemTheme()`:
    - cờ `localStorage['lingo.themeDefaultLight.v1']`, đặt trước khi xử lý;
    - nếu đang lưu `'system'` thì đổi sang `'light'` và hiện **một** toast `uxShell.themeDefaultLight` ("Giao diện mới mặc định sáng — đổi trong Cài đặt › Giao diện");
    - `'dark'` giữ nguyên;
    - chọn lại `'system'` sau migrate thì được tôn trọng;
    - `localStorage` bị chặn thì bỏ qua, không ném lỗi.
  - Xóa dữ liệu (`eraseLocalData`) **giữ** cờ này, giống `lingo.theme.v1`.
- **Spec chụp ảnh opt-in** `ux-v15-visual-snapshots.spec.ts` có thêm `pickTheme()` (bấm nút theme ở header cho đến khi `<html data-theme>` khớp), vì mặc định sáng làm ảnh "tối" ra sáng.
- **Trường hợp biên đã chấp nhận**:
  - Boot hoãn (deferred) có thể **nháy sáng** với người dùng tối trước khi `theme-boot.js` chạy. Đây là hệ quả của "`:root` sáng" theo spec.
  - Cờ migrate vẫn bị **tiêu thụ khi DB rơi vào fallback `LL-DB-601`** (`VersionError`). Lần bootstrap đó không migrate được, và lần sau cũng không thử lại.
  - Thiết bị **chạy bản cũ đồng bộ `theme: 'system'` ngược về** thì giá trị đó được giữ, vì cờ đã đặt.
  - Bản cài cũ chưa từng lưu bản ghi settings sẽ boot `'light'` **không có toast**, vì DB trả mặc định nên không phân biệt được với cài mới.

### 1.2 Bảng màu sticker-warm v3 (Task 2, `c07a4c8` + sửa `a202eec`)

- **Token mới**:
  - dùng chung trong `:root`: `--border-sticker: 2px`, `--shadow-sticker: 3px 3px 0 var(--sticker-shadow-color)`, `--shadow-sticker-lg` (`4px 4px 0`), `--shadow-sticker-pressed` (`1px 1px 0`);
  - theo theme: `--ink`, `--on-ink`, `--highlight`, `--accent-strong`, `--sticker-border-color`, `--sticker-shadow-color`, `--family-{talk,sound,exam,reflex}-{bg,fg}`.
- **Bóng sticker đặt ở khối dùng chung**, không lặp theo theme. `var()` resolve tại `<html>`, nơi đặt `data-theme`. Hệ quả: đặt `data-theme` trên phần tử con sẽ **không** đổi màu bóng.
- **Sáng** (giá trị hex viết thường trong file):
  - canvas `#f6f0e4`, surface `#ffffff`, elevated `#fbf7ef`, recessed `#f8f3ea`, control `#fffdf9` / `#faf5ec`;
  - chữ `#1e2a44`, chữ phụ `#475069`, `--ink` `#1e2a44`, `--on-ink` `#ffffff`, `--highlight` `#ffc94d`;
  - accent nền `#ff7a45`, hover `#ff8a5c` (độ sáng 0.402 ≥ 0.274; nền 0.356);
  - `--accent-text` và `--accent-strong` `#c2410c`, `--tint-brand-bg` `#fff1e6`;
  - viền và bóng sticker `#1e2a44`, viền thường là mực `rgb(30 42 68 / …)`, `--border-control-strong` alpha 0.55 (0.5 chỉ đạt 2.93);
  - họ: talk `#c9f2d6`/`#14532d`, sound `#ffd6e5`/`#9d174d`, exam `#e0e4ff`/`#3730a3`, reflex `#ffe2b8`/`#7a3b00`.
- **Tối**:
  - canvas `#121829`, surface `#1e2a44`, elevated `#263453`, recessed `#0e1322`;
  - chữ `#f6f0e4`, chữ phụ `#c4c0b6`;
  - `--ink` `#263453` (= elevated, một bậc trên canvas, xem sửa `a202eec`), `--on-ink` `#f6f0e4`;
  - accent `#ff7a45`, hover `#ff9466` (độ sáng 0.434);
  - `--accent-text` `#ffa47a`, `--accent-strong` `#ff7a45`;
  - viền sticker kem `#e8dfcc`, bóng sticker mực nhạt `#46577d` (2.46:1 trên canvas, chỉ trang trí);
  - họ: talk `#173a2b`/`#a7f0c4`, sound `#45172e`/`#ffc2d9`, exam `#262b5c`/`#c7cdff`, reflex `#47260f`/`#ffcf99`.
- **`--on-accent` = `#1e2a44`**, giá trị cụ thể trong `:root` dùng chung: 5.53 trên cam, 6.15 / 6.59 trên hover.
- **Tương phản chính** (sáng / tối), đủ 52 cặp nằm trong `scripts/contrast-pairs.json` (trước là 42):

  | Cặp                                         |           Sáng            |            Tối            |
  | :------------------------------------------ | :-----------------------: | :-----------------------: |
  | chữ chính / canvas                          |           12.59           |           15.57           |
  | chữ phụ / canvas                            |           7.06            |           9.73            |
  | `--accent-text` / canvas                    |           4.56            |           9.12            |
  | `--accent-text` / elevated                  |           4.85            |           6.38            |
  | `--accent-text` / recessed                  |           4.69            |           9.55            |
  | `--accent-text` / tint-brand                |           4.68            |           7.63            |
  | `--on-accent` / accent                      |           5.53            |           5.53            |
  | `--accent-strong` / canvas (chỉ báo)        |           4.56            |           6.83            |
  | `--accent-strong` / surface (chỉ báo)       |           5.18            |           5.53            |
  | `--sticker-border-color` / canvas (chỉ báo) |           12.59           |           13.34           |
  | `--on-ink` / `--ink`                        |           14.29           |           10.89           |
  | `--ink` / `--highlight`                     |           9.33            |           8.07            |
  | họ talk / sound / exam / reflex             | 7.44 / 6.01 / 7.90 / 6.86 | 9.49 / 9.87 / 8.60 / 9.43 |
  | `--border-control-strong` / canvas          |           3.34            |           4.22            |

- **Ghi chú màu**:
  - Ở theme sáng, elevated và recessed **sáng hơn** canvas, vì `#c2410c` chỉ đạt 4.56 trên canvas. Một nền kem đậm hơn (`#efe7d8`) chỉ còn 4.21.
  - `<mark>` và chữ XP trên `--highlight` phải dùng `--ink`, không dùng chữ kem.
- **Đồng bộ vỏ khởi động**:
  - meta `theme-color` `#f6f0e4`;
  - `theme-boot.js` dùng `#121829` / `#f6f0e4`;
  - `CANVAS_FALLBACK` trong `App.tsx`;
  - `background_color` / `theme_color` của manifest chuyển từ tối sang **kem**. PWA đã cài sẽ nhận giá trị mới khi manifest làm mới.
- **Quét sớm `text-white` → `text-[var(--on-accent)]`** (phán quyết controller, để cổng axe xanh ở mọi commit; `WP-1.5a2` vẫn sở hữu đợt quét đầy đủ và test allowlist). Các vị trí đã sửa:
  - `QuickSetupBar.tsx:453` (`empty-key-vault-cta`);
  - `ui/SegmentedControl.tsx:207,210` (biến thể accent);
  - `m4/CatalogBrowser.tsx:377` (chip cấp độ);
  - `MistakeBankPanel.tsx:291` (CTA màn trống);
  - `GeminiApiKeyPanel.tsx:270` (nút gửi key);
  - `library/SettingsBackupPanel.tsx:274` (`#settings-export-backup-btn`).

### 1.3 Font tiêu đề Nunito (Task 3, `385832f`; sửa fallback ở Task 4)

- `src/ui/styles/fonts.css` (import trước `tokens.css` trong `main.tsx`):
  - hai face `'Nunito'`, **chỉ weight 800**, normal, `font-display: swap`, woff2 tự host lấy từ `@fontsource/nunito` 5.3.1 (OFL-1.1);
  - không preload, không đổi `package.json`.
- **Unicode-range**, chép nguyên từ fontsource, không có `latin-ext`:
  - latin `U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD`;
  - vietnamese `U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB`.
- **Kích thước**: latin 16.520 B, vietnamese 6.224 B, **tổng 22.744 B** (trần 45 KiB = 46.080 B). Vite băm tên file vào `/assets/`; Workbox precache vì `globPatterns` có thêm `woff2`.
- **Kiểm ngân sách**: `scripts/check-bundle.mjs` có `FONT_BUDGET_BYTES = 45 * 1024`, `findFontBudgetProblems()` và `assertFontBudget()`.
- **Font dự phòng `'Nunito Fallback'`** (phán quyết controller, sửa ở Task 4):
  - `font-weight: 800`, `src: local('Arial Bold'), local('Arial-BoldMT')` (bold thật, không giả bold);
  - `size-adjust: 100.11%`, `ascent-override: 100.99%`, `descent-override: 35.26%`, `line-gap-override: 0%` (Nunito 800: upm 1000, asc 1011, desc 353, bề rộng trung bình 0.4846 em);
  - `unicode-range` là **hợp hai dải Nunito**, nên các ký tự ngoài dải (Cyrillic, latin-ext, …) rơi thẳng xuống `system-ui` thay vì Arial;
  - **Android và Linux không có Arial**: face này bị bỏ qua và trình duyệt dùng `system-ui`.
- **Giấy phép**: `src/assets/fonts/OFL.txt` có trong repo nhưng **không được xuất ra `dist`**. Giấy phép vẫn đi kèm trong bảng `name` của từng file woff2.
- `--font-display: 'Nunito', 'Nunito Fallback', system-ui, sans-serif` (`:root` dùng chung) áp cho `h1, h2, h3, .ll-display` trong `@layer base` và cho `.ll-btn--primary` trong `@layer components`.
- **CJK**: các quy tắc `:lang(zh|zh-Hant|ja|ko)` **không nằm trong layer**, nên luôn thắng, và CJK giữ font hệ thống. Có test `leafRules()` canh giữ điều này.
- **Đổi thị giác**:
  - Vì chỉ có một weight, mọi `h1–h3` (kể cả `font-semibold`) hiển thị nét 800.
  - Utility `font-*` của Tailwind vẫn thắng font hiển thị.

### 1.4 Hợp đồng class sticker + chuyển động linh vật (Task 4, `e3fccaa`)

Các class này là tùy chọn bật thêm, **không đổi** `.ll-btn--primary/--secondary`, `.ll-card` hay `.ll-badge` hiện có. Lượt B và `UX-3` chỉ việc gắn class, không phải sửa `tokens.css`.

| Class                                        | Định nghĩa (`@layer components` trừ linh vật)                                                                                                                                                          |
| :------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.ll-card--sticker`                          | `border: var(--border-sticker) solid var(--sticker-border-color)`; `box-shadow: var(--shadow-sticker)`. Khi đi cùng `.ll-card--interactive`, hover giữ viền mực và tăng bóng lên `--shadow-sticker-lg` |
| `.ll-card--ink`                              | nền `--ink`, chữ `--on-ink`, **và viền sticker** (phán quyết: ở theme tối `--ink` = `--bg-elevated`, viền kem giúp card vẫn thấy được trên container elevated)                                         |
| `.ll-btn--sticker`                           | gắn **cùng** `--primary`/`--secondary`: viền + `--shadow-sticker`; hover giữ viền mực; `:active:not(:disabled)` dùng `translate(2px, 2px)` + `--shadow-sticker-pressed`                                |
| `.ll-badge--family-{talk,sound,exam,reflex}` | nền `--family-*-bg`, chữ `--family-*-fg`                                                                                                                                                               |
| `.ll-highlight`                              | nền `--highlight`, chữ `--ink`, bo `4px`, `padding-inline: 0.2em`                                                                                                                                      |
| `.ll-mascot`, `.ll-mascot--bounce`           | `inline-block`, `transform-origin` ở đáy; keyframes `lingo-mascot-bounce` (lên 6px), `900ms`, **3 lần** (dưới 5 s, WCAG 2.2.2)                                                                         |

- **Giảm chuyển động**: thêm vào cả `@media (prefers-reduced-motion: reduce)` và `:root[data-motion='reduce']`:
  - `.ll-btn--sticker:active:not(:disabled) { transform: none }`, nên vẫn đổi bóng nhưng không dịch;
  - `.ll-mascot--bounce { animation: none }`, nên vẫn hiện hình tĩnh.
- Tắt animation ăn mừng khi `celebrationsEnabled === false` là việc của component gọi (bỏ class `--bounce`).

## 2. Mục cần sửa trong tài liệu (Task 12)

- **`SPEC-UX-01` §2**:
  - bỏ "không `@font-face`" và thay bằng ngoại lệ Nunito 800 Latin/Việt;
  - cấu trúc theme mới (`:root` sáng, `system` nằm trong `@media` tối);
  - bảng màu v3 và token mới;
  - hợp đồng class sticker ở §1.4.
- **`ADR-006`** (mới): ngoại lệ font tiêu đề Latin/Việt cho `ADR-004`. Nội dung cần có: một weight, unicode-range, ngân sách 45 KiB, fallback Arial Bold kèm metric, không preload, CJK giữ font hệ thống, OFL trong bảng `name` của woff2.
- **`SPEC-QA-01` §1**:
  - ghi thay đổi `testMatch` của project `mobile-*` trong `playwright.config.ts` (`/ux-v(2|15)-.*\.spec\.ts/`, từ `WP-1.5-0`);
  - dòng `Gate UX-1` **vẫn ghi "chưa PASS"** dù PR #2 đã merge, cần cập nhật.
- **`index.html`**: `apple-mobile-web-app-status-bar-style="black"` đang nằm trên nền kem mặc định, cần xem lại (`default` hoặc `black-translucent`). Không sửa trong gói này.
- **Spec/plan `UX-1.5`**: ghi phán quyết **ngân sách entry JS của đợt ≤ 156.000 B**, thay cho 155.000 B. Lý do: baseline đo thật trước đợt là 154.818 B, còn spec giả định ~154,3k. Trần gói +300 B cho a3/c giữ nguyên; cổng cứng 184.320 B không đổi.
- **`CHANGELOG.md`**:
  - `feat(ui): light-first theme structure with one-time system→light migration`;
  - `feat(ui): sticker-warm palette v3 tokens for light and dark`;
  - `fix(ui): lift dark --ink one step above the canvas`;
  - `feat(ui): self-hosted Nunito display font (Latin + Vietnamese)`;
  - `feat(ui): sticker class contract and mascot motion tokens`.

## 3. Số đo bundle (gzip-9, `npm run check:bundle`)

| Mốc                    | Entry `index-*.js` | Entry tổng (+ `theme-boot.js`) |  CSS chunk |  woff2 |
| :--------------------- | -----------------: | -----------------------------: | ---------: | -----: |
| Trước gói (`b9246d1`)  |            154.335 |             154.818 (boot 483) |     18.338 |      0 |
| Sau Task 1 (`bd9fe00`) |            154.466 |             154.993 (boot 527) |     18.333 |      0 |
| Sau Task 2 (`a202eec`) |            154.456 |                        154.983 |     18.572 |      0 |
| Sau Task 3 (`385832f`) |            154.456 |                        154.983 |     18.981 | 22.744 |
| Sau Task 4 (`e3fccaa`) |            154.452 |                    **154.979** | **19.271** | 22.744 |

- Cả gói làm entry tổng tăng **+161 B** (≤ 156.000 B theo phán quyết đợt; còn 1.021 B) và CSS tăng **+933 B** (trần 20.480 B; còn 1.209 B).
- Phần tăng của entry gần như đều do Task 1: migrate một lần (cần `t` và `useToastStore`) và nhánh `'system'` của `theme-boot.js`. Vì vậy con số "JS 0" của bảng gói là không giữ được.
- Các chunk lazy chỉ dao động vì chuỗi hash. `StageScreen` đang ở 30.708 B, chỉ còn 12 B dưới trần 30.720 B, nên cần theo dõi ở các gói sau.

## 4. Test

- **TDD Task 4** (`tests/ui/ux-v2-tokens-contract.test.ts`):
  - describe mới `UX-1.5 sticker class contract`, gồm: đủ class; class nằm trong `@layer components`; giảm chuyển động ở **cả hai** khối; không có bóng hay viền sticker trên `--primary`/`--secondary`; viền, bóng và trạng thái pressed; ink, họ và highlight dùng đúng token; keyframes linh vật;
  - test fallback đổi sang Arial Bold kèm metric chính xác, thêm test unicode-range của fallback bằng hợp hai dải Nunito (so sánh theo tập codepoint);
  - RED: 8 failed / 71 passed. GREEN: 79/79.
- **Vitest** (`npm test`): 120 file / **1.261 test** PASS. Các test class nhạy cảm theo spec §7 (`ux-v2-primitives`, `ux-v2-debrief-hierarchy`, `ux-v2-segmented`, `ux-v2-tabs`, `StageScreen.test.tsx`) nằm trong số đó và đều PASS.
- **E2E dễ vỡ** (spec §7) chạy trên `chromium`, `mobile-chromium`, `mobile-webkit` sau `npm run build`: xem kết quả ở §4.1.
- **Axe ratchet** (`mobile-chromium`): Home 1 (`label-content-name-mismatch`, đã có từ trước), Library 0, Settings 0. Ratchet không tăng ở Task 1, 2 (sau quét sớm), 3 và 4.

### 4.1 Kết quả E2E Task 4

Lệnh: `npx playwright test tests/e2e/ux-v2-debrief.spec.ts tests/e2e/ux-v2-stage-mic.spec.ts tests/e2e/ux-v2-stage-desktop-dock.spec.ts tests/e2e/m2-full-flows.spec.ts tests/e2e/ux-v2-a11y-smoke.spec.ts tests/e2e/ux-v2-settings.spec.ts`, chạy sau `npm run build`.

| Project           | Kết quả              | Ghi chú                                                                                                                                                                                                                                                                     |
| :---------------- | :------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chromium`        | 6 passed, 18 skipped | Chỉ chạy `m2-full-flows` (gồm TC-35 `:752`, trong đó có đoạn kiểm hình học ở `:802`) và dock desktop; các spec mobile tự skip có chủ ý                                                                                                                                      |
| `mobile-chromium` | 18 passed, 1 skipped | Dock desktop skip trên mobile. Axe: Home 1, Library 0, Settings 0                                                                                                                                                                                                           |
| `mobile-webkit`   | 18 passed, 1 skipped | Chạy trong `mcr.microsoft.com/playwright:v1.65.2-noble` vì máy dev (WSL) thiếu thư viện hệ thống của WebKit ("Host system is missing dependencies"; không có sudo); `playwright.config.ts` cũng ghi `mobile-webkit` "configured for CI". Axe: Home 1, Library 0, Settings 0 |

Không có test nào đỏ vì nét 800 của tiêu đề hay vì các class mới: hình học màn đầu của Debrief 360×640, mic Stage 44px và dock desktop đều đạt.

## 5. Ghi chú

- Trong `ContrastTokens` có test drift giữa hai khối tối, so sánh thân khối sau khi chuẩn hóa khoảng trắng. Không so được từng byte vì Prettier thụt lề bản lồng trong `@media`.
- Regex `@layer base` trong test contract của Task 3 khá giòn (bắt `\n}`), cần để ý khi sắp xếp lại file.
- Task 1 sửa thêm các file ngoài danh sách: `settingsSync.ts` (gói `WP-1.5c` cũng sửa file này), `eraseLocalData.ts` (chỉ sửa comment), spec chụp ảnh, và `DebriefAndLibrary.test.tsx` (một assertion cũ đọc DOM trước khi bootstrap xong).
- `<meta name="color-scheme" content="dark light">` giữ nguyên. Skeleton boot đã đặt `color-scheme` theo từng rule.
