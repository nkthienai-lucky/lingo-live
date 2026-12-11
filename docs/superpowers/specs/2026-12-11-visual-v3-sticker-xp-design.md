# Thiết kế — Nền thị giác "Sticker ấm", linh vật Bóng & Hành trình nói (XP/Chặng) (`SPEC-UX-VIS-01`)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-UX-VIS-01` |
| **Phiên bản** | `v0.4` (`v0.3` + phán quyết khi triển khai `UX-1.5`: mục tiêu entry `155.000` → `156.000 B`, trần chunk Stage `31 KiB`, trần ngày `20` cho XP xong buổi — xem `SPEC-SCORE-01` §2.9 (soạn là §2.7, đổi số khi gộp `main`); `v0.3`: chốt D9 mặc định sáng) |
| **Trạng thái** | `DRAFT` — chờ chủ sản phẩm duyệt |
| **Ngày** | `2026-12-11` |
| **Tài liệu liên quan** | `SPEC-UX-V2` (`2026-12-09-ui-ux-overhaul-design.md`), `PLAN-UX-V2` (`../plans/2026-12-09-ui-ux-v2-implementation.md`), `SPEC-UX-01`, `SPEC-SCORE-01`, `SPEC-FUNC-01`, `SPEC-API-01`, `SPEC-QA-01`, `SPEC-OPS-01`, `DOC-05`, `ADR-004` |
| **Đầu vào** | Benchmark `RES-UX-SC-01` (`docs/research/studychill/README.md`); mockup đã duyệt (sẽ commit vào `visual-v3-assets/`, xem §9.1) |
| **Lịch sử** | `v0.1` viết sau brainstorm; `v0.2` sửa theo builder check và audit của 3 reviewer (kỹ thuật, game hóa, triển khai), các phát hiện đã đối chiếu lại với code |

---

## 1. Ý định & lý do

Chủ sản phẩm muốn người học **thấy việc học thú vị**, không chỉ thấy app "đẹp". LingoLive hiện tại sạch, đúng chuẩn a11y nhưng trông như dashboard SaaS: font hệ thống, xanh dương trung tính, Trang chủ dồn form cấu hình cùng kho 700 tình huống (trang mobile khoảng 7.000px, khoảng 60 nút hành động).

Benchmark cho thấy cảm giác "vui" đến từ hai nguồn, và đợt này làm cả hai:

1. **Vẻ ngoài có cá tính**: nền ấm, card kiểu sticker, highlight từ khóa, linh vật.
2. **Hành trình có thưởng**: chặng, XP, Checkpoint, khoảnh khắc ăn mừng.

Khoảnh khắc vui riêng của LingoLive là **lúc nói chuyện với AI**, nên phần thưởng gắn với việc *nói thật, đều đặn, có chiều sâu*. Không thưởng cho việc bấm qua bài hay chia nhỏ phiên.

## 2. Mục tiêu · Không mục tiêu · Phản mục tiêu

**Mục tiêu**
- G1. Ngôn ngữ thị giác "Sticker ấm" thống nhất. Đợt nền đổi **màu và font Nunito cho toàn app** qua token, quét sạch màu cứng, và định nghĩa sẵn **toàn bộ class sticker**. **Hình khối sticker** chỉ đến từng màn theo gói khi màn đó được dựng lại (D8).
- G2. Linh vật **Bóng** ở các khoảnh khắc cảm xúc, tối đa một Bóng mỗi màn.
- G3. Nunito cho tiêu đề và số lớn.
- G4. Bộ máy **XP & Chặng** thuần, ổn định (XP đã trao không tự giảm), không cày được, có test bảng.
- G5. Một **thứ bậc tiến độ** rõ ràng: các hệ thống hiện có (chuỗi ngày, mục tiêu, Study Path, lỗi x/3) không chồng chéo với chặng (§5.7).

**Không mục tiêu (đợt `UX-1.5`)**
- Không dựng lại bố cục màn hình. Không đổi hình khối các màn hiện có (kể cả Stage, Debrief).
- Không có UI hành trình. Card chặng thuộc lượt B; Checkpoint, bản đồ chặng, XP ở Debrief thuộc `UX-3`.
- Không âm thanh hiệu ứng. Không đổi máy trạng thái phiên, audio engine, giao thức Live.

**Phản mục tiêu (dù chạy được vẫn coi là thất bại)**
- Chặng không phản ánh trình độ thật, hoặc XP **cày được** (chia nhỏ phiên, lặp drill dễ, đọc nhại).
- XP người học đã có **tự giảm** khi đổi cài đặt, cập nhật app hoặc đồng bộ.
- Thanh XP đầy mà **không có gì để mở** (ngõ cụt kiểu `UX-0` đã gỡ).
- Màn Stage bị trang trí làm phân tâm; Bóng xuất hiện ở kết quả thi hoặc có biểu cảm buồn khi người học thất bại.
- Vi phạm động lực lành mạnh `WP-3.3`: league, trả tiền sửa chuỗi, thông báo dọa mất chuỗi, áp lực theo ngày, ăn mừng không tắt được.
- Mất tương phản WCAG 2.2 AA (gồm tương phản **không phải chữ** 3:1), vượt ngân sách bundle hoặc CSS, làm vỡ `data-testid` hay hành vi mà E2E dựa vào.
- Sao chép nhận diện, linh vật hay minh họa của StudyChill: chỉ học pattern.

## 3. Quyết định đã chốt với chủ sản phẩm (2026-12-11)

