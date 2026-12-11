# Delta WP-1.5a3 — Primitive mới (`Highlight`, `XpBar`, `StageTrack`) và prop sticker opt-in trên primitive cũ (UX-1.5)

Nhánh `feat/ux-1.5-visual-foundation`. Gói gồm 2 task: Task 6 (`58868c9`) và Task 7 (`12ced91`). Theo ràng buộc chung, gói **không sửa trực tiếp** `docs/specs/*`, `PROJECT_STATE.md`, `CHANGELOG.md`: các mục ở §2 để Task 12 gộp.

Chưa màn nào import các primitive mới hay bật prop sticker. Lượt B (`WP-2.8`/`WP-2.9`) và `UX-3` sẽ là nơi gắn vào. Vì thế gói này **không đổi giao diện đang chạy**, trừ hai chỗ sửa màu ở §1.4.

## 1. Hành vi đổi

### 1.1 Primitive mới (Task 6, `58868c9`)

Cả ba nằm trong `src/ui/components/ui/`, không có chuỗi riêng (người gọi truyền chữ), và không được import từ entry. Bundle đã tree-shake chúng: không có `data-fill` trong `dist/assets/*.js`.

| Primitive    | API                                                                                                                                                          | A11y                                                                                                                                                                                                                                                         |
| :----------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Highlight`  | `({ children, className? })`, render `<mark class="ll-highlight">`                                                                                           | `children` là React node, **không** `dangerouslySetInnerHTML`. Chữ dạng HTML được hiển thị như văn bản thường                                                                                                                                                |
| `XpBar`      | `XpBarProps { value, max, label, overflow?, overflowLabel?, className? }`                                                                                    | `role="progressbar"`, `aria-valuemin=0`, `aria-valuemax=max`, `aria-valuenow` kẹp trong `[0, max]`, `aria-valuetext=label`. Tên lấy từ `aria-labelledby` trỏ vào nhãn hiển thị. Khi có chữ dư thì thêm `aria-describedby` trỏ vào chữ đó (Task 7)            |
| `StageTrack` | `StageTrackProps { items: StageTrackItem[], ariaLabel, className? }`, `StageTrackItem { id, shortLabel, srLabel, state: 'done' \| 'current' \| 'upcoming' }` | `<ol aria-label>`. Mục hiện tại có `aria-current="step"`. Mỗi mục có `data-state`, `shortLabel` hiển thị và `srLabel` (`sr-only`). Trạng thái **không chỉ bằng màu**: đã qua có glyph `Check`, hiện tại có viền mực + nhãn đậm, chưa tới có viền **nét đứt** |

- **`XpBar`**:
  - phần đầy dùng `--accent-strong` (chỉ báo ≥ 3:1), track `--bg-recessed` có viền sticker mực;
  - phần đầy kẹp 0–100%; XP dư **không** vẽ quá 100% mà hiện bằng chữ `overflowLabel` (ví dụ "Đầy · +168 XP dư"), chỉ khi `overflow > 0` và nhãn khác rỗng;
  - `max` không hữu hạn hoặc `≤ 0` thì max = 0, now = 0, đầy 0% (không ra `NaN`); `value` không hữu hạn coi như 0;
  - bề rộng chuyển động theo `--dur-slow`, bằng 0 khi giảm chuyển động.
- **`StageTrack`**: chấm (`aria-hidden`) của mục đã qua là nền `--accent-strong` với glyph `Check` màu `--bg-surface` (sáng ≈ 5.2:1, tối ≈ 5.5:1).

**Hướng dẫn cho người gọi** (lượt B):

- **`StageTrack`**:
  - `srLabel` **không nhắc lại** "đang ở đây" cho mục hiện tại, vì `aria-current="step"` đã được trình đọc màn hình đọc. Nên dùng dạng "Làm quen", không dùng "Làm quen, đang ở đây".
  - `shortLabel` không bị `aria-hidden`, nên trình đọc màn hình đọc cả `shortLabel` lẫn `srLabel`. Đừng lặp mã CEFR trong `srLabel`.
- **`XpBar`**: `label` vừa là tên của progressbar vừa là `aria-valuetext`. Nếu `WP-2.9` cần một tên khác (ví dụ "Tiến độ chặng A1"), thêm prop tùy chọn `ariaLabel` lúc đó; gói này chưa thêm.

### 1.2 Prop opt-in trên primitive cũ (Task 7, `12ced91`)

Mặc định giữ **đúng** class của hôm nay, nên Stage và Debrief không đổi hình khối (test khóa chuỗi class đầy đủ).

| Primitive    | Prop mới                                                                                | Class thêm                                                                                                                    |
| :----------- | :-------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| `Button`     | `sticker?: boolean` (mặc định `false`)                                                  | `ll-btn--sticker`, đặt **cùng** `ll-btn--{variant}` (E2E chọn theo `button.ll-btn--primary`), ngay sau `ll-btn--{size}`       |
| `Card`       | `look?: 'default' \| 'sticker' \| 'ink'` (mặc định `'default'`), export thêm `CardLook` | `'sticker'` → `ll-card--sticker`, `'ink'` → `ll-card--ink`, `'default'` → không thêm gì. Dùng được cùng `interactive` và `as` |
| `Badge`      | `family?: 'talk' \| 'sound' \| 'exam' \| 'reflex'`, export thêm `BadgeFamily`           | `ll-badge--family-{family}`, thêm **cùng** `ll-badge--{tone}` (tone vẫn mặc định `neutral`)                                   |
| `EmptyState` | `illustration?: ReactNode`                                                              | Không có class. Slot render **trên** `icon`, bọc trong `<div>`. Không import tĩnh file linh vật; người gọi tự lazy-load       |

- Màu họ chỉ để **nhận diện**. Chip họ vẫn phải có chữ (tên chế độ), không dùng màu thay chữ.

### 1.3 `modeFamilyOf` (Task 7)

- File mới `src/core/scoring/modeFamily.ts`:
  - `export type ModeFamily = 'talk' | 'sound' | 'exam' | 'reflex'`;
  - `export function modeFamilyOf(mode: TrainingMode): ModeFamily`.
- Bảng theo spec §5.1, nguyên văn:
  - `talk`: `roleplay`, `debate`, `diary`;
  - `sound`: `coach`, `pronunciation`, `shadowing`;
  - `exam`: `exam_sim`, `placement` (Checkpoint về sau cũng là `'exam'`);
  - `reflex`: `drill_432`, `reflex`, `retell`, `interpret`.
- `switch` **vét cạn** với nhánh `default` gán `never`, nên thêm chế độ mới vào `TrainingMode` mà quên họ sẽ **lỗi biên dịch**.
- `ModeFamily` và `BadgeFamily` có cùng giá trị nhưng là hai kiểu riêng: core không import UI. Người gọi truyền thẳng `family={modeFamilyOf(mode)}`.

### 1.4 Sửa màu trong `components/ui/` (Task 7, cùng quy tắc với `WP-1.5a2`)

- **`SegmentedControl`** (biến thể `accent`):
  - chữ trên thumb đã là `--on-accent` từ đợt quét sớm ở Task 2 (dòng 207/210 cũ);
  - thumb (dòng 177 cũ) và nền dự phòng khi chưa đo được layout giờ có thêm **viền trong 1px `--accent-strong`**, qua hằng `ACCENT_EDGE = '[box-shadow:inset_0_0_0_1px_var(--accent-strong),var(--shadow-cta)]'`;
  - lý do: thumb là chỉ báo trạng thái đã chọn (WCAG 1.4.11), mà cam `#ff7a45` chỉ đạt **2.34:1** trên track `--bg-recessed` sáng `#f8f3ea`. Viền `#c2410c` đạt **4.69:1**. Ở theme tối `--accent-strong` = cam, và cam trên track `#0e1322` đã đạt 7.16:1;
  - viền nằm **trong** box-shadow nên **không đổi hình học**. Biến thể `surface` giữ nguyên.
