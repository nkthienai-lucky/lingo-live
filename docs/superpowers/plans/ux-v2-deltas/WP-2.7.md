# Delta WP-2.7 — IA 4 tab, lịch sử điều hướng & Back, tab Khám phá (UX v2)

Nhánh `worktree-agent-a9fe33a30fad3b6ac`. Người tích hợp gộp các mục dưới vào tài liệu thật ở cổng 2.
ID phủ: UX-NAV-01/02/03/04/05/06/07, UX-NAV-23/26/27/28/29 (Kho)/30/32/33/35/40/41, UX-XC-40. **Hoãn sang `WP-3.3` (điểm tách đã cho phép):** `UX-NAV-31` (index nhẹ `catalog-index.json`; phần "chỉ tải khi mở Khám phá" đã có, xem §1) và `UX-NAV-34` (sheet "Tạo thêm bằng AI"; ô gợi ý + nút `+10` vẫn là hàng inline trong Kho). **Không làm:** `UX-NAV-49`.

## 1. Hành vi đổi

- **IA 4 tab** `Nói · Khám phá · Ôn tập · Cài đặt` (`OD-05`): thanh dưới `< lg` (nhãn `text-xs` = 12px, icon 20px, ô cao `min-h-12`), thanh dọc cố định bên trái `>= lg` (`lg:pl-20` trên khung màn hình; ẩn khi Stage/Warmup gọn). Header chỉ còn logo + trạng thái: nút theme `max-sm:hidden` (`UX-NAV-06`), nút "Đăng nhập" chỉ hiện khi có ≥ 1 phiên (`UX-NAV-05`, `BR-35`). Tab Khám phá/Ôn tập/Cài đặt khóa khi `Connecting…Reconnecting/Evaluating`; tab Nói khóa như cũ (không khóa khi `Evaluating`). `data-testid="nav-tab-<id>"`; `aria-label` là nhãn tab.
- **Tên màn hình:** `AppScreen` giữ `'library'` để tương thích; **map `library → review`** ở `canonicalScreen` (`src/ui/nav/navScreens.ts`): App render/nhấn mạnh tab/tiêu đề theo màn chuẩn hóa; `appStore.setActiveScreen('library')` và `?screen=library` vẫn lưu `'library'` (test cũ không đổi), `openLibraryTab()` nay đặt `'review'`. Hợp đồng với `WP-2.8`: Home gọi `setActiveScreen('explore')` ("Đổi bài") — có test.
- **`ExploreScreen`** (lazy): 3 tab ARIA cuộn ngang một hàng — _Kho tình huống_ (`CatalogBrowser`), _Lộ trình_ (`StudyPathPanel`), _Đề thi_ (danh sách `selectAllExamsForLanguage`, nút "Chọn đề" → `selectSetupAxis({language, track:'exam', band, examId})` + toast, nút "Mở tab Nói"). Tab đang mở lưu ở `uiEphemeralStore.exploreTab`.
- **`ReviewScreen`** (lazy) = nội dung `LibraryScreen` cũ đổi tên (`LibraryScreen.tsx` còn lại là alias re-export, để test/import cũ chạy): tiêu đề "Ôn tập"; 4 tab Sổ lỗi · Cụm câu · Tiến độ · Lịch sử thành một hàng cuộn ngang (`UX-NAV-41`). **Chưa gỡ** sub-tab "Lộ trình 15 bài" khỏi tab Tiến độ (`UX-NAV-40` làm một nửa: Lộ trình đã có ở Khám phá, bản cũ còn để `DebriefAndLibrary`/`M4SpeakingModes` không phải sửa) → `WP-3.3`/`3.5` gỡ cùng lúc sửa 2 test đó và `m3`/`m4` E2E (`getByRole('button', {name: /Lộ trình 15 bài/})`).
- **Lịch sử & Back** (`UX-NAV-01`, `UX-XC-40`): `src/ui/nav/NavHistory.ts` (không router, không thư viện). Rời Nói sang tab → `pushState({llScreen, llDepth})`; tab ↔ tab → `replaceState` (nên Back từ mọi tab về **Nói**); Stage/Warmup/Debrief tự đẩy một mục. Mở thẳng một tab bằng deep link → đặt `home` bên dưới. Thứ tự ưu tiên khi Back: (1) `closeTopDialog()` (stack của `useDialogFocus`, qua `closeTopModal` trong `ModalShell.tsx`); (2) `SessionState ∈ {Connecting, SetupPending, Ready, Reconnecting}` → **mở `BackEndConfirm`** ("Rời khỏi buổi nói?" — Ở lại / Kết thúc buổi nói), mục lịch sử được đẩy lại để ngăn xếp luôn khớp màn hình; `Evaluating` → bỏ qua; (3) còn lại → màn đích (đích `stage/warmup/debrief` rỗng → Nói). **Back không gọi `endSession`, không reload** (`BR-31`): chỉ nút xác nhận trong dialog mới gọi `endSession()`. Có test.
- **Android (Capacitor):** `src/ui/nav/useBackButton.ts` + `capacitorBack.ts` đăng ký `backButton` (cùng danh sách ưu tiên; `canGoBack ? history.back() : exitApp()`), chỉ khi `import.meta.env.VITE_TARGET === 'capacitor'` — build web loại bỏ cả nhánh `import()` (kiểm bằng `check-bundle`: 0 chuỗi `@capacitor` trong entry; build `capacitor` thử trong scratchpad sinh chunk `capacitorBack-*.js`). **Đã thêm `@capacitor/app@^7.1.2` vào `package.json`/`package-lock.json`** (`npm install` chạy được trong worktree). Native cần `npx cap sync` (xem §6).
- **`NavLayer`** (`src/ui/nav/NavLayer.tsx`): lazy, giữ `NavHistory` + `BackEndConfirm` + `useBackButton` ngoài entry. `goToTab` (đặt lại phiên `Warmup/ErrorFallback/Debrief` về Idle rồi `setActiveScreen`) ở `src/ui/nav/goToTab.ts`.
- **Deep link** (`src/ui/nav/deepLinks.ts`, nạp động từ `refreshGoogleAuth`): `?screen=settings|library|review|explore|home`, `?tab=speak|home|explore|review|settings|library` hoặc id tab Library (`mistakes|phrasebook|progress|history` → màn Ôn tập + tab đó), `?level=B1&q=…` (mặc định màn Khám phá), `?situation=<id>`. **Chỉ chọn sẵn, không tự bắt đầu phiên** (`ADR-002`): `?situation` đặt `pendingSituationId`, `CatalogBrowser` đổi cấp, `selectCatalogSituation(id, null)` rồi xóa cờ. Các tham số bị xóa khỏi URL sau khi áp. Tham số không nhận ra bị bỏ qua (kể cả `constructor`).
- **Manifest PWA** (`vite.config.ts`): `shortcuts` "Nói ngay" (`/?tab=speak`) và "Ôn lỗi" (`/?screen=review&tab=mistakes`) — cả hai chỉ mở màn, không bắt đầu phiên.
- **Bộ nhớ tạm UI** (`src/state/uiEphemeralStore.ts`, không ghi IndexedDB, không sync): cấp/lĩnh vực/trạng thái/từ khóa/phạm vi/trang của Kho + `exploreTab` + `scrollY` Khám phá/Ôn tập (`useRememberedScroll`, đọc `scrollY` trong cleanup của layout effect trước khi DOM bị gỡ). `App` không cuộn lên đầu khi vào Khám phá/Ôn tập (các màn tự khôi phục).
- **`CatalogBrowser`:**
  - Cấp mặc định = `mapBandToCatalogLevel(preferredLanguage, preferredBand)` ngay lần mount đầu; đổi ngôn ngữ/band thì về mặc định mới (ngữ cảnh `"<lang>|<band>"` lưu cùng cấp). `UX-NAV-26` (trước đó là A1).
  - Gõ từ khóa → tìm **mọi cấp** (sắp theo cấp rồi số thứ tự), chip bật/tắt "Chỉ cấp B1" (`aria-pressed`, hiện ✕ khi đang ghim) (`UX-NAV-27`); so khớp không dấu (`foldForSearch`: NFD, bỏ dấu kết hợp, `đ→d`, NFC lại để Hangul/kana không bị tách).
  - Rỗng: "Xóa bộ lọc", "Tìm ở mọi cấp" (khi đang ghim cấp), "Tạo 10 tình huống AI về “{query}”" (`generateAiCatalogBatch` với `topicHint` = từ khóa) (`UX-NAV-28`).
  - Lỗi tải: khối `role="alert"` + nút **Thử lại**; copy riêng khi `navigator.onLine === false`; **không hiện chuỗi lỗi thô/mã `LL-*`** (`UX-NAV-29`). Tải: skeleton 6 thẻ có chữ `sr-only` "Đang tải kho tình huống..." (`UX-NAV-30`).
  - Đổi trang → `scrollIntoView` về đầu lưới (tôn trọng `prefers-reduced-motion`) (`UX-NAV-32`).
  - Xóa tình huống AI → snackbar "Đã xóa tình huống AI #105 · Hoàn tác" 5 giây; action mới `appStore.restoreCustomScenario(record)` (xóa `deletedAt`, lưu lại, đưa vào danh sách) (`UX-NAV-33`).
  - Thẻ "Nói ngay" dùng `recommendedModes[0]` nếu là `roleplay`/`coach`, ngược lại `selectedMode` nếu thuộc hai chế độ đó, ngược lại `roleplay` (debate/interpret/drill… cần cấu hình riêng nên không tự chạy từ thẻ); chip chế độ nằm **trong nút** (`catalog-start-mode-<id>`). Bỏ huy hiệu "Chế độ:" toàn cục ở tiêu đề Kho (`UX-NAV-23`).
  - Số tình huống tính từ dữ liệu đã tải (`staticCatalog.length`); chưa tải thì dùng câu không có số, hết chuỗi cứng "2.900+" (`UX-NAV-35`).