| # | Quyết định | Phương án bị loại |
| :--- | :--- | :--- |
| D1 | Làm **cả vẻ ngoài lẫn hành trình có thưởng, chia giai đoạn** | Chỉ vẻ ngoài; chỉ game hóa |
| D2 | Phong cách **A · Sticker ấm**: nền kem, chữ/viền mực navy, bóng lệch cứng, nút chính cam, highlight vàng, màu pastel theo họ chế độ | B Năng lượng tươi; C Dịu & sóng âm |
| D3 | Linh vật **"Bóng"** (bong bóng thoại), SVG tự vẽ | Vẹt nhỏ; không linh vật |
| D4 | Font tiêu đề **Nunito**. Mở ngoại lệ cho quy định "không thêm font" (`SPEC-UX-V2` P7/§7, `SPEC-UX-01` §2) cho riêng Nunito Latin + Việt tự host; **vẫn cấm webfont CJK** | Font hệ thống; Be Vietnam Pro |
| D5 | XP/Chặng **lai**: XP theo công sức mở **Checkpoint**; chỉ qua Checkpoint (chấm audio thật) mới lên chặng. Mỗi ngôn ngữ một hành trình | Chặng thuần XP; chặng thuần CEFR |
| D6 | Thêm đợt nền **`UX-1.5`** trước `UX-2` lượt B | Rải vào gói sẵn có; một nhánh lớn |
| D7 | Đồng ý lớp game hóa đề xuất (bảng XP, tên chặng, luật Checkpoint, vị trí hiển thị, không âm thanh). **Một số con số và luật đã sửa ở `v0.2` sau audit** để chống cày và giữ trung thực (xem §11) | — |
| D8 | Hình khối sticker **đến từng màn theo gói**; đợt nền chỉ đổi màu và font toàn app | Phủ sticker lên khoảng 85 bề mặt viết tay ngay trong `UX-1.5` |
| D9 | **Giao diện mặc định là sáng (kem)** cho mọi người; tối và "Theo hệ thống" vẫn chọn được trong Cài đặt (§5.1) | Theo hệ thống (người để máy ở chế độ tối sẽ không thấy nền kem) |

## 4. Các cách triển khai đã cân nhắc

| Cách | Mô tả | Đánh đổi | Kết quả |
| :--- | :--- | :--- | :--- |
| **1. Đợt nền `UX-1.5` trước lượt B** | Token, font, quét màu, primitive, Bóng, engine XP; lượt B và `UX-3` dùng lại | + Một nền chung, không làm lại. − Lượt B lùi khoảng một đợt | **Chọn** |
| 2. Rải vào gói sẵn có | Mỗi gói lượt B tự đổi giao diện | Nhiều gói cùng sửa `tokens.css` (trái `PLAN-UX-V2` §1.2); app nửa cũ nửa mới; màn không có gói bị bỏ sót | Loại |
| 3. Một nhánh làm lại toàn bộ | Mọi màn + game hóa trong một PR | PR khổng lồ, xung đột lượt B/`UX-3`, rủi ro E2E | Loại |

## 5. Thiết kế

### 5.1 Ngôn ngữ thị giác — token

**Nguyên tắc**: giữ **tên token ngữ nghĩa hiện có** trong `src/ui/styles/tokens.css` và đổi giá trị. Áp cho **cả ba khối theme**: `:root` (tối, mặc định CSS), `@media (prefers-color-scheme: light)` và `[data-theme='light']`. Hai khối sáng phải giống nhau từng byte (theo test hiện có).

**Bảng màu sáng (đã đo tương phản)**

| Vai trò | Giá trị | Tương phản đã tính |
| :--- | :--- | :--- |
| Nền canvas | `#F6F0E4` | — |
| Bề mặt | `#FFFFFF` | — |
| Mực (chữ chính, viền, bóng) | `#1E2A44` | 12.59 trên canvas |
| Chữ phụ | `#475069` | 7.06 trên canvas, 8.02 trên trắng |
| Nút chính nền | `#FF7A45` | — |
| `--on-accent` (chữ trên nút chính) | `#1E2A44` (**giá trị cụ thể** trong `:root` dùng chung, không trỏ `var(--ink)`) | 5.53 trên cam. Chữ trắng trên cam chỉ 2.59, **cấm** |
| Nút chính hover | cam **sáng hơn** với độ sáng tương đối ≥ 0.274 (để mực trên hover ≥ 4.5). Cam tối hơn như `#E8590C` chỉ đạt 3.99, **không dùng** | — |
| `--accent-text` / eyebrow | `#C2410C` | 4.56 trên canvas (sát ngưỡng), 5.18 trên trắng. **Phải kiểm cả trên `--bg-elevated`, `--bg-recessed`, `--tint-brand-bg`**: nền kem đậm hơn (ví dụ `#EFE7D8`) chỉ còn 4.21, nên builder làm đậm chữ hoặc làm sáng các nền đó |
| **Mới** `--accent-strong` (chỉ báo không phải chữ: thanh tiến độ, viền đang chọn, track công tắc, nét SVG) | gợi ý `#C2410C` | ≥ 3:1 trên canvas và surface. Cam `#FF7A45` chỉ 2.28 trên kem và 2.59 trên trắng, **không được làm chỉ báo** |
| `--highlight` (nền `<mark>`, thanh XP) | `#FFC94D` | 1.53 trên trắng: **chỉ trang trí**. Thanh XP phải có viền mực hoặc nhãn chữ |

**Token mới**: `--ink`, `--highlight`, `--accent-strong`, `--border-sticker` (2–2.5px), `--shadow-sticker` (`3px 3px 0`), `--shadow-sticker-lg` (`4px 4px 0`), `--shadow-sticker-pressed` (`1px 1px 0`), `--font-display`, và 4 họ chế độ (mỗi họ có nền pastel + chữ đạt AA):

| Họ | Chế độ | Màu |
| :--- | :--- | :--- |
| `talk` | `roleplay`, `debate`, `diary` | bạc hà |
| `sound` | `coach`, `pronunciation`, `shadowing` | hồng |
| `exam` | `exam_sim`, `placement`, Checkpoint | oải hương / xanh nhạt |
| `reflex` | `drill_432`, `reflex`, `retell`, `interpret` | cam đào |

Màu họ **chỉ để nhận diện**, trạng thái luôn có chữ hoặc icon kèm theo. Màu trạng thái Stage (`--state-recording`, `--state-ai-speaking`, `--state-waiting`, `--state-success`) **giữ nguyên ý nghĩa**. Chữ trắng trên `--state-recording-btn` `#dc2626` (4.83) vẫn hợp lệ. `--shadow-cta` và `--bg-ambient` hiện là xanh cứng nên phải chuyển sang tông cam hoặc mực.

**Đồng bộ "vỏ khởi động"** (phải đổi cùng commit với `tokens.css`, test `ux-v2-tokens-contract` đang ép):
- `index.html`: meta `theme-color` và bảng `--ll-*` của skeleton khởi động.
- `public/theme-boot.js`.
- `src/App.tsx`: `CANVAS_FALLBACK`.
- `vite.config.ts`: `theme_color` / `background_color` của manifest.