- **`ErrorSurface`**: CTA (`bg-[var(--accent-solid-bg)]`) đổi `text-white` → `text-[var(--on-accent)]`: 5.53:1 trên cam, 6.15 / 6.59 trên hover sáng / tối. Trước đó chữ trắng chỉ đạt 2.59:1.
- Sau gói này, `src/ui/components/ui/` **không còn** `text-white` / `bg-white` nào, nên guard của `WP-1.5a2` (Task 5) có thể quét cả thư mục này.

### 1.5 Hai sửa mang sang (phán quyết controller)

- **`tokens.css`**: hover của card ink tương tác giữ viền sticker. Trước đây chỉ `.ll-card--sticker.ll-card--interactive:hover` được bảo vệ, nên `.ll-card--ink.ll-card--interactive` khi hover bị rule chung `.ll-card--interactive:hover` đổi viền sang `--border-control-hover`. Ở theme tối, viền kem là thứ giữ card ink thấy được trên nền elevated. Giờ:

  ```css
  @media (hover: hover) {
    .ll-card--sticker.ll-card--interactive:hover,
    .ll-card--ink.ll-card--interactive:hover {
      border-color: var(--sticker-border-color);
    }
    .ll-card--sticker.ll-card--interactive:hover {
      box-shadow: var(--shadow-sticker-lg);
    }
  }
  ```

  Card ink **không** nhận bóng lệch khi hover; nó vẫn dùng `--shadow-card-hover` của rule chung.

- **`XpBar`**: span chữ dư có `id` (từ `useId`), và progressbar có `aria-describedby` trỏ vào span đó **chỉ khi** chữ dư được render.

## 2. Mục cần sửa trong tài liệu (Task 12)

- **`SPEC-UX-01`** (mục primitive / hợp đồng class):
  - thêm `Highlight`, `XpBar`, `StageTrack` với API và a11y ở §1.1, kèm hướng dẫn người gọi;
  - thêm các prop opt-in ở §1.2 và quy tắc "mặc định giữ nguyên class";
  - ghi viền `--accent-strong` của thumb `SegmentedControl` accent;
  - ghi rule hover của card ink ở §1.5.
