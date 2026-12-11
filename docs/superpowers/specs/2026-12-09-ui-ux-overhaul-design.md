# Spec Nâng cấp UI/UX Toàn diện — LingoLive (`SPEC-UX-V2`)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-UX-V2` |
| **Phiên bản** | `v0.5` *(`UX-1.5`: P7/§7 mở **một** ngoại lệ font tiêu đề Nunito Latin/Việt tự host (`ADR-006`, `OD-10`), vẫn cấm webfont CJK; đợt nền `UX-1.5` (`SPEC-UX-VIS-01`, `OD-12`) dự kiến trước `UX-2` lượt B nhưng gộp sau `UX-2` lượt B/`UX-3`; trước đó `v0.4` — ghi tiến độ: `UX-0..UX-3` đã triển khai (`UX-2` lượt B và `UX-3` trên nhánh tích hợp) và qua cổng tự động, `M5` = `GATE_REVIEW` ở `PROJECT_STATE`; còn `WP-3.5` (quét cuối), WebKit và thiết bị thật — xem `ux-v2-deltas/OPEN-ITEMS.md`; trước đó `v0.3`: ghi tiến độ `UX-2` lượt A và tồn đọng chuyển đợt sau — xem `PLAN-UX-V2` §0.5; trước đó `v0.2`: quyết định `OD-04..08` đã chốt 2026-12-09 theo `PLAN-UX-V2` §0.1 và tiến độ `UX-1`; trạng thái giữ nguyên `DRAFT`)* |
| **Trạng thái** | `DRAFT` — chờ chủ sản phẩm duyệt §9 (Quyết định cần chốt) trước khi mở milestone |
| **Ngày** | `2026-12-09` |
| **Commit tham chiếu** | `c9dbda5` (`main`) |
| **Nguồn đầu vào** | 7 báo cáo audit tĩnh trong [ui-ux-audit/](ui-ux-audit/) (`AUDIT-UX-01..07`), do 7 subagent Opus thực hiện song song |
| **Tài liệu liên quan** | [ui-ux-spec.md](../../specs/ui-ux-spec.md) (`SPEC-UX-01`, sẽ được cập nhật khi spec này được duyệt) · [03-ux-and-wireframes.md](../../03-ux-and-wireframes.md) · [PROJECT_STATE.md](../../PROJECT_STATE.md) · [AGENTS.md](../../../AGENTS.md) |

> **Phạm vi trung thực.** Toàn bộ phát hiện đến từ **đọc code tĩnh** và nghiên cứu web; chưa ai chạy app trên thiết bị. Mọi mục "cần xác minh bằng mắt/thiết bị thật" nằm trong từng báo cáo audit. Spec này chỉ **đề xuất**; không có dòng code nào được sửa khi viết nó.

---

## 1. Kết luận điều hành

LingoLive có nền kỹ thuật rất chắc (state machine, audio, scoring) nhưng **lớp UI đã tụt lại sau lõi** và sau 2–3 commit rút gọn gần đây. Có ba nhóm vấn đề, theo thứ tự cần xử lý:

1. **Mất niềm tin / ngõ cụt (cần sửa ngay, không cần thiết kế lại):** điểm "ước lượng" thực chất là band mục tiêu của người dùng; nút khôi phục lỗi dẫn tới màn không có gì để bấm; nút mic báo "đang bật" khi mic đã đóng; Retell lộ đáp án trong lúc người học kể.
2. **Nợ nền tảng:** chưa có thang token/primitive, focus và contrast trượt WCAG 2.2 AA ở vài điểm, i18n mới phủ ~57%, logic trạng thái mic nằm ở 3 nơi lệch nhau, 8 thanh pha chế độ tự dựng riêng.
3. **Cơ hội khác biệt hóa:** thời gian tới lần nói đầu tiên (đang ~17 lần chạm + rời app), trạng thái "AI đang nghĩ", Debrief có "việc nên làm tiếp", ôn lỗi nói theo lịch (SRS), giải thích chi phí BYOK theo phút nói.

**Ngân sách bundle:** entry hiện ≈ **145,7 KiB / 180 KiB gzip** (79%) theo `AUDIT-UX-06` (`AUDIT-UX-01` đo ≈142 KiB trên một bản `dist/` cũ hơn; cần build lại để chốt). Spec đặt trần **+12 KiB** cho toàn bộ UI v2 (§7); design system v2 kỳ vọng trung tính hoặc giảm vì hết lặp class.

