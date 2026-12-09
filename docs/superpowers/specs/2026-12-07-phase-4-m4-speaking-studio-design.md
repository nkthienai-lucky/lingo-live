# Phase 4 / M4 — Speaking Studio: Kho 2.900 Tình huống (2,400+ lúc thiết kế) & Nâng tầm Hiệu quả Nói Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P4-M4` |
| **Phiên bản** | `v1.2` *(UX v2: Home không còn form 4 trục/`h1` "Chọn cấu hình luyện nói" làm trung tâm, kho chuyển sang tab *Khám phá*, số tình huống `2.900` theo `validate:packs`, thứ tự Hub mới — xem "Đính chính UX v2" bên dưới; trước đó `v1.1` Post-Audit: Web Bundle `< 180 KiB` Lazy Split, `disableAutoVad` PTT/Activity bracketing cho `pronunciation`/`retell`, `BackupCrypto` + D1 Merge Parity, `Retry Drill` `targetMistakeIds` bypass, `MAX_EVAL_CLIPS = 8` cho `pronunciation`)* |
| **Trạng thái** | `Approved — Đã chốt` |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md) · [2026-12-04-phase-3-m3-native-mobile-advanced-design.md](2026-12-04-phase-3-m3-native-mobile-advanced-design.md) · [PROJECT_STATE.md](../../PROJECT_STATE.md) · [functional-spec.md](../../specs/functional-spec.md) · [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) · [ui-ux-spec.md](../../specs/ui-ux-spec.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) · [qa-and-test-spec.md](../../specs/qa-and-test-spec.md) |


> **Đính chính UX v2 (2026-12-09) — không đổi phạm vi `M4` đã `COMPLETED`; các mục dưới thay thế phần tương ứng của `§1.2`, `§3.2`, `§5.3` khi có mâu thuẫn:**
> 1. **Số tình huống là `2.900`, không phải `2,400`.** `npm run validate:packs` đếm `4` catalog = **`2900`** tình huống (`en 700`, `zh 800`, `ja 700`, `ko 700`; cấp `A0..C2` — `en`/`ja` có `C2`, `zh` có `C2` và `200` ở `B1`, `ko` có `200` ở `B1` và không có `C2`), commit `becee61`. Mọi chỗ ghi `2,400` bên dưới là **số liệu lịch sử lúc đóng `M4`** (`6` cấp × `100` × `4` ngôn ngữ); copy giao diện không được ghi cứng số (chuỗi *"2.900+"* đã bỏ, số lấy từ dữ liệu đã tải — `UX-NAV-35`).
> 2. **Điều hướng 4 tab** `Nói · Khám phá · Ôn tập · Cài đặt` thay cho `[Trang chủ Speaking] [Kho Tình huống] [Thư viện & Tiến độ] [Keys]` (`OD-05`, `SPEC-UX-01` §4.11). **Kho tình huống** (`CatalogBrowser`) nằm ở tab *Khám phá* (cấp mặc định theo band, tìm mọi cấp không dấu); **Home không còn render `CatalogBrowser`**, không còn ô chọn tình huống `~100` mục và không còn form 4 trục `Ngôn ngữ × Cấp độ × Chế độ`.
> 3. **Home (`WP-2.8`) = Hero một CTA *Nói ngay*** (bài từ `buildDailySpeakingPlan.primary`) + chip cấu hình mở `SetupSheet` (*Tùy chỉnh buổi nói*; tính cách AI/sửa lỗi/giọng nằm trong `SpeakingPartnerBar` trong sheet) + *Đổi bài* → *Khám phá* + một thẻ *Ôn nhanh* + *Gợi ý khác* + mục tiêu ngày/tuần. **`h1` "Chọn cấu hình luyện nói"** (`screens.home.title`) **còn trong mã** (chưa đổi vì `m1-core-flows.spec.ts` kiểm tra) nhưng không còn là trọng tâm. **`data-testid` `home-stat-*` giữ nguyên** (đặt dưới Hub); các `data-testid` bị bỏ: `jump-to-catalog-btn`, `invalid-combo-notice`, `empty-byo-notice`, `quicksetup-*`, `daily-plan-level-match-btn`, `daily-plan-primary-btn`, `home-daily-plan-strip`.
> 4. Streak/mục tiêu ngày không đổi; thêm mục tiêu tuần (mục tiêu ngày × `5`, `SPEC-SCORE-01` §2.7). Mức `Retry Drill` giữ `track`/`targetBand`.

---

## 1. Chủ đích, Mục tiêu, Phi mục tiêu & Anti-Goals

### 1.1. Chủ đích (Intent & Why)
Khung kỹ thuật Live Audio, lưu trữ local-first, đồng bộ D1 và đóng gói đa nền tảng đã hoàn thiện qua `M0–M3`, nhưng nội dung và trải nghiệm học nói hiện còn mỏng (chỉ `6` kịch bản/ngôn ngữ, `1` đề/kỳ thi, Trang chủ thiên về form cấu hình, và thiếu vòng lặp sửa nói chuyên sâu sau khi nhận feedback). Phase 4 (`M4`) biến LingoLive thành một **Speaking Studio** thực thụ để luyện nói mỗi ngày với kho tình huống rộng khắp mọi cấp độ và các cơ chế ép phản xạ – sửa câu nói mang lại tiến bộ đo được.

