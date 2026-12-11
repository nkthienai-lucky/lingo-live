# Delta WP-1.5-0 — Đóng sổ `Gate UX-2.A`, mockup sticker, ảnh chụp baseline (UX-1.5)

Nhánh `feat/ux-1.5-visual-foundation`. Gói chỉ tài liệu + test opt-in: **không đổi mã sản phẩm** (mã `src/` giống `main` tại `4576066`; khác `main` chỉ ở commit tài liệu `a3c8965`).
Theo phán quyết của controller, gói này sửa trực tiếp `SPEC-QA-01` (dòng `Gate UX-2.A`), `PROJECT_STATE.md` (dòng `SPEC-UX-V2`) và `PLAN-UX-V2` §0.5, vì đây là việc đóng sổ lượt trước. Các mục ở §2 để Task 12 gộp.

## 1. Hành vi đổi

- **Không đổi hành vi ứng dụng.** Bundle không đổi (không sửa `src/`).
- **Đóng sổ `Gate UX-2.A-Auto`**: ghi PASS kèm bằng chứng (PR `#3`, commit `4576066`, CI `#48345769248` SUCCESS gồm `chromium`/`webkit`/`mobile-chromium`/`mobile-webkit`; Vitest `119` file / `1.219` test; E2E Chromium + `mobile-chromium` `38` passed lúc merge). `PLAN-UX-V2` §0.5: đóng #14, #15, #17; tách #18 thành **18a** (audio/mic, làm ngay) và **18b** (thị giác + safe-area, sau `Gate UX-1.5`).
- **Mockup đã duyệt** chép vào `docs/superpowers/specs/visual-v3-assets/` (`visual-style.html`, `mascot.html`, `font.html`). `font.html`: thẻ `<link>` Google Fonts thay bằng ghi chú HTML "chỉ để xem mockup" (không gọi mạng ngoài; trình duyệt dùng font dự phòng nếu máy chưa cài Be Vietnam Pro/Nunito). `validate:docs` chỉ quét `.md`, không cần README.
- **Spec chụp ảnh opt-in** `tests/e2e/ux-v15-visual-snapshots.spec.ts`: bỏ qua khi thiếu `UX_SNAPSHOT`; chụp full-page 5 màn (Home, Thư viện, Cài đặt, Stage roleplay đang nghe, Debrief đã chấm) × 2 theme (`light`/`dark`) vào `test-results/ux-snapshots/<UX_SNAPSHOT_LABEL>/<project>-<theme>-<screen>.png`. Theme ép bằng `localStorage['lingo.theme.v1']` (init script) **và** `emulateMedia({ colorScheme })` vì sau bootstrap app quay về `theme: 'system'` đã lưu. `serviceWorkers: 'block'` để toast "sẵn sàng dùng ngoại tuyến" không che ảnh. Không assert pixel.
- **`playwright.config.ts`**: `testMatch` của `mobile-chromium`/`mobile-webkit` đổi từ `/ux-v2-.*\.spec\.ts/` thành `/ux-v(2|15)-.*\.spec\.ts/` để spec chụp ảnh chạy được ở viewport mobile. Trong CI spec này luôn skipped (không có `UX_SNAPSHOT`).
- **`.gitignore`**: thêm `test-results/ux-snapshots/` (đã nằm dưới `test-results/`, ghi rõ để không ai commit ảnh).

## 2. Mục cần sửa trong tài liệu (Task 12)

- `SPEC-QA-01` §1 (dòng *Mobile viewport*): project `mobile-*` nay chạy `ux-v2-*.spec.ts` **và** `ux-v15-*.spec.ts`; thêm mô tả spec chụp ảnh opt-in (`UX_SNAPSHOT=1`, `UX_SNAPSHOT_LABEL`).
- `SPEC-QA-01` §3 mục *UX-2 lượt A*: đánh dấu tách 18a/18b theo `PLAN-UX-V2` §0.5 (đã ghi ở dòng `Gate UX-2.A`).
- `CHANGELOG.md`: `docs(ux): close Gate UX-2.A, add visual-v3 mockups and snapshot spec`.

## 3. Số đo baseline "trước" (2026-12-11)

**Axe ratchet** (`npx playwright test tests/e2e/ux-v2-a11y-smoke.spec.ts --project=chromium --project=mobile-chromium`): 3 passed, 3 skipped (desktop bỏ qua có chủ ý).

| Màn (`mobile-chromium`) | `serious+critical` | Baseline | Ghi chú |
| :--- | :-: | :-: | :--- |
| Home | 1 | 1 | `label-content-name-mismatch` (serious ×5 node: nút mục tiêu ngày `aria-label` che chữ hiển thị); `incomplete=2` |
| Library | 0 | 0 | `incomplete=1` |
| Settings | 0 | 0 | `incomplete=1` |

**Ảnh chụp** (`UX_SNAPSHOT=1 UX_SNAPSHOT_LABEL=before npx playwright test tests/e2e/ux-v15-visual-snapshots.spec.ts --project=chromium --project=mobile-chromium`): 12 passed, **20 ảnh** trong `test-results/ux-snapshots/before/` (`chromium`, `mobile-chromium` × `light`, `dark` × `home`, `library`, `settings`, `stage`, `debrief`). Viewport theo project: `Desktop Chrome` 1280×720, `Pixel 7` 412×915.

**Vitest** (`npm test`): `119` file / `1.219` test PASS.

## 4. Test của gói khác bị đỏ

Không có.

## 5. Ghi chú

- Playwright **xóa `test-results/` đầu mỗi lần chạy** (`outputDir`), nên mọi lần chạy Playwright sau đó xóa luôn ảnh baseline. Bản sao giữ ở `.superpowers/sdd/2026-12-11-ux-1.5-visual-foundation/ux-snapshots-before/` (gitignored, chỉ trên máy này). Khi chụp "sau" ở Task 12: chép lại `before/` vào `test-results/ux-snapshots/` sau lần chạy Playwright cuối, hoặc chụp lại `before` từ `main`.
- Ảnh full-page trên mobile có thanh tab đáy `position: fixed` nằm giữa ảnh (giới hạn của chụp full-page), chấp nhận được vì "trước" và "sau" cùng chịu.
- Baseline chụp trên nhánh này, không phải `main`; mã sản phẩm giống hệt nên kết quả tương đương (`SPEC-UX-VIS-01` §6.0 ghi "trên `main`").