---

## 2. Nguyên tắc thiết kế (áp cho mọi quyết định)

| # | Nguyên tắc | Hệ quả cụ thể |
| :-- | :--- | :--- |
| P1 | **Mở lên là nói.** Một CTA chính trên Home; cấu hình là phụ. | Home v2, first-run ≤ 5 chạm, "nói thử không cần key" |
| P2 | **Luôn biết đến lượt ai.** Nghe / Nghĩ / Nói tách bạch, có chữ + hình dạng, không chỉ màu. | `selectMicUiState`, trạng thái `WaitingAI`, `aria-live` |
| P3 | **Không bao giờ nói dối về điểm.** Dữ liệu ước lượng/thiếu phải trông khác dữ liệu thật. | Nhãn "Ước lượng", ẩn vòng điểm xanh khi fallback |
| P4 | **Không có ngõ cụt.** Mọi CTA khôi phục lỗi phải dẫn tới hành động thực hiện được. | Khôi phục Backup/Model override, `ErrorSurface` có CTA |
| P5 | **Thi thật ≠ luyện.** `strict` (ít xao nhãng, không sửa) và `practice` (khoan dung). | `ModeShell` cờ `strict` |
| P6 | **Một nguồn sự thật cho mỗi trạng thái.** UI, phím tắt, gate đọc cùng một selector. | Loại bỏ logic mic nhân bản |
| P7 | **Nhẹ là tính năng.** Không webfont CJK, không thư viện UI nặng; primitive tự viết. Ngoại lệ duy nhất (`UX-1.5`, `ADR-006`): font tiêu đề Nunito 800 Latin/Việt tự host, `woff2 <= 45 KiB`, không preload. | Trần +12 KiB, không đụng bất biến `AGENTS.md` §2.5 |
| P8 | **A11y là tiêu chí nghiệm thu, không phải bước cuối.** | Axe trong CI, mobile viewport project |

---

## 3. Phát hiện đã xác minh trực tiếp trong code

Tôi đã tự đối chiếu các phát hiện P0 quan trọng nhất với mã nguồn tại `c9dbda5` trước khi đưa vào spec:

| Phát hiện | Mã audit | Kết quả đối chiếu |
| :--- | :--- | :--- |
| Fallback text-only dùng band mục tiêu làm điểm tổng | `UX-DBF-01` | **Đúng.** `evaluationHelpers.ts:107` khởi tạo `overallBand = params.targetBand`; 4 tiêu chí cùng một `ratio` cứng 0.65/0.45/0.35 (`:63-85`). Nhánh `examType` có thể ghi đè, nhánh còn lại thì không. |
| Backup/Restore không còn lối vào UI | `UX-NAV-42`, `UX-XC-26` | **Đúng.** `grep` toàn `src/ui` không còn lời gọi `exportBackup`/`importBackup`/`exportDiagnostics`; chỉ còn chuỗi i18n ở `WaveformStage.tsx:115,178`. |
| Không có ô nhập tay Model ID (`BR-01`) | `UX-NAV-43` | **Đúng.** `grep customModelId` trong `src/ui` không có kết quả, dù store hỗ trợ. |
| Retell lộ truyện khi người học kể | `UX-MODE-17` | **Đúng.** Che chữ chỉ khi `isRetellListenPhase` (`TranscriptPane.tsx:158,382`); các pha khác hiện đầy đủ. |
| Transcript xếp trước trên mobile, 42vh | `UX-MODE-01`, `UX-STG-04` | **Đúng.** `StageScreen.tsx:477-480` (`order-first`, `max-lg:max-h-[42vh]`). |
| Mic gate đóng khi AI nói (Hands-Free) | `UX-STG-01` | **Đúng một nửa.** Gate đóng thật (`liveEventHandler.ts:875-876`). Nhãn "Micro rảnh tay đang bật" phụ thuộc `isMicPaused` (`MicPttControl.tsx:131-134`); chưa xác minh được `isMicPaused` có bật lúc AI nói hay không → cần test runtime. |
| Prompt Pronunciation chèn mẹo tiếng Việt vào audio kể cả A0 | `UX-MODE-18` | **Đúng, nhưng có chủ đích.** Nhánh `pronunciation` đặt trước nhánh A0 (`PromptBuilder.ts:416-418`) và ghi rõ "in pronunciation mode only". Là **xung đột chính sách** với `AGENTS.md` §2.4, cần quyết định (§9, D3). |
| Khóa giải mã Cloud Sync do server cấp | (`AUDIT-UX-02`) | **Đúng về cơ chế.** `functions/api/auth/vault-key.ts` trả `deriveUserVaultSecret(session.sub, env)`: khóa tất định theo user từ secret của server. Có xung đột với mô tả E2EE bằng passphrase ở `BR-35`/`ADR-005`. **Ngoài phạm vi UI**, xem §8. |

