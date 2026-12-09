# UI/UX Audit 02 — Điều hướng, Onboarding, Home, Library, Settings

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `AUDIT-UX-02` |
| **Trạng thái** | `DRAFT` (đầu vào cho spec nâng cấp UI/UX toàn diện) |
| **Ngày** | `2026-12-09` |
| **Phương pháp** | Audit **tĩnh**: chỉ đọc code + tài liệu (`AGENTS.md`, `STATE-01`, `SPEC-UX-01`, `DOC-03`, `DOC-01`, `SPEC-FUNC-01` UC-01..03/08/09, `SPEC-P4-M4` §3.2). Không chạy dev server, không sửa source. |
| **Phạm vi** | `src/App.tsx`, `HomeScreen`, `LibraryScreen`, `SettingsScreen`, `QuickSetupBar`, `m4/HomeSpeakingHub`, `m4/CatalogBrowser`, `m4/catalogDisplay`, `library/*`, `KeyVaultModal`, `GeminiApiKeyPanel`, `CloudSyncSettingsPanel`, `QuickPlacementModal`, `CustomLanguageModal`, `ByoContentModal`, `m4/AiExamGeneratorModal`, `state/appStore.ts` (phần UI), `locales/vi.json` |

---

## 1. Tóm tắt điều hành

1. **Settings bị cắt quá tay (commit `62d5fc9`)**: Backup/Restore JSON, ghi đè Model (`BR-01`), Tap-to-Toggle PTT (A11y), ngưỡng VAD, quản lý BYO, ngôn ngữ tùy chỉnh đều **không còn lối vào trong UI**. Store và chuỗi `vi.json` vẫn còn. Hai nút khôi phục lỗi (`EXPORT_BACKUP`, `SELECT_MODEL`) dẫn sang màn Cài đặt, nhưng ở đó không có gì để bấm → **ngõ cụt (P0)**.
2. **Đi lần đầu tốn khoảng 17 lần chạm và 1 lần rời app** (sang AI Studio). Nút "Hoàn tất & Bắt đầu" thực ra chỉ đóng modal. Bước 2 "Kiểm tra trình độ" trong banner chỉ là chữ, không bấm được. Kiểm tra trình độ xong cũng không đưa vào phiên nói đầu tiên.
3. **Home chưa thật sự "Speaking-First"**: tiêu đề là "Chọn cấu hình luyện nói". Biểu mẫu cấu hình (4 ô chọn + tình huống + đối tác + sổ lỗi) nằm **trên** Hub mục tiêu/lộ trình, ngược thứ tự trong `SPEC-P4-M4` §3.2. Có 4 kiểu nút "bắt đầu nói" cạnh tranh nhau.
4. **Kho tình huống**: lần nào mở cũng hiện cấp A1, không theo trình độ người dùng (lỗi khởi tạo). Ô tìm kiếm chỉ tìm trong cấp đang chọn. Danh sách trống không có nút "đặt lại bộ lọc". Lỗi tải không có nút thử lại. Xóa tình huống AI không hỏi xác nhận. Copy ghi "2.900+" trong khi tài liệu ghi 2.400.
5. **Điều hướng không gắn với lịch sử trình duyệt**: nút Back của Android/PWA thoát thẳng app. Deep link chỉ hỗ trợ `?screen=settings`.
6. **Thông điệp về key mâu thuẫn**: chỗ thì ghi "chỉ lưu cục bộ trên thiết bị", chỗ thì ghi "tự động lưu theo tài khoản Google". Người dùng không rành kỹ thuật chưa được giải thích BYOK là gì, có tốn tiền không, dữ liệu đi đâu.
7. **Trạng thái hệ thống**: chưa có trạng thái "đang khởi động", nên người dùng cũ vẫn thấy banner "chưa có key" chớp lên. Chưa có chỉ báo offline toàn cục. Lỗi hiển thị cả mã kỹ thuật (`LL-*`) cho người dùng cuối.
8. **Khuyến nghị cốt lõi**: tái cấu trúc IA thành 4 tab (Nói · Khám phá · Ôn tập · Cài đặt); first-run dạng wizard 3 bước có thể bỏ qua; Home v2 chỉ có **một CTA chính "Nói ngay"**, còn cấu hình gom vào sheet; Settings chia nhóm, có vùng nguy hiểm.

---

## 2. Bản đồ màn hình & luồng hiện tại (trích từ code)

### 2.1. Shell & điều hướng
- **Trạng thái màn hình** nằm trong Zustand `activeScreen: 'home'|'warmup'|'stage'|'debrief'|'library'|'settings'` (`src/state/appStore.ts:146`, mặc định `'home'` tại `:961`). Không có router và không đồng bộ URL/History.
- **Header sticky** (`src/App.tsx:239-376`) gồm: logo (về Home), nav 3 mục Trang chủ / Thư viện / Cài đặt (`:266-321`), nút đăng nhập Google hoặc avatar (`:323-357`), nút xoay vòng theme (`:359-373`).
  - Màn `< sm`: nav thành **bottom bar cố định 3 cột** (`:271`).
  - Trong Stage hoặc Warmup: nav bị ẩn trên mobile (`hidden md:inline-flex`, `:269-270`). Toàn bộ nav bị `disabled` khi phiên đang bận (`:198-203`, `:277`).
- **Tự chuyển màn theo SessionState**: vào Stage khi phiên bắt đầu, vào Debrief khi `Debrief` (`App.tsx:140-150`).
- **Deep link duy nhất**: `?screen=settings` hoặc `?auth=connected`, đọc rồi `replaceState` xóa đi (`appStore.ts:2349-2367`).
- **Modal toàn cục**: `KeyVaultModal` lazy (`App.tsx:441-445`). Modal cục bộ của Home: BYO, Placement, AI Exam (`HomeScreen.tsx:194-205`).

### 2.2. Home (`HomeScreen.tsx`), thứ tự từ trên xuống
1. H1 "Chọn cấu hình luyện nói" + 3 thẻ thống kê (Buổi luyện / Lỗi đang mở / Cụm đã ghim), bấm vào là sang tab Library tương ứng (`:57-152`).
2. `QuickSetupBar` (`:154-159`) gồm:
   - banner HTTP không an toàn, banner "Bắt đầu nói trong 60 giây" khi chưa có key (`QuickSetupBar.tsx:412-451`);
   - 4 ô chọn: Ngôn ngữ / Chủ đề / Trình độ / Chế độ (`:509-612`);
   - Đề thi + Phần thi + "AI Sinh Đề Mới", hoặc ô chọn Tình huống (`:622-791`);
   - nút Warm-up 30s và **Bắt đầu ngay** (`:793-832`);
   - thanh "Bạn đối thoại AI" có thể mở rộng (`:858-902`);
   - xem trước 2 lỗi (`:904-955`);
   - nút Kiểm tra trình độ, nút Tạo bài BYO, mẹo dùng tai nghe (`:957-984`).
3. `HomeSpeakingHub` (`HomeScreen.tsx:172`): vòng mục tiêu phút, streak, dải 7 ngày, chọn mục tiêu 5/10/15/20/30 phút, chip "Đến hạn ôn", "Trọng tâm", 2 quick drill, thẻ "Bài lộ trình tiếp theo" (`HomeSpeakingHub.tsx:293-695`).
4. `CatalogBrowser` (`HomeScreen.tsx:190`): tab cấp độ, ô tìm kiếm, lọc trạng thái, ô gợi ý AI và "+10 tình huống AI", chip lĩnh vực, lưới thẻ 20 thẻ/trang, phân trang (`CatalogBrowser.tsx:327-764`).

