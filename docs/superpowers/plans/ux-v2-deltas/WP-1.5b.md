# Delta WP-1.5b — Linh vật Bóng (4 tư thế) và Bóng ngủ ở hai màn trống (UX-1.5)

Nhánh `feat/ux-1.5-visual-foundation`. Gói gồm 1 task: Task 8 (`c6c4a09`). Theo ràng buộc chung, gói **không sửa trực tiếp** `docs/specs/*`, `PROJECT_STATE.md`, `CHANGELOG.md`: các mục ở §2 để Task 12 gộp.

Bóng ngủ là thay đổi giao diện **duy nhất** người dùng thấy: màn trống của Sổ lỗi sai và Sổ tay cụm câu. Ba tư thế còn lại chưa màn nào dùng (lượt B / `UX-3` sẽ gắn), nên bị tree-shake khỏi bundle.

## 1. Hành vi đổi

### 1.1 Bộ tư thế (`src/ui/components/mascot/`)

- **API**: `export interface BongProps { size?: number; className?: string; animate?: boolean }`. Mỗi tư thế là `(props: BongProps) => JSX.Element`, export tên và `default` (để `React.lazy` dùng được khi cần).
- **`BongBase.tsx`**: phần dùng chung.
  - `bubblePath(top, bottom, tail = 18)` sinh path bong bóng thoại của `mascot.html` (lựa chọn 1). Ba chiều cao trong bản vẽ gốc (12–78, 16–80, 22–82 đuôi 16) tái tạo **đúng từng ký tự** path gốc.
  - `<svg viewBox="0 0 120 110">`, `width = size` (mặc định 96), `height = round(size × 110 / 120)`.
  - Luôn `aria-hidden="true"` và `focusable="false"`. Class `ll-mascot`, thêm `ll-mascot--bounce` **chỉ khi** `animate`, rồi `className` của người gọi.
  - Viền bong bóng `stroke="var(--sticker-border-color)"` dày 3.
  - Không có node chữ (`<text>`, `<title>`, `<desc>`): "z z" của tư thế ngủ vẽ bằng nét. Vì vậy Bóng không bao giờ bị trình đọc màn hình đọc, không lọt vào transcript hay Live (`BR-08` không bị ảnh hưởng).
  - JSX SVG thuần: không `dangerouslySetInnerHTML`, không file ngoài, không `<img>`. CSP không đổi.
- **Bảng tư thế và màu** (nền theo spec §5.4):

| Tư thế          | Nền bong bóng            | Mặt (mắt, miệng)                                                                                  | Chi tiết khác                                                                                                                |
| :-------------- | :----------------------- | :------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------- |
| `BongWave`      | `var(--highlight)`       | `#1E2A44` **cố định**: nền vàng `#ffc94d` giống nhau ở cả hai theme, mặt kem sẽ không thấy        | má `#FF9B7A` 70% (trang trí cố định); vạch "vẫy tay" ngoài bong bóng dùng `--sticker-border-color`                           |
| `BongListen`    | `var(--family-talk-bg)`  | lòng trắng mắt `#FFFFFF` + con ngươi `#1E2A44` cố định, viền mắt / miệng `--sticker-border-color` | 4 vạch sóng âm `--sticker-border-color`                                                                                      |
| `BongCelebrate` | `var(--family-sound-bg)` | mắt cười và miệng `--sticker-border-color`, lưỡi `--accent-solid-bg`                              | confetti `--accent-solid-bg`, chấm `#6D9BFF` cố định, chấm `--highlight` viền `--sticker-border-color`, vẽ **sau** bong bóng |
| `BongSleep`     | `var(--bg-canvas)`       | mắt nhắm và miệng `--sticker-border-color`                                                        | "z z" bằng nét `--sticker-border-color`                                                                                      |