**Quét màu cứng (`WP-1.5a2`)**
- Thực tế có **74 `text-white` trong 40 file** (con số 56 trước đó chỉ là đếm trên cùng dòng).
- Quy tắc nghiệm thu: **không còn `text-white` / `bg-white` đặt trên nền token accent**, kể cả class ghép trên nhiều dòng. Ví dụ đã biết:
  - `SegmentedControl.tsx:210`: chữ trên thumb accent.
  - `SwitchRow.tsx:38,43`: thumb trắng trên track accent.
- Khoảng 13 chỗ dùng `--accent-solid-bg` làm **chỉ báo** (thanh tiến độ, viền chọn, SVG) chuyển sang `--accent-strong`. Ví dụ: `HomeSpeakingHub`, `DiaryTimerBar`, `ReflexStageBar`, `WeaknessRadarSvg`, `StudyPathPanel`, `QuickPlacementModal`, `ExamVisualStimulus`, `SwitchRow`.
- Thay guard bằng grep theo dòng bằng **test allowlist**: `text-white` chỉ được phép trên các nền đã liệt kê, ví dụ `--state-recording-btn`.

**Giao diện mặc định & chế độ tối** (D9: mặc định sáng)
- **Hiện trạng**: `theme` mặc định `'system'`; khối `:root` là tối; `theme-boot.js` chỉ đặt `data-theme` khi đã lưu `'dark'`/`'light'`, còn lại theo hệ điều hành.
- **Cấu trúc CSS mới**:
  - `:root` mang bảng **sáng** (mặc định, kể cả khi JS chưa chạy).
  - `[data-theme='dark']` mang bảng tối.
  - `[data-theme='system']` lồng trong `@media (prefers-color-scheme: dark)` cũng mang bảng tối.
  - Viết lại các test cấu trúc theme (`ContrastTokens*`, `ux-v2-tokens-contract`) cho đúng cấu trúc này. Vẫn giữ quy tắc: hai khối cùng một theme phải giống nhau từng byte.
- **Khởi động**:
  - `theme-boot.js`: không lưu gì thì giữ sáng. Lưu `'system'` thì đặt `data-theme='system'` (lúc đó `@media` quyết định). `'dark'` / `'light'` như cũ.
  - Meta `theme-color`, bảng `--ll-*` trong `index.html` và manifest đổi sang kem.
  - `AppSettings.theme` mặc định `'light'` trong `appStore`.
- **Người dùng cũ** (quyết định của người viết doc): giá trị `'system'` đang lưu gần như luôn là mặc định cũ, vì lựa chọn theme mới có từ `UX-1`/`UX-2.A`. Vì vậy **một lần duy nhất** chuyển `'system'` → `'light'` (cờ đã migrate trong `localStorage`), kèm toast một lần: "Giao diện mới mặc định sáng — đổi trong Cài đặt › Giao diện". `'dark'` đã chọn rõ thì giữ nguyên.
- **Biến thể sticker tối** (cho người chọn tối):
  - Nền mực đậm, card mực sáng hơn một bậc, chữ kem.
  - **Viền kem nhạt và bóng lệch màu mực nhạt** (bóng đen không thấy trên navy).
  - Nút chính vẫn cam với chữ mực.
- Ảnh chụp nghiệm thu bắt buộc cả hai theme; sáng là theme chính.

**Hình khối**: bo góc card 14–20px, chip dạng viên thuốc, trạng thái pressed (dịch `2px,2px`, bóng thu về `--shadow-sticker-pressed`). Khi có `data-motion="reduce"` hoặc `prefers-reduced-motion` thì bỏ dịch chuyển, chỉ đổi bóng.

**Ngân sách CSS**: chunk CSS hiện **18.275 B gzip** / trần **20.480 B**, tức còn khoảng **2,2 KB**. Mọi phần thêm (token × 3 khối, 4 họ, `@font-face`, class sticker, keyframes) phải vừa trong khoảng này; đo bằng `npm run check:bundle` sau mỗi gói. Nếu thiếu chỗ, **không nâng trần trong `UX-1.5`**: cắt bớt (ví dụ gộp 4 họ thành biến CSS dùng chung) và ghi delta.

### 5.2 Typography — Nunito

- **Một độ đậm** (800; builder có thể chọn 900, nhưng chỉ dùng một). Lấy từ gói `@fontsource/nunito` (giấy phép OFL, có sẵn file `woff2` theo unicode-range) hoặc một bản subset tương đương. Chỉ lấy dải **latin + vietnamese**, không lấy `latin-ext`.
- **Import font từ CSS dưới `src/`**, để Vite băm tên file vào `/assets/` (đã có cache immutable trong `_headers`). Thêm `woff2` vào `globPatterns` của Workbox để dùng được offline.
- **Tổng `woff2` ≤ 45 KB**, kiểm bằng `scripts/check-bundle.mjs` (hiện chưa có kiểm tra font nào).
- `font-display: swap` kèm `size-adjust` / `ascent-override` cho font dự phòng để hạn chế CLS; **không preload**. Nếu Lighthouse trên preview cho thấy LCP tụt > 100 ms thì chuyển sang `font-display: optional`.
- Áp cho `h1–h3`, tiêu đề card, số lớn (XP, chặng, điểm) và nhãn nút chính. **Không áp** cho `:lang(zh|ja|ko)`; các quy tắc CJK hiện có được ưu tiên.
- CSP không đổi (`default-src 'self'` đã phủ font tự host). Capacitor và Tauri phục vụ từ `dist`, không phải sửa gì.
- **Test phải sửa**: `tests/ui/ux-v2-tokens-contract.test.ts` hiện cấm mọi `@font-face` (dòng 108–111) và chỉ cho phép tên font hệ thống. Viết lại thành: cho phép **đúng một họ** `@font-face` là Nunito với unicode-range Latin/Việt; vẫn cấm CJK và `light-dark()`.
- **Hồ sơ quyết định**: viết `ADR-006` (ngoại lệ font tiêu đề Latin/Việt) và sửa `SPEC-UX-01` §2 ("không `@font-face`").

### 5.3 Primitive & hợp đồng class

**Không đổi hình khối của biến thể hiện có.** `Button` (dùng trên Stage qua `PhaseBar` và trên Debrief), `SegmentedControl` (12 file, gồm `MicPttControl` trên Stage) và `Tabs` (trong `StageContextRail`) đều đang dùng ở màn chưa đến lượt sticker. Ở `UX-1.5` các biến thể này **chỉ đổi màu** qua token.