### 1.2. Mục tiêu (`Goals`)
1. **Kho tình huống Speaking siêu rộng theo từng cấp độ**: Phủ đủ `6` cấp độ (`A0, A1, A2, B1, B2, C1`) × `100` tình huống đánh số `1..100` cho mỗi cấp độ trên cả `4` ngôn ngữ (`EN, ZH, JA, KO`) = **`2,400` tình huống có sẵn**, cộng thêm biến thể `Twist` và cơ chế AI mở rộng vô hạn (`#101, #102...`).
2. **Làm sâu hiệu quả luyện nói (`Speaking Effectiveness Loop`)**: Không dừng ở "nói xong xem điểm", mà tạo vòng khép kín **Đặt mục tiêu nói/ngày → Khởi động → Nói (có checklist + phản xạ nhanh/phát âm/kể lại) → Debrief chỉ ra lỗi & câu nâng cấp → Bấm `Nói lại ngay` chính câu đó → Đo xu hướng tiến bộ WPM/từ đệm/Band**.
3. **Trang chủ Speaking-First**: Vào app là thấy ngay mục tiêu phút nói hôm nay, Streak, bài lộ trình tiếp theo và trình duyệt kho tình huống theo cấp độ/chủ đề.
4. **Giữ nguyên kỷ luật hiệu năng & ngân sách**:
   - Web entry JS (`VITE_TARGET=web`) bắt buộc `< 184,320 B` (`180 KiB` gzip-9), **`0 B` catalog tình huống trong entry JS** (tải lười theo đúng ngôn ngữ đang chọn).
   - Android `arm64-v8a` APK giữ `< 12 MB`.
   - Tuân thủ tuyệt đối chính sách **Gemini 4 Primary + Older Fallback**.

### 1.3. Phi mục tiêu (`Non-Goals`) & Anti-Goals
- **Không** xây dựng hệ thống học từ vựng flashcard / SRS nặng hay bài tập điền từ, trắc nghiệm ngữ pháp tĩnh không mở mic.
- **Không** tự động sinh sẵn 2,400 file audio `.m4a` tĩnh làm phình dung lượng APK/PWA.
- **Anti-Goal**: Biến Trang chủ thành màn hình phức tạp nhiều popup, làm chậm thao tác **mở app → bấm 1 nút là bắt đầu nói trong `< 2` giây**.

---

## 2. Các Phương án Đã Cân nhắc & Phương án Được Chọn

1. **Phương án 1 — Chỉ mở rộng kho nội dung & đề thi**: Tăng kịch bản & bộ đề tĩnh, sửa Trang chủ dạng thẻ, giữ nguyên các chế độ nói cũ. *Đánh đổi*: Dày nội dung nhanh nhưng học viên vẫn thiếu công cụ sửa nói sâu (nói lại câu sai, ép phản xạ, tùy chỉnh AI).
2. **Phương án 2 — Chỉ đào sâu chế độ & tính năng Speaking**: Thêm chế độ phản xạ/phát âm/kể lại và Retry Drill trên kho 6 bài/ngôn ngữ cũ. *Đánh đổi*: Có chiều sâu nhưng kho tình huống nhanh nhàm.
3. **Phương án 3 (Đã chọn) — Speaking Studio toàn diện chia 2 Track (`M4-A` → `M4-B`)**: Kết hợp cả **Kho tình huống 2 tầng `2,400` bài + AI vô hạn (`M4-A`)** và **3 chế độ Speaking sâu + vòng lặp `Retry Drill` + kiểm soát AI partner + biểu đồ tiến bộ (`M4-B`)**. Chia 2 đợt để kiểm soát chất lượng từng đợt và đẩy lên live ngay sau `M4-A`.

---

## 3. Track `M4-A` — Kiến trúc Kho Tình huống Siêu rộng & Trang chủ Speaking-First

### 3.1. Kiến trúc Kho Tình huống 2 Tầng (2-Tier Infinite Speaking Catalog)

#### Tầng 1: Kho Tình huống Tĩnh Chỉ mục theo Cấp độ (`public/packs/catalog/{lang}-catalog.json`)
- Tạo `4` tệp JSON độc lập theo ngôn ngữ (`en-catalog.json`, `zh-catalog.json`, `ja-catalog.json`, `ko-catalog.json`), chỉ tải bằng `fetch()` khi người dùng chọn ngôn ngữ tương ứng (`0 byte` trong entry JS).
- Mỗi ngôn ngữ gồm **`6` cấp độ** × **`100` tình huống riêng biệt** (`num: 1..100`) = **`600` tình huống/ngôn ngữ** (`2,400` tình huống toàn hệ thống):
  - Bảng ánh xạ hiển thị nhãn cấp độ theo ngôn ngữ:
    - `EN`: `A0`, `A1`, `A2`, `B1`, `B2`, `C1`
    - `ZH`: `A0 (Khởi đầu)`, `A1 (HSK 1)`, `A2 (HSK 2)`, `B1 (HSK 3-4)`, `B2 (HSK 5)`, `C1 (HSK 6)`
    - `JA`: `A0 (Kana)`, `A1 (N5)`, `A2 (N4)`, `B1 (N3)`, `B2 (N2)`, `C1 (N1)`
    - `KO`: `A0 (Hangul)`, `A1 (TOPIK 1)`, `A2 (TOPIK 2)`, `B1 (TOPIK 3)`, `B2 (TOPIK 4-5)`, `C1 (TOPIK 6)`