Các phát hiện còn lại (hơn 250 mục) dựa trên bằng chứng `file:dòng` trong từng báo cáo; chưa được tôi tái kiểm từng cái.

---

## 4. Danh mục phát hiện (tổng hợp)

| Báo cáo | Số phát hiện | Ghi chú nổi bật |
| :--- | :-: | :--- |
| `01` Design system | 30 | 1 P0 contrast `#34d399` (1,92:1), `SelectField` mất focus, viền input 1,5:1, ~41 control < 44px, 73× `text-[11px]`. **Tiền đề đính chính:** dự án dùng **Tailwind v4**, không phải CSS thuần. |
| `02` Điều hướng/Home/Library/Settings | 52 | 2 P0 (mất Backup, mất Model override); first-run ~17 chạm; Back Android thoát app; Kho tình huống luôn mở ở A1. |
| `03` Stage | 35 | 4 P0 (trạng thái mic sai/3 nơi lệch/dock bị bỏ/khóa xám khi thi); TTS trình duyệt có thể lọt vào mic (`BR-07`). |
| `04` Chế độ thi & drill | 34 | 2 P0 (layout mobile, Retell lộ truyện); không có tiếng bíp thi; 8 thanh pha rời rạc. |
| `05` Debrief & tiến độ | 47 | 5 P0 (điểm giả, "không có lỗi" giả, lịch sử hiện band mục tiêu, checklist chờ giả); thiếu Next Best Action. |
| `06` Xuyên suốt | 54 | 1 P0 (trùng `NAV-42`); WCAG trượt 1.4.11/2.1.4/4.1.2; i18n ~57%; 29 khối `role="alert"` tự dựng; không axe/mobile project. |
| `07` Benchmark | 15 pattern + 8 tránh | Nguồn có URL; nhiều mục đánh dấu "chưa xác minh". |

Khoảng 250 phát hiện; chỉ **8 mục P0 độc lập** sau khi gộp trùng (xem `HF-01..08`, §6).

---

## 5. Kiến trúc đề xuất (v2)

### 5.1 Design System v2 (`WS-A`)
- Chuyển token sang `@theme inline` của Tailwind v4; bổ sung thang **typography, spacing, radius, z-index, duration/easing**. Gỡ khối light bị sao chép 2 lần (`tokens.css:45-89` và `91-133`).
- Cặp token mới: `--state-success-solid` + `--on-success` (thay chữ trắng trên `#34d399`); viền control đạt ≥ 3:1; focus ring có lớp `outline` để sống sót ở Forced Colors.
- **Primitive tự viết (8–10, mục tiêu ≤ 4 KiB gzip tổng):** `Button`, `IconButton`, `Input`, `Badge`, `Card`, `Sheet` (bottom-sheet), `Toast/ErrorSurface`, `Tabs`, `Tooltip` (tùy chọn). `ModalShell` thêm scroll-lock, portal, `dvh`, đóng backdrop chỉ khi cả `pointerdown` và `pointerup` đều trên backdrop.
- Đồng bộ `theme-color`/nền giữa `index.html`, manifest và `App.tsx` (hiện 3–4 giá trị khác nhau, gây nháy khi khởi động). Cập nhật `SPEC-UX-01` cho khớp (8/10 giá trị màu đang lệch).