- Catalog chỉ nạp khi `CatalogBrowser` mount: ở Khám phá hoặc ở Home **cho tới khi `WP-2.8` gỡ thẻ Kho khỏi `HomeScreen`** (`HomeScreen.tsx:190` còn mount nó — file của 2.8).

## 2. Mục cần sửa trong tài liệu

- `SPEC-UX-01`: IA 4 tab (bottom bar `< lg`, rail `>= lg`, nhãn ≥ 12px), header tối giản, Back (thứ tự ưu tiên ở §1), Khám phá/Ôn tập, trạng thái rỗng/lỗi/tải của Kho, skeleton, snackbar Hoàn tác.
- `SPEC-P4-M4` §3.2 (4 mục điều hướng: Trang chủ / Kho / Thư viện & Tiến độ / Keys → **Nói / Khám phá / Ôn tập / Cài đặt**); **số lượng tình huống**: `PROJECT_STATE.md:81` ("2,400 … `A0..C1`") và mọi chỗ "2.800/2.900+" → đếm từ dữ liệu (`en-catalog.json` 700 mục `A0..C2`; tổng 4 ngôn ngữ 2.900 theo `validate:packs`), cấp `A0..C2` (`UX-NAV-35`, phần tài liệu chờ cổng 2).
- `SPEC-API-01`/`SPEC-FUNC-01`: deep link `screen/tab/level/q/situation` (chỉ chọn sẵn, không tự bắt đầu — `ADR-002`), Back & `BR-31`; thêm mục "Hardware Back (Capacitor)" cạnh `ports.ts`.
- `SPEC-OPS-01`: manifest `shortcuts`; phụ thuộc `@capacitor/app` (cần `npx cap sync` khi build native).
- `docs/PROJECT_STATE.md`: ghi `FR` IA/Back; `UX-NAV-31`, `UX-NAV-34` hoãn `WP-3.3`.
- `CHANGELOG.md`: `feat(nav): IA 4 tab Nói/Khám phá/Ôn tập/Cài đặt, history + Back (BR-31-safe), Android hardware Back`; `feat(catalog): mở theo band, tìm mọi cấp không dấu, trạng thái lỗi/rỗng/tải, Hoàn tác xóa`; `fix(catalog): thẻ Nói ngay dùng chế độ khuyến nghị thay vì chế độ ẩn`; `feat(pwa): shortcuts "Nói ngay" và "Ôn lỗi"`.
- `docs/superpowers/plans/…-implementation.md`: §0.3(c) → xong; §0.5 #13 (`UX-NAV-49`) vẫn để; thêm tên màn `'explore'`/`'review'` và map `library → review` vào hợp đồng §4.1.