- Phủ đều **`12` nhóm chủ đề giao tiếp thực tế (`SpeakingDomainId`)**:
  1. `daily_life` (Sinh hoạt & Nhà cửa)
  2. `food_shopping` (Ăn uống & Mua sắm)
  3. `travel_transport` (Du lịch, Sân bay & Đi lại)
  4. `health_emergency` (Y tế & Sự cố khẩn cấp)
  5. `social_friends` (Kết bạn, Tiệc & Sở thích)
  6. `study_campus` (Trường lớp, Nghiên cứu & Học tập)
  7. `workplace_meetings` (Công sở, Họp & Báo cáo)
  8. `job_interview` (Phỏng vấn & Đánh giá năng lực)
  9. `business_negotiation` (Đàm phán, Khách hàng & Hợp đồng)
  10. `tech_projects` (Công nghệ, Sản phẩm & Hỗ trợ kỹ thuật)
  11. `culture_media` (Văn hóa, Phim ảnh & Công nghệ số)
  12. `society_debate` (Xã hội, Môi trường & Tranh luận chuyên sâu)

- **Schema chuẩn `CatalogSituation` (compact để 600 bài chỉ nặng ~120–160 KB uncompressed / ~25–35 KB gzip mỗi ngôn ngữ)**:
  ```ts
  export type CefrLevel = 'A0' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

  export type SpeakingDomainId =
    | 'daily_life'
    | 'food_shopping'
    | 'travel_transport'
    | 'health_emergency'
    | 'social_friends'
    | 'study_campus'
    | 'workplace_meetings'
    | 'job_interview'
    | 'business_negotiation'
    | 'tech_projects'
    | 'culture_media'
    | 'society_debate';

  export interface CatalogSituation {
    id: string; // VD: "en-a1-001"
    num: number; // 1..100 cho curated; >= 101 cho AI-generated
    language: LanguageCode;
    level: CefrLevel;
    domain: SpeakingDomainId;
    titleVi: string; // Tiêu đề tiếng Việt duy nhất trong cặp (language, level)
    setting: string; // Bối cảnh ngắn gọn cho Gemini systemInstruction (EN)
    userRole: string; // Vai người học bằng tiếng Việt (hiển thị trên card)
    aiRole: string; // Vai AI đối thoại ngắn gọn cho systemInstruction (EN)
    goalVi: string; // 1 câu mục tiêu cần đạt bằng tiếng Việt
    twists: [string, string, string]; // 3 tình huống bất ngờ bằng tiếng Việt
    starterSentences: [string, string, string]; // 3 câu mẫu mở đầu bằng ngôn ngữ đích (EN/ZH/JA/KO)
    recommendedModes?: TrainingMode[];
    isCustomAi?: boolean;
  }
  ```

- **Khởi chạy Live tức thì `0ms` (`compileCatalogSituationToScenario`)**:
  - Client biên dịch đồng bộ một `CatalogSituation` (+ `twistIndex?: 0 | 1 | 2` nếu chọn biến thể) thành một `ScenarioPack` hoàn chỉnh để đưa thẳng vào `PromptBuilder`:
    - `aiPersona`: ghép `aiRole`, `setting`, `userRole`, mức ngôn ngữ theo `level` (`A0..C1`), và biến thể `twists[twistIndex]` nếu có.
    - `openingPrompt`: sinh câu mở thoại ngắn tự nhiên phù hợp vai `aiRole` và `level`.
    - `objectiveChecklist`: 3 gạch đầu dòng rõ ràng (1: mở đầu đúng vai trong `setting`, 2: đạt `goalVi`, 3: xử lý `twist` hoặc đặt 1 câu hỏi phản hồi).
    - `warmupPhrases`: để rỗng `[]` khi bấm **"Nói ngay"** (tức thì `0ms`, không gọi REST).
- **Tùy chọn Hydrate Warm-up khi cần (`hydrateSituationWarmup`)**:
  - Khi người dùng bấm **"Khởi động (Warm-up)"** trên một `CatalogSituation`, hệ thống kiểm tra cache **chỉ cục bộ** (ví dụ bản ghi `vaultMeta` cache hoặc in-memory + IndexedDB ngoài `AppSettings`, **không** đưa vào `AppSettings` / D1 sync để tránh phình payload `256 KiB` và xung đột LWW); nếu chưa có và đang online + có API key, gọi `GeminiRestClient` (Gemini 4 primary + fallback) qua dynamic `import()` sinh gọn **5 cụm mở câu/phản xạ nói + 3 mẫu khung câu nói** riêng cho tình huống đó và cache lại. Nếu offline hoặc `429`, fallback ngay về bộ 3 mẹo chiến lược giao tiếp tĩnh theo `level` (`A0..C1`) không chặn người học. `WarmupCard` & `QuickSetupBar` giải quyết đồng nhất cả `scenariosByKey`, `CatalogSituation` (`#1..#100`) và `#101+` AI situations.

