# Delta WP-2.4 — Cài đặt v2, Trợ năng & copy Sync trung thực (UX v2)

Nhánh `feat/ux-2-screens`. Chưa commit. Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 2.
ID phủ: UX-NAV-10/11/13/21/42/43/44/45/46/47/48 (phần liên quan), UX-XC-03/08/10/15/47/48, UX-STG-21, UX-BM-08. **Không làm:** UX-NAV-49 (bố cục sub-page).

## 1. Hành vi đổi

- **Settings gồm 8 nhóm theo thứ tự** (mỗi nhóm `<section id="settings-group-<id>" aria-labelledby>` + `<h2>`): Kết nối AI → Luyện nói → Trợ năng → Giao diện → Dữ liệu & Đồng bộ → Nội dung của tôi → Nâng cao → Vùng nguy hiểm. Google sync không còn đứng trước ô nhập key. Code: `src/ui/components/settings/*`, ghép ở `library/LibrarySettingsPanel.tsx`.
- **Kết nối AI**: khối "Dữ liệu của bạn đi đâu?" (`<details>`, `UX-NAV-10`/`UX-BM-08`) giải thích audio/văn bản đi thẳng máy -> Google bằng key của bạn, không qua máy chủ LingoLive; link Điều khoản Gemini API. Lỗi form key (`addAndTestApiKey`, `switchActiveKey`, `deleteApiKey`) **không còn** ghi `lastAppError` (`UX-NAV-13`): chỉ hiện trong form.
- **Copy key/sync trung thực (OD-07, không đổi crypto)**: `KeySyncNotice` có 4 trạng thái — `native` (app di động chưa có đồng bộ), `local` ("Đang lưu: chỉ trên máy này"), `synced` (đã đăng nhập **và** lấy được khóa từ máy chủ), `pending` (đã đăng nhập nhưng chưa lấy được khóa). Cờ mới `appStore.googleKeySyncActive` (true chỉ khi `fetchGoogleAccountVaultSecret()` trả khóa). Trạng thái `synced` mô tả đúng cơ chế: khóa mã hóa do máy chủ cấp theo tài khoản, **vận hành viên máy chủ về nguyên tắc giải mã được**; không còn cụm "chỉ lưu cục bộ"/"đầu-cuối" khi đã đăng nhập và key đã đồng bộ.
- **Luyện nói** (`UX-STG-21`, `UX-NAV-44`): khôi phục Tap-to-Toggle PTT ("Chạm một lần để bật/tắt mic") và ngưỡng im lặng 1200/2500 ("Nhạy"/"Thong thả", `SegmentedControl` radio), mục tiêu mỗi ngày (`UX-NAV-21`). Mọi thay đổi qua `usePreferenceUpdate` (lỗi lưu hiện inline).
- **Trợ năng** (`UX-XC-03/08/15`): công tắc `role="switch"` cho giảm chuyển động, chữ lớn, tương phản cao (map vào `uxSettings`). **Giao diện**: Hệ thống/Tối/Sáng kèm mô tả.
- **Dữ liệu & Đồng bộ**: panel Google sync + sao lưu. Đăng xuất Google có xác nhận (`ConfirmDialog`, `google-signout-confirm-btn`, nút "Ở lại"); đăng xuất **giữ** key cục bộ. Dấu "Sao lưu lần cuối" (`data-testid="last-backup-stamp"`, `localStorage['lingo_live_last_backup_at']`, `UX-NAV-42`). App native: ghi rõ đồng bộ Google chỉ có ở bản web (`UX-XC-48`).
- **Nội dung của tôi** (`UX-NAV-45`): danh sách bài BYO (Luyện/Xóa có xác nhận "Xác nhận xóa"/"Giữ lại"), nút tạo BYO, ngôn ngữ tùy chỉnh (`CustomLanguageModal`), tình huống AI chỉ hiện số lượng. Bộ đếm BYO dùng `formatNumber` (`1.234 / 4.000`), thông báo ngưỡng 90%/100% qua `byo-limit-announcer` (`aria-live`, không đọc từng phím), `aria-invalid`/`aria-describedby` (`UX-XC-10`).
- **Nâng cao** (`UX-NAV-43`): `<details>` đóng sẵn, 3 `SelectField` chọn model Live/Evaluator/Translate từ danh sách đã khám phá (giữ model ghi đè tay vẫn chọn được; ô "Custom Model ID" thủ công vẫn ở panel key, BR-01).
- **Vùng nguy hiểm** (`UX-NAV-47`): "Xóa toàn bộ dữ liệu trên máy này" — **chặn** (`disabled` + `aria-describedby`) khi `SessionState ∉ {Idle, Debrief}` (BR-31); hộp thoại xác nhận có nhắc xuất sao lưu trước (nút chuyển focus tới nút xuất). Action `appStore.eraseAllLocalData(): Promise<boolean>` (trả `false` nếu phiên đang chạy): đăng xuất Google trước (cookie phiên không kéo lại dữ liệu), xóa key + `sync_token`, gọi `eraseAllData()` của adapter, xóa localStorage (`lingo_live_last_backup_at`, `lingo_live_catalog_warmup_v1`, `lingo.wordLookupCache.v1`), rồi `bootstrap` lại.
- **Cổng lưu trữ**: `LocalDbAdapter.eraseAllData?()` (tùy chọn để mock cũ vẫn biên dịch). IndexedDB: xóa `settings, sessions, audioBlobs, mistakes, phrasebook, customScenarios` trong 1 transaction. SQLite (Capacitor): `DELETE` 7 bảng trong transaction + xóa file WAV + reset cache `sync_meta`.
- Export mặc định vẫn bỏ key thô (BR-22); không log key (BR-03); không `dangerouslySetInnerHTML`; không thêm dependency.

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01`: mục Settings (8 nhóm + thứ tự, Trợ năng, Vùng nguy hiểm, trạng thái copy key 4 nhánh, bộ đếm BYO, dấu sao lưu lần cuối).
- `SPEC-FUNC-01`: thêm hành vi "Xóa toàn bộ dữ liệu" (chỉ `Idle/Debrief`, BR-31) và liên kết `BR-22`.
- `SPEC-API-01`/cổng lưu trữ: `LocalDbAdapter.eraseAllData?()`.
- **`ADR-005` / `BR-35` (ghi chú sửa)**: `/api/auth/vault-key` trả khóa **do máy chủ tạo theo người dùng**, dùng làm passphrase PBKDF2 cho `encryptedKeyVault` trong D1; do đó máy chủ có thể giải mã. Đây **không** phải E2EE. Copy UI đã sửa cho đúng; chưa thiết kế lại mật mã (OD-07 vẫn mở: cân nhắc passphrase do người dùng đặt).
- `DOC-00`: thuật ngữ UI "Sao lưu", "Đồng bộ", "Xóa dữ liệu trên máy này"; tránh VAD/PTT ở copy chính.
- `CHANGELOG.md`: `feat(settings): Settings v2 — 8 nhóm, Trợ năng, Vùng nguy hiểm, copy đồng bộ trung thực`; `fix(settings): lỗi form key không còn đẩy lên banner toàn cục`.

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất) | Nội dung                                                                                  | File                                                                              |
| :----------- | :---------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| TC-UX-SET-01 | Thứ tự 8 nhóm h2 + axe không serious/critical                                             | `tests/ui/ux-v2-settings.test.tsx`                                                |
| TC-UX-SET-02 | Công tắc/radio Trợ năng, PTT, VAD ghi đúng `uxSettings`                                   | `tests/ui/ux-v2-settings.test.tsx`                                                |
| TC-UX-SET-03 | Copy key 4 trạng thái; không có "chỉ lưu cục bộ"/"đầu-cuối" khi synced                    | `tests/ui/ux-v2-settings.test.tsx`                                                |
| TC-UX-SET-04 | Model picker Evaluator/Translate/Live; lỗi form key không vào `lastAppError`              | `tests/ui/ux-v2-settings.test.tsx`, `tests/state/ux-v2-settings-store.test.ts`    |
| TC-UX-SET-05 | Xóa toàn bộ: chặn khi phiên chạy, hộp thoại, đăng xuất giữ key                            | `tests/ui/ux-v2-danger-zone.test.tsx`, `tests/state/ux-v2-settings-store.test.ts` |
| TC-UX-SET-06 | `eraseAllData` IndexedDB xóa đủ store                                                     | `tests/adapters/ux-v2-erase-all.test.ts`                                          |
| TC-UX-SET-07 | Nội dung của tôi: BYO list/xóa xác nhận/luyện, bộ đếm `1.234 / 4.000`, announcer 90%/100% | `tests/ui/ux-v2-my-content.test.tsx`                                              |
| TC-UX-SET-08 | E2E mobile: 8 nhóm, PTT/VAD bền qua reload, lỗi key trong form, Hủy xóa giữ dữ liệu       | `tests/e2e/ux-v2-settings.spec.ts` (chưa chạy)                                    |

## 4. Test của gói khác/cũ bị đỏ do hành vi mới (KHÔNG sửa, cần chủ sở hữu cập nhật; không nới assertion)

- `tests/ui/HomeAndVault.test.tsx` (CloudSync "sign out") và `tests/ui/DebriefAndLibrary.test.tsx` (SettingsScreen "triggers Google sync / sign-out"): đăng xuất nay cần bấm xác nhận `google-signout-confirm-btn` (`UX-NAV-47`); test click 1 lần.
- `tests/ui/M2Features.test.tsx` ~dòng 346: kỳ vọng bộ đếm `4,001 / 4,000` (en-US); nay `4.001 / 4.000` (`formatNumber`, `UX-XC-10`). ~dòng 1115: kỳ vọng tiêu đề BYO không có trong Settings, nay thuộc nhóm "Nội dung của tôi" (`UX-NAV-45`). `tests/e2e/m2-full-flows.spec.ts:~722`: cùng định dạng bộ đếm.
- `tests/ui/DebriefAndLibrary.test.tsx`: các assertion vắng mặt nhãn "VAD"/"Tap-to-Toggle" — nhãn mới không dùng thuật ngữ này nhưng cần rà lại ý định test.
- Không thuộc WP-2.4 (đang đỏ do WP-2.1/2.3 dở dang, chỉ ghi nhận): `tests/state/ux-v2-mic-recovery.test.ts`; `tests/ui/ux-v2-debrief-hierarchy.test.tsx`; M2Features/DebriefAndLibrary `DebriefScoreCard` ("Cannot destructure 'trustLevel' of 'viewModel'"); `npm run build` thất bại vì `DebriefScoreCard.tsx` import `DebriefDiagnosticsGrid` không còn export.

## 5. Ghi chú

- `src/ui/components/settings/ids.ts` (file nhỏ) tách `EXPORT_BACKUP_BUTTON_ID` để tránh import vòng giữa `SettingsBackupPanel` và `DangerZoneSection`.
- Ngân sách bundle: `appStore.ts` thêm 1 cờ + 1 action (wipe nạp lười qua `import('./eraseLocalData')`); các section Settings nằm trong chunk `SettingsScreen` (lazy), không vào entry. Chưa đo delta entry vì build đang hỏng do gói khác (xem §4).

## 9. Sửa sau review (lượt 2.A)

- **P1-2 "Xóa toàn bộ dữ liệu" sót dữ liệu:** thêm khóa `lingo_live_last_pushed_at` (watermark + `pendingVaultEnvelope`) vào danh sách xóa và cổng tùy chọn `CloudSyncAdapter.resetLocalState?()` (xóa map watermark/vault trong bộ nhớ; không đổi luồng mật mã), gọi từ `wipeLocalData`. Giữ lại có chủ ý: `lingo.theme.v1` (tùy chọn hiển thị đọc trước React, không chứa dữ liệu học) và `sessionStorage` của banner PWA. Test: `ux-v2-settings-store.test.ts`, `CloudSyncAdapter.test.ts` (đăng nhập lại không tái dùng watermark cũ).
- **P2-f điều khiển có UI nhưng không có nơi đọc:** `motionPreference` nay đặt `data-motion="reduce"` trên `<html>` (`App.tsx`) và `tokens.css` phản chiếu khối `prefers-reduced-motion`; `hapticsEnabled` xem `WP-2.1` §9; `drillTimeExtension` nhân hệ số cho đồng hồ Nhật ký (120 s) và 4-3-2 (180/120/90 s) qua `src/state/drillTime.ts`, KHÔNG áp Exam (`BR-05`); `durationLimitSec` lưu vẫn là giá trị danh nghĩa (schema chỉ cho 180/120/90). Gợi ý trong Cài đặt nêu đúng hai chế độ. `correctionLevel`, `celebrationsEnabled` chỉ có schema/mặc định, không có điều khiển nên không giả. Chuyển WP-2.6/2.7: Shadowing/Retell/Pronunciation chưa có đồng hồ giãn.