**Hình khối sticker là tùy chọn bật thêm (opt-in).** `WP-1.5a1` định nghĩa trước **toàn bộ hợp đồng class**, để lượt B và `UX-3` chỉ gắn class, không sửa `tokens.css` (bị khóa theo `PLAN-UX-V2` §1.3):

| Class / prop | Dùng cho |
| :--- | :--- |
| `.ll-card--sticker`, `.ll-card--ink` (+ `Card look="sticker" \| "ink"`) | Card viền mực + bóng lệch; card nền mực (card chặng) |
| `.ll-btn--sticker` (thêm **cùng** `.ll-btn--primary`/`--secondary`, không thay thế; E2E đang chọn theo `button.ll-btn--primary`) + trạng thái pressed | Nút sticker |
| `.ll-badge--family-{talk,sound,exam,reflex}` | Chip chế độ |
| `.ll-highlight` (primitive `Highlight`, render `<mark>` từ `children`, không `dangerouslySetInnerHTML`) | Từ khóa trong tiêu đề |
| Keyframes linh vật + mục giảm chuyển động | Bóng |

**Primitive mới** (không import từ entry cho tới khi `WP-2.8`/`WP-2.9` cần):
- `XpBar`: `role="progressbar"`, có `aria-valuenow/max` và nhãn chữ "120 / 300 XP". Phần đầy dùng `--accent-strong` hoặc vàng có viền mực.
- `StageTrack`: đã qua / hiện tại / chưa tới; điểm hiện tại có viền và nhãn; có văn bản cho trình đọc màn hình.

`EmptyState` thêm slot minh họa nhận `ReactNode`; **không import tĩnh** file linh vật.

### 5.4 Linh vật Bóng

- Bong bóng thoại có mắt, miệng, má hồng, viền mực 3px; màu nền đổi theo cảm xúc.
- Tư thế ở `UX-1.5`: **chào** (vàng), **đang nghe** (bạc hà), **ăn mừng** (hồng), **ngủ** (kem xám). Ở `UX-3` thêm **suy nghĩ / động viên**, dùng khi chấm Checkpoint và khi chưa đậu. **Không có tư thế buồn.**
- Mỗi tư thế là component React trả JSX SVG, nằm trong chunk lazy, ≤ 3 KB gzip. `HomeScreen` đang được import thẳng vào entry, nên Bóng trên Home v2 phải nằm trong con lazy (như `HomeSpeakingHub`).
- **Quy tắc dùng**:
  - Tối đa một Bóng mỗi màn.
  - **Không** có Bóng trên Stage và kết quả họ `exam`.
  - Luôn `aria-hidden`, thông điệp có chữ đi kèm.
  - Bóng **không bao giờ được đọc thành tiếng hay gửi vào Live**, nên quy tắc audio thuần ngôn ngữ đích của A0 (`BR-08`) không bị ảnh hưởng.
- Chuyển động chỉ bằng CSS. Tắt khi `data-motion="reduce"` (đã nối sẵn trong `App.tsx` / `tokens.css`) hoặc `prefers-reduced-motion`. Animation ăn mừng còn tắt khi `celebrationsEnabled === false`. Hình tĩnh vẫn hiện.
- **Màn trống**: thêm Bóng ngủ vào markup màn trống của `MistakeBankPanel` và `PhrasebookPanel`, giữ nguyên chuỗi và khóa locale.

### 5.5 Bộ máy XP & Chặng (core thuần)

Module mới `src/core/scoring/xpProgress.ts` (tên do builder chọn), hàm thuần, không I/O.

**Mốc thời gian dùng trong engine**: `SessionRecord` **không có `startedAt`**.
- Thứ tự phiên và mốc vào chặng dùng `createdAt`.
- Ngày (giờ địa phương) dùng `endedAt ?? createdAt`, giống `SpeakingStreakCalculator`.
- Bỏ qua phiên có `deletedAt`.

**Nguồn XP** (theo từng ngôn ngữ)

| Nguồn | XP | Luật chống cày |
| :--- | :--- | :--- |
| Nói thật | +1 / 10 giây `activeSpeakingSec` × hệ số chế độ | Trần **120 XP/ngày/ngôn ngữ** (không trần theo phiên, nên phiên dài không bị thiệt) |
| Xong buổi | +2 / phút nói, tối đa +20 / phiên | Chỉ khi `activeSpeakingSec ≥ 60` (hằng số mới `MIN_SESSION_COMPLETION_SEC`, khác với ngưỡng ngày của streak). Họ `exam`: chỉ khi hoàn tất mọi phần. Test bắt buộc: **một phiên dài không bao giờ được ít XP hơn cùng thời gian chia nhỏ** |
| Sửa lỗi cũ | +25 / lỗi, **chỉ một lần** | Chỉ khi lỗi chuyển sang **đã sửa (3/3)**. Nguồn xác nhận: `decisionCalibration.resolvedMistakeIdsConfirmed` nếu có, nếu không thì `evaluation.resolvedMistakeIds`; giao với `injectedMistakeIds`; **loại phần `avoidedMistakeIds` của chế độ Phát âm** (đọc nhại câu mẫu, `evaluationRunner.ts:329-338`). Engine dựng lại số lần xác nhận theo thứ tự thời gian; phiên làm đủ 3 nhận +25 |
| Bài Checkpoint (`UX-3`) | XP nói như phiên thường | Lần thi không bao giờ là mất trắng |

**Hệ số chế độ** (đề xuất): `shadowing`, `pronunciation` = 0.5 (nhắc lại theo mẫu); `interpret` = 0.5 (một phần là tiếng Việt; builder xác minh có tách được không); các chế độ khác = 1.

**Đã bỏ "+10 đạt mục tiêu ngày"** vì nó tạo áp lực theo ngày, trái với mục tiêu tuần khoan dung đã chốt ở `WP-3.3`. Vòng mục tiêu và chuỗi ngày vẫn là tín hiệu thói quen, chỉ không cho XP.