- **Script kiểm tra (`scripts/validate-packs.mjs`)**:
  - Bổ sung Zod validation kiểm tra cả `4` tệp `public/packs/catalog/{en,zh,ja,ko}-catalog.json`:
    - Mỗi ngôn ngữ phải có đúng `600` mục (`100` mục cho mỗi cấp độ `A0, A1, A2, B1, B2, C1`, đánh số `num: 1..100` không trùng).
    - `id` và `titleVi` duy nhất 100% trong cùng `(language, level)`; có đủ `starterSentences` (`3` câu bằng ngôn ngữ đích); riêng chuỗi có cú pháp ruby `{kanji|kana}` trong `ja-catalog.json` phải qua `assertValidJaRubyText`.
    - Đủ cả `12` `domain` xuất hiện trong mỗi ngôn ngữ.
    - Mỗi file JSON `< 350 KB` uncompressed.

#### Quy ước Tương thích `TrackId` & `LanguageRegistry.bandOptions`
- Giữ nguyên `TrackId` (`beginner | everyday | workplace | exam | byo`) trong `AppSettings`, `SessionRecord`, `24` curated `public/packs/scenarios/*.json` packs và `BYO` để đảm bảo tương thích ngược 100% các luồng `M1–M3`.
- Khi khởi chạy một `CatalogSituation`, hệ thống tự động suy diễn `TrackId` qua hàm `deriveTrackFromCatalog(level, domain)`: `A0`/`A1` → `'beginner'`; các domain công sở/kỹ thuật/phỏng vấn/đàm phán từ `B1–C1` → `'workplace'`; còn lại → `'everyday'`.
- Bổ sung `'A1'` vào `BEGINNER_BANDS` (`LanguageRegistry.ts`) và `BUILTIN_EN_PROFILE.bandOptions`, và ánh xạ chuẩn `mapCefrToTargetBand(language, level)` (`EN`: `A0..C1` trực tiếp; `ZH`: `A0 / HSK 1-2 / HSK 3 / HSK 5 / HSK 6`; `JA`: `A0 / N5 / N4 / N3 / N2 / N1`; `KO`: `A0 / TOPIK 1 / TOPIK 2 / TOPIK 3 / TOPIK 5 / TOPIK 6`), đồng thời cho phép `getAllowedBandsForTrack` nhận `A0..C1` hợp lệ ở `HomeScreen`. Phân biệt rạch ròi `BYO` (`!pack.catalogMeta`) với `#101+` AI Catalog (`Boolean(pack.catalogMeta)`) ở `QuickSetupBar`, `LibraryScreen`, `appStore` và `sessionHelpers`. Toàn bộ `<h1>Chọn cấu hình luyện nói</h1>`, 3 chỉ số `home-stat-*` và điều khiển `QuickSetupBar` giữ nguyên khả năng truy cập ở `/` để không phá vỡ test E2E `M1–M3`; Workbox `lingo-packs-cache` nâng `maxEntries` từ `64` lên `128`.

#### Tầng 2: Biến thể Twist + AI Catalog Expander (Mở rộng Vô hạn `#101+`)
1. **Combinatorial Twist Engine**: Mỗi tình huống sẵn có `3` `twists` × `3` tính cách AI (`friendly | busy | skeptical`) = **`21,600` kịch bản biến thể khác nhau** mà không tốn thêm dung lượng server. Trên thẻ tình huống và màn hình chuẩn bị có nút **"Đổi biến cố ngẫu nhiên (Twist)"**.
2. **AI Catalog Expander (`+10 tình huống mới`)**:
   - Ngay trong trình duyệt kho theo từng cặp `(language, level)` và lọc theo `domain` (hoặc nhập từ khóa chủ đề riêng, VD: *"bán hàng B2B"*, *"thuê nhà ở Tokyo"*), nút **`+10 tình huống AI`** gọi Gemini 4 (`responseSchema` chặt) sinh 10 `CatalogSituation` mới tiếp nối số thứ tự `#101, #102...`, tự động loại trùng với `titleVi` hiện có.
   - Lưu tình huống AI mở rộng qua **`customScenarios`** hiện có (biên dịch sẵn thành `ScenarioPack` kèm trường tùy chọn `catalogMeta` trên `ScenarioPackSchema`) — vừa đồng bộ hai chiều qua `Cloudflare D1` (`/api/sync`) từng item với `deletedAt` tombstone + LWW, vừa nằm trong `BackupExportPayload`, vừa tránh đụng trần `256 KiB` của `settings` và không cần migration DB.

