# Delta WP-3.1 — Onboarding: first-run, nói thử không key, BYOK minh bạch (UX v2)

Nhánh worktree `agent-ae498aeb670aca4bc` (đã merge `claude/fervent-cray-9a3hkw` = lane 2.B). Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 3.
ID phủ: UX-NAV-08/09/10 (khối "Vì sao cần key?" + dán clipboard + kiểm định dạng)/12/37, UX-STG-30/31, UX-STG-32 (phần cần cho trial: `useMicCheck`, `WarmupCtaBar`), UX-BM-02 (OD-04), UX-BM-07 (TPM + ước tính 10 phút), UX-BM-08 (onboarding + KeyVault), UX-AV-07/08.
**Chưa làm / hoãn:** `UX-STG-32` phần `WarmupMissionBrief`/`WarmupPhraseList` (chỉ tách `useMicCheck` + `WarmupCtaBar`; thân `WarmupCard` vẫn ~1000 dòng); chuỗi tiếng Việt hardcode còn lại trong `WarmupCard.tsx` (chỉ chuyển mic-check + CTA sang `uxOnboarding`); bảng "1 phiên 10 phút ≈ N token" ở Settings (mới có dòng ở KeyVaultModal, `UX-BM-07` phần Settings); đo thật trên thiết bị (§5).

## 1. Hành vi đổi