**XP ổn định (không tự giảm)**
- Khi lưu phiên sau chấm, ghi `xpAwarded?: { speaking, completion, mistakes, rulesVersion }` lên `SessionRecord` (trường tùy chọn, không phải store mới).
- Engine dùng giá trị đã ghi; chỉ tính tại chỗ cho phiên cũ chưa có (theo `rulesVersion` hiện tại).
- Đổi hằng số ở bản sau **không** tính lại phiên đã ghi.
- Riêng XP "sửa lỗi" có thể đến muộn (phiên thứ 3 xác nhận). Engine cộng vào phiên đó khi lưu.
- Xóa phiên là thao tác chủ động của người dùng: XP của phiên đó mất theo, và UI xác nhận xóa phải nói rõ.

**Chặng**

| Chặng | CEFR | Tên | XP để mở Checkpoint |
| :--- | :--- | :--- | :--- |
| 1 | A0 | Khởi động | 150 |
| 2 | A1 | Làm quen | 300 |
| 3 | A2 | Bắt nhịp | 600 |
| 4 | B1 | Tự tin | 1.100 |
| 5 | B2 | Trôi chảy | 1.900 |
| 6 | C1 | Linh hoạt | 3.000 |
| 7 | C2 | Về đích | — (chặng cuối; trạng thái "Về đích" giữ XP trọn đời, gợi ý Shadowing/Debate nâng cao) |

- Ngưỡng tăng dần vì lên một bậc CEFR thật tốn nhiều giờ nói hơn hẳn. Một người nói khoảng 4 phút thật mỗi ngày đạt khoảng 32 XP/ngày.
- Mỗi chặng chia thành **bước 100 XP**. Qua một bước có ghi nhận nhỏ (đánh dấu trên `StageTrack`, chip "Bước 3/11"), không bật màn ăn mừng. Như vậy chặng dài vẫn có phần thưởng thường xuyên.
- Ngưỡng là hằng số trong `rulesVersion`.
- Luôn hiện **mã CEFR và nhãn thang bản địa** (HSK/JLPT/TOPIK) cạnh tên chặng.

**Mốc hành trình theo ngôn ngữ**: kết quả kiểm tra trình độ hiện **không được lưu**, chỉ ghi đè `preferredBand` (là *mục tiêu*, dùng chung, bị ghi đè khi đổi ngôn ngữ). Thêm trường tùy chọn trong `AppSettings`:

`speakingJourneyByLanguage?: Partial<Record<LanguageCode, { cefr: CefrLevel; anchoredAt: number; source: 'placement' | 'checkpoint' | 'self' }>>`

- **`placement`**: ghi ngay sau `selectSetupAxis` trong `runPlacementWithGuard` (`sessionStore.ts`), **trong cùng một `updateSettings`**. Chỉ ghi khi bài không bị bỏ qua, không có `warningCode`, không `fallbackUsed`, có `usedRestCall` và **thật sự gửi clip audio**. `'B1+'` (có thể đến từ evaluator hoặc Decision) quy về `B1`. Nếu điều kiện không đạt thì không ghi mốc xác minh.
- **`self`**:
  - Lấy từ chính các phiên của ngôn ngữ đó, quy `targetBand` về CEFR qua hàm mới **`mapBandToCefrFloor()`** (bảng tường minh, gồm band thi như IELTS, TOEIC, HSK, JLPT, BJT, TOPIK; khoảng thì lấy mức thấp). Nếu không có thì lấy CEFR của tình huống, cuối cùng là `A0`. Ngôn ngữ tự thêm (`customLanguageProfiles`) dùng `A0`.
  - **Lưu ngay** lần đầu tính, để chặng không nhảy khi người dùng đổi band.
  - Mốc `self` đi theo band người dùng sửa cho tới khi có mốc xác minh.
- **Không bao giờ hạ cấp tự động.** Mốc mới cùng mức thì giữ nguyên `anchoredAt` (XP trong chặng không mất). Mốc mới thấp hơn mốc đã xác minh: engine giữ mốc cũ; UI hỏi xác nhận thuộc `UX-3`.
- **Gộp dữ liệu** (đồng bộ và khôi phục):
  - Gộp theo từng ngôn ngữ, ưu tiên `checkpoint` > `placement` > `self`; không hạ mức đã xác minh; cùng nguồn thì `anchoredAt` mới hơn thắng.
  - **Dữ liệu đến thiếu trường thì không xóa mốc cục bộ** (client cũ có Zod sẽ bỏ trường lạ).
  - Thêm vào cả hai hàm gộp trong `settingsSync.ts`; kiểm tra bằng `safeRecord(...)`; sao chép trong `sanitizeSettingsForBackup` theo mẫu `setSafeOwnProperty` / `FORBIDDEN_RECORD_KEYS`.
  - Không cần migration (settings lưu JSON ở IndexedDB, SQLite và D1).

**Chặng hiện tại** = `speakingJourneyByLanguage[lang].cefr`. **XP trong chặng** = XP từ các phiên có `createdAt ≥ anchoredAt`. XP vượt ngưỡng không mất; hiển thị "Đầy · +N XP dư", không bao giờ vẽ thanh 468%.

**Đầu ra gợi ý**: `{ language, stageIndex, cefr, nativeLabel, stageNameKey, verified, xpInStage, xpToCheckpoint, stepIndex, stepsTotal, overflowXp, checkpointUnlocked, lifetimeXp, lastSessionBreakdown }`.

### 5.6 Checkpoint (định hướng cho `UX-3`, gói riêng `WP-3.10`)

- **Mở** khi thanh đầy, **hoặc theo đường tắt**: có ≥ 2 phiên chấm audio đạt band của chặng kế tiếp trong 14 ngày thì gợi ý thi sớm. Nhờ vậy bài thi bớt căng thẳng.
- **Bộ đề theo cấp đích**, không dùng 4 nấc cố định của placement (4 nấc đó không phân biệt được C1/C2, và quá nặng cho A0→A1). Có thể dừng sớm khi đã rõ đạt.
- **Chỉ tính là xác minh** khi thật sự gửi clip audio và được chấm (`clips.length > 0`, không `fallbackUsed`). Nếu rơi về chấm bằng chữ (`LL-EVAL-503`/429) thì **không kết luận**, báo "thử lại sau", không tính rớt.
- **Đậu**: ghi mốc `checkpoint`, hiện màn "Lên chặng!" với Bóng ăn mừng (confetti CSS, tôn trọng giảm chuyển động và `celebrationsEnabled`). Kết quả vượt chặng kế tiếp thì đề nghị nhảy cóc, có xác nhận. **Không bao giờ hạ chặng qua Checkpoint.**
- **Chưa đậu**:
  - Bóng tư thế động viên; nhận xét "gần đạt" theo từng tiêu chí.
  - Mở **nhiệm vụ tập trung**: 3 buổi nhắm vào 2–3 lỗi nổi bật, trong ít nhất 2 ngày khác nhau. Hoàn thành thì được thi lại (chặn thi lại liên tục làm tốn hạn mức key của người dùng).
  - Thanh XP vẫn đầy và hiện "Đầy · +N dư".