#### Nâng cấp Kho Đề thi & AI Sinh Đề Mới
- Mở rộng mỗi loại kỳ thi hiện có từ `1` đề lên **`2` bộ đề tĩnh đầy đủ** trong `public/packs/exams/` (`14` đề tổng: `toeic-speaking-01/02`, `ielts-speaking-01/02`, `hskk-basic-01/02`, `hskk-inter-01/02`, `hskk-adv-01/02`, `topik-speaking-01/02`, `bjt-01/02`). *(Dùng lại hoặc thêm tối đa vài file `.webp`/`.m4a` nhỏ nằm trong ngân sách `< 12 MB` APK).*
- Thêm nút **`AI Sinh Đề Mới`** cho cả 7 kỳ thi (chuẩn `ExamPackSchema` hiện tại, không làm nặng APK): chọn đúng loại kỳ thi → Gemini 4 sinh 1 bộ đề mới có câu hỏi khác hoàn toàn, lưu tối đa **`8` đề** trong `AppSettings.customExams` (FIFO thay đề cũ nhất hoặc xóa tay, tổng `< 80 KiB`, an toàn dưới trần `256 KiB` D1 `settings` và đồng bộ qua `settings` + `BackupExport`).
- Mở rộng `StudyPathLessonSchema` thêm `situationId?: string` (validate tồn tại trong `public/packs/catalog/{lang}-catalog.json`) và cập nhật 4 tệp `public/packs/study-paths/{en,zh,ja,ko}.json` để cả `15` bài lộ trình mỗi ngôn ngữ trỏ tới `15` bài (`scenarioId`/`situationId`/`examId`) **khác nhau hoàn toàn**.

---

### 3.2. Thiết kế Giao diện Trang chủ Speaking-First & Catalog Browser

```text
+-----------------------------------------------------------------------------+
| [Trang chủ Speaking]  [Kho Tình huống 2,400+]  [Thư viện & Tiến độ]  [Keys] |  <- thiết kế M4; UX v2: [Nói] [Khám phá] [Ôn tập] [Cài đặt]
+-----------------------------------------------------------------------------+
| Speaking Daily Hub:                                                         |
|  ( 7/10 phút hôm nay )  |  Streak: 5 ngày  |  Bài lộ trình tiếp theo:       |
|  Muc tieu: [5|10|15|20] |  (>=60s nói/ngày)|  "Bài #4: Đặt cà phê..." [Nói]|
+-----------------------------------------------------------------------------+
| Thiết lập nhanh bạn đối thoại & chế độ:                                     |
|  Ngôn ngữ: [EN|ZH|JA|KO]  Cấp độ: [A0..C1]  Chế độ: [8+3 modes]             |
|  Tính cách AI: [Thân thiện|Bận rộn|Khó tính] Sửa lỗi: [Nhẹ|Cân|Gắt] Giọng  |
+-----------------------------------------------------------------------------+
| Kho Tình huống Nói (A1 · 12/100 đã nói)                 [+10 tình huống AI] |
|  Level: [A0] [A1*] [A2] [B1] [B2] [C1]   Tìm: [____________] [Chưa nói v]   |
|  Chủ đề: [Tất cả] [Đời sống] [Ăn uống] [Du lịch] [Công sở] [Phỏng vấn]...   |
|  +-------------------------+  +-------------------------+                   |
|  | #001 · Đời sống         |  | #002 · Ăn uống          |  ... (20 thẻ/trang|
|  | Gọi đồ uống & sửa món   |  | Đặt bàn tối cuối tuần   |  có phân trang)   |
|  | Vai: Khách hàng         |  | Vai: Thực khách         |                   |
|  | [Random Twist]          |  | [★ Yêu thích]           |                   |
|  | [Khởi động] [Nói ngay]  |  | [Khởi động] [Nói ngay]  |                   |
|  +-------------------------+  +-------------------------+                   |
+-----------------------------------------------------------------------------+
```

- **Quy tắc Streak & Mục tiêu ngày (đo lường chặt chẽ)**:
  - `dailySpeakingGoalMinutes`: mặc định `10`, chọn trong `[5, 10, 15, 20, 30]`.
  - Mỗi ngày theo múi giờ cục bộ thiết bị (`YYYY-MM-DD`), tổng hợp `activeSpeakingSec` từ `sessions` (trừ bản ghi đã `deletedAt`).
  - **1 ngày đạt Streak** khi tổng `activeSpeakingSec` trong ngày `>= 60` giây (tránh đếm những phiên mở mic nhầm rồi tắt). Chuỗi ngày liên tiếp tính đến hôm nay hoặc hôm qua.
  - **Đánh dấu hoàn thành tình huống (`completedSituationIds`)**: Tự động đánh dấu một `CatalogSituation.id` là đã nói khi kết thúc phiên của tình huống đó với `activeSpeakingSec >= 30` giây. Cho phép người học tự gắn/gỡ sao `favoriteSituationIds`.

---

## 4. Track `M4-B` — 3 Chế độ Speaking Chuyên sâu & Vòng lặp Nâng cấp Kỹ năng

### 4.1. Thêm 3 Chế độ `TrainingMode` Mới