### 5.2 Mic & Turn state (`WS-B`)
- Một selector thuần `selectMicUiState(session, mode, settings)` → `{ kind, labelKey, icon, canTapToSpeak, canHoldToSpeak, announce }`, dẫn xuất từ **cùng** hàm `shouldMicGateBeOpen` mà gate dùng. UI nút mic, `useStageShortcuts` và `WaveformStage` đều đọc selector này.
- Thêm trạng thái hiển thị **`WaitingAI`** (nghĩ) bên cạnh Listening / UserSpeaking / AiSpeaking; mỗi trạng thái có **nhãn chữ + hình dạng riêng**, không chỉ màu.
- Bảng ma trận trạng thái → hiển thị đầy đủ nằm ở `AUDIT-UX-03` §4; làm test table-driven.

### 5.3 Stage v2 (`WS-C`)
- **Mic Dock cố định đáy** (khôi phục theo `SPEC-UX-01 §3`, thay cho thay đổi ở `c9dbda5`), gồm Turn Indicator, nút mic, Chậm (R), Phụ đề (T); `HintRescueSheet` tính offset theo dock.
- Transcript chiếm phần còn lại; đổi `order-first` 42vh thành bố cục theo chế độ (Exam dùng Focus Layout bên dưới).
- Mọi panel phụ (Phrasebook, Scratchpad, Hint, WordLookup) là `Sheet` có quản lý mic. Phát âm mẫu đi qua `AudioEngine`, **không** dùng `speechSynthesis` trong phiên Live (`BR-07`).
- Transcript: `role="log"`, một tab-stop thay vì mỗi từ một `<button>`, cỡ chữ chỉnh được, phiên âm căn theo chữ. Giữ nguyên `<ruby>` qua React.
- Chỉ báo `activeSpeakingSec` tách khỏi `StageScreen` (hiện re-render ~10 Hz).

### 5.4 ModeShell / PhaseBar (`WS-D`)
- Một component dùng chung cho 11 chế độ: tiêu đề pha, đồng hồ, tiến độ x/y, CTA kế tiếp, bộ announcer `aria-live`, cờ `strict | practice`.
- **Exam Focus Layout (`strict`):** đồng hồ + đề + Cue Card + ảnh lên đầu; ẩn Hint, TPM meter và đồng hồ phụ; tiếng bíp đổi pha (đúng yêu cầu spec hiện có); đồng hồ ngừng khi đang nối lại (cần xác minh `examRunner.ts:246-256`).
- Chế độ bắt đầu đếm ngay khi `setupComplete` (Diary, 4-3-2) thêm bước "Sẵn sàng". Mọi chuỗi m4 đi qua `vi.json`.

### 5.5 Debrief v2 (`WS-E`)
- Thứ bậc: **Điểm (kèm độ tin cậy) → Lỗi chính → Next Best Action → chi tiết từng lượt**. Mobile: 1 CTA chính.
- **Nhãn độ tin cậy:** `Chấm bằng audio` / `Ước lượng từ văn bản` / `Chưa chấm`. Fallback ẩn vòng điểm xanh, ghi rõ giới hạn và nút "Chấm lại bằng audio" (`retryAudioEvaluation`, `BR-17`). Phiên cũ đã bị dọn WAV (`BR-25`) có banner giải thích.
- **Next Best Action** dùng `DailySpeakingPlanner` đã có (lỗi đến hạn SRS → cụm câu → kỹ năng yếu nhất).
- Chờ evaluator: tiến trình thật, đồng hồ đã chờ, nút hủy/để chạy nền; không khóa toàn bộ điều hướng.
- Biểu đồ: bảng dữ liệu thay thế, không chỉ phân biệt bằng màu; thêm xu hướng **điểm** (chỉ coi là điểm khi đã chấm thật).

### 5.6 IA, Home & First-run (`WS-F`)
- **IA 4 tab:** Nói · Khám phá · Ôn tập · Cài đặt (thay 3 mục hiện tại). Đồng bộ lịch sử trình duyệt/`popstate` và nút Back của Android.
- **Home v2:** một CTA "Nói ngay" (tiếp tục gợi ý từ planner); cấu hình gom vào sheet; Hub mục tiêu/lộ trình lên trước (đúng `SPEC-P4-M4 §3.2`).
- **First-run wizard ≤ 5 chạm, bỏ qua được:** ngôn ngữ/mục tiêu → key (giải thích BYOK, chi phí theo phút nói, dữ liệu đi đâu) → placement 4 nấc tùy chọn → vào phiên đầu. "Hoàn tất" phải thật sự dẫn vào phiên.
- **Nói thử không cần key** (quyết định D1): Warm-up + tự thu + nghe lại giọng, hoàn toàn local; mời nhập key sau.
- Kho tình huống mở theo trình độ đã chọn, tìm kiếm xuyên cấp, nút "đặt lại bộ lọc", thử lại khi lỗi, xác nhận khi xóa.
- **Settings** chia nhóm có vùng nguy hiểm; khôi phục **Backup/Restore/Diagnostics, Model override, PTT tap-to-toggle, ngưỡng VAD, BYO, ngôn ngữ tùy chỉnh** (§6, `HF-02/03`).

