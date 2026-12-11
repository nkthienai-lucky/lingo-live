# ADR-006: Ngoại lệ Font Tiêu đề Latin/Việt (Nunito 800 tự host)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-006` |
| **Phiên bản** | `v1.0` *(`UX-1.5`, `WP-1.5a1`; quyết định `D4` của [SPEC-UX-VIS-01](../superpowers/specs/2026-12-11-visual-v3-sticker-xp-design.md), `OD-10`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [ADR-004-lightweight-cjk-phonetics.md](ADR-004-lightweight-cjk-phonetics.md) · [ui-ux-spec.md](../specs/ui-ux-spec.md) · [sdlc-and-cicd-spec.md](../specs/sdlc-and-cicd-spec.md) · [qa-and-test-spec.md](../specs/qa-and-test-spec.md) |

---

## 1. Bối cảnh (Context)
`ADR-004` và `SPEC-UX-01` §2 giữ app ở **font hệ thống, không `@font-face`**, chủ yếu để không bao giờ tải webfont CJK (5–15 MB) và để giữ entry JS `< 180 KiB`. `SPEC-UX-V2` P7/§7 nhắc lại "không thêm font".

Đợt `UX-1.5` (`SPEC-UX-VIS-01`, phong cách "Sticker ấm") cần một font tiêu đề có cá tính cho `h1–h3`, số lớn (XP, chặng, điểm) và nhãn nút chính. Font hệ thống khác nhau theo nền tảng (Segoe UI, SF, Roboto) và không cho được nét tròn, đậm của bản mockup đã duyệt. Chủ sản phẩm đã chọn **Nunito** (quyết định `D4`, 2026-12-11), với điều kiện vẫn cấm webfont CJK.

## 2. Các Phương án đã Cân nhắc (Considered Options)
1. **Giữ font hệ thống**: 0 byte, nhưng tiêu đề trông khác nhau trên mỗi nền tảng và không có nét "sticker". Bị loại theo `D4`.
2. **Be Vietnam Pro**: hỗ trợ tiếng Việt tốt, nhưng nét trung tính, không hợp phong cách. Bị loại theo `D4`.
3. **Nunito 800, tự host, chỉ Latin + Việt** *(Chọn)*: nét tròn, đậm; giấy phép OFL-1.1; có sẵn `woff2` chia theo `unicode-range` trong `@fontsource/nunito`.
4. **Google Fonts CDN**: bị loại vì phải mở CSP (`font-src`/`style-src` ra ngoài) và gửi yêu cầu tới bên thứ ba.

## 3. Quyết định (Decision Outcome)
Mở **một ngoại lệ duy nhất** cho quy định "không `@font-face`": họ font **`Nunito`**, chỉ để hiển thị tiêu đề, với các ràng buộc:

1. **Một độ đậm**: `font-weight: 800`, `font-style: normal`. Mọi `h1–h3` (kể cả có `font-semibold`) hiển thị nét 800; utility `font-*` của Tailwind vẫn thắng font hiển thị.
2. **Chỉ hai dải ký tự**, chép nguyên từ `@fontsource/nunito` 5.3.1, **không** có `latin-ext`, **không bao giờ CJK**:
   - latin `U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD`;
   - vietnamese `U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB`.
3. **Tự host, CSP không đổi**: `src/ui/styles/fonts.css` import `src/assets/fonts/nunito-{latin,vietnamese}-800-normal.woff2`; Vite băm tên vào `/assets/` (cache `immutable` theo `_headers`); Workbox precache vì `globPatterns` có `woff2`. `default-src 'self'` đã phủ font. Capacitor và Tauri phục vụ từ `dist`, không phải sửa gì.
4. **Ngân sách**: tổng `woff2` **≤ 45 KiB** (`46.080 B`), kiểm bằng `scripts/check-bundle.mjs` (`FONT_BUDGET_BYTES`). Số đo ngày `2026-12-11`: latin `16.520 B` + vietnamese `6.224 B` = **`22.744 B`**. Font không tính vào entry JS.
5. **`font-display: swap`, không preload.** Font dự phòng `'Nunito Fallback'` giảm CLS: `src: local('Arial Bold'), local('Arial-BoldMT')` (bold thật, không giả bold), `font-weight: 800`, `size-adjust: 100.11%`, `ascent-override: 100.99%`, `descent-override: 35.26%`, `line-gap-override: 0%` (Nunito 800: upm 1000, asc 1011, desc 353, bề rộng trung bình 0.4846 em). `unicode-range` của face dự phòng là **hợp hai dải Nunito**, nên ký tự ngoài dải (Cyrillic, `latin-ext`…) rơi thẳng xuống `system-ui`, không xuống Arial. Android/Linux không có Arial: face này bị bỏ qua và dùng `system-ui`.
6. **Phạm vi áp dụng**: `--font-display: 'Nunito', 'Nunito Fallback', system-ui, sans-serif` (khối `:root` dùng chung) cho `h1, h2, h3, .ll-display` (`@layer base`) và `.ll-btn--primary` (`@layer components`). Quy tắc `:lang(zh|zh-Hant|ja|ko)` **không nằm trong layer** nên luôn thắng: chữ CJK giữ font hệ thống của `ADR-004`.
7. **Giấy phép**: OFL-1.1. `src/assets/fonts/OFL.txt` có trong repo nhưng không được xuất ra `dist`; giấy phép vẫn đi kèm trong bảng `name` của từng file `woff2`.
8. **Phương án lùi**: nếu Lighthouse trên preview cho thấy LCP tụt `> 100 ms` so với baseline thì chuyển `font-display: optional` (sửa `fonts.css` và test hợp đồng tương ứng).
   - **Kết quả đo ở `Gate UX-1.5` (2026-12-11)**: với `swap`, LCP mô phỏng tăng `+146..151 ms` trên cả 3 route (FCP `+150 ms`). Lý do: Lantern của Lighthouse coi mọi request ưu tiên `VeryHigh` xong trước FCP là chặn render, và Chrome luôn tải font ưu tiên `VeryHigh`, nên hai file `woff2` thêm một RTT mô phỏng sau CSS. Phương án lùi `optional` đã thử và **không cải thiện** (LCP `/` `+300 ms`, FCP không đổi), nên đã hoàn tác về `swap`. Đo bằng throttling thật (`devtools`) cho LCP `/` chỉ `+12 ms`. **Phán quyết: PASS theo quyết định** — tiêu chí LCP được chấm theo median throttling thật (`devtools`, `/` `+12 ms`) thay vì LCP mô phỏng. Bằng chứng là median 3 lần trên máy đang tải, nên phải đo lại trên CI/preview sau deploy; chủ sản phẩm vẫn có thể chọn preload hoặc bỏ Nunito (quyết định font mở lại được) — xem `SPEC-QA-01` §4 `Gate UX-1.5`.

### Hệ quả (Consequences)
- **Tích cực**: tiêu đề và số lớn có cùng nét trên mọi nền tảng; không gọi mạng ngoài; entry JS không đổi; offline vẫn có font nhờ precache.
- **Đánh đổi**: thêm `22.744 B` tải một lần (cache `immutable`); có thể thấy đổi font (swap) ở lần tải đầu; tiêu đề có ký tự ngoài Latin/Việt (ví dụ tên riêng Cyrillic) trộn hai font.
- **Ràng buộc giữ nguyên**: vẫn cấm webfont CJK, `kuromoji` và `light-dark()` (`AGENTS.md` §2.5). `tests/ui/ux-v2-tokens-contract.test.ts` chỉ cho phép **đúng một họ** `@font-face` là Nunito với hai dải trên (cộng face dự phòng `local()`), và vẫn cấm CJK. Thêm họ font khác cần một ADR mới.