| Chế độ (`TrainingMode`) | Mục tiêu Sư phạm | Luồng vận hành & Luật `ModeStrategy` | Metric & Evaluator mới |
| :--- | :--- | :--- | :--- |
| **`reflex`** (*Phản xạ nhanh*) | Phá thói quen dịch ngầm, buộc bật câu trả lời tự nhiên trong vài giây | Đồng hồ đếm ngược **`turnTimeLimitSec`** (`8s \| 12s \| 20s`, mặc định `12s`) bắt đầu chạy ngay khi AI dứt lời (`Listening`). Một lượt tính **đạt nhịp (`onTimeTurns`)** nếu học viên bật tiếng/nhấn PTT trước khi đồng hồ về `0s`; **`avgResponseLatencyMs`** đo từ lúc AI dứt lời đến tiếng nói đầu tiên của học viên. Quá `0s` hệ thống báo nhắc nhịp chậm (không cắt ngang nếu đang nói) và cho AI chuyển câu tiếp. | `SessionRecord.reflexMetrics`: `turnTimeLimitSec`, `totalTurns`, `onTimeTurns`, `avgResponseLatencyMs`. |
| **`pronunciation`** (*Luyện Phát âm & Nhịp*) | Sửa dứt điểm các câu hay nói sai âm cuối, thanh điệu, ngữ điệu | Gồm `3–8` câu mục tiêu (lấy trực tiếp từ `starterSentences` của `CatalogSituation`, hoặc câu từ `MistakeBank` / `Upgrade Ladder`). **Client ép cơ chế PTT + `disableAutoVad: true`** (`shouldMicGateBeOpen`, `handleCaptureChunk`, `useStageShortcuts`, `MicPttControl` chặn luồng tự do ngay cả khi `micMode === 'hands_free'`, gửi `activityStart`/`activityEnd` đúng lượt nói và khóa Silence Nudge khi đang nghe mẫu/chấm). Trong Live: **Nghe mẫu (`0.85x`/`1.0x`) → Bạn nói → AI nhận xét 1 lỗi trọng tâm → `Thử lại` hoặc `Câu tiếp`**. Sau phiên, Multimodal REST Evaluator chấm tối đa `8` clip mới nhất theo từng câu (`MAX_EVAL_CLIPS = 8` cho `pronunciation`, giữ trần `< 5.5 MB` Base64) trả về `pronunciationSentenceResults` optional (fallback offline: giữ trạng thái người học tự đánh dấu). | `SessionRecord.pronunciationMetrics`: danh sách câu (`promptText`, `attempts`, `passed`), `passedCount`, `totalSentences`. |
| **`retell`** (*Nghe & Kể lại*) | Rèn khả năng tiếp nhận tình huống rồi diễn đạt lại liền mạch bằng lời mình | **Toàn phiên giữ `disableAutoVad: true` với cơ chế điều khiển PTT / nút Pha** (`shouldMicGateBeOpen` khóa mic ở Pha 1, mở theo nút *Bắt đầu kể* / *Kể xong* gửi `activityStart`/`activityEnd` ở Pha 2, và PTT ở Pha 3 — không ngắt/kết nối lại WS giữa chừng). Trước Pha 1 client chuẩn bị `RetellPassage` (`storyText`, `3–4 keyPoints` sinh bởi Gemini 4 Flash hoặc mẫu tĩnh theo `level` khi offline). **Pha 1**: AI đọc `<read_aloud>storyText</read_aloud>` (nghe lại `0.85x`). **Pha 2**: Kể `60–90s`. **Pha 3**: AI hỏi 2 câu xác minh chi tiết. Evaluator trả `retellKeyPointsCovered` optional. | `EvaluationResult.retellKeyPointsCovered`: `{ covered: number; total: number; missedPointsVi: string[] }`. |

### 4.2. Các Tính năng Cải thiện Hiệu quả Nói (`M4-B`)

1. **Vòng lặp `Nói lại ngay câu sai / câu nâng cấp` (`Retry Drill`)**:
   - Tại **`DebriefScoreCard`**: Mỗi thẻ trong `Extracted Mistakes` khớp `(language, category, patternSummary)` vào `MistakeEntry.id` nếu đã lưu (export `findMistakeByExtractedPattern` từ `MistakeBankManager.ts`), còn mỗi thẻ `Upgrade Ladder` phát động **`Retry Drill`** với `targetSentences: [item.naturalTargetBand, item.plusOneBand]` (+ `targetMistakeIds` nếu khớp được lỗi mở).
   - Tại **`MistakeBankPanel`**: Mỗi lỗi đang `open` có nút **`Luyện nói sửa lỗi này`** truyền thẳng `targetMistakeIds` vào `StartSessionParams`. **`sessionStore.ts` và `PromptBuilder.ts` BẮT BUỘC ưu tiên danh sách `targetMistakeIds` truyền vào và KHÔNG cắt xuống top-2** khi đang ở `Retry Drill`.
   - Khi hoàn thành và Evaluator trả lỗi đó trong `resolvedMistakeIds`, hệ thống gọi `applyResolvedMistakes()` tăng `resolvedCount += 1` tiến tới ngưỡng `>= 3` theo đúng luật **`BR-19`** (hiển thị *"Đã sửa X/3 lần"*).