## 3. Test case mới (đề xuất cho `SPEC-QA-01`)

| TC (đề xuất) | Nội dung                                                                                                                                      | File                                 |
| :----------- | :-------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------- |
| TC-UX-NAV-01 | Push khi rời Nói, replace tab↔tab, Back về Nói, deep link tab đặt Nói bên dưới                                                                | `tests/ui/ux-v2-nav-history.test.ts` |
| TC-UX-NAV-02 | Back: đóng dialog trước; phiên chạy → hỏi, không `endSession`, không reload; `Evaluating` bỏ qua                                              | `tests/ui/ux-v2-nav-history.test.ts` |
| TC-UX-NAV-03 | `backButton` Capacitor chỉ đăng ký khi native (loader mock), gỡ khi unmount, gỡ listener về muộn; không `@capacitor` ngoài `capacitorBack.ts` | `tests/ui/ux-v2-nav-history.test.ts` |
| TC-UX-NAV-04 | Parser deep link + `shortcuts` manifest khớp parser                                                                                           | `tests/ui/ux-v2-nav-history.test.ts` |
| TC-UX-NAV-05 | App: 4 tab đúng thứ tự, nhãn ≥ 12px, header tối giản, `library → review`, `setActiveScreen('explore')`                                        | `tests/ui/ux-v2-app-nav.test.tsx`    |
| TC-UX-NAV-06 | App: Back khi `Ready` mở xác nhận, "Ở lại" giữ phiên, chỉ "Kết thúc buổi nói" gọi `endSession`                                                | `tests/ui/ux-v2-app-nav.test.tsx`    |
| TC-UX-NAV-07 | Deep link `?tab=explore&level&q&situation` chỉ chọn sẵn (không `startSession`); `?screen=library&tab=history`                                 | `tests/ui/ux-v2-app-nav.test.tsx`    |
| TC-UX-CAT-01 | Kho mở theo band; đổi band; tìm mọi cấp + chip; tìm không dấu                                                                                 | `tests/ui/ux-v2-catalog.test.tsx`    |
| TC-UX-CAT-02 | Rỗng (3 hành động), skeleton 6 thẻ, lỗi + Thử lại + copy offline (không lộ chuỗi thô)                                                         | `tests/ui/ux-v2-catalog.test.tsx`    |
| TC-UX-CAT-03 | Bộ lọc/trang giữ sau remount; `scrollIntoView` khi đổi trang; số tình huống từ dữ liệu; chế độ thẻ; Hoàn tác 5s; `?situation` chỉ chọn        | `tests/ui/ux-v2-catalog.test.tsx`    |
| TC-UX-NAV-08 | E2E mobile: bottom bar 4 tab, Back về Nói, deep link, Back khi phiên chạy (chưa chạy)                                                         | `tests/e2e/ux-v2-nav.spec.ts`        |
| TC-UX-CAT-04 | E2E mobile: cấp B1, tìm không dấu, rỗng, giữ bộ lọc, lỗi tải + thử lại (chưa chạy)                                                            | `tests/e2e/ux-v2-catalog.spec.ts`    |