- **`SPEC-QA-01`**: `TC-94` được phủ một phần (`Highlight` không dùng innerHTML, giá trị progressbar của `XpBar` kẹp đúng và có chữ dư, `StageTrack` có văn bản SR và `aria-current="step"`). Thêm dòng cho `modeFamilyOf` (12 chế độ) và khóa class mặc định của `Button`/`Card`/`Badge`.
- **`CHANGELOG.md`**:
  - `feat(ui): Highlight, XpBar and StageTrack primitives`;
  - `feat(ui): opt-in sticker looks on Button, Card, Badge and EmptyState`;
  - `fix(ui): on-accent text on the ErrorSurface CTA and an accent-strong edge on the SegmentedControl accent thumb`.

## 3. Số đo bundle (gzip-9, `npm run check:bundle`)

| Mốc                    | Entry `index-*.js` | Entry tổng (+ `theme-boot.js`) |  CSS chunk |  woff2 |
| :--------------------- | -----------------: | -----------------------------: | ---------: | -----: |
| Trước gói (`64f2902`)  |            154.452 |                        154.979 |     19.271 | 22.744 |
| Sau Task 6 (`58868c9`) |            154.455 |                        154.982 |     19.391 | 22.744 |
| Sau Task 7 (`12ced91`) |        **154.488** |                    **155.015** | **19.429** | 22.744 |

- Cả gói: entry **+36 B** (trần gói +300 B; ngân sách đợt ≤ 156.000 B, còn 985 B), CSS **+158 B** (trần 20.480 B, còn 1.051 B).
- Task 6 chỉ +3 B entry, do chuỗi hash: các primitive chưa được dùng nên bị tree-shake. CSS +120 B vì Tailwind quét các utility tùy ý trong `src/`.
- Task 7 +33 B entry: hằng `ACCENT_EDGE` của `SegmentedControl`, màu CTA của `ErrorSurface` (cả hai nằm trong entry) và chuỗi hash. `Button` nằm trong chunk `DebriefScreen` (23.887 → 23.900 B, +13 B cho prop `sticker`). `Card`, `Badge`, `EmptyState` và `modeFamilyOf` chưa có màn nào import nên bị tree-shake. CSS +38 B gồm utility box-shadow mới của `SegmentedControl` và selector hover của card ink.
- `StageScreen` đang ở 30.707 B (trần 30.720 B, còn 13 B), cần tiếp tục theo dõi.

## 4. Test

- **Task 6** (`tests/ui/ux-v15-primitives.test.tsx`, file mới): RED vì thiếu module; GREEN 10/10 (4 test của brief, cộng thêm: không chèn HTML, đầy một phần, kẹp số âm, max = 0 không `NaN`, chuyển động theo `--dur-*`, danh sách có tên, SR label, `data-state`, axe).
- **Task 7**:
  - `tests/ui/ux-v15-primitives.test.tsx` (thêm): `Button` sticker (đúng câu của brief, cộng thêm khóa chuỗi class đầy đủ), `Card look`, `Badge family`, slot `illustration` (đứng trước `icon`; không render gì khi không truyền), `SegmentedControl` accent cả nhánh dự phòng lẫn nhánh thumb đã đo (giả lập `offsetWidth/Height`), biến thể `surface` không đổi, CTA của `ErrorSurface`, `aria-describedby` của `XpBar`, glyph `Check` ở mục đã qua và viền `border-dashed` ở mục chưa tới của `StageTrack`. Thêm các look mới vào lượt quét axe;
  - `tests/core/scoring/ux-v15-mode-family.test.ts` (mới): 4 câu của brief cộng bảng đủ 12 chế độ;
  - `tests/ui/ux-v2-primitives.test.tsx` (chỉ thêm): khóa class mặc định chính xác của `Button`/`Card`/`Badge` (trọng tâm review số 5);
  - `tests/ui/ux-v2-tokens-contract.test.ts` (chỉ thêm, trong describe sticker UX-1.5): hover của `.ll-btn--sticker`, của card sticker tương tác và của card ink tương tác đều giữ `--sticker-border-color`;
  - RED: 10 failed + 1 file không resolve được module `modeFamily`. Test `StageTrack` mới PASS ngay vì nó khóa hành vi đã có từ Task 6. Phần `--on-accent` trong test `SegmentedControl` cũng đã đúng sẵn từ đợt quét sớm ở Task 2; test đỏ vì phần viền `--accent-strong`;
  - GREEN: 4 file / 122 test.
- **Vitest** (`npm test`): 122 file / **1.289 test** PASS. `typecheck` sạch; `lint` 0 lỗi (188 cảnh báo, đều có từ trước); Prettier sạch; `validate:docs` OK.
- **E2E** (`mobile-chromium`, sau `npm run build`): `ux-v2-a11y-smoke` + `ux-v2-stage-mic` 8/8 PASS. Axe ratchet: Home 1 (`label-content-name-mismatch`, đã có từ trước), Library 0, Settings 0, **không tăng**.