- Cần lưu lịch sử lần thi (`DOC-05`). Thiết kế chi tiết làm ở `WP-3.10`.

### 5.7 Thứ bậc tiến độ (tránh chồng chéo)

App đã có: chuỗi ngày + đóng băng, vòng mục tiêu ngày, mục tiêu tuần (`WP-3.3`), Study Path 15 bài (pack đã trải A0→C2), `completedSituationIds`, lỗi x/3, biểu đồ band, `preferredBand`. Quy định:

1. **Card chặng là xương sống dài hạn** của Home.
2. **Study Path** lọc bài theo CEFR của chặng hiện tại và cấp tình huống cho hero "Nói ngay". Không trình bày thành một bản đồ A0→C2 thứ hai.
3. **Chuỗi ngày + mục tiêu** gộp thành **một chip thói quen** phụ.
4. **XP trọn đời** chỉ hiện ở Ôn tập.
5. Chip band của người dùng đổi tên thành **"Mục tiêu"** để không lẫn với chặng.
6. Card chặng ghi rõ ngay trên mặt card: **"XP = công sức · Chặng = trình độ đã xác minh"**, kèm cờ "chưa xác minh" nếu là mốc `self`.

**Trạng thái phải thiết kế**
- Chưa có API key hoặc bỏ qua first-run: card chặng hiện "Bắt đầu"; màn nói thử không key cho 0 XP và có chữ nói rõ.
- 0 phiên: thẻ "Buổi nói đầu tiên", ẩn chuỗi ngày (khớp `WP-2.8`).
- Mốc `self`: mời "Kiểm tra trình độ 3 phút" **một lần**, đóng được, không nhắc mãi.
- C2 / Về đích.
- Đổi ngôn ngữ trên Home (card đổi theo hành trình của ngôn ngữ đó).
- Khôi phục backup cũ không có trường mốc.
- Người dùng cũ tràn thanh ngay ngày đầu.

### 5.8 Hiển thị theo đợt

| Đợt | Nội dung |
| :--- | :--- |
| **`UX-1.5`** | Token sáng + tối, Nunito, đồng bộ vỏ khởi động, quét màu cứng, hợp đồng class sticker, primitive mới (chưa gắn vào màn), bộ Bóng, Bóng ở 2 màn trống, engine XP + mốc hành trình + `xpAwarded`. **Không đổi bố cục, chưa có UI hành trình.** |
| `UX-2` lượt B | `WP-2.7` IA 4 tab theo phong cách mới. `WP-2.8` Home v2: hero một nút "Nói ngay" (Bóng chào, `Highlight`, chip), card chế độ theo họ màu, Study Path theo chặng. **Gói mới `WP-2.9` Card chặng** (`StageTrack` + `XpBar` + bước), tách khỏi `WP-2.8` vốn đã sát cỡ L. Trạng thái "mở Checkpoint" **ẩn sau hằng số build `JOURNEY_CHECKPOINT_ENABLED = false`** cho tới khi `WP-3.10` merge, để lượt B không tạo ngõ cụt. |
| `UX-3` | `WP-3.3a` tiến độ & lịch sử (phạm vi cũ). **`WP-3.3b`** XP ở Debrief theo từng dòng, ăn mừng khi lên chặng hoặc sửa lỗi **3/3**, bản đồ 7 chặng ở Ôn tập, sticker cho Debrief/Ôn tập. **`WP-3.10` Checkpoint** (§5.6, bật cờ). `WP-3.1` Bóng đang nghe ở màn nói thử. `WP-3.5` đổi cỡ thành **Sonnet M+ có điểm tách**: sticker cho Cài đặt, Thư viện, modal và các bề mặt còn lại. |

Việc tách gói kéo `PLAN-UX-V2` từ 18 lên khoảng 24 gói; cập nhật §1.1 và đồ thị phụ thuộc §4.1.

## 6. Gói việc `UX-1.5`

