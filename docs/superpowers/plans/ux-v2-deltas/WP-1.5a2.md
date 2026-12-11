# Delta WP-1.5a2: quét màu cứng `text-white` / `bg-white` trên accent cam (UX-1.5)

Nhánh `feat/ux-1.5-visual-foundation`. Gói gồm 1 task (Task 5) với commit code `fix(ui): replace hard-coded white on accent with on-accent and accent-strong tokens` và commit delta này. Theo ràng buộc chung, gói **không sửa trực tiếp** `docs/specs/*`, `PROJECT_STATE.md`, `CHANGELOG.md`: các mục ở §2 để Task 12 gộp.

Accent nền `#FF7A45` với chữ trắng chỉ đạt 2.59:1, dưới ngưỡng 4.5:1 của WCAG AA. Gói này thay mọi chữ trắng nằm trên accent bằng mực `--on-accent`, và chuyển accent dùng làm chỉ báo sang `--accent-strong`.

## 1. Hành vi đổi

Chỉ đổi class string. Không đổi bố cục, `data-testid`, chuỗi hiển thị hay hành vi.

### 1.1 Số đo trước và sau

| Mục | Trước | Sau |
| :-- | --: | --: |
| `text-white` trong `src/ui` ngoài `components/ui/` | 63 dòng / 37 file | 17 dòng (đều nằm trên nền đỏ, xem §1.3) |
| `bg-white` trong `src/ui` ngoài `components/ui/` | 1 dòng | 0 dòng |
| Dòng dùng `--accent-solid-bg` làm chỉ báo | 12 dòng | 0 dòng (đã chuyển sang `--accent-strong`) |
| `text-[var(--on-accent)]` | 8 dòng (từ Task trước) | 3 dòng (cả 3 trong `components/ui/`, giữ cho test contract khóa chuỗi; còn lại đổi sang alias `text-on-accent`) |

### 1.2 Quy tắc áp dụng

- **Quy tắc 1**: `text-white` trên nền accent (trực tiếp hoặc qua phần tử cha cùng khối JSX) → `text-on-accent`. Đây là alias `@theme inline` `--color-on-accent: var(--on-accent)` trong `tokens.css`, theo mẫu rút gọn token của UX-DS-12. Gồm 46 dòng, kể cả `hover:text-white` trong `CatalogBrowser.tsx`.
- **Quy tắc 2**: thumb `bg-white` trên track accent → `bg-surface` (alias `--color-surface`). Một dòng: `settings/SwitchRow.tsx:43`.
- **Quy tắc 3**: accent chỉ làm chỉ báo (fill thanh tiến trình, viền chip đã chọn, stroke svg, chấm, ring), không có chữ đặt lên → `--accent-strong`, giữ dạng arbitrary `[var(--accent-strong)]` vì chưa có alias. Gồm 12 dòng.
- **Nền accent đã có chữ** giữ `--accent-solid-bg` (đổi sang alias `bg-accent-solid`, cùng giá trị) và chữ đổi theo quy tắc 1. Ví dụ `CatalogBrowser.tsx:377`, `PronunciationDrillPanel.tsx:567`.

### 1.3 Ngoại lệ chữ trắng (allowlist)

Chữ trắng chỉ được đứng trên ba nền đỏ/xanh đậm, được test guard cho phép:

- `--state-recording-btn`: 17 dòng còn `text-white` (ví dụ `ExamControlHeader.tsx:187, 312, 327, 361`, `ShadowingStage.tsx:274`, `MicPttControl.tsx:138`, `ConfirmEndExamModal.tsx:55`).
- `--state-danger-solid` và `--state-success-solid`: hiện không có dòng nào dùng, giữ trong allowlist để khớp `tokens.css`.

Không có ngoại lệ theo từng file (`WHITE_EXCEPTIONS` rỗng). Nếu sau này cần chữ trắng trên ảnh hoặc scrim, thêm mục kèm lý do một dòng.

### 1.4 Guard `tests/ui/ux-v15-color-guard.test.ts`

