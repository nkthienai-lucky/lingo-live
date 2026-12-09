# Delta WP-1.0 — Hạ tầng & hợp đồng dữ liệu (UX v2)

Nhánh `feat/ux-1-foundations`, gốc `293818e`. Chưa commit. Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 1.

## 1. Hành vi đổi

- **i18n:** `src/locales/vi.json` được tách thành `src/locales/vi/<namespace>.json` (27 fragment: 12 namespace cũ + 15 rỗng `{}` cho các gói sau). Mỗi file là **thân** của namespace (tên file = khóa cấp 1), nên khóa vẫn là `uxOverlay.<khóa>`. 573 cặp key→value giữ nguyên (fixture `tests/locales/fixtures/vi-flat-snapshot.json`). `src/locales/index.ts` import tĩnh, gộp thành `viDictionary`, `LocaleKey` vẫn suy ra tự động.
- **`t()`:** hỗ trợ số nhiều (`vars.count` số → thử `<key>_<Intl.PluralRules category>` rồi `<key>_other` rồi `<key>`; kiểu `PluralBaseKey`), fallback từng khóa về `vi`. Hạ tầng nạp locale động: `registerLocale`, `setLocale`, `getLocale`, `loadLocale`, `LOCALE_LOADERS` (rỗng; `en` thêm bằng `() => import('./en/...')` ở gói sau). Các hàm này không dùng trong entry nên bị tree-shake.
- **`AppSettings`** thêm 12 trường tùy chọn (có trong zod, `BackupCrypto.sanitizeSettingsForBackup`, đi qua Backup/Sync; `null` từ D1 → `undefined`): `singleKeyShortcuts`, `transcriptFontScale`, `hapticsEnabled`, `motionPreference`, `drillTimeExtension`, `srAnnouncements`, `confirmEndSession`, `examStrictnessDefault`, `correctionLevel`, `celebrationsEnabled`, `weeklyGoalMinutes` (int 1..10080 — kế hoạch không nêu kiểu, đây là giả định), `onboarding`. Mặc định ở `src/core/storage/uxSettingsDefaults.ts` (`UX_V2_SETTINGS_DEFAULTS`, không phụ thuộc zod để `appStore` không kéo schema vào entry), nạp vào `DEFAULT_APP_SETTINGS` và `appStore.createDefaultSettings`. **Bản ghi cũ không có trường → đọc qua `resolveUxSettings(settings)`** (export từ `settingsSync.ts` và `uxSettingsDefaults.ts`; trong entry nên import từ `uxSettingsDefaults`). Không đổi version IndexedDB.
- **Tồn đọng (b):** `EvaluationResult.isLocalPlaceholder?: true`, do `buildTextFallbackEvaluation` ghi; `getEvaluationTrustLevel` coi `placeholder` khi (cờ hoặc chuỗi ghi chú cũ) và không có `decisionCalibration`. Đổi copy `TEXT_FALLBACK_NOTES_VI` không còn làm hỏng nhận diện. Bản ghi cũ vẫn nhận diện nhờ so khớp chuỗi (giữ lại có chủ đích).
- **Session:** `suspendMicGate(reason): () => void` (store action + `suspendMicGateOnRuntime` trong `sessionStateOps`). Runtime có `micSuspensions: string[]`; `shouldMicGateBeOpen` trả `false` khi còn hold (đặt **sau** kiểm tra `aiAudioLock/replayingAi/isPlaying()`, chỉ có thể đóng). Release idempotent, đồng bộ lại gate qua `syncMicGate`, và nếu runtime đã bị thay (`getActiveSeq() !== rt.seq`) thì chỉ gỡ hold, không đụng audio adapter dùng chung. `StartSessionParams.examStrictness?` + state `examStrictness` (mặc định `params ?? settings.examStrictnessDefault ?? 'practice'`; chưa có hành vi).
- **Công cụ:** `scripts/check-locales.mjs` (+ `npm run check:locales`, bước CI/deploy): lỗi khi thiếu khóa tĩnh trong `t('…')` hoặc `{{var}}` lệch; lệch locale khác `vi` là lỗi; khóa không dùng là cảnh báo. `scripts/check-bundle.mjs` in kích thước chunk và fail khi chunk `StageScreen` > 30 KiB, CSS > 20 KiB, `*Modal-*` > 10 KiB (gzip-9) — thêm `CHUNK_BUDGET_BYTES`, `evaluateChunkBudgets`, `isDirectRun` guard. ESLint `no-restricted-syntax` (warn) chặn `JSXText` có chữ tiếng Việt trong `src/**/*.tsx`. Playwright thêm project `mobile-chromium` (Pixel 7, `hasTouch`) và `mobile-webkit` (iPhone 14), cả hai chỉ chạy `ux-v2-*.spec.ts`. `tests/e2e/helpers/axe.ts` + `ux-v2-a11y-smoke.spec.ts` (ratchet `serious+critical`). `deploy-web.yml`: Lighthouse chạy cho `/`, `/?screen=library`, `/?screen=settings` (median 3 lần/route).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01` §Từ điển giao diện (dòng ~85): "`locales/vi.json`" → "`src/locales/vi/<namespace>.json` gộp bởi `src/locales/index.ts`; hỗ trợ `_one/_other` theo `Intl.PluralRules`, nạp locale động qua `LOCALE_LOADERS`". Thêm mục a11y: ngưỡng axe và baseline (§4).
- `SPEC-FUNC-01`: bảng `AppSettings` thêm 12 trường mục 1 và mặc định; mô tả `suspendMicGate` là cơ chế "chỉ đóng" bổ sung cho `BR-07` (không chạm `TurnWavRecorder`, không mở gate).
- `SPEC-SCORE-01`/`BR-17`: trust level `placeholder` được nhận diện bằng cờ lưu bền `isLocalPlaceholder`, chuỗi ghi chú chỉ là fallback cho bản ghi cũ.
- `SPEC-API-01` (schema backup/sync): `EvaluationResult.isLocalPlaceholder?`, 12 trường `AppSettings` mới; không đổi `schemaVersion` (=1), bản app cũ bỏ qua trường lạ khi parse.
- `SPEC-OPS-01`: thêm cổng `check:locales`, ngưỡng chunk (Stage 30 KiB, CSS 20 KiB, modal 10 KiB), project Playwright `mobile-chromium`/`mobile-webkit`, Lighthouse 3 route.
- `SPEC-QA-01`: xem §3.
- `ADR-001`/`ADR-004`: ghi chú ngưỡng chunk mới (không đổi quyết định).

## 3. Dòng CHANGELOG đề xuất

- `feat: tách src/locales/vi.json thành fragment theo namespace, t() hỗ trợ số nhiều và nạp locale động (UX-XC-20)`
- `feat: thêm 12 tùy chọn UX v2 vào AppSettings (tùy chọn, có mặc định, đi qua Backup/Sync)`
- `fix: nhận diện điểm tạm thời bằng cờ lưu bền isLocalPlaceholder thay vì so khớp chuỗi (UX-0 b)`
- `feat: suspendMicGate() cho phép các lớp phủ đóng cổng mic an toàn (UX-STG-08)`
- `feat: check:locales, ngưỡng chunk Stage/CSS/modal, rule ESLint JSX tiếng Việt, project Playwright mobile và smoke axe (UX-XC-18, UX-XC-50, UX-XC-51)`
- `perf: ghi nhận +0,9 KiB entry do fragment i18n (xem delta)` — chỉ nếu người tích hợp muốn nêu.

## 4. TC mới (đề xuất ID cho `SPEC-QA-01`, đánh số tiếp sau TC-50)

| Đề xuất | Test                                                                    | Nội dung                                                                                     |
| :------ | :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| `TC-51` | `tests/locales/ux-v2-fragments.test.ts`                                 | Tách fragment giữ đúng 573 cặp key→value, fragment rỗng, plural, fallback `vi`, `loadLocale` |
| `TC-52` | `tests/scripts/ux-v2-check-locales.test.ts`                             | `check-locales` bắt thiếu khóa, lệch placeholder, lệch locale; 0 lỗi trên repo               |
| `TC-53` | `tests/state/ux-v2-mic-suspension.test.ts`                              | `suspendMicGate` chỉ đóng, đếm tham chiếu, runtime cũ, `examStrictness` truyền qua           |
| `TC-54` | `tests/core/ux-v2-settings-contract.test.ts`                            | Backup cũ/mới, round-trip, sync merge, `null` từ D1, mặc định                                |
| `TC-55` | `tests/state/evaluationTrust.test.ts` (mở rộng)                         | Cờ `isLocalPlaceholder`, bản ghi cũ, `decisionCalibration`                                   |
| `TC-56` | `tests/scripts/ux-v2-check-bundle.test.ts`, `ux-v2-eslint-i18n.test.ts` | Ngưỡng chunk; rule ESLint JSX tiếng Việt                                                     |
| `TC-57` | `tests/e2e/ux-v2-a11y-smoke.spec.ts`                                    | axe WCAG 2.2 AA trên Home/Library/Settings (mobile), ratchet `serious+critical`              |

## 5. Số đo

**Bundle (entry JS web, gzip-9, `npm run build && npm run check:bundle`):** trước `147.690 B` → sau `148.611 B` (**+921 B ≈ +0,90 KiB**, vượt hạn mức +0,5 KiB của gói này ≈ 0,4 KiB; vẫn dưới trần UX v2 `159.970 B`, còn dư 11.359 B ≈ 11,1 KiB). Phân rã đo bằng cách tắt từng phần: fragment i18n (12 file + 15 rỗng; tên biến đã minify entropy cao) ≈ 0,5 KiB, `t()` plural/fallback ≈ 90 B, mặc định settings trong `appStore` ≈ 130 B, `suspendMicGate`/`examStrictness` ≈ 170 B. Cần người tích hợp duyệt khoản vượt này; phần dư của §1.6 (≈ 5 KiB) và `WP-2.8` (−2 KiB) bù. Đã thử `json.stringify: true` trong `vite.config.ts` — không đổi byte nên không đề xuất. Chunk lớn nhất: `StageScreen` 25.447 B, CSS 15.453 B, modal lớn nhất ≈ 5,7 KB — đều dưới ngưỡng mới.

**Baseline số liệu:**

- `JSXText` tiếng Việt cứng (ESLint warn): **246** cảnh báo / 42 file trong `src/**/*.tsx`.
- Khóa không dùng (`check-locales`, chỉ cảnh báo): **60** / 573 khóa (đa số `components.cloudSyncSettingsPanel.*`, `components.keyVaultModal.*`, `screens.library.settingsPanel.*` — đã đóng băng, xóa ở `WP-3.5`).
- axe (WCAG 2.2 AA, `mobile-chromium` Pixel 7, ratchet trong spec): Home **1** quy tắc `serious` (`label-content-name-mismatch`, 5 nút mục tiêu mỗi ngày `aria-label` khác chữ hiển thị), Library **0**, Settings **0**; `incomplete` (cần soát tay, chủ yếu `color-contrast` trên gradient/biến CSS): 2 / 1 / 1. Số 0 của Library/Settings không có nghĩa đã đạt AA: axe không quyết định được nhiều cặp tương phản; `WP-1.1` vẫn phải kiểm bằng `ContrastTokens`.

## 6. Điểm lệch kế hoạch / lưu ý cho gói sau

- `src/core/storage/uxSettingsDefaults.ts` là file **mới** ngoài danh sách sở hữu, cần vì `settingsSync.ts` kéo `schemas.ts` + zod (chunk `schemas-*.js` hiện 27,6 KB gzip, đang nằm ngoài entry) vào entry nếu `appStore` import trực tiếp.
- `isLocalPlaceholder` được `EvaluationResultSchema` nhận từ chính phản hồi Evaluator (`evaluationRunner.ts:226` parse bằng cùng schema); chỉ làm bản ghi hiển thị là "điểm tạm thời", không rủi ro bảo mật. Nếu muốn chặt hơn, `WP` sở hữu `evaluationRunner` có thể xóa trường này khỏi kết quả Evaluator trước khi lưu.
- `suspendMicGate` chưa phản ánh vào `selectMicUiState` (UI vẫn tính theo store, không có runtime). `WP-2.1` nên thêm cờ hiển thị nếu cần. Khi gate bị đóng giữa lúc đang nói, lượt nói dở vẫn do luồng hiện có xử lý — người gọi (Hint sheet, v.v.) nên treo trước khi người học bắt đầu lượt, hoặc `WP-2.1` định nghĩa hành vi flush.
- `deploy-web.yml` kiểm Lighthouse cho `/?screen=library` và `/?screen=settings`, nhưng app chưa đọc tham số `screen` (chỉ dùng làm `returnTo` OAuth) nên hiện cả 3 route đều đo Home; hết hiệu lực giả này khi `WP-2.7` làm điều hướng theo URL.
- `mobile-webkit` chỉ được cấu hình, chưa chạy cục bộ (thiếu thư viện hệ thống). Baseline axe đo bằng Chromium; WebKit có thể lệch, CI lần đầu cần xác nhận hoặc nới baseline riêng cho project này (thêm khóa theo `testInfo.project.name`).
- Quy tắc mới `ux-v2-a11y-smoke` bị bỏ qua (skipped) ở project `chromium`/`webkit` desktop — chủ ý.
- `check-locales` chỉ kiểm khóa tĩnh trong `t('…')`; khóa dựng động (`t(\`…${x}\`)`) coi cả tiền tố là "đang dùng". Khóa truyền qua biến/`labelKey` do TypeScript (`LocaleKey`) kiểm.