### 2.3. Library (`LibraryScreen.tsx`)
- Tablist 4 tab: Sổ lỗi sai / Sổ tay cụm câu / Lộ trình & Radar / Lịch sử buổi học (`:99-119`, `:187-232`). Tab mặc định là `mistakes` (`appStore.ts:962`).
- Tab Tiến độ có 2 sub-tab "Biểu đồ & Radar" và "Lộ trình 15 bài" (`LibraryScreen.tsx:266-295`).
- Tab Lịch sử: lọc theo ngôn ngữ, mỗi buổi có nút "Xem lại Debrief", empty state có CTA "Về trang chủ để luyện" (`LibraryHistoryPanel.tsx:62-201`).

### 2.4. Settings (`SettingsScreen.tsx` → `LibrarySettingsPanel.tsx`)
1. `CloudSyncSettingsPanel`: Google OAuth, Đồng bộ ngay, Đăng xuất, mốc đồng bộ (`LibrarySettingsPanel.tsx:37`).
2. Thẻ "Kết nối Gemini API Key" bọc `GeminiApiKeyPanel` (`:39-58`).
3. Tùy chọn: Micro / Tốc độ AI / Mức Transcript / Theme (`:60-176`).
4. Footer phiên bản (`:178-182`).

### 2.5. Modal liên quan
| Modal | Lối vào thực tế |
| :--- | :--- |
| `KeyVaultModal` → `GeminiApiKeyPanel` | CTA "Thêm API Key" (`QuickSetupBar.tsx:442-449`); Hub khi chưa có key (`HomeSpeakingHub.tsx:223-225`); Catalog "+10 AI" (`CatalogBrowser.tsx:284-292`); nút khôi phục ở Stage (`WaveformStage.tsx:142-151`) |
| `QuickPlacementModal` | Nút phụ "Kiểm tra trình độ (3 phút)" (`QuickSetupBar.tsx:959-967`) |
| `ByoContentModal` | Nút "Tạo bài từ nội dung của bạn" và CTA khi BYO trống (`QuickSetupBar.tsx:485-494`, `:969-977`) |
| `AiExamGeneratorModal` | Chỉ hiện khi Track = Luyện thi (`QuickSetupBar.tsx:676-687`) |
| `CustomLanguageModal` | **Không có lối vào.** File chỉ tự tham chiếu (grep `CustomLanguageModal` trong `src/` chỉ trả về chính nó) |

### 2.6. Luồng first-run thực tế (đếm số chạm)
```
Mở app ─► Home (chưa bootstrap: apiKeys=[] → banner "chưa có key" hiện ngay)
  1 [Thêm API Key] ─► KeyVaultModal (focus đầu tiên rơi vào nút Đóng)
  ↗ rời app: link "Lấy key miễn phí tại Google AI Studio" (tab mới, cần đăng nhập Google, tạo key, copy)
  2 chạm ô Key, dán   3 [Kiểm tra & Lưu Key]  (chờ GET /v1beta/models)
  4 [Hoàn tất & Bắt đầu] ─► CHỈ đóng modal (KeyVaultModal.tsx:50-56)
  ─► về Home. Banner "2. Kiểm tra trình độ" là chữ thường (QuickSetupBar.tsx:437)
  5 cuộn xuống cuối QuickSetupBar, bấm [Kiểm tra trình độ (3 phút)]
  6–13 bốn nấc × ([Bắt đầu nói nấc này] + [Lưu lượt nói])
  14 [Hoàn tất đánh giá]   15 [Áp dụng & Đóng] ─► về Home (không tự vào phiên)
  16 [Bắt đầu ngay] hoặc [Luyện bài tiếp theo] ─► Stage (Connecting → SetupPending → Ready)
≈ 16–17 chạm + 1 lần chuyển ngữ cảnh ra ngoài app; có 3 điểm "rơi" về Home
```

---

## 3. Bảng phát hiện

> Mức: **P0** = chặn chức năng hoặc vi phạm bất biến; **P1** = friction lớn, sai lệch spec hoặc niềm tin; **P2** = cải thiện rõ rệt; **P3** = đánh bóng. Công sức: **S** < 0,5 ngày, **M** 1–3 ngày, **L** > 3 ngày.

### 3.1. Điều hướng & IA

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-01` | P1 | `App.tsx:205-211`; `appStore.ts:1087-1089`; grep `pushState\|popstate\|backButton` trong `src/` → 0 kết quả | Đổi màn chỉ là `set({activeScreen})`, không có `history.pushState`. Nút Back của Android (PWA standalone, Capacitor) hoặc trình duyệt sẽ **thoát app** hoặc rời trang thay vì quay về Home. | Thêm lớp `NavHistory` nhẹ, không thêm thư viện router để giữ bundle: `pushState({screen})` mỗi lần điều hướng top-level, `popstate` → `setActiveScreen`. Trên Capacitor: `App.addListener('backButton')` lazy. Back khi đang ở Stage → mở `ConfirmEnd` thay vì rời trang. Back từ modal → đóng modal. | M | `BR-31`: không reload/điều hướng cứng khi `SessionState ∉ {Idle, Debrief}`; `ADR-001` (bundle) |
| `UX-NAV-02` | P2 | `appStore.ts:2349-2367`; `vite.config.ts:59` (chỉ có `start_url`) | Deep link chỉ có `?screen=settings`. Không link được tới một tình huống (`#042`), bài lộ trình hay tab Library. Manifest PWA không có `shortcuts`. | Hỗ trợ `?screen=library&tab=mistakes`, `?situation=en-a1-042`, `?lesson=…`. Thêm `shortcuts` trong manifest ("Nói ngay", "Ôn lỗi"). Hành động gây tốn quota (bắt đầu phiên) **không** tự kích hoạt từ deep link; chỉ chọn sẵn rồi chờ người dùng chạm (giữ cử chỉ chạm cho iOS). | M | `ADR-002` (AudioContext phải khởi tạo trong click handler) |
| `UX-NAV-03` | P1 | `App.tsx:266-321` (3 mục); `SPEC-P4-M4` §3.2 dòng 142 (4 mục: Trang chủ / Kho / Thư viện & Tiến độ / Keys) | IA lệch spec M4. Kho 2.800 tình huống bị nhét cuối Home (`HomeScreen.tsx:190`). "Lộ trình" chôn ở Library → Tiến độ → sub-tab (`LibraryScreen.tsx:283-294`), trong khi Hub lại bảo "mở Thư viện để xem lộ trình" (`HomeSpeakingHub.tsx:585-587`). | IA 4 tab: **Nói** (Home v2) · **Khám phá** (Kho + Lộ trình + Đề thi) · **Ôn tập** (Sổ lỗi, Cụm câu, Lịch sử, Tiến độ) · **Cài đặt**. Xem §4. | L | — |
| `UX-NAV-04` | P2 | `App.tsx:268-272`, `:280` (`text-[11px]`, `min-h-11`) | Bottom bar mobile chỉ có 3 mục. Không có hành động nói nổi bật trong vùng ngón cái. Nhãn 11px. | Bottom bar 4 tab, nhãn ≥ 12px, icon 20–24px. Tab "Nói" luôn là tab đầu, có thể thêm FAB "🎙 Nói ngay" khi cuộn khỏi Hero. | S | `SPEC-UX-01` §3 (`< 640px`, safe-area) |
| `UX-NAV-05` | P2 | `App.tsx:343-356` | Người chưa đăng nhập luôn thấy nút "Đăng nhập" ở header (mobile chỉ có icon `LogIn`). Ở first-run, nút này cạnh tranh với CTA "Thêm API Key" và dễ khiến người dùng hiểu nhầm là bắt buộc đăng nhập. | Ẩn nút đăng nhập ở header cho đến khi người dùng đã có ≥ 1 phiên. Chuyển lời mời đăng nhập vào Settings, hoặc vào thẻ "Sao lưu tiến độ" sau Debrief đầu tiên. | S | `BR-35` (Sync là tùy chọn, Local-First) |
| `UX-NAV-06` | P3 | `App.tsx:213-223`, `:359-373` và `LibrarySettingsPanel.tsx:155-174` | Theme vừa có nút xoay vòng 3 trạng thái ở header, vừa có trong Settings. Nút xoay vòng khó đoán (bấm 2 lần mới về Sáng). | Bỏ nút theme khỏi header mobile, chỉ giữ trong Settings. Desktop có thể giữ. | S | — |
| `UX-NAV-07` | P2 | `App.tsx:152-196` (điểm tốt); `LibraryScreen.tsx:65-71` | **Điểm tốt**: focus tự về `h1` khi đổi màn. **Điểm chưa ổn**: vị trí cuộn và bộ lọc của Catalog/Library mất khi đi Stage → Debrief → Home (`CatalogBrowser.tsx:72-75` dùng `useState` cục bộ). | Lưu `catalogUi` (level, domain, status, query, page) và `scrollY` cho từng màn vào store dạng ephemeral (không ghi IndexedDB). Khi quay lại thì khôi phục. | S | — |