- **Theme**: `--sticker-border-color` là mực ở theme sáng, kem `#e8dfcc` ở theme tối. Bạc hà và hồng là token họ nên tự tối đi ở theme tối (`#173a2b`, `#45172e`), mặt kem vẫn nổi. Màu cố định chỉ dùng khi nền phía dưới **không đổi theo theme** (vàng, lòng trắng mắt).
- **Kem xám của tư thế ngủ**: không có token riêng, và `tokens.css` không được đụng. `--bg-canvas` là màu gần bản vẽ nhất ở theme sáng (`#f6f0e4` so với `#E9E3D4` gốc), ở theme tối là `#121829` (bong bóng tối hơn nền thẻ, viền kem giữ hình). Không dùng `color-mix()` vì chưa có tiền lệ trong repo.
- **Chuyển động**: chỉ CSS có sẵn (`.ll-mascot--bounce`, 3 × 900 ms, tắt dưới `prefers-reduced-motion` và `data-motion='reduce'`). Với `BongCelebrate`, người gọi chỉ truyền `animate` khi `celebrationsEnabled !== false` (spec §5.4); điều này ghi trong JSDoc của component.
- **`index.ts`**: barrel export 4 tư thế và kiểu `BongProps`, kèm quy tắc dùng trong JSDoc (tối đa một Bóng mỗi màn; không trên Stage và kết quả họ `exam`; chỉ import từ chunk lazy).

### 1.2 Bóng ngủ ở màn trống

- `MistakeBankPanel` và `PhrasebookPanel`: ô icon trang trí 48 px (`ShieldAlert` / `Bookmark` trên nền tint, đã `aria-hidden`) được **thay** bằng `<BongSleep size={88} />`, cùng vị trí, phía trên tiêu đề.
  - Giữ nguyên tiêu đề, chuỗi `components.mistakeBankPanel.empty` / `components.phrasebookPanel.empty`, CTA `emptyCta`, khung gradient và mọi `data-testid`.
  - `ShieldAlert` không còn dùng trong `MistakeBankPanel` nên bỏ import. `Bookmark` vẫn dùng ở tiêu đề `PhrasebookPanel`.
  - Lý do thay thay vì xếp chồng: hai hình trang trí chồng nhau làm rối màn trống, và bản vẽ tham chiếu ("Chưa có lỗi nào") chỉ có Bóng. Muốn giữ icon thì chỉ cần khôi phục 3 dòng mỗi file.
- Bóng ngủ **không** nảy (`animate` không truyền).
- Thư viện chỉ render tab đang mở (`activeTab === …`), nên mỗi màn có tối đa **một** Bóng.
- Đã chụp ảnh `mobile-chromium` ở cả hai theme: theme sáng là bong bóng kem viền mực, theme tối là bong bóng xanh đen viền kem.

### 1.3 Quyết định chunk

- `LibraryScreen` được `App.tsx` nạp lazy (`import('./ui/screens/LibraryScreen')`), và hai panel chỉ được `LibraryScreen` import. Vì vậy hai panel **không** thuộc entry, nên import **tĩnh** `./mascot/BongSleep` là đủ, không cần `React.lazy`.
- Panel import thẳng file `BongSleep` (không qua `index.ts`), nên ba tư thế kia không bị kéo theo. Trong `dist/assets/*.js` không có `6D9BFF` hay `FF9B7A`, và path bong bóng chỉ xuất hiện trong chunk `LibraryScreen`.
- Khi lượt B gắn Bóng lên Home v2: `HomeScreen` đang ở entry, nên phải nạp Bóng trong một con lazy (như `HomeSpeakingHub`) hoặc `React.lazy(() => import('…/mascot/BongWave'))` trong `<Suspense fallback={null}>`. Test chunk ở §4 sẽ đỏ nếu quên.

## 2. Mục cần sửa trong tài liệu (Task 12)

- **`SPEC-UX-01`**:
  - thêm mục linh vật Bóng: API `BongProps`, 4 tư thế với bảng màu/token ở §1.1, quy tắc dùng (một Bóng mỗi màn, không trên Stage / kết quả `exam`, luôn `aria-hidden`, không node chữ, `animate` của ăn mừng phụ thuộc `celebrationsEnabled`);
  - màn trống Sổ lỗi sai / Sổ tay cụm câu: Bóng ngủ 88 px thay ô icon.