### 6.0 Điều kiện tiên quyết (`WP-1.5-0`, chỉ tài liệu)
- Đóng sổ `Gate UX-2.A`: PR #3 đã merge nhưng `qa-and-test-spec` và `PROJECT_STATE` vẫn ghi "chờ".
  - Ghi `Gate UX-2.A-Auto` PASS kèm bằng chứng.
  - Dọn tồn đọng đã xong ở `PLAN-UX-V2` §0.5 (#14 motion/haptics/drill time, #15, #17).
  - Tách #18 (thiết bị thật): phần audio/mic làm ngay; phần thị giác và safe-area dời sau `Gate UX-1.5`.
- Chụp **baseline "trước"** (axe + ảnh 5 màn × 2 theme × 2 viewport) trên `main`.
- Commit mockup đã duyệt vào `docs/superpowers/specs/visual-v3-assets/`.

### 6.1 Bảng gói

| Gói | Thứ tự | Model / cỡ | Sở hữu file | Ngân sách |
| :--- | :--- | :--- | :--- | :--- |
| `WP-1.5a1` Token v3 + font + hợp đồng class + mặc định sáng | Tuần tự, đầu tiên | Sonnet / M+ (**điểm tách**: migrate `'system'` → `'light'` + toast chuyển sang `WP-1.5c`) | `src/ui/styles/tokens.css`, CSS font dưới `src/`, `index.html`, `public/theme-boot.js`, `src/App.tsx` (chỉ `CANVAS_FALLBACK` và chỗ phản chiếu theme), `src/state/appStore.ts` (chỉ mặc định `theme` + migrate một lần), `vite.config.ts` (manifest + `globPatterns`), `package.json` (`@fontsource/nunito`), `scripts/contrast-pairs.json`, `scripts/check-bundle.mjs` (kiểm font), `src/locales/index.ts` + tạo sẵn `vi/uxVisual.json` (lazy) và `vi/uxJourney.json`, test `ContrastTokens*`, `ux-v2-tokens-contract.test.ts` | JS 0; CSS ≤ +1,5 KB gz; `woff2` ≤ 45 KB |
| `WP-1.5a2` Quét màu cứng | Sau a1, song song a3 | Haiku / M (codemod) | 40 file có `text-white`/accent **ngoài** `src/ui/components/ui/` (gồm `SwitchRow`, `MistakeBankPanel`, `PhrasebookPanel`); test allowlist mới | JS 0; CSS 0 |
| `WP-1.5a3` Primitive v3 | Sau a1, song song a2 | Sonnet / M | `src/ui/components/ui/*` (gồm `SegmentedControl`, `ErrorSurface`, `EmptyState` slot, `Highlight`, `XpBar`, `StageTrack` mới); test primitive mới | entry ≤ +0,3 KiB; primitive mới không vào entry |
| `WP-1.5b` Bộ Bóng | Sau a2 + a3 | Sonnet / S | `src/ui/components/mascot/*` (mới), markup màn trống trong `MistakeBankPanel` / `PhrasebookPanel` (sau khi a2 trả file) | entry 0; mỗi tư thế ≤ 3 KB gz |
| `WP-1.5c` Engine XP + mốc hành trình | Sau a1 (cùng sở hữu `appStore.ts`), song song a2/a3/b | Sonnet / M+ (**điểm tách**: `xpAwarded` + `evaluationRunner` chuyển sang `WP-3.3b` nếu vượt cỡ) | `src/core/scoring/xpProgress.ts` (mới), `mapBandToCefrFloor` trong `LanguageRegistry.ts`, `types.ts`, `schemas.ts`, `settingsSync.ts`, `BackupCrypto.ts`, `appStore.ts` (chỉ mặc định + ghi mốc `self`), `sessionStore.ts` (chỉ hook placement; **không** đụng tồn đọng #11), `evaluationRunner.ts` (chỉ ghi `xpAwarded`); test core mới | entry ≤ +0,3 KiB; `xpProgress` không vào entry |
| **Cả đợt** | | | | **entry ≤ 156.000 B** gzip (`v0.4`; trước là `155.000 B` — baseline thật trước đợt là `154.818 B`, không phải ~154,3k); CSS ≤ 20.480 B |

Quy trình theo `PLAN-UX-V2`: TDD; mỗi gói viết delta `ux-v2-deltas/WP-1.5x.md` (gồm số đo bundle trước/sau); **không sửa trực tiếp tài liệu dùng chung**, người tích hợp gộp ở cổng; mỗi gói UI có kiểm tra axe; **mỗi gói là một PR revert được**. Thêm cột `UX-1.5` vào bảng sở hữu §1.3 của `PLAN-UX-V2`.

## 7. Ràng buộc & bất biến

- `AGENTS.md` §2 giữ nguyên: entry `< 180KB`, không webfont CJK, không `kuromoji`, không `dangerouslySetInnerHTML`, không đổi máy trạng thái hay audio, không log transcript/key.
- CSP không đổi.
- WCAG 2.2 AA: chữ ≥ 4.5:1, **chỉ báo không phải chữ ≥ 3:1** (cặp mới trong `contrast-pairs.json` cho cả hai theme), focus ring rõ trên kem.
- Động lực lành mạnh `WP-3.3` (§2).
- i18n qua `src/locales/vi/*`; fragment của hành trình là lazy.
- **Test**:
  - Giữ nguyên assertion **hành vi** của E2E và UI.
  - Test hợp đồng class chỉ được **thêm**.
  - `ux-v2-tokens-contract` được viết lại theo §5.2.
  - Test dễ vỡ, phải chạy và báo trong delta:
    - axe ratchet: `ux-v2-a11y-smoke.spec.ts` (Home 1, Library 0, Settings 0), `ux-v2-settings.spec.ts`;
    - hình học màn đầu: `ux-v2-debrief.spec.ts` 360×640, `ux-v2-stage-mic.spec.ts`, `ux-v2-stage-desktop-dock.spec.ts`, `m2-full-flows.spec.ts:802`;
    - test class: `ux-v2-primitives`, `ux-v2-debrief-hierarchy`, `ux-v2-segmented`, `ux-v2-tabs`, `StageScreen.test.tsx`.
  - Chạy trên **`chromium`, `mobile-chromium`, `mobile-webkit`**.

## 8. Truy vết & tài liệu (theo `AGENTS.md` DoD và playbook)

**ID cấp mới** (đã kiểm tra không trùng: `TC-75..90` đã giữ cho lượt B/`UX-3`)

| Loại | ID |
| :--- | :--- |
| Quyết định | `OD-09` Phong cách Sticker ấm + hình khối theo gói (D2, D8) · `OD-10` Ngoại lệ font Nunito (D4) · `OD-11` Mô hình XP/Chặng lai (D5, D7) · `OD-12` Chèn `UX-1.5` (D6) · `OD-13` Giao diện mặc định sáng (D9) — tất cả `RESOLVED 2026-12-11` |
| Milestone / FR | Mở `M5` (UI v2). `FR-22` Design System & A11y (`IN_DEV`, phủ `UX-1.5` a/b). `FR-26` Hành trình nói: XP, Chặng, Checkpoint (`IN_DEV` engine; Checkpoint `PLANNED`). `FR-23..25` giữ cho đề xuất cũ của `PLAN-UX-V2` |
| Luật | `BR-36` Nguồn XP, hệ số, trần, chống cày · `BR-37` Chỉ Checkpoint chấm audio mới đổi chặng; chấm chữ là không kết luận; không hạ chặng · `BR-38` Ghi, ưu tiên và gộp mốc hành trình |
| Test | `TC-91` Tương phản token v3 (2 theme, 4 họ, card mực, chỉ báo) · `TC-92` Font (subset, swap, không CJK, ≤ 45 KB, CLS) · `TC-93` Guard `text-white` · `TC-94` Primitive v3 (pressed, giảm chuyển động, `Highlight` không innerHTML, `XpBar` progressbar, `StageTrack` SR) · `TC-95` Bóng (`aria-hidden`, lazy, ≤ 3 KB) · `TC-96` Bảng test engine XP (chống cày, ổn định, chặng, bước, tràn) · `TC-97` Mốc hành trình: ghi, backup/sync round-trip, gộp, client cũ |
| ADR | `ADR-006` Ngoại lệ font tiêu đề Latin/Việt |

**Tài liệu phải cập nhật** (qua delta, người tích hợp gộp ở cổng):
- `SPEC-UX-V2` P7/§7 và `SPEC-UX-01` §2 (font), token v3, hợp đồng class, quy tắc Bóng, Stage tối giản.
- `SPEC-SCORE-01` §2.9 mới (soạn là §2.7): công thức XP, hệ số, ngưỡng chặng, bước.
- `SPEC-FUNC-01`: `BR-36..38`.
- `SPEC-API-01` §2.3: trường `speakingJourneyByLanguage`, `xpAwarded`, luật gộp.
- `DOC-05`: hai trường tùy chọn trên.
- `SPEC-QA-01`: `TC-91..97`, `Gate UX-1.5`.
- `SPEC-OPS-01`: kiểm tra font trong `check-bundle`, mục tiêu Lighthouse trên preview.
- `DOC-00`: thuật ngữ (Chặng, Bước, XP, Checkpoint, Mốc hành trình, Bóng) và ma trận truy vết.
- `PLAN-UX-V2`: đợt `UX-1.5`, cột sở hữu, `WP-2.9`, `WP-3.3a/b`, `WP-3.10`, đổi cỡ `WP-3.5`, §1.1, §4.1.
- `PROJECT_STATE`: dòng `SPEC-UX-VIS-01`, `OD-09..13`, `M5`, `FR-22`, `FR-26`.
- `CHANGELOG.md`.
- Commit `docs/research/studychill/README.md`.

## 9. Kiểm thử & cổng

### 9.1 Tài sản tham chiếu
Mockup `visual-style.html`, `mascot.html`, `font.html` được commit vào `docs/superpowers/specs/visual-v3-assets/`; hex, bóng và bo góc trong §5.1 là nguồn chuẩn.

### 9.2 `Gate UX-1.5`
- [ ] Toàn bộ lệnh của `PLAN-UX-V2` §4.2 xanh, E2E trên `chromium`, `mobile-chromium`, `mobile-webkit`.
- [ ] `TC-91..97` PASS.
- [ ] Entry ≤ 156.000 B (`v0.4`, trước `155.000 B`); CSS ≤ 20.480 B; `woff2` ≤ 45 KB; không `@capacitor` / `@tauri-apps` trong entry web.
- [ ] Axe serious + critical ≤ ratchet hiện tại (Home 1, Library 0, Settings 0), **cả hai theme**.
- [ ] Lighthouse trên **preview** (trước merge): Performance ≥ 0.90 ở `/`, ≥ 0.80 route lazy, Accessibility ≥ 0.90; CLS tăng ≤ 0.02; LCP tăng ≤ 100 ms.
- [ ] Ảnh trước/sau: Home, Thư viện, Cài đặt, Debrief, Stage × sáng/tối × 390/1440.
- [ ] `check-locales` 0 thiếu; delta đã gộp; `CHANGELOG`, `PROJECT_STATE` cập nhật.

### 9.3 Rollback
- Không thêm cờ runtime cho theme (không còn chỗ CSS cho hai bảng màu).
- Mỗi gói một PR revert được, cộng Cloudflare instant rollback (`SPEC-OPS-01` §4.3).
- Client cũ sau rollback `1.5c` chỉ mất mốc `self` (tính lại được); mốc xác minh được bảo vệ bởi luật gộp "thiếu trường thì không xóa".
- Cờ duy nhất là `JOURNEY_CHECKPOINT_ENABLED` (§5.8).

## 10. Để builder quyết định
- Giá trị màu chính xác trong ràng buộc §5.1 (đạt các ngưỡng đã ghi), bảng màu tối cụ thể, độ đậm Nunito 800 hay 900.
- Nét chi tiết của Bóng (bám `mascot.html`).
- Tên file/hàm engine; bảng `mapBandToCefrFloor` cụ thể; có tách được phần tiếng Việt trong `interpret` hay không.
- Hoa văn nền nhạt: nếu dùng thì chỉ bằng CSS và phải vừa ngân sách CSS.

## 11. Thay đổi so với `v0.1` sau audit (để chủ sản phẩm rà)

| Hạng mục | `v0.1` | `v0.2` | Lý do |
| :--- | :--- | :--- | :--- |
| Trần XP nói | 60 / phiên | 120 / ngày / ngôn ngữ | Trần theo phiên phạt phiên dài; 10 phiên 1 phút được 270 XP so với 90 XP của 1 phiên 10 phút |
| Xong buổi | +20 phẳng | +2 / phút, tối đa +20 | Chống chia nhỏ phiên |
| Sửa lỗi | +15 mỗi lần xác nhận | +25 chỉ khi lỗi đạt 3/3, một lần | Chế độ Phát âm tự đẩy ID lỗi khi đọc nhại; drill lặp được khoảng 104 XP mỗi lần |
| Mục tiêu ngày | +10 / ngày | Bỏ | Trái mục tiêu tuần khoan dung (`WP-3.3`) |
| Ngưỡng chặng | 150 → 800 | 150 → 3.000 + bước 100 XP | Ngưỡng cũ mở Checkpoint quá sớm nên rớt thành chuyện thường từ B1 |
| Rớt Checkpoint | Giữ thanh, thi lại sau ≥ 1 buổi | Nhiệm vụ tập trung 3 buổi trong ≥ 2 ngày | Tránh vòng thi lại liên tục, tốn hạn mức key |
| XP | Luôn tính lại từ lịch sử | Ghi `xpAwarded` khi lưu phiên | Tránh XP tự giảm khi đổi hằng số hoặc đồng bộ |
| Hình khối primitive | Đổi biến thể hiện có | Sticker là opt-in | `Button`, `SegmentedControl`, `Tabs` đang dùng trên Stage |
| Card chặng | Trong `WP-2.8` | Gói riêng `WP-2.9`, Checkpoint ẩn sau cờ | `WP-2.8` sát cỡ L; tránh thanh đầy mà không có gì mở |
| `WP-1.5a` | Một gói | Ba gói a1/a2/a3 | Quá cỡ một agent; sở hữu file chồng chéo |