## 4. Test/file của gói khác phải đổi cùng gói (đã sửa, chỉ đổi nhãn/fixture — không nới assertion)

- Nhãn tab: `tests/ui/DebriefAndLibrary.test.tsx` ("Thư viện"→"Ôn tập", `/Trang chủ/`→"Nói"), `tests/ui/StageScreen.test.tsx:2030` ("Trang chủ"→"Nói"); E2E: `m1-core-flows` (gói này), cùng `m2-full-flows:362`, `m3-advanced-modes:473`, `m4-catalog-speaking:294` (**file của WP-2.8**), `m4-speaking-modes:354` (**WP-2.6**), `ux-v2-a11y-smoke:56`, `helpers/mockGemini.ts:334` → `getByRole('button', {name: 'Nói' | 'Ôn tập', exact: true})`. Mỗi chỗ chỉ đổi một dòng; nếu xung đột khi gộp, áp lại bằng `sed "s/{ name: 'Trang chủ' }/{ name: 'Nói', exact: true }/; s/{ name: 'Thư viện' }/{ name: 'Ôn tập', exact: true }/"`.
- `tests/ui/M4CatalogHome.test.tsx`: `beforeEach` đặt `preferredBand: 'A1'` (fixture toàn A1; Kho nay mở theo band, mặc định `B1`) và gọi `resetUiEphemeralStoreForTesting()`.
- `tests/locales/ux-v2-lazy-fragments.test.ts`: sanity check chờ `ReviewScreen.tsx` + `ExploreScreen.tsx` thay vì `LibraryScreen.tsx`.
- `src/locales/index.ts`: `uxNav` chuyển **eager → lazy** (`src/locales/lazy/nav.ts`, nạp bởi `ExploreScreen`/`ReviewScreen`/`CatalogBrowser`/`BackEndConfirm`) để 3 KB chuỗi Kho không vào entry. `src/ui/components/ModalShell.tsx`: thêm `closeTopModal()` bọc `closeTopDialog` (để `useDialogFocus` **không** bị tách khỏi chunk `ModalShell`, vì tách ra làm `mapDeps` của `StageScreen` dài thêm 14 byte và vượt trần 30 KiB của Stage).
- Chuỗi cũ không còn dùng (`WP-3.5` xóa): `nav.home`, `nav.library`, `screens.library.title`, `screens.library.subtitle` (còn được `tests/locales/i18n.test.ts` và snapshot tham chiếu — xóa phải sửa hai chỗ đó).