### 3.2. Onboarding & BYOK

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-08` | P1 | `KeyVaultModal.tsx:48-56` | Banner lưu thành công ghi "Hoàn tất & Bắt đầu" nhưng `onClick={onClose}` chỉ đóng modal. Lời hứa "bắt đầu" bị gãy, người dùng phải tự tìm CTA tiếp theo. | Sau khi lưu key: chuyển ngay sang bước 2 của wizard (chọn ngôn ngữ, kiểm tra trình độ), hoặc CTA kép **[Kiểm tra trình độ 3 phút]** / **[Nói thử ngay (A1)]**. Nếu modal được mở từ một hành động (ví dụ "Nói ngay" thẻ #042) thì lưu `pendingIntent` và tự tiếp tục sau khi đóng. Lưu ý: vẫn cần một chạm mới để mở `AudioContext`. | M | `ADR-002` (AudioContext đồng bộ trong click handler; không tự start sau `await`) |
| `UX-NAV-09` | P1 | `QuickSetupBar.tsx:430-440` | Stepper "1. Kết nối Gemini Key → 2. Kiểm tra trình độ → 3. Nói 60s đầu tiên" chỉ là chữ. Bước 2 và 3 không bấm được, không đánh dấu đã xong. | Biến thành checklist có trạng thái (✓/●/○), mỗi bước là một nút. Ẩn checklist sau khi xong bước 3, tức có phiên đầu tiên với `activeSpeakingSec ≥ 60`. | S | — |
| `UX-NAV-10` | P1 | `GeminiApiKeyPanel.tsx:118-131`, `:182-193`; `LibrarySettingsPanel.tsx:57` (`showLocalSecurityBanner={false}`) | Giải thích BYOK quá mỏng: chỉ một dòng "Chỉ cần 1 Gemini API Key…" và một link. Chưa trả lời: API key là gì, có mất phí không (free tier, quota 429), giọng nói đi đâu (trực tiếp tới Google, không qua server LingoLive), cách thu hồi key. Trong Settings, banner bảo mật còn bị tắt. | Thêm khối "Vì sao cần key?" dạng disclosure 3 gạch đầu dòng, kèm hướng dẫn 3 bước có ảnh minh họa (Mở AI Studio → Create API key → Dán). Có nút **[Dán từ clipboard]** và kiểm tra định dạng `AIza…` ngay khi người dùng gõ. Ghi rõ: "Âm thanh đi thẳng từ máy bạn tới Google; LingoLive không lưu giọng nói trên server." | M | `BR-03` (không log key); `BR-35` (không route audio qua Cloudflare) |
| `UX-NAV-11` | P1 | `vi.json:78` ("chỉ lưu cục bộ trên thiết bị", dùng ở `LibrarySettingsPanel.tsx:52`); `GeminiApiKeyPanel.tsx:127` và ngược lại `GeminiApiKeyPanel.tsx:314-316`, `CloudSyncSettingsPanel.tsx:95-96`, `:194`; `appStore.ts:273-283` (vault key lấy từ `/api/auth/vault-key`) | **Thông điệp mâu thuẫn về nơi lưu key**: chỗ ghi "chỉ cục bộ", chỗ ghi "tự động lưu theo tài khoản Google". Việc đồng bộ key bật ngầm khi đăng nhập, không có công tắc đồng ý. Đây là vấn đề niềm tin và có thể lệch với `BR-35` (E2EE bằng passphrase khi user *chọn* đồng bộ key). | Thêm công tắc rõ ràng "Đồng bộ API Key qua tài khoản Google (mã hóa)", mặc định **tắt**, có mô tả mô hình mã hóa đúng sự thật. Sửa copy `keyVaultDesc` thành trạng thái động ("Đang lưu: chỉ trên máy này" / "Đang lưu: máy này + bản mã hóa trên tài khoản Google"). Cần kiến trúc xác nhận mô hình khóa (xem §6). | M | `BR-22`, `BR-35`, `ADR-005`, `SPEC-ERR-01` (không log key) |
| `UX-NAV-12` | P2 | `KeyVaultModal.tsx:36` (`initialFocusRef={closeButtonRef}`) | Khi mở modal để thêm key, focus rơi vào nút Đóng, nên mobile tốn thêm 1 chạm và bàn phím không bật sẵn. | Khi `apiKeys.length === 0`: focus vào ô Key và đặt `inputmode="text"`. Khi đã có key: giữ focus ở Đóng. | S | — |
| `UX-NAV-13` | P2 | `appStore.ts:1643` (`set({ lastAppError })`) và `GeminiApiKeyPanel.tsx:80-82`, `:108-116`; `App.tsx:382-400` | Key sai thì lỗi được báo **hai lần**: một trong panel, một ở banner toàn cục phía sau modal (đang `inert`). Đóng modal xong vẫn còn banner đỏ ở Home. | Lỗi do form xử lý tại chỗ thì không đẩy lên `lastAppError`, hoặc tự `clearLastError()` khi panel đã hiển thị lỗi. | S | `SPEC-ERR-01` (`AppError` chuẩn) |
| `UX-NAV-14` | P1 | `QuickPlacementModal.tsx:216-224` | Có kết quả trình độ xong, CTA duy nhất là "Áp dụng & Đóng". Không có đường vào phiên nói đầu tiên phù hợp trình độ. | Màn kết quả có CTA chính **[Nói bài đầu tiên ở {level}]**: chạm này khởi tạo `AudioContext` đồng bộ rồi start phiên với `dailyPlan.primary`. CTA phụ: [Xem kho {level}]. | S | `ADR-002`, `BR-08` (A0 thì AI nói thuần ngôn ngữ đích) |
| `UX-NAV-15` | P2 | `QuickPlacementModal.tsx:314-339` | Nút "Hoàn tất đánh giá" bật ngay từ nấc 1, khi chưa có clip nào. "Bỏ qua — Xếp A0" đặt ngang hàng với nút chính, dễ khiến người có trình độ bấm nhầm. | Chỉ bật "Hoàn tất" khi có ≥ 1 clip. Đổi "Bỏ qua" thành link phụ "Tôi mới bắt đầu (xếp A0)". Thêm lựa chọn "Tự chọn trình độ" (CEFR picker kèm mô tả bằng câu ví dụ) cho người không muốn nói ngay. | S | `UC-02` ngoại lệ (bỏ qua → A0) |
| `UX-NAV-16` | P1 | `App.tsx:54`, `:80-120`, `:418-419` (render Home không chờ `bootstrapped`); `appStore.ts:958`, `:967` (`apiKeys: []` mặc định) | Không có trạng thái "đang khởi động". Người dùng đã có key vẫn thấy banner "Bắt đầu nói trong 60 giây / Thêm API Key" và thống kê `0` chớp lên trước khi IndexedDB nạp xong (gây hiểu nhầm, layout shift). | Khi `!bootstrapped`: hiển thị skeleton Home (Hero + 2 thẻ). Ẩn mọi banner phụ thuộc dữ liệu (thiếu key, sổ lỗi, streak) cho đến khi có dữ liệu. | S | `ADR-001` (FCP < 1s, không thêm dependency) |

### 3.3. Home "Speaking-First"

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-17` | P1 | `HomeScreen.tsx:154-173` (QuickSetupBar trước Hub); `vi.json:18` ("Chọn cấu hình luyện nói"); `SPEC-P4-M4` §3.2 dòng 144-150 (Hub trước Thiết lập) | Home đặt **biểu mẫu cấu hình** lên đầu. CTA 1 chạm tốt nhất ("Luyện bài tiếp theo") bị đẩy xuống dưới nhiều ô chọn, nhiều khả năng nằm dưới màn hình đầu tiên trên mobile. Điều này trái triết lý "Mở lên là nói" (`DOC-03` dòng 11). | Home v2 (§5): Hero "Hôm nay" có 1 CTA chính **Nói ngay** cùng tóm tắt bài sẽ nói. Cấu hình 4 trục gom thành chip "EN · B1 · Roleplay ✎", chạm vào mở bottom-sheet. H1 đổi thành lời chào / mục tiêu hôm nay. Lưu ý: spec M4 yêu cầu giữ `h1` và `home-stat-*` cho E2E, cần cập nhật test và spec cùng PR. | L | `DoD` (cập nhật `SPEC-UX-01`, E2E); `ADR-002` (start đồng bộ trong click) |
| `UX-NAV-18` | P1 | `QuickSetupBar.tsx:820-829` ("Bắt đầu ngay"); `HomeSpeakingHub.tsx:602-617`, `:639-654` ("Luyện bài tiếp theo"), `:675-690` ("Luyện gợi ý hôm nay"), `:495-509` (quick drill); `CatalogBrowser.tsx:718-728` ("Nói ngay" × 20 thẻ) | Có **4 loại CTA "bắt đầu"** khác nhau trên cùng màn. Chúng dùng nguồn cấu hình khác nhau (QuickSetup, StudyPath, DailyPlan, Catalog + `selectedMode`), nên người dùng không đoán được bấm nút nào thì nói bài gì. | Một CTA chính duy nhất ở Hero, luôn hiển thị *chính xác* bài sẽ nói (tên + cấp + chế độ + ~phút). Các nguồn khác thành "Gợi ý khác" dạng danh sách 2–3 dòng. Thẻ kho chỉ còn 1 nút chính "Nói". | M | — |
| `UX-NAV-19` | P1 | `QuickSetupBar.tsx:820-824` (`disabled={!canStart}`, không có lý do); `CatalogBrowser.tsx:721-722` (lý do chỉ nằm trong `title`); `HomeSpeakingHub.tsx:214-225`, `:268-285` | Nút bắt đầu bị disabled mà **không nói vì sao** (thiếu key, HTTP, tổ hợp không hợp lệ). `title` không hiện trên cảm ứng. Hub: nếu có key nhưng `!isSecureContext` thì bấm "Luyện bài tiếp theo" chỉ đổi cấu hình rồi **im lặng**, không báo gì. | Không disable CTA chính. Khi chạm: thiếu key thì mở KeyVault kèm `pendingIntent`; HTTP thì hiện sheet hướng dẫn HTTPS (`LL-AUD-301`); tổ hợp sai thì nêu lý do và đưa nút sửa nhanh. Nếu buộc phải disabled thì đặt helper text ngay dưới nút. | S | `BR-24` (HTTPS); `ADR-002` |
| `UX-NAV-20` | P2 | `HomeScreen.tsx:70-151` + `HomeSpeakingHub.tsx:469-481` + `QuickSetupBar.tsx:904-955` + `LibraryScreen.tsx:105-110` | Số "lỗi đang mở" xuất hiện **4 lần** (thẻ thống kê, chip "Đến hạn ôn", khối xem trước 2 lỗi, badge tab). Mật độ thông tin cao, phân tán sự chú ý. | Home chỉ giữ 1 thẻ "Ôn nhanh: 3 lỗi · 5 cụm (2 phút)" có CTA nói ngay (mistake drill). Thống kê tổng chuyển sang tab Ôn tập. | S | `BR-18` (nhúng tối đa 2 lỗi) |
| `UX-NAV-21` | P2 | `HomeSpeakingHub.tsx:439-458` | Bộ chọn mục tiêu 5/10/15/20/30 phút (thiết lập hiếm khi đổi) chiếm vị trí đẹp trên Home. | Chuyển vào Settings → Mục tiêu, hoặc chạm vào vòng tiến độ để mở popover. Home chỉ hiển thị "7/10 phút". | S | — |
| `UX-NAV-22` | P2 | `HomeScreen.tsx:77` (`min-h-9` = 36px); `HomeSpeakingHub.tsx:474`, `:504` (`min-h-9`, `text-[11px]`), `:417` (`text-[10px]`), `:626` (`text-[11px]` link) | Nhiều vùng chạm 36px và chữ 10–11px trên mobile, dưới khuyến nghị 44px của Apple/WCAG 2.5.5 (AAA) và khó đọc. | Token tối thiểu: vùng chạm ≥ 44px, chữ phụ ≥ 12px, chữ thân ≥ 14px trên mobile. Ghi thành quy tắc trong `SPEC-UX-01` §3. | S | `SPEC-UX-01` §3 |
| `UX-NAV-23` | P2 | `CatalogBrowser.tsx:250`, `:320-322`, `:344-349` | "Nói ngay" trên thẻ kho dùng `selectedMode` ẩn từ QuickSetupBar. Nếu lần trước người dùng chọn `interpret` hoặc `diary` thì thẻ "Gọi đồ uống" sẽ chạy chế độ đó. Badge chế độ chỉ nằm ở tiêu đề kho. | Thẻ dùng `recommendedModes[0]` làm mặc định và hiển thị chip chế độ trên chính nút ("Nói · Roleplay ▾") để đổi nhanh. | S | — |
| `UX-NAV-24` | P2 | `m4/AiExamGeneratorModal.tsx:88-93` | Sinh đề AI sẽ âm thầm `selectSetupAxis({language, track:'exam', band})`, đổi ngôn ngữ và track toàn cục của người dùng (ví dụ đang học EN, sinh đề HSKK thì Home chuyển sang ZH). | Chỉ đổi cấu hình khi người dùng bấm "Thi ngay" hoặc "Chọn đề". Nếu khác ngôn ngữ hiện tại thì xác nhận trước. | S | — |
| `UX-NAV-25` | P3 | `QuickSetupBar.tsx:618-620`, `:858-902` | Nội dung phụ (Debate setup, "Bạn đối thoại AI" gồm 4 tham số) đặt ngay trên Home làm form dài thêm. | Gom vào bottom-sheet "Tùy chỉnh buổi nói" (Chế độ, Đối tác AI, Debate motion). | M | — |

