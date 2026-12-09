# Delta WP-1.3 — Primitive React & bộ khung chế độ (UX v2)

Nhánh `feat/ux-1-foundations`, chưa commit. Người tích hợp gộp vào tài liệu thật ở cổng 1.

## 1. Hành vi đổi

- **Primitive mới** (`src/ui/components/ui/`, mỗi cái ≤ 60 dòng trừ `Field` 87 và `Tabs` 107 do phải chứa context/bàn phím): `Button`, `IconButton`, `Field`/`Input`/`Textarea`, `Badge`, `Card`, `Tabs`, `Skeleton`, `EmptyState`. Chỉ dùng **tên lớp** của `WP-1.1` (`ll-btn[--primary|secondary|ghost|danger|success][--sm|md|lg]`, `ll-icon-btn`, `lingo-hit`, `ll-input`, `ll-badge--<tone>`, `ll-card[--interactive]`) cùng `lingo-press`/`lingo-focusable`/`lingo-shimmer` có sẵn; `Tabs` và `Field` còn dùng tiện ích `text-fg`/`text-fg-muted` của `WP-1.1`.
- `Button` truyền `onClick` thẳng vào `<button>` (đồng bộ, bảo vệ user-gesture của `AudioContext`, `ADR-002`); `loading` → `aria-busy` + `disabled`. `IconButton` bắt buộc `aria-label` (kiểu TS) và `console.warn` ở dev khi rỗng. `Input`/`Textarea` luôn `text-base sm:text-sm` (16px mobile, tránh zoom iOS). `Field` dùng context nên `Input`/`Textarea` tự nhận `id`, `aria-describedby` (hint + error), `aria-invalid`.
- **`Tabs`** thay tablist inline của `LibraryScreen`: giữ id `library-tab-<id>` / `aria-controls="library-panel-<id>"`, roving tabindex, ←/→ (vòng), Home/End; badge số lượng vẫn `aria-hidden` nhưng thêm `<span class="sr-only">, N mục</span>` (SR đọc "Lỗi sai, 3 mục"). Panel vẫn do `LibraryScreen` render.
- **Bộ khung chế độ** (`src/ui/components/mode/`): `PhaseBar` (title/topic, `steps[]` `todo|active|done|skipped`, `timer` `down|up|none` + `softLimitSec` → `data-over`, `progress`, `status` `ready|running|paused|reconnecting|done` với badge "Tạm dừng"/"Đang nối lại — đồng hồ tạm dừng", **một** `primaryAction` + tối đa 2 `secondaryActions`), `PhaseAnnouncer` (vùng live `sr-only`, mặc định `assertive`), hook `useTimerAnnouncer` (chỉ nói tên pha khi đổi pha và mốc 30/10/0 qua `formatMilestoneAnnouncement`; im lặng ở lần mount đầu và mọi tick khác). Chưa runner nào dùng; `WP-2.5`/`WP-2.6` gắn vào.
- **`src/ui/utils/format.ts`**: `getFormatLocale` (`vi`→`vi-VN`, `en`→`en-US`), `formatNumber`, `formatPercent`, `formatDate`, `formatRelativeTime`, `formatBand` (luôn dấu chấm, `7.5`); `Intl.*` được cache theo locale+tuỳ chọn. Chưa thay các `'vi-VN'` hardcode ở panel cũ (thuộc gói sở hữu từng file).
- i18n: fragment `uxPrimitives` (`tabs.badgeCount_other`, `phaseBar.*`, `iconButton.missingLabel`).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` §3/§5: liệt kê primitive và hợp đồng (Button đồng bộ, IconButton có tên, Field gắn lỗi, Tabs đọc badge), `PhaseBar`/`PhaseAnnouncer` là khung chung của 11 chế độ, quy ước `formatBand` giữ dấu chấm.
- `SPEC-QA-01`: thêm TC dưới đây. `DOC-03` (nếu có sơ đồ component): thêm `mode/` và `ui/`.

## 3. Dòng CHANGELOG đề xuất

- `feat: primitive Button/IconButton/Field/Badge/Card/Tabs/Skeleton/EmptyState dùng lớp .ll-* (UX-DS-08/09/13/24, UX-XC-09/17)`
- `feat: PhaseBar, PhaseAnnouncer, useTimerAnnouncer cho bộ khung chế độ (UX-MODE-21, UX-XC-08)`
- `feat: ui/utils/format.ts định dạng số/ngày theo locale UI, band giữ dấu chấm (UX-XC-23)`
- `fix: tab Library thông báo số lượng cho trình đọc màn hình (UX-DS-24)`

## 4. TC mới (đề xuất)

| Đề xuất | Test                                 | Nội dung                                                                                                |
| :------ | :----------------------------------- | :------------------------------------------------------------------------------------------------------ |
| `TC-57` | `tests/ui/ux-v2-primitives.test.tsx` | Button đồng bộ (đã kiểm tra bằng đột biến `queueMicrotask` → đỏ), loading, IconButton, Field, 16px, axe |
| `TC-58` | `tests/ui/ux-v2-tabs.test.tsx`       | roving tabindex, phím, badge SR, axe                                                                    |
| `TC-59` | `tests/ui/ux-v2-phase-bar.test.tsx`  | PhaseBar, PhaseAnnouncer, `useTimerAnnouncer` 30/10/0                                                   |
| `TC-60` | `tests/ui/ux-v2-format.test.ts`      | `4.000`, `4,000` (en), band, tương đối                                                                  |

Helper axe cho jsdom: `tests/ui/helpers/axeScan.ts` (`seriousAxeViolations`; tắt `color-contrast` vì jsdom không có layout).

## 5. Bundle (entry JS web, gzip-9)

Sau cùng cây làm việc song song (cộng cả gói khác): `150.799 B` (WP-1.0 ghi `148.611 B`). Phần của `WP-1.3` chỉ là chuỗi fragment `uxPrimitives` (≈ 0,2 KiB): mọi primitive/`PhaseBar`/`format.ts` chỉ được `LibraryScreen` (lazy) import nên nằm ngoài entry (`LibraryScreen` chunk `9.243 B`). Không đo cô lập được vì các gói 1.1/1.2/1.4 chạy cùng cây.

## 6. Lệch kế hoạch / lưu ý

- Badge trong `Tabs` giữ lớp Tailwind cũ của Library (tint theo trạng thái chọn) thay vì `.ll-badge`, để giao diện Library không đổi khi `WP-1.1` chưa gộp.
- `LibraryScreen` còn 2 chuỗi tiếng Việt hardcode ngoài tablist (nhãn "Biểu đồ & Radar", "Phân mục Tiến độ") — theo phạm vi gói ("chỉ phần tablist") để lại cho gói sở hữu sau (cảnh báo eslint `no-restricted-syntax`).
- `PhaseBar.secondaryActions` kiểu tuple ≤ 2; ngoài `paused/reconnecting` chưa có badge cho `ready/done`.
- `Field.tsx` 87 dòng và `Tabs.tsx` 107 dòng vượt "≈ 60 dòng/primitive" (Field gồm 3 primitive).

## 7. Cần xác minh trên thiết bị thật

- Input 16px không zoom trên iOS Safari/WKWebView; vùng chạm `IconButton` (`.lingo-hit`) ≥ 44px; VoiceOver/TalkBack đọc badge tab ("Lỗi sai, 3 mục") và `PhaseAnnouncer` không đọc chồng tiếng AI.

## 8. Sửa sau review

- **`--state-error` không tồn tại (P2-1):** `Field.tsx` (lỗi trường) và `PhaseBar.tsx` (hết giờ) dùng `var(--state-error)` nên màu chữ không được đặt. Đổi sang `--state-recording` (đã có đủ 3 khối theme và cặp tương phản chữ/`--bg-surface` ≥ 4.5:1 trong `scripts/contrast-pairs.json`), không thêm token mới. Thêm test hợp đồng trong `tests/ui/ux-v2-tokens-contract.test.ts`: mọi `var(--x)` không fallback trong `ui/*.tsx` và `mode/*.tsx` phải được định nghĩa trong `tokens.css` (hoặc cục bộ `[--x:...]`).
- **`Button loading` mất focus (P2-5):** dùng `aria-disabled="true"` và chặn click trong handler thay vì `disabled` (giữ `disabled` thật cho prop `disabled`); `onClick` vẫn chạy đồng bộ khi không loading. Lưu ý CSS: `.ll-btn:hover/:active:not(:disabled)` vẫn áp lên nút `aria-disabled` (chỉ thị giác, chưa chỉnh).