- Quét mọi `src/ui/**/*.tsx`, kể cả `components/ui/`. Vòng sửa cuối của đợt mở rộng ra mọi `src/**/*.tsx` (bắt được 3 chỗ `text-white` trên accent trong `src/App.tsx`).
- Gom giá trị `className` theo từng phần tử JSX. Mỗi nhánh của biểu thức ba ngôi hoặc `&&` được tách thành một nhóm (class tĩnh + một nhánh), để nhánh đỏ và nhánh accent trong cùng một `className` không bị gộp nhầm.
- Bảy test (6 lúc gói xong, thêm 1 ở vòng sửa cuối): phạm vi quét (gồm `src/App.tsx`); không có `text-white`/`bg-white` trên nền accent (`accent-solid-bg`, `accent-solid-hover` hoặc alias `bg-accent-solid`, kể cả biến thể `hover:`/`focus:`); `text-white` chỉ trên allowlist; mọi dòng nguồn có `text-white` phải nêu nền allowlist ngay trên dòng đó (bắt chuỗi class giữ trong biến, ví dụ `buttonColorClass` của `MicPttControl.tsx`; thêm ở vòng sửa cuối); không `bg-white` ngoài ngoại lệ; chữ trên nền accent dùng một trong hai dạng `text-on-accent` hoặc `text-[var(--on-accent)]`; `tokens.css` có alias `--color-on-accent` và `--color-surface`.
- Chưa bắt quy tắc 3 (chỉ báo dùng accent đậm). Việc này để review thực thi, đã được chấp nhận.

## 2. Mục cần sửa trong tài liệu (Task 12)

- `docs/specs/ui-ux-spec.md`: ghi quy tắc chữ trên accent là `text-on-accent`, chỉ báo accent là `--accent-strong`.
- `docs/specs/qa-and-test-spec.md`: thêm dòng cho `ux-v15-color-guard.test.ts` (WCAG 1.4.3 chữ ≥ 4.5:1, 1.4.11 chỉ báo ≥ 3:1).
- `CHANGELOG.md`: mục `fix(ui)` cho WP-1.5a2.
- `docs/PROJECT_STATE.md`: không đổi trạng thái FR; ghi nhận WP-1.5a2 hoàn tất khi Task 12 gộp.

## 3. Số đo bundle (gzip-9, `npm run check:bundle`)

| Mốc | Entry `index-*.js` | Entry tổng (+ `theme-boot.js`) | CSS chunk | `StageScreen` |
| :-- | --: | --: | --: | --: |
| Trước gói (`d7b5e76`, số đo của WP-1.5a3) | 154.488 | 155.015 | 19.429 | 30.707 |
| Sau gói | 154.514 | 155.041 | 19.428 | 30.717 |
| Chênh lệch | +26 | +26 | -1 | +10 |

- Trần chunk `stage` 30.720 B: còn **3 B**. Gate `check:bundle` PASS.
- Entry tổng 155.041 B nằm trong mục tiêu đợt **≤ 156.000 B** theo phán quyết cấp đợt (mục tiêu gốc 155.000 B được nâng vì baseline thật cao hơn giả định). Gói này chỉ làm tăng 26 B so với WP-1.5a3 (155.015 B). Gate của script là 180 KiB và vẫn PASS.
- `woff2`: không đổi (22.744 B), không có thay đổi font.

Để giữ trần `stage`, ba thay đổi rút gọn được áp dụng: `text-[var(--on-accent)]` đổi sang `text-on-accent`, `bg-[var(--bg-surface)]` đổi sang `bg-surface`, và `bg-[var(--accent-solid-bg)]` đổi sang `bg-accent-solid` (alias sẵn có). Riêng đợt đổi thứ ba (`bg-accent-solid`) vượt phạm vi ủy quyền ban đầu; nó được đưa vào sau khi đo `stage` vẫn vượt 9 B.

## 4. Test

- **Vitest** (`npm test`): 123 file / **1.295 test** PASS, gồm 6 test guard mới và các test contract `components/ui` không đổi.
- **Typecheck**, **format:check**: PASS. **Lint**: 0 lỗi, 188 cảnh báo đã có trước gói (chuỗi tiếng Việt viết cứng trong JSX).
- **Build** và **check:bundle**: PASS.
- **E2E** `mobile-chromium` (`ux-v2-a11y-smoke`, `ux-v2-stage-mic`): 8/8 PASS.
- **Axe ratchet**: Home 1 (`label-content-name-mismatch`, có từ trước), Library 0, Settings 0. Không tăng.

## 5. Ghi chú

- `components/ui/` không đổi trong gói này. Hai file `SegmentedControl.tsx` và `ErrorSurface.tsx` đã được khôi phục về trạng thái commit, vì các test contract của Task trước khóa chuỗi class cũ (`text-[var(--on-accent)]`, `bg-[var(--accent-solid-bg)]`). Các test đó chỉ được thêm, không sửa.
- Các dòng `bg-[var(--bg-surface)]` còn lại (khoảng 189 dòng từ các Task trước) không thuộc gói này.
- Tổng số dòng đổi trong `src/ui`: 64 insertion, 64 deletion ở 34 file, cộng test guard mới.