2. **Tùy chỉnh "Bạn đối thoại AI" (`Speaking Partner Controls`)**:
   - Đặt trực tiếp ở thanh thiết lập Speaking (không ẩn trong modal):
     - **`correctionIntensity`**: `'gentle'` (*Khích lệ, chỉ sửa lỗi nặng*) | `'balanced'` (*Sửa 1–2 lỗi chính, mặc định*) | `'strict'` (*Sửa kỹ ngay từng lỗi*).
     - **`aiPaceStyle`**: `'slow_clear'` (*Chậm, tách cụm dễ nghe*) | `'natural'` (*Tự nhiên bản xứ*) | `'fast_challenging'` (*Nhanh, áp lực thực tế*).
     - **`personaMood`**: `'friendly'` | `'busy'` | `'skeptical'`.
     - **Bộ chọn Giọng đọc (`voiceByLanguage`)**: Đưa dropdown chọn giọng Live (`Aoede`, `Charon`, `Fenrir`, `Kore`, `Puck`, ...) ra ngoài màn hình thiết lập Speaking để đổi giọng đối thoại ngay trước buổi nói.
3. **Checklist Mục tiêu Trực tiếp trên `StageScreen`**:
   - Hiển thị 3 ý trong `objectiveChecklist` ngay cạnh vùng hội thoại trên Desktop (hoặc thanh thu gọn 1 chạm trên Mobile), cho phép tick tay hoặc tự đánh dấu trực quan giúp người học không bị "bí ý" khi đang nói live.
4. **Biểu đồ Xu hướng Tiến bộ Speaking (`SpeakingProgressChart`, Pure SVG tải lười)**:
   - Hiển thị tại tab **Tiến độ** (cùng `WeaknessRadarSvg`):
     - Biểu đồ cột **Phút nói thực tế 14 ngày gần nhất** so với đường nét đứt `dailySpeakingGoalMinutes`.
     - Xu hướng **Tốc độ nói (WPM/CPM)** và **Số từ đệm (`contextualFillerCount`)** qua 20 phiên gần nhất để thấy rõ độ trôi chảy tăng lên hay không.

---

## 5. Ràng buộc Lưu trữ, Giao thức, Error Codes & Nghiệm thu

### 5.1. Mở rộng Schema An toàn & Tương thích ngược
- Mọi trường mới trên `AppSettings` (`dailySpeakingGoalMinutes`, `completedSituationIds`, `favoriteSituationIds`, `customExams`, `correctionIntensity`, `aiPaceStyle`, `personaMood`) và `SessionRecord` / `EvaluationResult` (`situationId`, `twistApplied`, `reflexMetrics`, `pronunciationMetrics`, `pronunciationSentenceResults`, `retellKeyPointsCovered`) đều là **trường tùy chọn (`optional` + `.nullish().transform(...)`)** trong `Zod` schema (`src/core/storage/schemas.ts`), không nằm trong `EVALUATOR_RESPONSE_SCHEMA.required`.
- **BackupCrypto & D1 Sync Conflict Integrity**: Cập nhật allowlist & deep-clone trong `BackupCrypto.ts` (`sanitizeSettingsForBackup`, `buildBackupPayload`) cho toàn bộ trường M4 (kể cả `catalogMeta`). Đồng bộ hai chiều qua `Cloudflare D1` (`/api/sync`) áp dụng **set-union monotonic (`mergeCompletedSituationIds`)** tương tự `mergeStudyPathProgress` ở `settingsSync.ts`, `IndexedDbAdapter.applySyncBatch`, và `CapacitorSqliteAdapter.applySyncBatch`; `CloudSyncAdapter` phân lô theo cả ngưỡng **byte-budget `<= 750_000 B` / request** và `<= 100` items; `functions/api/sync.ts` chặn `FORBIDDEN_RECORD_KEYS`.
- **Bundle Guard (`< 180 KiB` gzip-9 Web Entry JS)**: Tất cả UI M4 mới (`CatalogBrowser`, `AiExamGeneratorModal`, `ReflexStageBar`, `PronunciationDrillPanel`, `RetellPhaseBar`, `SpeakingProgressChart`, v.v.) bắt buộc `React.lazy()`, và mọi AI Forge generator / runner mới (`CatalogAiGenerator`, `reflexRunner`, `pronunciationRunner`, `retellRunner`) bắt buộc `await import(...)` động — không import tĩnh vào `App.tsx`, `HomeScreen.tsx`, `QuickSetupBar.tsx`, `appStore.ts`, hay `sessionStore.ts`.
- **Lưu trữ `customCatalogSituations` (`#101+`)**: Đóng gói qua `customScenarios` hiện có (thêm `catalogMeta` tùy chọn trên `ScenarioPackSchema`) — `0` DB migration, đồng bộ D1 từng item có `deletedAt` tombstone. **`customExams`**: lưu tối đa `8` đề AI trong `AppSettings.customExams` (`< 80 KiB`, giới hạn chặt số câu/độ dài trong Zod schema, đồng bộ qua `settings` + `BackupExport`). Warmup cache chỉ lưu cục bộ ngoài `AppSettings`.

### 5.2. Mã Lỗi Dự kiến (`SPEC-ERR-01`)
- Tái sử dụng các mã sẵn có cho Gemini REST / `429` / timeout (`LL-NET-207`, `LL-EVAL-503`, `LL-CNT-704`) khi sinh Warm-up, sinh `+10 tình huống AI`, hoặc sinh đề thi mới; bổ sung mã **`LL-CNT-707`** (`err.cnt.ai_generation_schema_mismatch`: AI trả về JSON sai schema catalog/exam) trong `AppError.ts`, `vi.json`, và `error-codes-and-logging-spec.md`, với fallback an toàn sang kho tĩnh.