- **`SPEC-QA-01`**: thêm dòng cho Bóng (trang trí, ≤ 3 KB gzip mỗi file, không có trong đồ thị import tĩnh của entry, màn trống giữ nguyên chữ và CTA).
- **`CHANGELOG.md`**: `feat(ui): Bóng mascot poses and empty-state illustrations`.

## 3. Số đo

### 3.1 Bundle (gzip-9, `npm run check:bundle`)

| Mốc                    | Entry `index-*.js` | Entry tổng (+ `theme-boot.js`) | `LibraryScreen` |  CSS chunk |  woff2 |
| :--------------------- | -----------------: | -----------------------------: | --------------: | ---------: | -----: |
| Trước gói (`a4226b3`)  |            154.505 |                        155.032 |           9.269 |     19.437 | 22.744 |
| Sau Task 8 (`c6c4a09`) |        **154.503** |                    **155.030** |       **9.655** | **19.406** | 22.744 |

- Entry **−2 B** (chuỗi hash), còn 970 B tới trần đợt ≤ 156.000 B.
- `LibraryScreen` **+386 B**: `BongBase` + `BongSleep`.
- CSS **−31 B**: các utility của ô icon cũ (`ring-[var(--state-waiting)]/25`, …) không còn ai dùng.
- `StageScreen` 30.713 → 30.714 B (hash; không đụng file Stage), trần 30.720 B.

### 3.2 Kích thước file nguồn (gzip-9, trần 3.072 B mỗi file)

| File                | Byte thô | gzip-9 |
| :------------------ | -------: | -----: |
| `BongBase.tsx`      |    2.026 |  1.105 |
| `BongWave.tsx`      |      757 |    422 |
| `BongListen.tsx`    |      768 |    406 |
| `BongCelebrate.tsx` |    1.238 |    572 |
| `BongSleep.tsx`     |      581 |    380 |

## 4. Test

- **`tests/ui/ux-v15-mascot.test.tsx`** (mới, 11 test):
  - 4 tư thế: đúng một `<svg>`, `aria-hidden="true"`, `focusable="false"`, class `ll-mascot`, viền `var(--sticker-border-color)`, không có `text`/`title`/`desc`/`image`/`foreignObject`, `textContent` rỗng;
  - mỗi file nguồn ≤ 3.072 B gzip-9 (đúng câu của brief);
  - `animate` chỉ thêm `ll-mascot--bounce` khi truyền, và giữ `className`;
  - `size` đặt `width`/`height` theo tỉ lệ 120 × 110;
  - nền bong bóng là token (`--highlight`, `--family-talk-bg`, `--family-sound-bg`, `--bg-canvas`);
  - **không import từ entry**: đi đồ thị `import`/`export … from` **tĩnh** (bỏ qua `import()`) từ `src/main.tsx`, `src/App.tsx`, `src/ui/screens/HomeScreen.tsx`; khẳng định không chạm file nào trong `components/mascot/` và hai panel không thuộc entry. Đã thử chèn tạm `import { BongWave } from '../components/mascot'` vào `HomeScreen.tsx`: test **đỏ** và liệt kê đủ 6 file `mascot/`;
  - màn trống Sổ lỗi sai và Sổ tay cụm câu: đúng một `svg.ll-mascot` (Bóng ngủ, không nảy), vẫn có tiêu đề, chuỗi `empty` và nút `emptyCta`.
- **RED**:
  - lần 1: file không resolve được module `../../src/ui/components/mascot`;
  - lần 2 (đã có tư thế, chưa gắn vào panel): 9 PASS, 2 FAIL ở hai test màn trống (`expected … to have a length of 1 but got +0`).
- **GREEN**: 11/11.
- **Vitest** (`npm test`): 124 file / **1.306 test** PASS. `typecheck` sạch; `lint` 0 lỗi (188 cảnh báo, đều có từ trước); Prettier sạch.
- **E2E** (`mobile-chromium`, sau `npm run build`): `ux-v2-a11y-smoke` 3/3 PASS. Axe ratchet: Home 1 (`label-content-name-mismatch`, đã có từ trước), Library 0, Settings 0, **không tăng**.
