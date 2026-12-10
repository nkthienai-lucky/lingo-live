# WP-3.9 — Bản dịch giao diện tiếng Anh, chọn được lúc chạy (`D-5`, `UX-XC-20`) (delta)

Nhánh làm việc: `worktree-agent-a57bcc9dd73e383ef`. Chỉ sửa tài liệu liên quan locale (`ui-ux-spec` §5, `interface-and-protocol-spec` §2.3, `qa-and-test-spec` `TC-90`, `sdlc-and-cicd-spec` bước 1b, `00-glossary`, `OPEN-ITEMS` C-05, `CHANGELOG`); **không** sửa `PROJECT_STATE.md` (người tích hợp cập nhật dòng `D-5`).

## 1. Quyết định

`D-5` = **làm**: ra mắt bản dịch tiếng Anh đầy đủ cho chữ giao diện (`t()`), chọn được ở **Cài đặt › Giao diện › Ngôn ngữ giao diện** (*Tiếng Việt* / *English*). Mặc định vẫn là `vi`. **Không dịch**: nội dung bài học (`public/packs`, tiêu đề tình huống/lộ trình/đề), nhãn nghĩa tiếng Việt `*Vi` nằm trong code, lời nhắc hệ thống gửi AI, chữ AI tự sinh.

## 2. Thiết kế

| Mảnh | Nơi | Vai trò |
| :--- | :--- | :--- |
| Từ điển | `src/locales/en/*.json` | 31 fragment, **cùng tên file, cùng khóa, cùng `{{var}}`** với `src/locales/vi/` (1.728 khóa `vi` → 1.754 khóa `en`; 26 khóa dư là dạng số nhiều `_one`) |
| Phần eager | `src/locales/en.ts` | Cùng tập fragment mà `index.ts` import cho `vi` (13 file) — `LOCALE_LOADERS.en = () => import('./en')` |
| Phần lazy | `src/locales/en-lazy.ts` | 18 fragment mà `vi` nạp qua `src/locales/lazy/*` — `LOCALE_LAZY_LOADERS.en = () => import('./en-lazy')`; một chunk duy nhất, tải song song với phần eager |
| Hạ tầng | `src/locales/index.ts` | `registerLocaleFragment(fragment, locale = 'vi')`, `loadLocale(locale, { waitForLazy })`, `subscribeLocale`, `getLocaleVersion`, `isUiLocale`, `SUPPORTED_UI_LOCALES` |
| Khởi động/lưu | `src/locales/uiLanguage.ts` | Bản sao `localStorage['lingo.locale.v1']`, `prepareBootLocale()`, `applyUiLanguage()`, `resolveUiLanguage()` |
| Cài đặt | `AppSettings.uiLanguage?` + `appStore.setUiLanguage()` + `AppearanceSection` | Lưu qua `updateSettings`; zod lenient; allow-list backup |
| Vẽ lại | `App.tsx` | `useSyncExternalStore(subscribeLocale)`; `key` màn hình = `<screen>:<localeVersion>`; `document.documentElement.lang`; đối chiếu `settings.uiLanguage` sau `bootstrap` |

### 2.1. Vì sao hai chunk (eager/lazy) và không dùng top-level `await` trong module đăng ký lazy

Module `src/locales/lazy/*.ts` được ~40 file UI import dạng `import '…/lazy/x'` (hiệu ứng phụ, đồng bộ). Cho chúng `await` một `import()` theo locale cần `build.target >= es2022` (đổi mức hỗ trợ trình duyệt) và biến mọi importer thành bất đồng bộ. Thay vào đó phần lazy của `en` được tải **trước khi kích hoạt** khi người dùng tự đổi (`waitForLazy: true`, không chớp tiếng Việt), và **song song** khi khởi động (`waitForLazy: false`); trong khoảng chờ `t()` rơi về `vi` theo khóa (không bao giờ ra khóa thô), rồi `registerLocaleFragment(..., 'en')` báo `subscribeLocale` để vẽ lại. Các module đăng ký `vi` không đổi, nên mọi test đồ thị import hiện có vẫn đúng.