### 5.7 Xuyên suốt (`WS-G`)
- **`ErrorSurface`** duy nhất (thay 29 khối `role="alert"` tự dựng): phân cấp severity, CTA khắc phục theo mã `LL-*`, FATAL không đóng được, hướng dẫn quyền mic theo nền tảng. Ẩn mã `LL-*` khỏi người dùng cuối (vẫn có trong chi tiết/diagnostics).
- **i18n:** chuyển ~442 dòng hardcode ở 47 file TSX sang `vi.json`; thêm `messageKey` `err.*`; chuẩn bị `en.json`. Có lint chặn chuỗi mới hardcode.
- **Nền tảng:** `@capacitor/app` xử lý Back; Wake Lock trong phiên; `safe-area-inset-top` (Android targetSdk 35 edge-to-edge); thay `navigator.vibrate` (không chạy iOS) bằng tín hiệu thị giác/âm thanh; cảnh báo Bluetooth HFP giảm chất lượng mic.
- **A11y:** cho phép tắt/đổi phím tắt 1 ký tự (WCAG 2.1.4); sửa `SelectField` (4.1.2); focus ring chống Forced Colors; target ≥ 44px.

### 5.8 Điểm khác biệt (từ benchmark, `WS-H`)
- **Sửa lỗi theo từng mode:** Roleplay = recast ngầm + dồn về Debrief; Coach = bắt nói lại; Exam = không sửa.
- **Mistake Bank có lịch đến hạn** (Leitner/FSRS-lite), kết nối Next Best Action.
- **Chi phí theo "phút nói"** thay vì TPM thô; viết lại câu "100% riêng tư" cho trung thực với free tier Gemini (có thể được Google dùng để cải thiện sản phẩm ngoài EEA/CH/UK, theo `AUDIT-UX-07` §1.4; chưa tự xác minh nguồn).
- **Gamification lành mạnh:** mục tiêu "phút nói chủ động/tuần" khoan dung, không league, không thông báo đánh vào nỗi sợ mất.

---

## 6. Lộ trình theo giai đoạn

### Giai đoạn `UX-0` — Hotfix niềm tin & ngõ cụt *(làm trước, không cần thiết kế lại; có thể giao thẳng cho dev)*

| ID | Việc | Mã audit | Nghiệm thu |
| :-- | :--- | :--- | :--- |
| `HF-01` | Debrief fallback: hết dùng `targetBand` làm điểm; nhãn "Ước lượng", ẩn vòng điểm xanh; "không có lỗi" → "Chưa đủ dữ liệu"; lịch sử/biểu đồ không hiện band mục tiêu như điểm thật | `DBF-01..04` | Test đơn vị trên `buildTextFallbackEvaluation` + UI; không còn nơi nào hiển thị `targetBand` dưới nhãn điểm đạt |
| `HF-02` | Khôi phục Backup/Restore/Xuất chẩn đoán vào Settings (`BR-22`: bỏ key thô khi xuất mặc định) | `NAV-42`, `XC-26` | Mọi CTA `EXPORT_BACKUP` dẫn tới nút bấm được; E2E TC-33/34/40 |
| `HF-03` | Ô nhập tay `customModelId` + "Chọn lại Model" hoạt động (`BR-01`) | `NAV-43` | E2E: nhập tay model và bắt đầu phiên |
| `HF-04` | Nút mic: dùng selector chung; sửa nhãn khi AI nói; sửa khóa xám khi thi; sửa Retell Q&A + Hands-Free | `STG-01..03` | Test table-driven mọi `(SessionState × mode × micMode)` |
| `HF-05` | Mobile: nút mic không rơi khỏi màn hình đầu (dock cố định hoặc tương đương); khôi phục R/T; sửa offset `HintRescueSheet` | `STG-04` | Playwright viewport 360×640 thấy nút mic không cuộn |
| `HF-06` | Exam mobile: đồng hồ/đề/Cue Card lên đầu | `MODE-01` | Playwright mobile: đồng hồ trong màn hình đầu |
| `HF-07` | Retell: che lại truyện khi người học đang kể | `MODE-17` | Unit + E2E pha `speak`/`qa` không hiện văn bản truyện |
| `HF-08` | KeyVault: nút hoàn tất đạt AA (`--state-success-solid`) | `DS-01` | Contrast ≥ 4,5:1 cả hai theme |