### 3.4. Kho tình huống (Catalog)

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-26` | P1 | `CatalogBrowser.tsx:67-70` (khởi tạo = A1), `:71`, `:80-92` (chỉ đồng bộ khi `preferredBand` **thay đổi**) | **Lỗi khởi tạo**: mỗi lần mount, tab cấp độ mặc định là A1, bất kể trình độ đã chọn (B2, N3…). Người học B2 phải tự chuyển tab mỗi lần về Home. | Khởi tạo `useState(() => mapBandToCatalogLevel(activeLang, settings.preferredBand))`. Ưu tiên cấp đã lưu trong store UI (`UX-NAV-07`). | S | — |
| `UX-NAV-27` | P1 | `CatalogBrowser.tsx:148-156`, `:165-196` | Tìm kiếm chỉ chạy trên `levelSituations` (cấp đang chọn). Gõ "phỏng vấn" ở A1 thì không thấy kết quả ở B1–C1. Không có tìm kiếm toàn kho, không có sắp xếp. | Gõ từ khóa thì chuyển sang phạm vi "Tất cả cấp" (có chip "Chỉ cấp B1 ✕"), nhóm kết quả theo cấp. Thêm sắp xếp: Đề xuất (mặc định) / Số thứ tự / Chưa nói trước. Tìm không dấu tiếng Việt (`normalize('NFD')`). | M | `ADR-001` (không thêm thư viện search; 700 mục/ngôn ngữ lọc tuyến tính là đủ) |
| `UX-NAV-28` | P2 | `CatalogBrowser.tsx:535-538` | Empty state chỉ ghi "Không tìm thấy… khớp bộ lọc hiện tại", không có hành động. | Thêm nút [Xóa bộ lọc] và [Tìm ở mọi cấp], kèm gợi ý "Tạo 10 tình huống AI về '{query}'" (dùng lại `generateAiCatalogBatch` với `topicHint=query`). | S | — |
| `UX-NAV-29` | P1 | `CatalogBrowser.tsx:108-132`, `:477-484`; `HomeSpeakingHub.tsx:88-92` (nuốt lỗi) | Tải catalog lỗi (offline lần đầu, SW chưa cache) thì chỉ hiện chữ đỏ, **không có nút thử lại**. Hub nuốt lỗi StudyPath và rơi về chữ trung tính. Không phân biệt offline với lỗi dữ liệu. | Error state chuẩn: biểu tượng + "Không tải được kho (mất mạng?)" + [Thử lại]. Nếu `navigator.onLine === false` thì dùng copy offline. Ghi mã `LL-*` vào diagnostics, không hiện cho người dùng. | S | `SPEC-ERR-01` (AppError, không log body) |
| `UX-NAV-30` | P2 | `CatalogBrowser.tsx:531-534` | Loading chỉ là một dòng chữ "Đang tải kho tình huống...", nên layout nhảy khi lưới 20 thẻ xuất hiện. | Skeleton 4–6 thẻ với chiều cao cố định (dùng lại `lingo-shimmer`). | S | — |
| `UX-NAV-31` | P2 | `CatalogBrowser.tsx:108-118` (tải ngay khi mount Home); `public/packs/catalog/*-catalog.json` 427–504 KB mỗi file | Home mount là fetch và parse ngay toàn bộ catalog ngôn ngữ (~0,45 MB thô) dù người dùng có thể không cuộn tới. Trên 4G/thiết bị yếu có thể trễ tương tác Home. | Hoãn tải bằng `IntersectionObserver` hoặc `requestIdleCallback`, hoặc khi mở tab Khám phá. Cân nhắc tách `catalog-index.json` (id, num, title, level, domain) khỏi phần chi tiết. | M | `BR-09` (fetch packs theo nhu cầu); `ADR-001` |
| `UX-NAV-32` | P2 | `CatalogBrowser.tsx:736-762` | Phân trang 20 thẻ/trang: bấm "Trang sau" ở cuối danh sách thì không cuộn về đầu lưới, mobile vẫn đứng ở đáy trang mới. Không có ô nhảy trang (100 mục/cấp = 5 trang). | Đổi trang thì `scrollIntoView` về đầu lưới (tôn trọng `prefers-reduced-motion`). Mobile cân nhắc "Xem thêm 20" (append) thay cho phân trang. Với ≤ 100 mục/cấp thì không cần virtualization. | S | — |
| `UX-NAV-33` | P2 | `CatalogBrowser.tsx:593-604` | Nút thùng rác trên thẻ AI xóa **ngay**, không xác nhận, không hoàn tác. | Snackbar "Đã xóa #105 · [Hoàn tác]" 5 giây (soft delete theo `deletedAt` sẵn có), hoặc xác nhận inline như KeyVault. | S | `SPEC-UX-01` §4 ("Xác nhận trước khi xóa vĩnh viễn") |
| `UX-NAV-34` | P2 | `CatalogBrowser.tsx:438-460` | Ô "Gợi ý AI (vd: bán hàng B2B)" và nút "+10 tình huống AI" đặt sát ô Tìm kiếm, cùng kiểu ô nhập nên dễ gõ nhầm chỗ. Đây cũng là thao tác tốn quota. | Tách thành thẻ cuối danh sách hoặc nút trong menu "⋯" của kho: "Tạo thêm bằng AI". Mở sheet có ô chủ đề, ghi rõ ước lượng quota và cảnh báo 429. | S | `LL-EVAL-503`/429 (fallback) |
| `UX-NAV-35` | P3 | `CatalogBrowser.tsx:42`, `:325` ("2.900+"); `QuickSetupBar.tsx:714-715`; `PROJECT_STATE.md:81` ("2,400 … `A0..C1`"); dữ liệu thực tế: `en-catalog.json` có 700 mục `A0..C2` | Số lượng tình huống không thống nhất giữa copy, spec và dữ liệu (2.400 / 2.800 / "2.900+"). | Luôn tính số từ dữ liệu đã tải. Cập nhật `STATE-01` và `SPEC-P4-M4` cho đúng dải cấp (A0..C2). | S | `DoD` (docs đồng bộ) |
| `UX-NAV-36` | P2 | `QuickSetupBar.tsx:719-788`, `:768-785`; `ui/SelectField.tsx:354-356` (listbox không có ô lọc) | Ô chọn "Tình huống" liệt kê khoảng 100 mục của cấp hiện tại trong popover không có tìm kiếm hay typeahead. Đây là bản trùng chức năng với Kho. | Bỏ ô chọn tình huống khỏi Home v2. Bài được chọn từ Kho hoặc lộ trình, Hero chỉ hiển thị tên và nút "Đổi bài" (mở Kho). | M | — |
| `UX-NAV-37` | P3 | `CatalogBrowser.tsx:266-278` và `QuickSetupBar.tsx:808` | Warm-up ở thẻ Kho chạy được khi chưa có key, nhưng Warm-up ở QuickSetup thì bị disabled khi chưa có key, nên hành vi không nhất quán. | Thống nhất: Warm-up luôn cho phép (dữ liệu tĩnh, 0 REST theo `BR-09`). Chỉ chặn ở bước "Vào nói". | S | `BR-09` |

### 3.5. Library

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-38` | P2 | `LibraryHistoryPanel.tsx:131-198` | Lịch sử render **toàn bộ** phiên, không phân trang hay nhóm theo ngày. Mỗi mục chỉ có "Xem lại Debrief", không có "Luyện lại bài này". | Nhóm theo ngày (Hôm nay / Tuần này / Cũ hơn), tải thêm 20 mục mỗi lần. Thêm CTA phụ [Nói lại] để start lại với cùng scenario/situation. | M | `BR-25` (FIFO WAV: báo "đã hết audio" khi blob bị dọn) |
| `UX-NAV-39` | P2 | `LibraryHistoryPanel.tsx:133`, `:148-150` | `band = evaluation?.overallBand ?? session.targetBand`: phiên chưa chấm hoặc phiên trống vẫn hiện "Band: {mục tiêu}" như thể là điểm đạt được. | Không có evaluation thì hiển thị "Chưa chấm" hoặc "Mục tiêu B1" (màu trung tính), không dùng nhãn Band màu success. | S | `LL-EVAL-505` (phiên trống) |
| `UX-NAV-40` | P2 | `LibraryScreen.tsx:117`, `:266-295`; `HomeSpeakingHub.tsx:486` (`openLibraryTab('progress')`) | Tab "Lộ trình & Radar" trộn 2 khái niệm: tiến độ (biểu đồ) và nội dung học (lộ trình). Chip "Trọng tâm" ở Home mở tab Tiến độ nhưng sub-tab có thể đang là "Lộ trình" (state cục bộ `useState('charts')` reset theo mount, nhưng không điều khiển được từ deep link). | Lộ trình chuyển sang tab Khám phá. Tiến độ (Biểu đồ + Radar + Streak lịch) nằm trong tab Ôn tập. Hỗ trợ `openLibraryTab('progress', {sub:'radar'})`. | M | — |
| `UX-NAV-41` | P3 | `LibraryScreen.tsx:190` (`grid-cols-2` mobile) | Tablist 4 tab xếp lưới 2×2 trên mobile, trông giống nút hơn tab và tốn chiều cao. | Đổi thành segmented cuộn ngang 1 hàng có indicator, hoặc đưa vào IA mới (Ôn tập có 3 sub-tab). | S | — |

### 3.6. Settings

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-42` | **P0** | `appStore.ts:236-240`, `:2177-2230` (`exportBackup`/`importBackup` có trong store); grep `exportBackup\|importBackup` trong `src/ui` → chỉ trả về chuỗi i18n; `vi.json:80-93` (chuỗi Backup không được dùng); `WaveformStage.tsx:170-178` (khôi phục `EXPORT_BACKUP` → `setActiveScreen('settings')`) | **Không có UI Sao lưu/Khôi phục JSON** (`FR-14`, `UC-08`). Khi gặp lỗi DB (`LL-DB-601` VersionError…), app hướng người dùng "Xuất bản sao lưu" rồi đưa sang Settings, nhưng ở đó **không có nút nào** → ngõ cụt, có nguy cơ mất dữ liệu. iOS Safari còn xóa storage sau 7 ngày. | Khôi phục thẻ "Dữ liệu của bạn": [Xuất bản sao lưu] (mặc định **không** kèm key; tùy chọn kèm key + passphrase), [Khôi phục từ file] (zod validate, xem trước số bản ghi, xác nhận), mốc "Sao lưu lần cuối". Lối khôi phục `EXPORT_BACKUP` phải cuộn hoặc focus thẳng vào nút xuất. | M | `BR-22`, `BR-23`, `LL-DB-601`, `SPEC-ERR-01` |
| `UX-NAV-43` | **P0** | `GeminiApiKeyPanel.tsx:28-31` (docstring: "without exposing manual model dropdowns or custom overrides"); `appStore.ts:1627-1640` (`customLiveModelId` được hỗ trợ nhưng UI không truyền); `vi.json:422-434` (chuỗi Custom Model không được dùng); `WaveformStage.tsx:105-107`, `:142-151` (khôi phục `SELECT_MODEL` chỉ mở KeyVault) | **Vi phạm bất biến `BR-01`**: AGENTS.md §2.1 bắt buộc "allow manual `customModelId` override", `FR-01` yêu cầu "hỗ trợ gõ tay". UI không có ô ghi đè, nên lỗi "Chọn lại Model" là ngõ cụt khi model khuyến nghị bị Google rút. | Settings → "Nâng cao" (thu gọn mặc định): hiển thị model Live/Evaluator/Translate đã khám phá (chọn được) và ô "Ghi đè Live Model ID" có [Áp dụng & kiểm tra]. Lỗi `SELECT_MODEL` mở thẳng mục này. | S | **`BR-01`** (bất biến #1) |
| `UX-NAV-44` | P1 | grep `a11yTapToTogglePtt` trong `src/ui` → chỉ đọc (`MicPttControl.tsx:31`, `ShadowingStage.tsx:29`), không có setter; `vi.json:66-68` | Tap-to-Toggle PTT (A11y, `SPEC-UX-01` §5) và ngưỡng im lặng VAD (`FR-03`: 1,2s/2,5s) **không chỉnh được** từ UI. Người hạn chế vận động hoặc dùng VoiceOver/TalkBack không bật được. | Thêm nhóm "Micro & Trợ năng": Chế độ mic; Ngưỡng im lặng (Nhanh 1,2s / Thong thả 2,5s); Tap-to-Toggle PTT (switch); Rung phản hồi. | S | `BR-33`, `SPEC-UX-01` §5 |
| `UX-NAV-45` | P1 | `CustomLanguageModal.tsx` (không được import ở đâu); `vi.json:98-107`, `:156` (chuỗi BYO/Custom-lang không được dùng); `CatalogBrowser.tsx:593-604` (chỉ xóa được AI situation) | Không có lối vào **Ngôn ngữ tùy chỉnh** (`FR-08` Custom `LanguageProfile`) và **quản lý bài BYO** (`FR-13`): không xem danh sách, không xóa, không chọn lại ngoài dropdown. Tính năng `DONE` trong `STATE-01` nhưng người dùng không chạm tới được. | Settings → "Nội dung của tôi": Bài BYO (danh sách, xóa, luyện), Đề AI (danh sách, xóa, tối đa N), Ngôn ngữ tùy chỉnh (mở `CustomLanguageModal`). Cập nhật `STATE-01` nếu cố ý ẩn. | M | `DoD` (`STATE-01` đúng trạng thái FR) |
| `UX-NAV-46` | P1 | `LibrarySettingsPanel.tsx:37` (Cloud Sync đứng đầu), `:39-58` (Key thứ hai) | Thứ tự ưu tiên ngược: tính năng **tùy chọn** (Google Sync) đứng trên điều kiện **bắt buộc** (API key). Người dùng first-run vào Settings sẽ thấy "Đăng nhập Google" trước. | Nhóm theo tần suất và độ quan trọng: 1) Kết nối AI (Key, Model) · 2) Luyện nói (mục tiêu, mic, tốc độ, transcript) · 3) Giao diện · 4) Dữ liệu & Đồng bộ (Sao lưu, Google Sync) · 5) Nâng cao (diagnostics, ngôn ngữ tùy chỉnh) · 6) **Vùng nguy hiểm** (xóa toàn bộ dữ liệu cục bộ, đăng xuất và xóa key trên máy). | M | `BR-35` (Sync tùy chọn) |
| `UX-NAV-47` | P2 | `LibrarySettingsPanel.tsx:1-185` (không có xóa dữ liệu hay vùng nguy hiểm); `CloudSyncSettingsPanel.tsx:174-185` (Đăng xuất không xác nhận, không nói rõ key trên máy có bị xóa không) | Thiếu phân tách an toàn và nguy hiểm. Đăng xuất Google không giải thích hệ quả với key và dữ liệu cục bộ. Không có "Xóa toàn bộ dữ liệu" (quyền riêng tư, máy dùng chung). | Vùng nguy hiểm viền đỏ ở cuối trang, mỗi hành động có xác nhận kèm mô tả hệ quả ("Key trên máy này vẫn giữ / sẽ bị xóa"). Gợi ý xuất sao lưu trước khi xóa. | M | `BR-22`, `SPEC-ERR-01` (không log key) |
| `UX-NAV-48` | P3 | `CloudSyncSettingsPanel.tsx:247-250` (hiện `syncError.code`); `vi.json` `insecureContextBanner` ("…(LL-AUD-301)…"), `charLimitError` ("LL-CNT-704: …") | Mã lỗi kỹ thuật `LL-*` hiện trực tiếp trong copy cho người dùng phổ thông. | Copy chính bằng ngôn ngữ đời thường; mã lỗi để ở "Chi tiết kỹ thuật" thu gọn hoặc trong gói diagnostics. | S | `SPEC-ERR-01` (mã chuẩn vẫn giữ trong `AppError`) |
| `UX-NAV-49` | P3 | `SettingsScreen.tsx:8-29` | Chưa cần tìm kiếm trong Settings vì chỉ có 3 thẻ. Khi khôi phục đủ ~20 tùy chọn (`UX-NAV-42..47`), trang sẽ dài. | Mobile: danh sách nhóm dạng iOS Settings, chạm vào để mở trang con. Desktop: sidebar nhóm + nội dung bên phải. Nếu > 25 mục thì thêm ô lọc client-side. | M | — |

### 3.7. Trạng thái hệ thống xuyên suốt (empty, loading, error, offline)

| ID | Mức | Bằng chứng | Vấn đề | Đề xuất cụ thể | Công sức | Bất biến liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UX-NAV-50` | P1 | grep `navigator.onLine` trong `src/` → chỉ có `retellRunner.ts:194`, `WordLookupModal.tsx:263`, `CatalogAiGenerator.ts:767` | Không có chỉ báo offline toàn cục. Người dùng offline vẫn bấm được "Nói ngay" rồi mới nhận lỗi WS. Không nói rõ phần nào vẫn dùng được (Warm-up, Sổ lỗi, Lịch sử). | Hook `useOnline()` (sự kiện `online`/`offline`). Banner mỏng "Đang offline: vẫn ôn được Sổ lỗi & Warm-up; cần mạng để nói với AI". CTA Live đổi sang trạng thái giải thích. | S | `BR-35` (Local-First hoạt động offline); `LL-SYNC-802` |
| `UX-NAV-51` | P2 | `HomeSpeakingHub.tsx:585-587`; `QuickSetupBar.tsx:477-507` | Empty state của người dùng mới (0 phiên) giống hệt người dùng cũ: vòng 0%, streak "0 ngày", dải 7 ngày rỗng. Cảm giác thất bại thay vì được chào đón. | Khi 0 phiên: thay Hub bằng thẻ "Buổi nói đầu tiên của bạn" (60 giây, có minh họa). Streak chỉ xuất hiện sau phiên đầu. | S | — |
| `UX-NAV-52` | P2 | `App.tsx:406-415` ("Đang tải màn hình..."); `HomeScreen.tsx:161-191` (skeleton tốt cho Hub/Catalog) | Fallback Suspense cấp màn hình chỉ là chữ. Không đồng nhất với skeleton đẹp ở Hub/Catalog. | Skeleton theo màn (Library: tablist + 3 thẻ; Settings: 3 nhóm). | S | `ADR-001` (lazy screens giữ nguyên) |

---

## 4. Đề xuất IA & luồng first-run mới

### 4.1. Kiến trúc thông tin (4 tab)

```
┌─ Nói (Home v2) ──────────── Hero "Hôm nay": 1 CTA Nói ngay + bài cụ thể
│                              Ôn nhanh (lỗi/cụm đến hạn) · Gợi ý khác (2–3)
├─ Khám phá ───────────────── Kho tình huống (cấp, lĩnh vực, tìm toàn kho)
│                              Lộ trình 15 bài/ngôn ngữ · Đề thi chuẩn & AI · BYO
├─ Ôn tập ─────────────────── Sổ lỗi · Cụm câu · Lịch sử (nhóm ngày)
│                              Tiến độ (Biểu đồ, Radar, lịch Streak)
└─ Cài đặt ────────────────── Kết nối AI · Luyện nói · Giao diện · Dữ liệu & Đồng bộ
                               Nâng cao · Vùng nguy hiểm
```
- **Mobile (`< 640px`)**: bottom bar 4 tab, ẩn trong Stage/Warmup như hiện nay. Header chỉ còn logo + chỉ báo trạng thái (offline, sync).
- **Tablet (640–1024px)**: bottom bar hoặc rail trái (icon + nhãn).
- **Desktop (`> 1024px`)**: sidebar trái 4 mục + vùng nội dung. Home 2 cột (Hero | Ôn nhanh & Gợi ý).
- **Back**: mỗi chuyển tab là `pushState`. Back từ trang con quay về tab gốc. Back ở tab gốc khác "Nói" thì về "Nói". Back ở "Nói" thì để hệ điều hành xử lý (thoát). Trong Stage: Back mở xác nhận kết thúc phiên (`BR-31`, không reload).
- **Deep link**: `/?tab=explore&level=B1&q=interview`, `/?situation=<id>`, `/?tab=review&sub=mistakes`, `/?tab=settings&section=data`.

### 4.2. Luồng first-run mới (mục tiêu ≤ 7 chạm tới câu nói đầu tiên, không tính thao tác ở AI Studio)

```
[Màn chào 1/3] "Luyện nói với AI, giọng nói đi thẳng tới Google."
   Chọn ngôn ngữ muốn nói: [EN] [中文] [日本語] [한국어]               ← chạm 1
[Màn 2/3] "Kết nối Gemini (miễn phí)"  ▸ Vì sao cần? (disclosure)
   ① [Mở Google AI Studio ↗]   ② [Dán key từ clipboard] (tự kiểm tra AIza…)  ← chạm 2–3
   ③ tự xác minh (GET /v1beta/models) ─► ✓ "Đã kết nối · model tự chọn"
   Liên kết phụ: "Tôi đã có bản sao lưu → Khôi phục"
[Màn 3/3] "Bạn đang ở trình độ nào?"
   [Kiểm tra 3 phút (nói 4 câu)]  [Tự chọn: A0 A1 A2 B1 B2 C1]       ← chạm 4
   Trình độ đã có (tự chọn hoặc kết quả placement) ─►
[Kết quả] "B1 · Gợi ý: #014 Đặt bàn nhà hàng (Roleplay, ~3 phút)"
   [🎙 Nói ngay]  ← chạm 5 (khởi tạo AudioContext đồng bộ trong click; ADR-002)
   ▸ Cho phép micro (hộp thoại hệ thống) ─► Stage
```
- Có nút "Bỏ qua" ở mọi bước. Người dùng vào Home v2 với checklist 3 bước còn dở (`UX-NAV-09`).
- Có `pendingIntent`: nếu người dùng chạm "Nói" ở bất kỳ đâu khi chưa có key, KeyVault mở ra. Lưu key xong, CTA trong modal trở thành **[Tiếp tục: Nói #042]**, một chạm mới nên vẫn giữ được cử chỉ người dùng cho iOS.
- Không ép đăng nhập Google. Gợi ý "Sao lưu tiến độ" chỉ xuất hiện sau Debrief đầu tiên.
- Không lưu, không log raw key ngoài `SecureKeyStorageAdapter` (`BR-03`).

---

## 5. Wireframe Home v2

### 5.1. Mobile (`< 640px`)

```
┌─────────────────────────────────────┐
│ ◉ LingoLive          ⚡offline? ☁✓ │  header 48px, chỉ trạng thái
├─────────────────────────────────────┤
│ Chào buổi tối 👋                     │
│ ┌─────────────────────────────────┐ │
│ │ (◔ 4/10 phút)  🔥 5 ngày         │ │  vòng nhỏ + streak, 1 dòng
│ │ ─────────────────────────────── │ │
│ │ BÀI TIẾP THEO · Lộ trình 4/15    │ │
│ │ Đặt bàn nhà hàng cuối tuần       │ │
│ │ B1 · Roleplay · ~3 phút          │ │
│ │ [ 🎙  NÓI NGAY            ]  ◀── │ │  CTA chính, h ≥ 56px
│ │ EN · B1 · Roleplay  ✎ Đổi        │ │  chip, mở bottom-sheet cấu hình
│ └─────────────────────────────────┘ │
│ ┌ Ôn nhanh 2 phút ────────────────┐ │
│ │ 3 lỗi · 5 cụm đến hạn   [Nói ▸] │ │  mistake drill, 1 chạm
│ └─────────────────────────────────┘ │
│ Gợi ý khác                           │
│  ▸ Phản xạ nhanh: Giới thiệu bản thân│
│  ▸ #042 Hỏi đường ga tàu (B1)        │
│  ▸ Xem kho 700 tình huống →          │  sang tab Khám phá
│                                      │
├─────────────────────────────────────┤
│ 🎙 Nói │ 🧭 Khám phá │ 📚 Ôn tập │ ⚙ │  bottom bar + safe-area
└─────────────────────────────────────┘

Bottom-sheet "✎ Đổi" (thay QuickSetupBar):
┌─────────────────────────────────────┐
│ ──                                   │
│ Ngôn ngữ  [EN][ZH][JA][KO]           │
│ Trình độ  [A1][A2][B1●][B2][C1]      │
│ Chế độ    Roleplay ▾  (mô tả 1 dòng) │
│ Bạn đối thoại AI ▸ Nhẹ·Tự nhiên·Aoede│
│ [ Áp dụng ]                          │
└─────────────────────────────────────┘
```

### 5.2. Desktop (`> 1024px`)

```
┌────────────┬───────────────────────────────────────────────────────────────┐
│ ◉ LingoLive│  Chào buổi tối · Mục tiêu hôm nay 4/10 phút · 🔥 5 ngày        │
│            ├──────────────────────────────────┬────────────────────────────┤
│ 🎙 Nói  ●  │ BÀI TIẾP THEO (Lộ trình 4/15)    │ ÔN NHANH                   │
│ 🧭 Khám phá│ Đặt bàn nhà hàng cuối tuần       │ 3 lỗi · 5 cụm   [Nói ▸]    │
│ 📚 Ôn tập  │ B1 · Roleplay · ~3 phút          │ • "I have went" → "I went" │
│ ⚙ Cài đặt  │ Twist: Nhà hàng hết bàn ⟳        │ • ending /d/ "delayed"     │
│            │ [ 🎙 NÓI NGAY  (Space) ]         ├────────────────────────────┤
│            │ EN · B1 · Roleplay · Nhẹ ✎       │ TUẦN NÀY  T2 T3 T4 T5 T6..  │
│            │ [Warm-up 30s]  [Đổi bài ▾]       │           ✓  ✓  ✓  ❄  ●    │
│            ├──────────────────────────────────┴────────────────────────────┤
│            │ GỢI Ý KHÁC                                                     │
│            │ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐            │
│ ─────────  │ │Phản xạ nhanh │ │#042 Hỏi đường│ │Đề TOEIC Q11  │            │
│ ☁ Đã đồng bộ│ │~2p  [Nói]    │ │B1 ~3p [Nói]  │ │~4p  [Thi]    │            │
│ v0.3.0     │ └──────────────┘ └──────────────┘ └──────────────┘            │
└────────────┴───────────────────────────────────────────────────────────────┘
Phím tắt Home: Space/Enter = Nói ngay · / = tìm trong Khám phá · G E = sang Khám phá
```

### 5.3. Trạng thái Hero
| Trạng thái | Hero hiển thị |
| :--- | :--- |
| Đang bootstrap | Skeleton (không có banner key) |
| Chưa có key | "Kết nối Gemini để bắt đầu" + [Kết nối (1 phút)]; bài gợi ý vẫn hiển thị (xem trước được, Warm-up dùng được) |
| HTTP không an toàn | Thẻ vàng "Cần mở qua HTTPS để dùng micro" + hướng dẫn (`BR-24`) |
| Offline | "Cần mạng để nói với AI" + [Ôn Sổ lỗi offline] |
| 0 phiên | "Buổi nói đầu tiên (60 giây)", ẩn streak |
| Đã xong lộ trình | "Hoàn thành 15/15 🎉" + [Chọn trong kho {level}] |

---

## 6. Rủi ro

| Rủi ro | Ảnh hưởng | Giảm thiểu |
| :--- | :--- | :--- |
| Tái cấu trúc Home làm vỡ E2E `M1–M4`: `h1` "Chọn cấu hình luyện nói", `home-stat-*`, `start-session-btn`, `QuickSetupBar` ở `/` được yêu cầu giữ (`SPEC-P4-M4` dòng 123) | CI đỏ, gate M3/M4 | Giữ `data-testid` cũ trên phần tử tương đương, chạy 2 phiên bản sau feature flag và cập nhật spec, test trong cùng PR (DoD) |
| Thêm router hoặc History làm tăng bundle | Vượt `< 180KB gzip` | Tự viết lớp `NavHistory` khoảng 1 KB, không dùng `react-router`. Capacitor `backButton` import động chỉ trên native |
| `pendingIntent` tự start phiên sau `await` (lưu key, placement) | `AudioContext` bị chặn trên iOS Safari (`ADR-002`) | Luôn cần một chạm mới. CTA "Tiếp tục" gọi `initOnUserGesture()` đồng bộ đầu handler |
| Mô hình mã hóa key đồng bộ Google: `vault-key` do server cấp (`appStore.ts:273-283`) có thể không đúng nghĩa E2EE/passphrase của `BR-35` | Rủi ro bảo mật và pháp lý, copy sai sự thật | Cần security review riêng trước khi viết copy (`UX-NAV-11`). Tạm thời đặt mặc định **tắt** |
| Khôi phục Backup/Import mở lại bề mặt tấn công (file độc) | Ghi đè dữ liệu | Giữ zod validate + `schemaVersion` (`UC-08`), xem trước và xác nhận, không bao giờ import key không mã hóa |
| Hiển thị model override cho người dùng phổ thông gây rối | Cấu hình sai, lỗi kết nối | Đặt trong "Nâng cao" thu gọn, kèm [Kiểm tra] và [Khôi phục mặc định] |
| Hoãn tải catalog có thể làm chậm Daily Plan (đang dùng `catalogsByLanguage`) | Gợi ý trống lúc đầu | Index nhẹ (`catalog-index.json`) hoặc fallback gợi ý từ StudyPath |

---

## 7. Cần xác minh bằng mắt hoặc thiết bị thật

1. **Chiều cao thực tế của QuickSetupBar** trên iPhone SE/13 mini (375×667) và Android 360×800: CTA "Luyện bài tiếp theo" có nằm dưới màn hình đầu tiên không (`UX-NAV-17`).
2. **Nút Back Android** (PWA standalone + Capacitor) ở Home, Library, Settings, modal và Stage: xác nhận app thoát hoặc mất phiên (`UX-NAV-01`).
3. **Chớp banner thiếu key** khi khởi động lạnh với IndexedDB nhiều dữ liệu, trên thiết bị tầm trung (`UX-NAV-16`).
4. **Bottom bar mobile** có che CTA hoặc phân trang cuối Home không (`pb-24` tại `HomeScreen.tsx:55`), và safe-area trên iPhone có Home Indicator.
5. **Popover SelectField** ~100 mục trên mobile (`max-h-[54vh]`): cuộn, VoiceOver, TalkBack (`UX-NAV-36`).
6. **Thời gian parse catalog** khoảng 0,45 MB trên Android tầm thấp và ảnh hưởng tới tương tác đầu tiên của Home (`UX-NAV-31`).
7. **Luồng OAuth Google** trên Capacitor/Tauri: nút bị disable (`CloudSyncSettingsPanel.tsx:223`), copy giải thích có rõ không.
8. **Độ tương phản** của chữ 10–11px `--text-secondary` trên nền gradient Hub (`HomeSpeakingHub.tsx:516`) ở Light mode.
9. **Hành vi bàn phím ảo** khi focus ô key trong modal trên iOS: modal có bị đẩy hoặc che nút "Kiểm tra & Lưu" không.
10. **Đồng bộ key qua Google**: kiểm tra thực tế key có được giải mã ở máy thứ hai mà không cần passphrase không, để chốt copy (`UX-NAV-11`).