- **Wizard thiết lập nhanh** (`src/ui/components/onboarding/FirstRunWizard.tsx`, lazy): Ngôn ngữ → Key → Trình độ → "Nói ngay". Tới `Connecting` trong **5 chạm** (chọn ngôn ngữ, "Dán từ clipboard", "Kiểm tra & Lưu Key", chọn trình độ, "Nói ngay"; mở wizard và bước AI Studio không tính). Chọn ngôn ngữ/trình độ ghi ngay bằng `selectSetupAxis`; lưu key chỉ chuyển bước, **không** tự khởi động phiên; `unlockAudioOnGesture()` là dòng đầu của click "Nói ngay" (`ADR-002`). Mọi bước có "Bỏ qua". Không ép đăng nhập Google. Không mở tự động dạng modal (xem quyết định ở §6).
- **Thẻ first-run trên Home** (`HomeScreen.tsx` + `onboarding/HomeKeyCards.tsx` **lazy**, để không vào entry): khi chưa có key, chưa có phiên nào, chưa bấm "Để sau" → thẻ "Bắt đầu nói trong 5 chạm" với [Thiết lập nhanh (variant secondary: Home chỉ có đúng 1 nút primary là "Nói ngay")] [Thêm Gemini key (`empty-key-vault-cta`)] [Nói thử không cần key] [Để sau]. Sau đó (hoặc khi đã có phiên) quay về thẻ "Kết nối key" cũ, nay kèm nút "Nói thử không cần key". Cờ "Để sau" lưu `localStorage['lingo_live_onboarding_dismissed_v1']`.
- **Nói thử không cần key** (`TryWithoutKey.tsx` lazy + `src/state/trialRecorder.ts`, OD-04): nghe câu mẫu (`speechSynthesis`), thu giọng mình, nghe lại. Dùng `TurnWavRecorder` + engine âm thanh dùng chung (không `MediaRecorder`); `initOnUserGesture()` gọi đồng bộ trong click, chỉ ghi khi `isMicGateOpen() && !isPlaying()`, trần 20 s, **0 request mạng**. Câu mẫu: en/zh/ja/ko (ngôn ngữ khác dùng en). Đóng/unmount → `cancel()` nhả mic ngay.
- **Checklist 3 bước** (`OnboardingChecklist.tsx`): Key → Trình độ → Nói 60 giây đầu; trạng thái ✓ / ● / ○ (kèm chữ cho trình đọc màn hình), mỗi bước là nút (key mở KeyVault, trình độ mở Placement, bước 3 focus nút "Nói ngay" hoặc mở KeyVault nếu thiếu key). Ẩn khi có phiên `activeSpeakingSec ≥ 60`. `FirstSessionCard` nay chỉ render checklist (giữ `data-testid="home-first-session"`); `HomeSpeakingHub` hiện checklist tới khi có phiên ≥ 60 s (`showChecklist`), còn `DailyProgress` vẫn theo "có phiên bất kỳ" như trước. "Trình độ" xong khi chọn trong wizard, có phiên `placement`, hoặc `preferredBand` đổi sau khi mở Placement từ Home (`onboardingStore.levelConfirmed`, `localStorage['lingo_live_onboarding_level_v1']`).
- **`pendingIntent`** (`src/state/onboardingStore.ts`): chạm "Nói ngay" (hero) hoặc "Vào nói" (Warm-up) khi chưa có key → lưu `{label, run}` rồi mở KeyVault. KeyVault: khi chưa có key, **focus vào ô key** (`UX-NAV-12`, `inputMode=text`); khi đã có, focus ở Đóng. Lưu xong banner "Đã lưu key." + nút **"Tiếp tục: {bài}"**; một chạm mới mới chạy `intent.run()` (đồng bộ trong click, `ADR-002`). Không có intent → nút "Xong" chỉ đóng. Đóng modal không dùng intent → xóa intent. Câu "Hoàn tất & Bắt đầu" (hứa mà không làm) đã bỏ.
- **Ô key** (`GeminiApiKeyPanel.tsx`): nút "Dán từ clipboard" (giá trị đi thẳng vào ô, không log — `BR-03`), kiểm định dạng `AIza` + 35 ký tự ngay khi gõ (`aria-invalid`, gợi ý `aria-live`; chỉ là gợi ý, server quyết định), prop `keyInputRef` để dialog đặt focus.
- **"Dữ liệu của bạn đi đâu?" 3 dòng** (`DataWhereBlock.tsx`, trong KeyVaultModal và có thể dùng lại ở nơi khác): (1) lịch sử/lỗi/WAV ở máy, không tải ghi âm lên server; (2) giọng nói và lời thoại đi thẳng tới Google bằng key của bạn; (3) free tier: Google có thể dùng nội dung để cải thiện sản phẩm và có thể có người duyệt, trả phí thì không, EEA/CH/UK áp như trả phí + link `https://ai.google.dev/gemini-api/terms`. **CÂU CHỮ ĐANG CHỜ CHỦ SẢN PHẨM/PHÁP LÝ DUYỆT (§7 D-4)**; app không còn chỗ nào ghi "100% riêng tư" (grep `src`, `index.html`, `vite.config.ts` = 0; còn ở docs, xem §2).
- **Warm-up** (`WarmupCard.tsx`, `warmup/useMicCheck.ts`, `warmup/WarmupCtaBar.tsx`): chỉ còn **1 CTA chính "Vào nói"** + link "Về trang chủ" (bỏ "Bỏ qua" và "Vào nói luôn" trùng nghĩa, `UX-STG-30`). "Vào nói" **hủy `speechSynthesis` và dừng mic-check đồng bộ** (đóng gate + yêu cầu `stopCapture`) rồi mới `startSession` trong cùng click (`UX-STG-31`). Warm-up dùng được khi chưa có key (xem câu mẫu, nghe, kiểm tra mic); chỉ bước "Vào nói" cần key: chưa có key → mở KeyVault kèm `pendingIntent` thay vì nút bị `disabled` (`UX-NAV-37`). Vẫn `disabled` khi `!isSecureContext` (kèm `LL-AUD-301`). Prop `onSkip` của `WarmupCard` bị xóa. `BR-09`: không có key thì không có REST (test spy `fetch`).
- **TPM** (`TpmGuardMeter.tsx`): thêm "≈ X phút nói" (còn lại trong hạn mức) + `aria-label` của vòng tròn trên mobile. Hằng số ở `src/core/config/speakingCost.ts`: `AUDIO_TOKENS_PER_SECOND = 25`, kèm nguồn + ngày kiểm tra `2026-12-09` và số thay thế 32 (tài liệu Gemini từng ghi cả hai; **cần xác minh lại bản hiện hành trước khi phát hành**). KeyVaultModal hiện "1 phiên 10 phút nói ≈ 15.000 token".
- i18n: toàn bộ `uxOnboarding` là **lazy** (`src/locales/vi/uxOnboarding.json` qua `src/locales/lazy/onboarding.ts`). `src/locales/index.ts` đổi 4 dòng: bỏ import tĩnh + dòng gộp eager, thêm `import type`, sửa kiểu `ViDictionary`, sửa chú thích (xung đột nhỏ khi gộp với gói khác là chấp nhận được).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01`: mục Onboarding/Home (thẻ first-run, wizard 5 chạm, trial, checklist, `pendingIntent`), mục Warm-up (1 CTA, hủy TTS/mic-check đồng bộ, dùng được khi chưa có key), mục KeyVault (focus ô key, "Tiếp tục: …", khối dữ liệu 3 dòng), mục TPM ("≈ X phút nói").
- `SPEC-FUNC-01`: UC mới "Nói thử không cần key" (local, 0 REST); `BR-07` áp dụng cho trial; ghi `pendingIntent` không tự khởi động (`ADR-002`).
- `SPEC-API-01`/kiến trúc: `src/state/trialRecorder.ts` dùng `TurnWavRecorder` + `AudioEngineAdapter`, không `MediaRecorder`.
- **`docs/01-product-prd.md` §1 (và mọi chỗ còn "100% riêng tư")**: thay bằng mô tả 3 dòng ở trên (UX-AV-07). Chưa sửa trong gói này vì là tài liệu chia sẻ.
- `DOC-00`: thuật ngữ "Nói thử", "Thiết lập nhanh", "phút nói".
- `CHANGELOG.md`: `feat(onboarding): wizard thiết lập nhanh 5 chạm, nói thử không cần key, checklist 3 bước, pendingIntent sau khi lưu key`; `feat(settings): dán key từ clipboard + kiểm định dạng; khối "Dữ liệu của bạn đi đâu?" 3 dòng`; `fix(warmup): một CTA "Vào nói", hủy TTS và mic-check đồng bộ trước khi vào phiên`; `feat(stage): TPM kèm "≈ X phút nói"`.
- `PROJECT_STATE.md`: ghi D-4 chưa duyệt; OD-04 đã triển khai.

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất) | Nội dung                                                                                                                                               | File                                                                      |
| :----------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ |
| TC-UX-ONB-01 | Trial: `initOnUserGesture` đồng bộ trong `start()`; ghi chỉ khi gate mở và `!isPlaying()`; phát lại clip; 0 `fetch`/`WebSocket`; không `MediaRecorder` | `tests/state/ux-v2-trial-recorder.test.ts`                                |
| TC-UX-ONB-02 | Wizard đúng 5 chạm tới `startSession`, `initAudio` trước `startSession`, lưu key không tự start; "Bỏ qua" mọi bước; không log key; axe                 | `tests/ui/ux-v2-first-run.test.tsx`                                       |
| TC-UX-ONB-03 | Checklist ✓/●/○, bước là nút, ẩn khi phiên ≥ 60 s; thẻ first-run; không "100% riêng tư"; UI trial local                                                | `tests/ui/ux-v2-first-run.test.tsx`                                       |
| TC-UX-ONB-04 | KeyVault: focus ô key / Đóng; `pendingIntent` chạy bằng chạm mới; "Xong"; xóa intent khi đóng; 3 dòng dữ liệu + link điều khoản                        | `tests/ui/ux-v2-keyvault-intent.test.tsx`                                 |
| TC-UX-ONB-05 | Warm-up: 1 CTA; "Vào nói" hủy TTS + mic-check trước `startSession`; chưa key → KeyVault + intent, 0 `fetch`; TPM "≈ X phút nói"                        | `tests/ui/ux-v2-warmup.test.tsx`                                          |
| TC-UX-ONB-06 | `speakingCost` quy đổi + nguồn/ngày                                                                                                                    | `tests/core/ux-v2-speaking-cost.test.ts`                                  |
| TC-UX-ONB-07 | E2E: wizard ≤ 5 chạm tới `Connecting` (mock Gemini); trial 0 request Google; "Nói" khi chưa key → lưu → "Tiếp tục"; Warm-up 1 CTA                      | `tests/e2e/ux-v2-first-run.spec.ts` (**chưa chạy**: cổng 4173 dùng chung) |

## 4. Test cũ đã sửa cùng gói (hành vi mới thuộc file của gói)

- `tests/ui/HomeAndVault.test.tsx`: Warm-up nay 1 CTA "Vào nói" (không "Vào nói luôn"/"Bỏ qua"), không `disabled` khi thiếu key (mở KeyVault + intent); bỏ prop `onSkip`.
- `tests/ui/ContrastTokens.test.tsx`: nút trong banner lưu key là "Xong" (`key-vault-done-btn`), vẫn kiểm cặp token `--on-success`/`--state-success-solid`.
- `tests/e2e/m1-core-flows.spec.ts` dòng ~323: Warm-up "Bỏ qua" → "Vào nói".

## 5. Việc cho gói/người khác (KHÔNG sửa vì ngoài file sở hữu)

- E2E còn bấm "Bỏ qua" của Warm-up, cần đổi thành `getByRole('button', { name: 'Vào nói', exact: true })`: `tests/e2e/ux-v2-nav.spec.ts:125`, `tests/e2e/ux-v2-stage-desktop-dock.spec.ts:39`, `tests/e2e/ux-v2-stage-mic.spec.ts:46`.
- `tests/e2e/m1-core-flows.spec.ts` ~dòng 290/322 vẫn dùng nút "Warm-up 30s" và `getByLabel('Chế độ')` của Home cũ (đã vỡ từ WP-2.8, không do gói này): cần chuyển sang `setHomeAxes` và lối vào Warm-up mới.
- Đụng file ngoài danh sách sở hữu (tối thiểu, để `pendingIntent` hoạt động): `src/ui/components/m4/HomeSpeakingHub.tsx` (WP-3.3 sở hữu ở lượt này): `guardedStart` nhánh `no_key` gọi `setPendingIntent`, thêm `showChecklist` (`activeSpeakingSec < 60`), `<FirstSessionCard />` bỏ prop. `tests/ui/ux-v2-home.test.tsx` (WP-2.8): `getByTestId('empty-key-vault-cta')` → `await findByTestId` vì thẻ key nay lazy. `src/ui/components/home/FirstSessionCard.tsx` (không gói nào sở hữu ở 3.A) thành vỏ mỏng quanh `OnboardingChecklist`. Khi gộp với WP-3.3 chỉ cần giữ 3 chỗ này. Khóa `uxHome.first.step1..3` không còn dùng, xóa ở `WP-3.5`.
- Hạ tầng dev: có agent khác để lại symlink `node_modules/node_modules -> .../agent-a36a.../node_modules` trong `node_modules` dùng chung, làm vitest nạp hai bản React (lỗi "Invalid hook call"/`useCallback` null); đã xóa symlink đó (chỉ symlink). Người tích hợp nên kiểm tra không còn tái diễn.
- Cần thiết bị thật (§6 plan): iOS Safari — `AudioContext` resume trong click "Nói thử"/"Nói ngay"/"Tiếp tục"; `navigator.clipboard.readText()` (iOS hỏi quyền dán, Firefox không hỗ trợ → hiện gợi ý dán thủ công); chất lượng thu/nghe lại trên loa ngoài (echo khi nghe lại bản của mình ngay sau khi thu, mic gate đã đóng); `speechSynthesis` thiếu giọng ja/ko/zh (trial chỉ phát im lặng, chưa báo "thiết bị chưa có giọng").

## 6. Quyết định/đánh đổi cần người duyệt

- Wizard **không tự mở dạng modal** ở lần chạy đầu: nhiều spec E2E/unit hiện có khởi động ở Home trống key và sẽ bị chặn bởi dialog + `inert`. Thay bằng thẻ first-run nổi bật trên Home (lần đầu) có nút mở wizard. Nếu muốn tự mở, thêm cờ vào `HomeScreen` và cập nhật `seedActiveKeyViaUi`.
- Thẻ first-run giữ `data-testid="empty-key-vault-cta"` cho nút "Thêm Gemini key" để helper E2E `seedActiveKeyViaUi` vẫn chạy.
- Số token/giây (25 hay 32) và câu chữ free tier (D-4) cần chủ sản phẩm xác nhận trước khi phát hành.

## 7. Số đo bundle (`npm run build && npm run check:bundle`, gzip-9)

| Chunk (gzip-9)                         | Trước (sau merge lane B) |                    Sau |                                    Trần |
| :------------------------------------- | -----------------------: | ---------------------: | --------------------------------------: |
| Entry `index-*.js`                     |                143.168 B | **143.599 B (+431 B)** | hạn mức gói +512 B; trần cứng 159.970 B |
| Tổng check-bundle (entry + theme-boot) |                143.651 B |              144.082 B |                               184.320 B |
| `StageScreen`                          |                 27.007 B |               27.150 B |                                30.720 B |
| `WarmupScreen`                         |                  7.698 B |                7.753 B |                                       — |

Wizard, trial, `HomeKeyCards`, checklist và toàn bộ `uxOnboarding` đều lazy; phần vào entry là `onboardingStore`, state/effect trong `HomeScreen`.

## 8. Kết quả lệnh

`npx tsc --noEmit` sạch; `npx eslint` 0 error (108 warning tiếng Việt hardcode có sẵn); `node scripts/check-locales.mjs` OK (0 thiếu); `npm run build && npm run check:bundle` OK; vitest: mọi test của gói xanh. Khi chạy toàn bộ với 4 worker có vài test timeout lẻ do tải (wavEncoder "large buffers" đỏ cả trước khi sửa; `ux-v2-app-nav`, `M4CatalogHome` AI exam) nhưng xanh khi chạy riêng. Playwright **chưa chạy** (cổng 4173 dùng chung).