Các mục nhỏ nên đi kèm `UX-0`: nút Back Android/PWA (`NAV-01`), xác nhận khi Esc/Kết thúc ngoài Exam, banner mất mic có "Thử lại mic" (`STG` P1).

### Giai đoạn `UX-1` — Nền tảng (`WS-A`, `WS-G` phần hạ tầng)
Design System v2 + primitive, `ModalShell`/`SelectField`/focus ring, `ErrorSurface`, i18n extraction + lint, hạ tầng test (axe, project mobile, visual snapshot).

### Giai đoạn `UX-2` — Trải nghiệm lõi (`WS-B`, `C`, `D`, `E`, `F`)
Stage v2 + Mic Dock + `WaitingAI`, `ModeShell` + Exam Focus Layout, Debrief v2 + Next Best Action, IA 4 tab + Home v2 + first-run wizard.

> **Tiến độ (2026-12-09):** `UX-1` đã merge (PR `#2`). **`UX-2` lượt A** (`WP-2.1` Mic/Turn Pill/Stage, `WP-2.2` Transcript & panel phụ, `WP-2.3` Debrief & Next Best Action, `WP-2.4` Cài đặt v2) đã triển khai trên nhánh `feat/ux-2-screens`, chờ review/CI (`Gate UX-2.A`, `TC-66..74`). Lượt B (`WP-2.5..2.8`) chưa bắt đầu. Các mục chưa làm hoặc chỉ ở mức tối thiểu (ví dụ `UX-STG-20`, toast đổi thiết bị web chưa nối dây, mức transcript mặc định theo band, `UX-DBF-05/08`, `UX-BM-05`, `UX-NAV-49`) ghi ở `PLAN-UX-V2` §0.5 "Tồn đọng chuyển đợt sau".

### Giai đoạn `UX-3` — Khác biệt hóa & nền tảng (`WS-H`, phần còn lại của `WS-G`)
Nói thử không key, chi phí theo phút nói, SRS đến hạn, biểu đồ xu hướng điểm, Wake Lock/safe-area/Back, gamification lành mạnh.

> **Thứ tự phụ thuộc:** `UX-0` độc lập. `UX-2` phụ thuộc `UX-1` (primitive, `ErrorSurface`). `WS-B` (selector) nên làm ngay trong `UX-0` rồi mở rộng ở `UX-2`.

---

## 7. Ràng buộc bất biến & ngân sách (đối chiếu `AGENTS.md`)

| Ràng buộc | Cách spec này tuân thủ |
| :--- | :--- |
| Bundle JS khởi tạo < 180 KiB gzip | Trần +12 KiB; primitive thay class lặp; chạy `check-bundle` ở mỗi PR; lazy-load Debrief chart/Stage panel nặng |
| Không webfont CJK, không `kuromoji`, `<ruby>` qua React | Giữ nguyên. Font: chỉ **một** ngoại lệ (`UX-1.5`, `ADR-006`) — Nunito 800 tự host, dải Latin + Việt, `woff2 <= 45 KiB`, `font-display: swap`, CJK luôn dùng font hệ thống; thêm font khác cần ADR mới |
| `AudioContext` đồng bộ trong click; worklet tĩnh `'self'` | Không đổi; first-run "nói thử" tạo `AudioContext` trong handler click |
| Không `MediaRecorder` song song; `TurnWavRecorder` chỉ khi `isMicGateOpen() && !isPlaying()` | Không đổi; phát âm mẫu đi qua `AudioEngine`, bỏ `speechSynthesis` trong phiên (`BR-07`) |
| `AiSpeaking → Listening` chỉ khi `serverTurnComplete && !isPlaying()` (+150ms) | `WaitingAI` là trạng thái **hiển thị**, không đổi state machine |
| Exam khóa `automaticActivityDetection`, chờ `ReadingPrompt` | Giữ; `ModeShell strict` chỉ thay trình bày |
| Không log `apiKey`/transcript; `x-goog-api-key` header | `ErrorSurface` không in nội dung nhạy cảm; mã `LL-*` chỉ trong diagnostics đã scrub |
| Không `dangerouslySetInnerHTML` | Giữ nguyên |
| Không force-reload PWA khi `SessionState` ≠ `Idle`/`Debrief` (`BR-31`) | Không đổi; banner cập nhật vẫn chờ |