## 5. Ngân sách bundle

- Entry JS web: 154 378 B → 155 146 B gzip-9 (**+768 B = +0,75 KiB**, trần +1,0 KiB). Cách giữ: `NavHistory`/`BackEndConfirm`/`useBackButton` ở chunk `NavLayer` (lazy); parser deep link nạp động; `uiEphemeralStore` chỉ nằm trong chunk màn; `uxNav` lazy; `ExploreScreen`/`ReviewScreen` lazy. `StageScreen` chunk 30 703 B (trần 30 720 B; dư 17 B — rất sát, mọi thay đổi `mapDeps` của Stage sẽ làm vượt; baseline 30 711 B).
- `npm run check:bundle`: OK; không có `@capacitor`/`backButton` trong chunk web.

## 6. Cần xác minh trên thiết bị thật / việc còn lại

- Android 12–15 (Capacitor): `npx cap sync android` rồi thử Back ở Nói/tab/modal/Stage; xác nhận hộp thoại hiện và phiên không mất; Back ở Nói thoát app (`UX-XC-40`, §6 D2).
- Chrome Android PWA đã cài: cử chỉ vuốt Back khớp ngăn xếp; shortcuts hiện ở menu giữ icon.
- iOS Safari: vuốt cạnh trái khi đang phiên → hộp thoại, không mất phiên. Thanh dọc `lg` và `inert` khi mở KeyVault chưa kiểm bằng mắt.
- E2E `ux-v2-nav`, `ux-v2-catalog` **chưa chạy** (môi trường không có trình duyệt Playwright); 7 file E2E cũ chỉ đổi nhãn tab.
- Chưa làm: gom kết quả tìm theo cấp (tiêu đề nhóm), sắp xếp Đề xuất/Số thứ tự/Chưa nói trước (`UX-NAV-27` một phần), ô nhảy trang, sub-tab `radar` của `openLibraryTab` (`UX-NAV-40`), FAB "Nói ngay" (`UX-NAV-04` phần tùy chọn), `WP-3.3` `UX-NAV-31`/`34`. `AiExamGeneratorModal` còn giữ bảng `DEFAULT_BAND_BY_EXAM_TYPE` riêng (nay có bản dùng chung trong `catalogDisplay.ts`; `WP-2.8` có thể gộp).