### 5.3. Tiêu chí Nghiệm thu (`Gate M4-A` & `Gate M4-B`)
1. **`Gate M4-A` (Automated + Cloud CI)**:
   - `npm run validate:packs` pass với **`2,400` tình huống tĩnh** (`600` × `4` ngôn ngữ, đủ `100` bài mỗi cấp độ `A0..C1`), `14` bộ đề thi (`2` × `7` loại), và `60` bài `StudyPath` (15 bài/ngôn ngữ trỏ `15` nội dung khác nhau).
   - `npm run validate:docs` pass, `0` lỗi `lint` / `typecheck` / `format:check`.
   - Unit + Contract tests (Vitest) kiểm tra `compileCatalogSituationToScenario`, `hydrateSituationWarmup` (kèm mock `429`/offline fallback), `Streak & Daily Goal`, `AI Catalog Expander` (chống trùng `titleVi`), `AI Exam Generator`.
   - Playwright E2E (Chromium + WebKit): duyệt qua từng cấp độ `A0..C1` (`#1..#100`), đổi Twist, lọc chủ đề, bấm **"Nói ngay"** vào `StageScreen` với `prompt` chứa đúng vai + twist, kiểm tra Streak cập nhật sau phiên.
   - Web Bundle Gate **`< 184,320 B` (`180 KiB` gzip-9)** và **`0` byte JSON catalog trong Web entry JS**.
2. **`Gate M4-B` (Automated + Cloud CI + Optional Live Smoke)**:
   - Unit + Contract tests cho `ModeStrategy` & `PromptBuilder` với `reflex`, `pronunciation`, `retell`, `correctionIntensity`, `aiPaceStyle`, `personaMood`, và luồng `Retry Drill` từ `DebriefScoreCard` / `MistakeBankPanel`.
   - Playwright E2E (Chromium + WebKit): chạy qua 3 chế độ mới (mocked WS/Audio), mở `Retry Drill` từ `Debrief`, chuyển đổi `correctionIntensity`/`aiPaceStyle`, mở `SpeakingProgressChart`.
   - Live Gemini 4 API Smoke (REST `generateContent` cho AI Catalog Expander + AI Exam Generator nếu chạy test key) và Release Mobile APK giữ `< 12 MB`.

---

## 6. Phần Giao lại cho Builder & Các Quyết định Mặc định Đề xuất

### Các quyết định kỹ thuật mặc định để triển khai mượt (bạn có thể chỉnh nếu muốn)
1. **Cách đóng gói catalog 2,400 bài**: Sinh `public/packs/catalog/{en,zh,ja,ko}-catalog.json` thành JSON sạch được kiểm định bởi `scripts/validate-packs.mjs`, tải lười khi người dùng chọn ngôn ngữ và cache trên trình duyệt/native thay vì nhúng vào JS bundle.
2. **Cách xử lý khi bấm "Nói ngay" vs "Khởi động" trên tình huống catalog**: *"Nói ngay"* khởi tạo `ScenarioPack` trong `0ms` không cần đợi REST AI; *"Khởi động"* mới dùng Gemini Flash sinh cụm gợi ý riêng (và fallback tĩnh nếu offline/`429`).
3. **Ngưỡng tính 1 ngày Streak**: Ít nhất **`60 giây` nói thực tế** trong ngày (nhằm giữ chất lượng luyện nói thật, tránh tính nhầm khi mở thử mic vài giây).
4. **Cơ chế lưu tình huống AI mở rộng & đề thi AI**: Lưu tình huống `#101+` qua bảng/store `customScenarios` hiện có (kèm `catalogMeta`), và tối đa `8` đề thi AI trong `AppSettings.customExams` để giữ tổng payload đồng bộ `< 80 KiB` (xa ngưỡng trần `256 KiB` của `Cloudflare D1`) mà không cần migration DB.
5. **Quy tắc giải quyết lỗi trong `Retry Drill` & chấm chế độ `pronunciation`**: Khi luyện lại câu sai/nâng cấp và đạt, hệ thống tăng `resolvedCount += 1` (đạt ngưỡng `3` lần theo `BR-19` để chuyển trạng thái đã xử lý hoàn toàn), và đánh giá `passed` theo từng câu do Multimodal Evaluator chấm sau phiên dựa trên audio thật (tránh chậm trễ giữa lúc nói live).

### Phần để lại cho Builder tinh chỉnh lúc lập Plan & Code
- Chia tách chi tiết component UI (`HomeSpeakingHub`, `CatalogBrowser`, `ReflexStageBar`, `PronunciationDrillPanel`, `RetellPhaseBar`, `SpeakingProgressChart`) và tên key i18n trong `src/locales/vi.json`.
- Định dạng nội dung chi tiết từng câu của `2,400` tình huống bảo đảm tự nhiên, đa dạng văn hóa bản địa (`EN/ZH/JA/KO`) và không lặp khuôn mẫu.
- Tinh chỉnh chi tiết câu lệnh prompt trong `PromptBuilder.ts` để Gemini 4 tuân thủ nghiêm thời lượng lượt nói và phong cách `correctionIntensity` / `aiPaceStyle`.