---

## 8. Vấn đề phát hiện ngoài phạm vi UI (xử lý theo track riêng)

| Mục | Mô tả | Hành động đề xuất |
| :--- | :--- | :--- |
| **S-1: Sync key không E2EE bằng passphrase** | `vault-key` do server cấp tất định theo user (`functions/api/auth/vault-key.ts`); nghĩa là server có khả năng suy ra khóa giải mã `encryptedKeyVault`. Mâu thuẫn với mô tả E2EE ở `BR-35`/`ADR-005`; copy UI còn mâu thuẫn ("chỉ lưu cục bộ" vs "tự đồng bộ theo Google"). | **Review bảo mật riêng** trước khi viết lại copy; có thể cần sửa `ADR-005` hoặc thiết kế lại. Không để UI v2 hứa điều kiến trúc chưa đảm bảo. |
| **S-2: `FR-14` ghi `DONE` nhưng UI sao lưu đã bị gỡ** | `PROJECT_STATE.md` lệch thực tế sau commit `62d5fc9`. | Giữ nguyên trạng thái cho tới khi `HF-02` hoàn tất; ghi chú trong STATE (đã làm ở Open Decisions). |
| **B-1: Xung đột `BR-08` ở mode Pronunciation** | Mẹo tiếng Việt chèn vào audio cho A0 (`PromptBuilder.ts:416-418`). | Quyết định D3 (§9). |
| **B-2: Số liệu tài liệu lệch** | `validate:packs` xác nhận catalog có **2.900** tình huống nên copy "2.900+" là đúng; các tài liệu ghi 2.400 là số cũ. | Cập nhật tài liệu (`PROJECT_STATE.md`, PRD) khi có dịp, không đổi copy. |

---

## 9. Quyết định cần chốt (Open Decisions đề xuất)

| ID | Câu hỏi | Khuyến nghị | Ảnh hưởng |
| :-- | :--- | :--- | :--- |
| `OD-04` | Có làm **"nói thử không cần key"** (Warm-up + tự thu + nghe lại, local) trong `UX-3`? | **Có**; là cải thiện time-to-first-speech lớn nhất | Phạm vi `WS-F`/`WS-H` |
| `OD-05` | Chuyển IA từ 3 mục sang **4 tab** (Nói · Khám phá · Ôn tập · Cài đặt)? | **Có**, tách "Ôn tập" (Mistake Bank, SRS, tiến độ) khỏi Thư viện | `App.tsx`, deep link, test E2E điều hướng |
| `OD-06` | Mode Pronunciation với người A0: giữ mẹo tiếng Việt **trong audio** hay chuyển sang **chỉ hiển thị chữ**? | Chuyển sang chữ trên UI để khớp `BR-08` | `PromptBuilder`, `SPEC-FUNC-01`, `AGENTS.md` §2.4 |
| `OD-07` | Mở **track bảo mật** cho `S-1` (Sync key) trước khi viết copy riêng tư/sync mới? | **Có**, chạy song song `UX-0` | `ADR-005`, `BR-35`, copy `KeyVaultModal`/`CloudSyncSettingsPanel` |
| `OD-08` | Đưa `UX-0` vào **bản vá `0.3.x`** ngay, hay gộp vào milestone `M5`? | Bản vá riêng: toàn bộ là sửa lỗi/ngõ cụt | Lịch phát hành, `CHANGELOG.md` (`fix:`) |