### 2.2. Khởi động

1. `main.tsx`: `prepareBootLocale()` đọc `lingo.locale.v1`. `null`/`vi` → mount đồng bộ như trước (đường mặc định không đổi). `en` → chờ phần eager (≈ `5,5 KB` gzip) tối đa `3 s` rồi mount; quá hạn thì mount `vi` và tự chuyển khi tải xong.
2. Sau `bootstrap`, `App` so `resolveUiLanguage(settings)` với `getLocale()`: khác thì `applyUiLanguage(…, { waitForLazy: false })` — phủ cả khôi phục sao lưu và đồng bộ từ máy khác.
3. Bản sao `lingo.locale.v1` **giữ nguyên** khi *Xóa dữ liệu trên máy này* (như `lingo.theme.v1`); sau khi xóa, `settings.uiLanguage` trống → `App` đưa giao diện về `vi` và cập nhật bản sao.

## 3. Số liệu (build `web`, `npm run build && npm run check:bundle`)

| Chỉ số | Trước (`HEAD`) | Sau |
| :--- | :--- | :--- |
| Entry JS `index-*.js` (gzip-9) | `111.803 B` | `112.513 B` (**+710 B**: `subscribeLocale`, `loadLocale` hai pha, `setUiLanguage`, boot) |
| Tổng entry kiểm bởi `check-bundle` (kèm `theme-boot.js`) | `112.286 B` | `112.996 B` (trần `184.320 B`; mục tiêu UX v2 `159.970 B`) |
| Chunk `en-*.js` (eager, gzip-9) | — | `5.526 B` (tải khi chọn/khôi phục `en`) |
| Chunk `en-lazy-*.js` (gzip-9) | — | `25.954 B` |
| Chuỗi `en` trong entry | — | `0` (`check-bundle` thêm kiểm `en.ts`/`en-lazy.ts`) |

Người dùng `vi` không tải hai chunk `en` ở runtime; chúng **có** nằm trong precache của Workbox (offline-first), tức thêm `~31 KB` gzip lúc cài Service Worker lần đầu (tải nền, không chặn).

## 4. Kiểm tra tự động

- `scripts/check-locales.mjs`: `en` thiếu khóa (`missing`), dư khóa (`extra`, trừ `<key>_one…` của khóa `vi` có sẵn) hay lệch `{{var}}` (`placeholders`) → thoát mã `1`, đúng cả khi `--strict`.
- `scripts/check-bundle.mjs`: marker dài nhất của từng fragment `en` phải **vắng** ở mọi chunk entry và **có** ở chunk khác.
- `tests/locales/en-locale.test.ts` (15): cùng tập file; tách eager/lazy giống `vi`; khóa/`{{var}}` khớp; không rỗng, không còn dấu tiếng Việt (trừ tên `Tiếng Việt`); mọi `messageKey` của `AppError` có trong `en`; nạp trễ; fallback `vi` khi phần lazy chưa về rồi vẽ lại; số nhiều; khôi phục khi khởi động (kể cả quá hạn `3 s`); loader lỗi giữ nguyên `vi`.
- `tests/ui/ui-language-switch.test.tsx` (4): bộ chọn đổi cả trang (kể cả khối lazy), lưu `settings.uiLanguage` + bản sao, lỗi tải thì giữ ngôn ngữ cũ + báo, `App` áp dụng cài đặt đã lưu/đến muộn, `<html lang>`.
- `tests/core/ui-language-settings.test.ts` (4): schema (null/lạ), backup, sync envelope.
- `tests/e2e/ux-v2-en-locale.spec.ts` (`chromium` + `mobile-chromium`): đổi sang *English*, tiêu đề/nav/Home/Cài đặt/Ôn tập bằng tiếng Anh, không khóa thô, không chữ Việt (trừ tên ngôn ngữ và tiêu đề bài trong `public/packs`), focus trở về bộ chọn, sống sau reload, đổi lại *Tiếng Việt*.