## 7. Cần xác minh trên thiết bị thật

- `mobile-webkit` (iPhone 14) chạy `ux-v2-a11y-smoke` trên CI và so baseline axe với Chromium.
- Lighthouse 3 route trên bản deploy thật (hiện đo cùng một trang, xem §6).
- Hành vi `suspendMicGate` với `AudioWorklet`/gate thật trên iOS Safari khi lớp phủ mở lúc đang bắt âm (chưa có consumer; kiểm khi `WP-2.1`/`WP-2.2` gắn vào).

## 8. Sửa sau review

- **Lighthouse `?screen=library`:** `refreshGoogleAuth` (`appStore.ts`) trước đây chỉ nhận `?screen=settings`, nên route library đo trùng Home. Đã cho đọc thêm `?screen=library` (cùng cách xử lý: mở màn hình rồi xóa tham số); `?screen=progress` không thêm vì chưa có màn `progress` riêng (tab Tiến độ nằm trong Library). `?screen=settings` đã hoạt động từ trước. Chọn sửa app thay vì đổi workflow vì rủi ro thấp (hai giá trị cố định, giá trị lạ bị bỏ qua) và giữ nguyên 3 route đo. Test: `tests/state/appStore.test.ts` ("deep links"). Ghi chú "đo cùng một trang" ở §6/§7 không còn đúng.