**Kết quả (cập nhật 2026-12-09, theo `PLAN-UX-V2` §0.1 và `PROJECT_STATE.md` §5):** `OD-04` **Có** (nói thử không key); `OD-05` **Có** (IA 4 tab); `OD-06` mẹo tiếng Việt chỉ hiển thị chữ trên UI (khớp `BR-08`); `OD-07` **vẫn mở** — không thiết kế lại mật mã trong đợt này, chỉ copy trung thực và ghi chú đính chính `ADR-005`/`BR-35`, phương án passphrase E2EE chờ chủ sản phẩm quyết định (`PLAN-UX-V2` §7 `D-1`); `OD-08` **đã xong** (`UX-0` đã merge, PR `nkthienai-lucky/lingo-live#1`).

**Tiến độ:** `UX-1` Nền tảng (`WP-1.0..1.4`) đã triển khai trên nhánh `feat/ux-1-foundations`, chờ review/CI; `UX-2`/`UX-3` chưa bắt đầu.

---

## 10. Chiến lược kiểm thử

| Tầng | Nội dung |
| :--- | :--- |
| Unit | `selectMicUiState` table-driven (mọi tổ hợp state × mode × micMode); `buildTextFallbackEvaluation` không trả band mục tiêu như điểm; Retell mask theo pha |
| Component | `ErrorSurface`, `Sheet`, `ModalShell` (scroll-lock, drag-out-close), `SelectField` (focus/aria) |
| E2E (Chromium + WebKit) | Thêm **project mobile** (360×640, 390×844); first-run ≤ 5 chạm; Exam mobile thấy đồng hồ; Back Android/`popstate`; CTA khôi phục lỗi dẫn tới nút thật |
| A11y tự động | `@axe-core/playwright` cho Home/Stage/Debrief/Library/Settings, cả dark/light; Lighthouse a11y ≥ 0.95 ở nhiều màn |
| Visual regression | Snapshot các màn chính × 2 theme × 2 viewport (ngưỡng nhỏ, review thủ công khi đổi) |
| Thiết bị thật | Danh sách ~50 mục "cần xác minh" gộp từ 6 báo cáo (Bluetooth HFP, iOS Safari, bàn phím ảo, safe-area, TalkBack/VoiceOver) — bổ sung vào `Gate M3-Device` |
| Bundle | `scripts/check-bundle.mjs` bắt buộc; báo cáo delta mỗi PR |

---

## 11. Truy vết tài liệu & cập nhật bắt buộc khi duyệt

- `SPEC-UX-01`: thêm tokens v2, primitive, Mic Dock, `ModeShell`, `ErrorSurface`; sửa 8 giá trị màu lệch.
- `DOC-03`: cập nhật wireframe Home v2, Stage v2, Debrief v2 và state `WaitingAI` (hiển thị).
- `SPEC-FUNC-01`: UC first-run, "nói thử", `OD-06` (BR-08 cho Pronunciation).
- `SPEC-QA-01`: thêm `TC-59+` (a11y, mobile viewport, fallback honesty, mic state).
- `SPEC-ERR-01`: ánh xạ `LL-*` → CTA (bảng ở `AUDIT-UX-06` §4).
- `PROJECT_STATE.md`: mở milestone mới và FR UI khi chủ sản phẩm duyệt.
- `CHANGELOG.md`: `fix:` cho `UX-0`; `feat:`/`perf:` cho các giai đoạn sau.

---

## 12. Rủi ro

| Rủi ro | Giảm thiểu |
| :--- | :--- |
| Refactor lớn `QuickSetupBar` (1004 dòng), `WarmupCard` (1118 dòng) gây hồi quy | Tách theo từng PR nhỏ có test; không trộn với đổi giao diện |
| Dock cố định đáy xung đột bàn phím ảo/safe-area | Xác minh trên iOS/Android thật trước khi chốt; fallback bố cục khi `visualViewport` thu nhỏ |
| Bundle vượt trần khi thêm `Sheet`/`Tabs`/`ErrorSurface` | Đo delta mỗi PR; lazy-load phần ít dùng |
| Đổi IA làm hỏng deep link/test E2E hiện có | Giữ `?screen=settings`, thêm map tương thích; cập nhật E2E cùng PR |
| Nghiên cứu benchmark có nguồn NCC/chưa xác minh | Chỉ dùng pattern, không dùng số liệu đối thủ làm căn cứ định lượng |
| Báo cáo audit tĩnh có thể sai ở vài mục | Mỗi `HF-xx` bắt đầu bằng test tái hiện lỗi trước khi sửa |