## 5. Dịch thuật

Một người dịch (agent) viết tay từng fragment theo `DOC-00` §4.1 (xem cặp thuật ngữ ở `SPEC-UX-01` §5). Câu chữ ngắn, giọng sản phẩm; chỗ nói về hỗ trợ tiếng Việt cho người mới (A0) vẫn đúng ý trong UI tiếng Anh (người học vẫn là người Việt: nghĩa/dịch hiển thị bằng tiếng Việt, `rescuePlaceholder` nhắc nhập tiếng Việt). **Chưa có người bản ngữ duyệt** — ghi ở `OPEN-ITEMS` C-05.

## 6. Hạn chế đã biết (không chặn)

- **Đã đóng (bổ sung sau `WP-3.9`)**: thông điệp OAuth trong `appStore.ts`, `StudyPathPanel` (tên chặng, lỗi key/HTTPS), `WarmupCard` (nhãn câu mẫu/câu mở đầu), mục tiêu + tiêu đề debate trong `sessionStore.ts`, `catalogDisplay.ts` (nhãn lĩnh vực, A0 tiếng Trung, loại đề `AiExamGeneratorModal` qua `examTypeOptions.ts`), tên ngôn ngữ dựng sẵn (`formatLanguageName`), `DailySpeakingPlanner`/`launchPlanItem` (gói kế hoạch), nấc + lời giải thích Placement, `formatExamTypeLabel`, và mọi `AppError` hiện thông điệp theo ngôn ngữ giao diện (`resolveErrorMessage(err: AppError)`; `ErrorSurface`, `CloudSyncSettingsPanel`, `KeySyncControl`; ghi đè `userMessageVi` kèm `messageKey` riêng như `err.platform.unsupported_target`). Test: `tests/locales/en-code-built-strings.test.tsx`.
- **Còn lại có chủ đích (vẫn tiếng Việt trong UI tiếng Anh)**: (1) nhãn tiêu chí chấm và ghi chú hiệu chuẩn trong bản ghi đánh giá (`evaluationHelpers.ts`: `labelVi` rubric, `audioPronunciationNotesVi`, thông báo chấm nhanh), nhãn `levelLabel` của `HskkScaler`/`TopikScaler` và tiền tố `Mức n/4` của `pronunciationRunner` — được **lưu vào `SessionRecord`** cùng nhận xét do AI trả về bằng tiếng Việt (prompt yêu cầu), nên bản ghi cũ và mới nhất quán; dịch cần khóa theo tiêu chí + chuyển nhãn sang lúc hiển thị (gói sau); (2) `DebateStagePanel` (nghĩa tiếng Việt của từ nối: dữ liệu `hintVi`) và `LanguageRegistry.nameVi`/`CustomLanguageModal` mẫu JSON (`nameVi` là tên trường dữ liệu; chỉ tên 4 ngôn ngữ dựng sẵn được dịch khi hiển thị); (3) bài đọc dự phòng của `retellRunner` (nội dung học), prompt gửi Gemini (`PromptBuilder`, `PlacementEvaluator.PLACEMENT_RUNGS` dùng làm ngữ cảnh prompt), câu mẫu tiếng Trung/Nhật/Hàn; (4) `InterpretControls` nhãn hướng dịch `VI ➜ XX` (mã ngôn ngữ).
- `manifest.webmanifest` (`lang`, tên shortcut), `<meta name="description">` và `<title>` tĩnh của `index.html` vẫn tiếng Việt (tĩnh, không đổi theo runtime).
- Đổi ngôn ngữ làm vẽ lại màn hình hiện tại (trạng thái cục bộ của màn đó, ví dụ ô nhập chưa lưu, bị đặt lại); các nhóm Cài đặt giữ trạng thái mở vì nằm trong store.
- Test mặc định (`vi`) không đổi; các spec E2E hiện có chạy ở `vi`.
