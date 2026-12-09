# Đặc tả Giao diện, Design System & Tương tác (UI/UX Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-UX-01` |
| **Phiên bản** | `v1.4` *(UX-2 lượt A: Mic Dock + Turn Pill + ma trận trạng thái hiển thị `waiting_ai`/`ai_finishing`, phím tắt an toàn & xác nhận kết thúc phiên, transcript `role="log"`, Hint = Sheet, Debrief v2 (thứ bậc, Next Best Action, màn chờ chấm), Cài đặt 8 nhóm + Trợ năng + Vùng nguy hiểm; trước đó `v1.3` UX-1 Nền tảng: token v2, primitive, overlay, `ErrorSurface`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-09` |
| **Tài liệu liên quan** | [03-ux-and-wireframes.md](../03-ux-and-wireframes.md) · [functional-spec.md](functional-spec.md) · [qa-and-test-spec.md](qa-and-test-spec.md) · [error-codes-and-logging-spec.md](error-codes-and-logging-spec.md) · [2026-12-09-ui-ux-v2-implementation.md](../superpowers/plans/2026-12-09-ui-ux-v2-implementation.md) |

> **Nguồn chân lý của giá trị màu là `src/ui/styles/tokens.css`.** Mọi bảng giá trị bên dưới được đối chiếu lại từ file đó (2026-12-09); tỉ lệ tương phản tính bằng công thức WCAG 2.x, không ước lượng. Khi đổi token phải sửa bảng này cùng PR; `tests/ui/ContrastTokens.test.tsx` đọc `scripts/contrast-pairs.json` (42 cặp) và kiểm tra ở cả 3 khối theme (dark, light theo OS, light chọn tay).

---

## 1. Hệ thống Màu sắc & Semantic Tokens (WCAG AA `>= 4.5:1`)

Giao diện ưu tiên **Dark Mode mặc định** và hỗ trợ **Light Mode** (theo hệ thống hoặc chọn tay qua `[data-theme]`); mọi màu chữ trạng thái trên nền tương ứng bắt buộc đạt độ tương phản **>= 4.5:1**, mọi ranh giới/biểu tượng điều khiển **>= 3:1** (`WCAG 1.4.11`).

### 1.1. Bề mặt, chữ & trạng thái

Tỉ lệ ghi là **giá trị thấp nhất** của chữ trên `--bg-canvas`/`--bg-surface`/`--bg-elevated`, làm tròn xuống 1 chữ số thập phân.

| Token | Dark | Light | Tương phản (dark / light) | Ngữ nghĩa sử dụng |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#090b10` | `#f6f7fa` | — | Nền chính toàn trang; **bằng** `theme_color` của manifest/meta (§5.8) |
| `--bg-surface` | `#11141c` | `#ffffff` | — | Thẻ kịch bản, Transcript, Debrief |
| `--bg-elevated` | `#171c28` | `#eef1f6` | — | Modal, Hint drawer, Scratchpad |
| `--bg-recessed` | `#0c0f17` | `#e7ebf2` | — | Vùng lõm (ô nhập lồng, khung mã) |
| `--surface-control` / `-hover` | `#151a26` / `#1b2232` | `#f8fafc` / `#f1f5f9` | — | Nền input, nút phụ |
| `--text-primary` | `#f8fafc` | `#0f172a` | `>= 16.2` / `>= 15.7` | Chữ gốc hội thoại, tiêu đề |
| `--text-secondary` | `#94a3b8` | `#475569` | `>= 6.6` / `>= 6.6` | Pinyin/Furigana/Romanization, ghi chú |
| `--accent-text` | `#60a5fa` | `#1d4ed8` | `>= 6.7` / `>= 5.9` | Liên kết, nhấn mạnh thương hiệu |
| `--state-recording` | `#f87171` | `#b91c1c` | `>= 6.1` / `>= 5.7` | Trạng thái đang thu / PTT active (chữ) |
| `--state-recording-btn` | `#dc2626` | `#dc2626` | chữ trắng `4.83` | Nền nút thu (`--on-danger` trắng) |
| `--state-ai-speaking` | `#38bdf8` | `#0369a1` | `>= 7.9` / `>= 5.2` | Sóng âm AI đang phát 24kHz |
| `--state-waiting` | `#fbbf24` | `#92400e` | `>= 10.2` / `>= 6.2` | Cảnh báo `75% TPM`, `Silence Nudge`, Prep |
| `--state-success` | `#34d399` | `#046c4e` | `>= 8.8` / `>= 5.6` | Band tăng, lỗi `resolved`, WS OK (**chữ/icon, không dùng làm nền chữ trắng**) |
| `--tint-brand-bg` / `-ai-` / `-wait-` / `-success-` / `-rec-` | `#172542` / `#122d42` / `#2b2113` / `#112e26` / `#2f161d` | `#dbeafe` / `#e0f2fe` / `#fef3c7` / `#d1fae5` / `#fee2e2` | chữ trạng thái trên tint `>= 5.9` (dark) / `>= 5.1` (light) | Nền badge/banner theo trạng thái |
| `--border-subtle` | `rgb(148 163 184 / 0.14)` | `rgb(15 23 42 / 0.10)` | trang trí | Viền thẻ & bảng đề thi |
| `--border-chip` | `rgb(148 163 184 / 0.16)` | `rgb(15 23 42 / 0.11)` | trang trí | Viền badge/chip |
| `--border-control` / `-hover` | `α .24` / `α .42` (`148 163 184`) | `α .18` / `α .32` (`15 23 42`) | `~1.5:1` — **chỉ trang trí/đường kẻ** | Viền không mang chức năng |

**Giá trị trong bản `v1.2` đã lệch code và được đính chính ở `v1.3`:** canvas/surface/elevated dark (`#0B0F17`/`#131A26`/`#1C2536` → `#090b10`/`#11141c`/`#171c28`), `--text-primary` dark (`#F1F5F9` → `#f8fafc`), canvas/elevated light (`#F8FAFC`/`#F1F5F9` → `#f6f7fa`/`#eef1f6`), `--state-waiting` light (`#B45309` → `#92400e`), `--state-success` light (`#047857` → `#046c4e`), `--border-subtle` (hex đặc → alpha). Các tỉ lệ ghi trong `v1.2` (`>= 8.9:1`, `>= 6.4:1`...) không còn đúng và được thay bằng cột tính lại ở trên.

### 1.2. Token v2 dùng chung (không đổi theo theme)

Khai báo ở khối `:root` dùng chung của `tokens.css`; **không** nhân đôi trong khối theme.

| Nhóm | Token & giá trị | Quy tắc |
| :--- | :--- | :--- |
| Chữ trên nền đặc | `--on-accent`, `--on-success`, `--on-danger` = `#ffffff` | **Mọi nền solid phải có cặp `--on-*`** (cấm `text-white` trần). Cặp đã kiểm: `#fff` trên `#2563eb` `5.17`, `#1d4ed8` `6.70`, `#1e40af` (light hover) `8.72`; `--state-success-solid #047857` `5.48` (hover `#065f46` `7.68`); `--state-danger-solid #b91c1c` `6.47` (hover `#991b1b` `8.31`); `--state-recording-btn #dc2626` `4.83` |
| Nền đặc theo ngữ nghĩa | `--accent-solid-bg` (dark `#2563eb`, light `#1d4ed8`), `--accent-solid-hover` (`#1d4ed8` / `#1e40af`), `--state-success-solid`/`-hover`, `--state-danger-solid`/`-hover` | Icon "đã xong" của `StudyPathPanel` dùng `--state-success-solid` + `--on-success` (trước: trắng trên `#34d399` = `1.92:1`) |
| Viền control | `--border-control-strong` (dark `rgb(148 163 184 / .6)` `>= 3.25:1`; light `rgb(15 23 42 / .5)` `>= 3.31:1` trên canvas/surface/elevated/control), `-hover` (dark `α .78`, light `α .7`; `>= 4.5:1`) | `.lingo-field` và `.ll-input` dùng tự động. Control không dùng hai lớp này (checkbox...) phải chuyển sang `border-control-strong` (di chuyển dần, xem §4.2) |
| Scrim & vòng sáng | `--scrim` (dark `rgb(2 6 23 / .7)`, light `rgb(15 23 42 / .45)`), `--ring-inset-highlight` (dark `rgb(255 255 255 / .1)`, light `rgb(15 23 42 / .08)`), `--ring-soft`, `--ring-focus` (= `--state-ai-speaking`) | Thay `bg-black/70`, `ring-white/10` |
| Focus | `--focus-width: 2px`, `--focus-offset: 2px` | Xem §5.1 |
| Vùng chạm | `--hit-min: 44px` | `.lingo-hit` mở rộng vùng chạm bằng `::after`, không đổi kích thước nhìn thấy |
| Safe-area | `--safe-top|right|bottom|left` = `env(safe-area-inset-*, 0px)` | Header, dock, sheet |
| Thang lớp | `--layer-sticky 30`, `--layer-nav 40`, `--layer-modal 50`, `--layer-popover 60`, `--layer-toast 70` | Cấm `z-[n]` tùy ý cho overlay |
| Thời lượng | `--dur-instant 100ms`, `--dur-fast 140ms`, `--dur-base 180ms`, `--dur-slow 240ms` (= `0ms` dưới `prefers-reduced-motion`), `--ease-out`, `--ease-spring` (khai ở `:root`, dùng được ở cả light) | Wildcard `0.01ms !important` dưới reduced-motion giữ nguyên |

`--accent-amber` đã **xóa** (0 lượt dùng; light `#d97706` chỉ `3.19:1`).

### 1.3. Quy ước khối token

- Thứ tự file: `:root` dùng chung → khối dark (mặc định) → khối light theo OS (`@media (prefers-color-scheme: light)`, `:root:not([data-theme='dark'])`) → khối `[data-theme='light']`. **Hai khối light phải đồng nhất từng dòng** (không dùng `light-dark()` vì WebView tối thiểu chưa xác nhận; media query không OR được với selector) và không token nào trùng giữa khối chung và khối theme — cả hai điều kiện có test khóa.
- **Tiện ích Tailwind v4 (`@theme inline`)**: `bg-canvas|surface|elevated|recessed`, `text-fg|fg-muted|accent`, `bg-accent-solid`, `text-on-accent`, `bg-success-solid`, `text-on-success`, `bg-danger-solid`, `text-on-danger`, `border-control-strong`, `text-2xs` (`0.75rem`, line-height `1.1rem`; sàn 12px, thay `text-[10px]`/`text-[11px]`), `rounded-control` (`0.75rem`), `rounded-card` (`1rem`), `z-sticky|nav|modal|popover|toast`. Chỉ phát CSS khi được dùng.

---

## 2. Quy chuẩn Typography Đa ngôn ngữ (System-First, Zero Webfont Bloat)

Không nhúng file font CJK (5–15MB); dùng system font stack (chỉ thêm **tên** font hệ thống, không `@font-face` — `ADR-004`). Gốc cỡ chữ là `html { font-size: 100% }` (tôn trọng cỡ chữ người dùng; không cố định `16px`).

- **UI & VI/EN**: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` (`1rem`, `line-height: 1.5`).
- **Chọn theo `:lang()`** (không dùng `[lang='zh']`) để phủ `zh-TW`, `zh-Hant`, `ja-JP` và ngôn ngữ tùy chỉnh:
  - **Tiếng Trung (`:lang(zh)`)**: `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif`, `line-height: 1.75`. Biến thể phồn thể (`zh-TW`, `zh-HK`, `zh-Hant`): `"PingFang TC", "Microsoft JhengHei", "Noto Sans TC", "Noto Sans CJK TC", "Source Han Sans TC"`.
  - **Tiếng Nhật (`:lang(ja)`)**: `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", "Noto Sans CJK JP", sans-serif`, `line-height: 1.8`.
    - Quy tắc `<ruby>` Furigana: `ruby-position: over; line-height: 2.1;` (`:lang(ja) ruby`).
  - **Tiếng Hàn (`:lang(ko)`)**: `"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", sans-serif`, `line-height: 1.75`.
  - Cả ba nhóm CJK đặt `font-synthesis: none` (không in đậm/nghiêng giả).
- **Chú âm `<rt>`**: cỡ `max(0.6875em, 0.6875rem)` (sàn ~11px theo `rem`, vẫn co giãn theo cỡ chữ người dùng); render bằng React `<ruby>` thuần (`RubyText`, không `dangerouslySetInnerHTML`) và **bắt buộc** bọc `<rp>(</rp>`/`<rp>)</rp>` quanh `<rt>` để môi trường không hỗ trợ ruby vẫn đọc được `漢字(かんじ)`.
- **Phiên âm Latin** (Pinyin/Romanization) nên gắn `lang="zh-Latn-pinyin"` / `lang="ko-Latn"` để trình đọc màn hình không đọc bằng giọng CJK (áp dụng dần ở các component phiên âm, gói Stage đợt 2).
- **Số liệu Đồng hồ & TPM**: `font-variant-numeric: tabular-nums` (lớp `.tabular-nums`).
- **Định dạng số/ngày** theo ngôn ngữ giao diện qua `src/ui/utils/format.ts` (`formatNumber`, `formatPercent`, `formatDate`, `formatRelativeTime`; `vi` → `vi-VN` cho ra `4.000`, `en` → `en-US`). **Band thi (`formatBand`) luôn dùng dấu chấm** (`7.5`) vì là ký hiệu của kỳ thi, không phụ thuộc locale UI.

---

## 3. Quy tắc Bố cục Đáp ứng (Responsive Breakpoints)

| Breakpoint | Thiết bị mục tiêu | Quy tắc Bố cục Bắt buộc |
| :--- | :--- | :--- |
| `< 640px` | Mobile dọc (PWA / Capacitor) | 1 cột; **dock** (Turn Pill `40px` + nút Mic) cố định trong **25% đáy màn hình** + `padding-bottom: var(--safe-bottom)`, Pill và nút Mic phải nằm trong màn hình đầu ở `360×640` (§4.3); orb sóng âm ẩn dưới `lg` (Pill thay thế); nút Mic `>= 64×64px`; Hint/Scratchpad trượt dạng bottom-sheet (`Sheet`, §4.2); mọi nút/icon tương tác `>= 44px` (`.ll-btn`, `.ll-icon-btn`, `.lingo-hit`); `.ll-input` `16px` để iOS không zoom khi focus. |
| `640px – 1024px` | Tablet / Mobile ngang | Bố cục 2 tầng cân đối, tối ưu chạm ngón cái hai bên. |
| `> 1024px` | Desktop / Laptop | Split 2 cột + thanh gợi ý phím tắt ở chân màn hình. |

**Quy tắc nền áp dụng mọi breakpoint:**
- Chiều cao toàn màn hình dùng `.min-h-app`/`.h-app` (`100vh` rồi ghi đè `100dvh`); modal giới hạn `max-h-[min(90dvh, …)]`.
- `scroll-padding-top: calc(4rem + var(--safe-top))`, `scroll-padding-bottom: calc(4.5rem + var(--safe-bottom))` để phần tử focus không bị header/dock che.
- `<meta name="viewport">` có `interactive-widget=resizes-content` (Chrome Android co nội dung khi bàn phím ảo mở; Safari bỏ qua nên Sheet/modal tự `scrollIntoView` khi focus input, §5.2).
- Header `App` có `padding-top: var(--safe-top)` và đệm trái/phải theo `--safe-left`/`--safe-right`.
- Vùng chạm 44px và input 16px được kích hoạt bởi `@media (max-width: 639.98px), (pointer: coarse)`.

---

## 4. Ma trận Trạng thái Thành phần (Component State Matrix — 18 Components)

| Component | Empty / Idle | Loading / Connecting | Active / Speaking | Disabled / Locked | Error / Fallback |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `QuickSetupBar` | Nhắc thêm key nếu Vault rỗng; chọn bộ 4 trục + `ExamVariant` nếu chọn `exam`, khóa tổ hợp vô nghĩa (vd `beginner + 8.0`). | Loading danh sách model | Nhớ lựa chọn cuối, hiện nút *Bắt đầu ngay* | Khóa đổi cấu hình khi đang trong phiên | Banner cảnh báo thiếu HTTPS (`!isSecureContext`) |
| `WarmupCard` | Ẩn nếu user tắt Warm-up | Đọc JSON `< 16ms` | Hiện 5–8 cụm + phiên âm + nút nghe mẫu (dùng `speechSynthesis` hệ thống trước khi nối WS) | — | Fallback dùng cụm cơ bản nếu JSON thiếu |
| `WaveformStage` | Sóng phẳng tĩnh | Nhịp pulse *"Đang kết nối..."* | Đỏ (User, mức vào qua `ref` + `requestAnimationFrame`, không qua React state), xanh (AI 24kHz); `ai_finishing` → *"AI đang hoàn tất…"* và sóng AI đứng yên; cảnh báo *"Tiếng quá nhỏ"* khi `UserSpeaking` `> 2s` dưới `MIN_SPEECH_THRESHOLD`; đọc `selectMicUiState` (không tự suy trạng thái) | Xám mờ trong pha `ReadingPrompt` / `Prep`; vàng nhẹ + lý do khi `Reconnecting` (vd `mic_mode_switch`); `aria-label` tĩnh *"Trạng thái lượt nói"*, **không** `aria-live` (§4.3) | Đỏ đứt đoạn + nút *Nối lại* khi rớt WS; nhánh `ErrorFallback` luôn hiện đầy đủ ở mọi cỡ |
| `MicPttControl` | Nhãn *"Giữ SPACE / Chạm giữ"* (PTT) hoặc *"Chạm để bật/tắt"* (Hands-Free / A11y Toggle) | Chờ `setupComplete` | Đỏ phát sáng + rung `15ms` + Active Time; Hands-Free hỗ trợ Tạm dừng (`audioStreamEnd`); **chạm khi AI nói (Hands-Free) = chen lời** (§4.3) | **Khóa cứng** trong `ReadingPrompt` & `Prep` Exam Sim | `LL-AUD-306` → khối cạnh nút kèm *Bật lại micro*; `LL-AUD-302`/`303` kèm hướng dẫn theo nền tảng (§4.3) |
| `TranscriptPane` | *"Bắt đầu nói để hiện hội thoại..."* | Nháp (`InterimBubble`) theo `interimInputTranscription`/`aiDraftText`, `aria-hidden` | `role="log"`, mỗi lượt 1 `article` (1 tab-stop), từ chọn bằng `←/→/Home/End`; 4 mức (Ẩn / Gốc / Phiên âm / Chạm từ — EN không có mức Phiên âm); nút **Nghe lại** + `⋯` (§4.5) | Làm mờ khi `Ẩn hoàn toàn` | Giữ nguyên text đã thu khi mất mạng; *"Không dịch được lượt này"* + *Thử lại* khi dịch VI lỗi |
| `ExamControlHeader` | Hiện tổng số câu & thời gian | Pha `ReadingPrompt` (chờ AI đọc hết đề) | Đếm ngược `tabular-nums` (Prep → Bíp → Speak) | Khóa nút đổi VAD | Nút *Tạm dừng* / *Nộp sớm* |
| `Scratchpad` | Placeholder *"Ghi nhanh 3–4 từ khóa..."* | — | Nhập text tự do suốt pha Prep (`Prep >= 30s`) | Chuyển `readOnly` khi sang pha nói | Giữ nháp khi chuyển câu trong cùng phiên |
| `ShadowingStage` | Hiện danh sách câu mẫu | Chờ phát câu mẫu `i` | Tách 2 pha: **Nghe mẫu (AI)** → **Nhại lại (PTT WAV)** + phát đối chiếu A/B | Khóa nhảy câu khi đang thu | Báo nếu mic không thu được tiếng |
| `TpmGuardMeter` | Ẩn khi chưa `Ready` | — | Mobile: vòng `20px` (`role="img"`, `data-level`); từ `sm`: thanh + số liệu; đồng bộ `usageMetadata` | — | Vàng `>= 75%` + CTA **Kết thúc & chấm** / **Tiếp tục** (`>= 44px`); không còn chuỗi thuật ngữ `TPM` trên mobile |
| `SilenceNudgeBanner` | Ẩn | — | Chip *"Đang bí ý?"* trong **dock** (vị trí cố định), chỉ khi cổng mic **mở thật**; hiện sau `> 4.5s` im lặng (PTT: từ `activityEnd`; Hands-Free: từ lúc VAD im vượt `silenceDurationMs`); nút `>= 44px`, nhãn phím theo `singleKeyShortcuts` | Ẩn ngay khi AI phát tiếng, khi mic tạm dừng, hoặc PTT chưa giữ | Bấm **[Nhắc AI trả lời]** gửi `clientContent` |
| `HintRescueSheet` / `GuidedTemplates` | Thu gọn | Instant `< 50ms` từ JSON; spinner nhẹ nếu bấm *Gợi ý theo câu vừa nghe* | Hiện `templates[]` (A0) hoặc `staticHints[]` + phiên âm; `< 640px` là `Sheet` `role="dialog"` *"Gợi ý hội thoại"*; focus ô dịch → mic tạm dừng + chip *"Mic tạm dừng khi gõ"* (§4.6) | — | Hiện gợi ý tĩnh khi REST `429` |
| `WordLookupModal` | Đóng | Spinner nếu tra từ ngoài bài qua REST | Hiện nghĩa Việt, phiên âm (`{kanji\|kana}` cho JA) & nút **Ghim Phrasebook**; mở modal → mic tạm dừng (`useAutoPauseMicWhile`), phát *chậm* qua TTS có guard `suspendMicGate` (§4.6) | — | Báo offline nếu không tra được từ ngoài JSON |
| `ConfirmEndExamModal` | Đóng | — | `role="alertdialog"` dựng trên `ModalShell`: cảnh báo nếu chưa làm hết 11 câu TOEIC / 3 Part IELTS; focus đầu vào *Tiếp tục làm bài* | Không có nút X, **không đóng bằng backdrop** (`closeOnBackdrop={false}`); `Esc` = hủy | Hủy hoặc Xác nhận chấm phần đã làm |
| `DebriefScoreCard` | *"Chưa có buổi luyện"* | `EvaluatingProgress` 4 bước thật + *"Xem bản nhanh từ chữ"* sau `20s` (§4.7) | Thứ bậc điểm → lỗi chính → Next Best Action → accordion (§4.7); tiêu chí có nhãn *Tốt/Khá/Cần luyện*; Playback từng lượt, Upgrade Ladder | *Chấm lại bằng Audio* `disabled` kèm lý do nếu không có WAV; bị khóa `60s` sau `429` | Thông điệp thân thiện theo `LL-EVAL-503`/`505`/`506` (mã chỉ nằm trong *Chi tiết kỹ thuật*) |
| `MistakeBankPanel` & `PhrasebookPanel` | Trạng thái trống + CTA luyện buổi đầu | Đọc từ `IndexedDB` | Lọc theo ngôn ngữ, trạng thái `open/resolved`, đếm số lần gài bẫy | — | Xác nhận trước khi xóa vĩnh viễn |
| `ByoContentModal` | Ô nhập 1 dòng hoặc dán text (`<= 4,000` ký tự) | Spinner sinh `ScenarioPack` qua REST | Bộ đếm định dạng theo locale (`1.234 / 4.000`); chỉ thông báo cho trình đọc màn hình ở `90%`/`100%` (`byo-limit-announcer`, `aria-live`, không đọc từng phím); chọn thái độ AI | Khóa nút Tạo nếu `> 4,000` ký tự | `aria-invalid`/`aria-describedby` gắn field; nếu `429`, cho phép **Vào nói thẳng** bằng prompt gốc |
| `PwaUpdateBanner` & `KeyVaultModal` | Ẩn banner khi chưa có bản mới | Kiểm tra `GET /v1beta/models` | Banner cập nhật **chỉ hiện ở `Idle`/`Debrief` (`BR-31`)**, chữ không bị cắt (`role="status"` chỉ bọc dòng chữ), nút `>= 44px`, có **Để sau** (nhớ trong `sessionStorage['lingo.pwaUpdatePostponed.v1']`); KeyVault đổi active key 1 chạm | Khóa reload khi `SessionState !== 'Idle' && SessionState !== 'Debrief'` | Báo lỗi `401/403/429` từng key |
| `CloudSyncSettingsPanel` | Tắt (`Local-First`) kèm nút bật & nhập `SYNC_TOKEN` | Đang `POST /api/sync` | Hiện mốc `lastSyncedAt` & số mục đồng bộ; **Đăng xuất Google có xác nhận** (giữ key cục bộ); nằm trong nhóm *Dữ liệu & Đồng bộ* (§4.8) | Khóa nút xóa dữ liệu Cloud khi đang Sync | `401` → `LL-SYNC-801` (nhập lại token); Offline/`503` → `LL-SYNC-802` (vẫn học bình thường); khóa URL tương đối trên non-web targets |
| `InterpretControls` *(M3-A)* | Hiện chiều dịch mặc định `VI → Target` | Chờ reconnect sạch khi đổi chiều | Nút đổi chiều `VI ↔ Target` (xóa `resumptionHandle`), ẩn `SilenceNudge`/`Hint`/`[R]` | Khóa đổi chiều khi không ở `Ready` | Auto-rollover ở `18.2K / 20K TPM` (`LL-LIVE-403`) |
| `DiaryTimerBar` & `Drill432Panel` *(M3-A)* | Hiện đồng hồ `02:00` (`Diary`) hoặc `03:00` Vòng 1 (`4-3-2`) | Xả `600ms` transcript / xin tối đa `2` mẹo REST (`<= 5s`) | Đếm ngược im lặng (`audio_24k` tắt, auto-VAD tắt), chuyển tiếp Vòng `180s → 120s → 90s` | Khóa nút trong pha chuyển vòng | Âm thầm bỏ qua mẹo REST khi `429`/`503`/timeout (`BR-29`) |
| `DebateSetupBar` *(M3-A)* | Mặc định motion 1 dòng & stance `pro/con` | — | Ép AI giữ lập trường đối lập trong `systemInstruction` | Khóa khi đang trong phiên | Nhắc nhẹ nếu `targetBand < B2 / 7.0` |
| `StudyPathPanel` & `WeaknessRadarSvg` *(M3-A)* | Radar ẩn kèm ngưỡng `< 3` phiên; 15 bài theo ngôn ngữ | Tải `study-paths/<lang>.json` | SVG Radar 4 trục + bảng số liệu A11y; Progress bar + nút *Luyện bài này* & *Xuất Anki CSV* (OWASP-safe); icon bài xong dùng `--state-success-solid` + `--on-success` | Khóa xuất CSV khi rỗng | Báo note ước lượng Phát âm nếu mọi phiên đều `text_fallback` |

### 4.1. Lớp component CSS (`@layer components`, `tokens.css`)

| Lớp | Biến thể / ghi chú |
| :--- | :--- |
| `.ll-btn` | `--primary` (`--accent-solid-bg` + `--on-accent`), `--secondary` (viền `--border-control-strong`), `--ghost`, `--danger` (`--state-danger-solid` + `--on-danger`), `--success` (`--state-success-solid` + `--on-success`); cỡ `--sm` (`2rem`), `--md` (`2.5rem`), `--lg` (`3rem`). Dưới `640px` hoặc `pointer: coarse`: `min-height >= 44px` |
| `.ll-icon-btn` | Nút icon vuông `2.5rem`, `44px` ở mobile |
| `.ll-input` | Viền `--border-control-strong`; `16px` ở mobile (chống zoom iOS) |
| `.ll-badge` | `--info`, `--success`, `--warning`, `--danger`, `--neutral` (chữ trạng thái trên tint tương ứng, đều `>= 4.5:1`) |
| `.ll-card` | `--interactive` (hover chỉ khi `@media (hover: hover)`) |
| `.lingo-hit` | Mở rộng vùng chạm tới `--hit-min` bằng `::after` |
| `.lingo-field`, `.lingo-focusable`, `.lingo-press`, `.lingo-shimmer` | Có sẵn từ trước: focus theo modality, hiệu ứng nhấn, skeleton |
| `.min-h-app`, `.h-app` | Chiều cao `dvh` (§3) |

### 4.2. Primitive React & hợp đồng (`src/ui/components/ui/`, `src/ui/components/mode/`)

| Primitive | Hợp đồng bắt buộc |
| :--- | :--- |
| `Button` | Truyền `onClick` **đồng bộ** vào `<button>` (không `async`/`startTransition`/debounce) để giữ user-gesture cho `AudioContext` (`ADR-002`, iOS Safari); `loading` → `aria-busy` + `disabled`; dùng `.ll-btn--*` |
| `IconButton` | **Bắt buộc `aria-label`** (kiểu TypeScript; cảnh báo dev khi rỗng); vùng chạm `.lingo-hit` `>= 44px` |
| `Field` / `Input` / `Textarea` | `Field` cấp context: `Input`/`Textarea` tự nhận `id`, `aria-describedby` (gợi ý + lỗi), `aria-invalid`; luôn `text-base sm:text-sm` (16px mobile) |
| `Badge`, `Card` | Dùng `.ll-badge--<tone>`, `.ll-card[--interactive]` |
| `Tabs` | WAI-ARIA tabs: roving tabindex, `←/→` (vòng), `Home`/`End`; giữ id `library-tab-<id>`/`aria-controls="library-panel-<id>"`; badge số lượng `aria-hidden` kèm `<span class="sr-only">, N mục</span>` để SR đọc "Lỗi sai, 3 mục" |
| `Skeleton`, `EmptyState` | Skeleton dùng `.lingo-shimmer`; `EmptyState` có tiêu đề + mô tả + CTA tùy chọn |
| `ModalShell` / `Sheet` | Xem §5.2 |
| `SelectField` / `SegmentedControl` | Xem §5.3 |
| `ErrorSurface` / `InlineAlert` / `ToastRegion` | Xem §5.4 |
| `PhaseBar` | Khung chung của 11 chế độ (`WP-2.5`/`2.6` gắn vào): `title`/topic, `steps[]` (`todo\|active\|done\|skipped`), `timer` (`down\|up\|none` + `softLimitSec` → `data-over`), `progress`, `status` (`ready\|running\|paused\|reconnecting\|done`; badge *Tạm dừng* / *Đang nối lại — đồng hồ tạm dừng*), **đúng 1** `primaryAction` + tối đa 2 `secondaryActions` |
| `PhaseAnnouncer` + `useTimerAnnouncer` | Vùng live `sr-only` (mặc định `assertive`); chỉ nói tên pha khi **đổi pha** và mốc `30s`/`10s`/`0s` (`formatMilestoneAnnouncement`); im lặng ở lần mount đầu và mọi tick khác (khớp §5 quy tắc timer) |

### 4.3. Mic Dock, Turn Pill & trạng thái lượt (`UX-2` lượt A, `WP-2.1`)

`selectMicUiState` (`src/state/selectMicUiState.ts`) là **nguồn duy nhất** cho nút mic, Turn Pill và Waveform. Cổng mic vẫn do `shouldMicGateBeOpen` tính (selector gọi lại hàm đó, không tự suy); ma trận `state × mode × micMode × AI` cũ giữ nguyên. Hai trạng thái **chỉ để hiển thị** không đổi state machine: `waiting_ai` (`WaitingAI`/`SilenceNudge`) và `ai_finishing` (`AiSpeaking` + `aiFinishing`: đã phát hết chunk nhưng chưa `turnComplete`; guard `150ms` `AiSpeaking → Listening` giữ nguyên).

| `kind` | Chủ lượt (`turnOwner`) | Icon (WCAG 1.4.1) | Chữ Pill | Ghi chú |
| :--- | :--- | :--- | :--- | :--- |
| `inactive` | `system` | `lock` | Micro đang tắt | |
| `connecting` | `system` | `link` | Đang kết nối | Pill hiện 2 bước *Mở kết nối → Cấu hình phiên* + đếm `x/10` giây (`LL-LIVE-401` ở `10s`) |
| `error` | `system` | `lock` | Mất kết nối | |
| `exam_locked` / `exam_recording` | `system` / `user` | `lock` / `mic` | Mic khóa — pha đề thi / Đang thu bài thi | |
| `locked` | `system` | `lock` | Mic tạm khóa | |
| `waiting_ai` | `ai` | `mic` | AI đang suy nghĩ | Chỉ hiển thị |
| `ai_speaking` | `ai` | `mic_off` | AI đang trả lời | Hands-Free: `canBargeIn = true` |
| `ai_finishing` | `ai` | `mic_off` | AI đang hoàn tất… | Chỉ hiển thị; sóng AI đứng yên |
| `paused` | `system` | `mic_off` | Mic tạm dừng | |
| `listening` / `ptt_idle` | `user` | `mic` | Lượt của bạn / Giữ để nói | |
| `user_speaking` | `user` | `mic` | Đang thu giọng bạn | Không bao giờ được announce |

- **Trường store chỉ để hiển thị** (không đọc trong `shouldMicGateBeOpen`, nên không ảnh hưởng `BR-07`): `aiFinishing` (đặt khi `onPlaybackDrained` mà vẫn `AiSpeaking`, xóa khi có chunk audio mới), `reconnectAttempt` (`1..3`) và `reconnectReason` (`network | mic_mode_switch | direction_swap | tpm_rollover`; xóa khi `setupComplete` sau reconnect).
- **Turn Pill** (`stage/TurnPill.tsx`, cao `40px`, nằm trong dock **trên** nút mic): chủ lượt + icon hình + chữ. `Reconnecting` hiện *"Đang nối lại (x/3)"* (hoặc lý do: đổi chế độ mic, đổi chiều dịch, làm mới phiên) và nút **Kết thúc & chấm phần đã nói** (`>= 44px`; ẩn khi lý do là `mic_mode_switch`).
- **Vùng `aria-live="polite"` duy nhất của lượt** nằm ở Pill: chỉ phát khi **đổi chủ lượt**, debounce `400ms`, không bao giờ phát `user_speaking`. `AppSettings.srAnnouncements`: `off` tắt hẳn; `short` (mặc định) *"Đến lượt bạn / Đến lượt AI"*; `full` đọc nhãn Pill. `WaveformStage` **không** có `aria-live` và `aria-label` động.
- **Nút mic**: khi AI nói ở Hands-Free, chạm = `bargeInAndSpeak` (chuột/bàn phím tức thì; **touch/pen phải giữ `>= 300ms`**, chạm nhanh chỉ hiện gợi ý *"Giữ nút micro khoảng 0,3 giây để chen lời AI"*). **Không còn nút "Ngắt lời" rời.** *Gửi AI ngay* cao `>= 44px`. Ở chế độ giữ, `Enter` trên nút bật/tắt PTT. Hands-Free bỏ `aria-pressed` (nhãn đã là hành động); `aria-describedby` trỏ dòng trạng thái phụ. `aria-label` vẫn là nhãn trạng thái (không cố định "Micro").
- **Đổi chế độ micro giữa phiên**: *Rảnh tay ↔ PTT* mở `MicModeSwitchConfirm` (`alertdialog`: *"nối lại kết nối (~1 giây)"*, đóng cổng mic bằng `suspendMicGate('mic_mode_confirm')`) rồi reconnect (`BR-33`); *Nhấn giữ ↔ Chạm bật-tắt* áp dụng ngay, không reconnect. Nút `>= 44px`.
- **Khôi phục mic**: `LL-AUD-306` hiện khối cạnh nút mic với CTA **Bật lại micro** (gọi `restartMicCapture()` **đồng bộ trong click** để giữ user-gesture cho `AudioContext.resume()`; không còn banner trùng). `LL-AUD-302` khi `navigator.permissions.query` = `denied` hiện hướng dẫn theo nền tảng (iOS / Android / Safari / Chrome) và CTA **Tôi đã cấp quyền, thử lại** (trình duyệt không hỏi lại); chưa `denied` giữ CTA cũ. Phần *Mở cài đặt* native chưa làm.
- **Đổi thiết bị âm thanh**: `onRouteChange` của adapter → toast thông tin **không kèm tên thiết bị** (riêng tư). Adapter web chưa phát `onRouteChange` từ `devicechange`, nên hiện toast chỉ chạy với adapter có phát (xem Tồn đọng).
- **TPM** (`TpmGuardMeter`): ẩn khi chưa `Ready`; mobile là vòng `20px` (`role="img"`, `data-level`), thanh số liệu từ `sm`; `>= 75%` hiện **Kết thúc & chấm** / **Tiếp tục** (`>= 44px`).
- **`SilenceNudgeBanner`**: chip *"Đang bí ý?"* chỉ hiện khi `micGateOpen` thật (không khi tạm dừng hoặc PTT chưa giữ), render trong dock; ở `SilenceNudge` (nhắc AI) cũng nằm trong dock.
- **Thông tin `INFO`** (`LL-AUD-307/308`…) trên Stage là pill tự ẩn sau **4s**, `position: absolute` (không chiếm layout), `role="status"`; mã khác giữ banner có nút đóng.

### 4.4. Khung Stage, kết thúc phiên & phím tắt

- **Header**: đồng hồ tách thành `ActiveClock` (subscribe `Math.floor(activeSpeakingSec)`), nhãn *"Thời gian nói: 00:42"*, không còn chấm pulse hay chữ "Đang ghi". `TranscriptPane` bọc `memo` ở chỗ gọi. Đo bằng Profiler: 10 khung `activeSpeakingSec` + `rmsEnergy` → `<= 2` commit của `StageScreen`; chỉ `rmsEnergy` → `0` commit.
- **Kết thúc phiên**: `Esc` và nút header (khi `Ready`/`Reconnecting`, không phải `exam_sim`, `confirmEndSession !== false`) mở `EndSessionConfirm` (`alertdialog`, focus vào *Kết thúc & chấm*, `Enter` xác nhận, `Esc` ở lại, `suspendMicGate('end_session_confirm')`). `exam_sim` giữ `ConfirmEndExamModal`; `Connecting`/`Evaluating`/`ErrorFallback` không đổi. Nhãn footer *"Esc: Đóng / Kết thúc phiên"*.
- **Phím tắt Stage** (bổ sung §5): `Space` khi focus ở nút khác **không** `:focus-visible` (vừa click chuột) vẫn là PTT (`preventDefault`); nút được focus bằng bàn phím giữ `Space` cho chính nó. Mọi dialog `aria-modal="true"` trong DOM chặn phím tắt Stage. `singleKeyShortcuts = false` → `H`/`R`/`T` vô hiệu, `Alt+H/R/T` (đọc `event.code`) hoạt động và nhãn footer/dock đổi sang `Alt+…`; mặc định `true`.
- **Chỗ chừa**: `StageContextRail` (§4.6) chưa gắn vào `StageScreen` (thuộc `WP-2.5`); cột cuộn chỉ có comment đánh dấu.

### 4.5. Transcript v2 (`WP-2.2`)

- **Cấu trúc**: vùng cuộn `role="log"` `tabIndex=0` `aria-live="polite"` `aria-relevant="additions"` (`aria-live="off"` khi `srAnnouncements === 'off'`). Mỗi lượt là `TurnItem` (`React.memo`) = `article tabIndex=0 aria-label="Lượt AI n"/"Lượt của bạn n"`; nút từ `tabIndex=-1` + `data-transcript-word`; `←/→/Home/End` trên article hoặc từ chuyển từ, `←` ở từ đầu về article, `Enter`/click tra từ. Nháp (`interimUserText`, `aiDraftText`) tách thành `InterimBubble` (`aria-hidden`, tự subscribe store) nên chữ đang stream không re-render lượt cũ và không vào cây truy cập. "Mỗi lượt 1 tab-stop" tính theo từ: nút hành động của lượt AI vẫn là tab-stop riêng.
- **Hiệu năng**: token hóa memo theo `(language, text, level)`; `Intl.Segmenter` cache **1 instance/ngôn ngữ** (`transcript/wordSegmenter.ts`, `tokenizeWords` thay `segmentSentenceWords` cho `zh/ja/ko`); lượt cũ (trước 6 lượt cuối) có `content-visibility: auto`. Không dùng `opacity-*` lồng lên chữ lượt cũ (giữ tương phản); lượt mới nhất phân biệt bằng viền.
- **Hành động lượt AI**: 1 nút phát lại (*Nghe lại* cho lượt mới nhất còn replay được, *1.0x* cho lượt cũ) + nút `⋯` (`aria-expanded`, `Esc` đóng và trả focus) mở `0.85x` và *Dịch VI*. Nhãn có số lượt và chứa chữ hiển thị (WCAG 2.5.3): *"Phát lại lượt AI 3 (1.0x)"*, *"Dịch VI lượt AI 3"* (`aria-busy` khi dịch); nút `>= 44px` trên mobile. Dịch VI lỗi → `role="alert"` *"Không dịch được lượt này (LL-…)"* + *Thử lại* (kết quả không có `translationVi` cũng tính là lỗi, không kèm mã).
- **Mức transcript**: ngôn ngữ có `phoneticsMode === 'none'` (EN) không hiện mức *2: Phiên âm*; nếu store đang ở mức 2 thì hiển thị mức 1 được chọn (không ghi đè store). Cỡ chữ theo `AppSettings.transcriptFontScale` (`sm|md|lg`, `data-font-scale`). Dòng phiên âm Latin dùng `lang="zh-Latn-pinyin"` / `"ko-Latn"` (`getPhoneticsLangAttr`).
- **Scaffold tiếng Việt theo band** (`UX-BM-12`): bản dịch VI của lượt AI mặc định hiện ở `A0–A2` (và `HSK1–2`/`N5–N4`/`TOPIK 1–2`), từ `B1` gập sau nút *Hiện bản dịch*; vừa bấm *Dịch VI* thành công thì tự mở. Chỉ là chữ UI, **không** vào audio (`BR-08`). Mức transcript *mặc định* theo band chưa đổi (Tồn đọng).

### 4.6. Panel phụ & TTS mẫu không lọt WAV (`WP-2.2`)

- **`speakSampleWithBrowserTts(text, bcp47, {rate?})`**: trong `sessionState === 'Ready'` gọi `suspendMicGate('sample_tts')` **trước** `speak()` và nhả khi `onend`/`onerror`/`speak()` ném lỗi/quá `45s` (phòng engine không bắn sự kiện), chỉ nhả một lần; ngoài phiên không đổi gì. Mọi chip *Nghe mẫu* (Hint, Guided, Coach recast, Debate, Phrasebook, Mistake, Warmup, Debrief) và *chậm* của `WordLookupModal` (`{rate: 0.85}`) đi qua hàm này (`BR-07`, `UX-MODE-19`).
- **`useAutoPauseMicWhile(active, reason)`**: `suspendMicGate` khi `active`, `Ready` và `activeMode !== 'exam_sim'`; nhả khi `active` đổi/unmount. Dùng cho `WordLookupModal` (khi mở) và ô *Bí từ?* của Hint khi focus. `Scratchpad` (chỉ `exam_sim`) cố ý không dùng (`BR-05`).
- **`HintRescueSheet`**: viewport `< 640px` (`matchMedia`) → `ui/Sheet` (`role="dialog"`, tên *"Gợi ý hội thoại"*, `Esc` đóng, trả focus, nút đóng *"Đóng gợi ý"* `>= 44px`, nền `inert`); `>= 640px` (hoặc không có `matchMedia`) giữ panel inline (dialog trên desktop sẽ làm nền `inert`, chặn PTT/phím tắt khi đọc gợi ý) với tiêu đề + nút đóng `44px`. Ô dịch `16px`, `min-h-11`; focus → mic tạm dừng + chip *"Mic tạm dừng khi gõ"*.
- **`StageContextRail`** (`stage/StageContextRail.tsx`): tab *Mục tiêu · Gợi ý · Mẫu câu* (`ui/Tabs`), tab rỗng bị bỏ, còn 1 mục thì không có thanh tab, không nội dung thì `null`. `ObjectiveChecklistPanel`: `defaultExpanded`, mỗi mục `min-h-11`, checkbox `20px`.

### 4.7. Debrief v2 (`WP-2.3`)

- **Thứ tự trang**: header (một nút phụ *Về trang chủ*; không còn *Luyện buổi mới*/*Mở Sổ lỗi sai*) → **hero** (điểm + mức tin cậy + khoảng cách tới mục tiêu + 1 câu nhận xét + `<= 1` chip cảnh báo + *Cách tính* + hàng nhỏ *Chỉ số nói* + tác động hôm nay) → `<= 2` lỗi chính → **Next Best Action** → tóm tắt theo chế độ → accordion *Nâng câu* → accordion *Điểm theo tiêu chí* (kèm *Chi tiết kỹ thuật*) → accordion *Nghe lại giọng mình*. Trên màn Debrief có **đúng 1** `button.ll-btn--primary`.
- **Hero**: vòng điểm chỉ vẽ khi `trustLevel === 'audio'` **và** ước được tiến độ (`estimateRingProgressPct` mặc định `null`, không bịa); bản ước lượng/placeholder không vẽ vòng. Từ đệm khi chấm bằng chữ hiện `—` kèm câu giải thích. Chip cảnh báo theo ưu tiên: mẫu nhỏ (`partialSampleWarning`) > lệch hiệu chuẩn (`calibrationDivergenceVi`) > phạt kính ngữ TOPIK; còn lại gom vào *Cách tính*.
- **Cách tính** (`<details>` dưới điểm, `ScoreExplanation`): IELTS in phép tính trung bình + quy tắc làm tròn thật (`SPEC-SCORE-01` §1.1); TOEIC/HSKK/TOPIK/BJT mô tả thang; nêu tiêu chí yếu nhất; luôn ghi *"Ước lượng bởi AI, không phải điểm chính thức"*; placeholder/chưa chấm chỉ giải thích vì sao chưa có điểm. Mức tối thiểu (xem Tồn đọng).
- **Lỗi chính**: xếp theo `occurrences` trong Sổ lỗi sai; 2 lỗi đầu hiện ngay, còn lại trong *Xem thêm N lỗi*. Tiến độ trung thực *"Đã sửa x/3 lần"*, *"1 lỗi tiến thêm 1 bước (x/3)"*; *"đã nắm vững"* chỉ khi `3/3` (`BR-19`).
- **Tiêu chí**: nhãn chữ **Tốt** (`>= 75%`) / **Khá** (`>= 60%`) / **Cần luyện**, không chỉ màu. Hiệu chuẩn Decision gói trong `<details>` *Chi tiết kỹ thuật* (đóng mặc định); dòng tiêu đề còn `CEFR x · y%`.
- **Next Best Action** (`NextBestAction.tsx`; cây quyết định: `SPEC-SCORE-01` §2.5): 1 thẻ, 1 CTA chính + tối đa 2 phương án chữ. Mọi CTA bắt đầu phiên gọi `initOnUserGesture()` **đồng bộ** ở đầu handler; từ chối khi đang chấm nền; thiếu key/không secure context thì mở Key Vault thay vì lỗi im lặng.
- **Lỗi chấm**: thông điệp thân thiện theo mã, mã `LL-EVAL-xxx` chỉ nằm trong *Chi tiết kỹ thuật*. `LL-EVAL-503` (`429`): CTA chính **Đổi API key** (mở Key Vault) + *Chấm lại bằng Audio* khóa `60s` (`REGRADE_BACKOFF_SECONDS`, tính theo mốc đồng hồ thật). `LL-EVAL-506` (`503`/timeout): *Chấm lại bằng Audio* là CTA chính. Hết WAV (`BR-25`): nút giữ nguyên nhưng `disabled` kèm lý do. Phiên rỗng (`LL-EVAL-505`): thẻ thân thiện + *kiểm tra micro* + nói lại.
- **Màn chờ chấm** (`EvaluatingProgress`): 4 bước thật theo sự kiện `evaluationRunner` — *chuẩn bị* (số đoạn ghi âm + dung lượng thật) → *gửi* → *chấm* → *lưu*; đồng hồ đã chờ `aria-hidden`; chỉ bước hiện tại được đọc. Sau `20s` ở bước *gửi* (`QUICK_VIEW_AFTER_MS`) hiện **Xem bản nhanh từ chữ**: hủy request đang bay (`AbortSignal`), chấm bằng chữ, **giữ WAV** (`BR-17`), `error: null` + thông báo trung tính. Chấm lại bằng audio: Debrief cũ vẫn hiện, mờ + nhãn *"Đang cập nhật…"*, xong thì toast *"Đã chấm lại bằng audio…"*.
- **Điều hướng khi `Evaluating`**: mọi nguồn vào `Evaluating` chuyển sang màn Debrief; nút Home (logo + tab) **không khóa** và không `resetToIdle` (chấm tiếp ở nền); chấm xong khi người dùng đã rời → toast *"Đã chấm xong…"*; Library/Settings/Google vẫn khóa (`BR-31`).

### 4.8. Cài đặt v2 (`WP-2.4`)

Màn Cài đặt gồm **8 nhóm** theo thứ tự, mỗi nhóm `<section id="settings-group-<id>" aria-labelledby>` + `<h2>` (`src/ui/components/settings/*`, ghép ở `LibrarySettingsPanel`):

| # | Nhóm | Nội dung |
| :-: | :--- | :--- |
| 1 | Kết nối AI | Key Vault + `customModelId` (`BR-01`); khối `<details>` *Dữ liệu của bạn đi đâu?* (audio/văn bản đi thẳng máy bạn → Google bằng key của bạn, không qua máy chủ LingoLive; link Điều khoản Gemini API); `KeySyncNotice` |
| 2 | Luyện nói | Mục tiêu mỗi ngày; chế độ micro; tốc độ AI; mức hiển thị lời thoại; *Ngưỡng im lặng* (`vadSilenceMs`: *Nhanh 1,2 giây* / *Thong thả 2,5 giây*, `SegmentedControl` radio) |
| 3 | Trợ năng | Công tắc `role="switch"` `>= 44px`: *Chạm một lần để bật/tắt mic* (`a11yTapToTogglePtt`), *Phím tắt một phím* (`singleKeyShortcuts`), *Rung* (`hapticsEnabled`), *Xác nhận khi kết thúc phiên* (`confirmEndSession`); radio: *Giảm chuyển động* (`motionPreference`), *Cỡ chữ lời thoại* (`transcriptFontScale`), *Thông báo trạng thái lượt* (`srAnnouncements`: tắt/ngắn/đầy đủ), *Gia hạn thời gian luyện* (`drillTimeExtension` `1/1.5/2`, **không áp dụng cho Thi thử**). **Đã có người đọc trong code:** `singleKeyShortcuts`, `confirmEndSession`, `srAnnouncements`, `transcriptFontScale`, `a11yTapToTogglePtt`. **Chưa có người đọc** (chỉ lưu): `hapticsEnabled`, `motionPreference`, `drillTimeExtension` — xem Tồn đọng |
| 4 | Giao diện | Hệ thống / Tối / Sáng kèm mô tả |
| 5 | Dữ liệu & Đồng bộ | Đồng bộ Google (chỉ bản Web; app native ghi rõ, `UX-XC-48`; có huy hiệu `KeySyncNotice`) + Sao lưu/Khôi phục/Chẩn đoán; dấu *Sao lưu lần cuối* (`data-testid="last-backup-stamp"`, `localStorage['lingo_live_last_backup_at']`); **Đăng xuất Google có xác nhận** (`ConfirmDialog`, *Ở lại*; **giữ** key cục bộ) |
| 6 | Nội dung của tôi | Danh sách bài BYO (*Luyện* / *Xóa* có xác nhận *Xác nhận xóa* / *Giữ lại*), nút tạo BYO, ngôn ngữ tùy chỉnh (`CustomLanguageModal`), số tình huống AI |
| 7 | Nâng cao | `<details>` đóng sẵn: 3 `SelectField` model Live / Evaluator / Translate lấy từ danh sách đã khám phá (giữ cả model ghi đè tay); ô *Custom Model ID* thủ công vẫn ở panel key |
| 8 | Vùng nguy hiểm | *Xóa toàn bộ dữ liệu trên máy này* (xem dưới) |

- **`KeySyncNotice`** (`OD-07`, **không đổi mật mã**) có 4 trạng thái, quyết định bởi cờ `appStore.googleKeySyncActive` (`true` chỉ khi `fetchGoogleAccountVaultSecret()` trả khóa): `native` (app di động chưa có đồng bộ), `local` (*"Đang lưu: chỉ trên máy này"*), `synced` (đã đăng nhập **và** lấy được khóa), `pending` (đã đăng nhập nhưng chưa lấy được khóa). `synced` mô tả đúng cơ chế: khóa mã hóa do **máy chủ cấp theo tài khoản Google**, vận hành viên máy chủ về nguyên tắc có khả năng giải mã; **cấm** cụm "chỉ lưu cục bộ"/"đầu-cuối" ở trạng thái này (`ADR-005` §4, `BR-35`).
- **Lỗi form key** (`addAndTestApiKey`, `switchActiveKey`, `deleteApiKey`) **không** ghi `lastAppError` (không lên banner toàn cục); chỉ hiện trong form.
- **Vùng nguy hiểm**: nút `disabled` + `aria-describedby` khi `SessionState ∉ {Idle, Debrief}` (`BR-31`); hộp thoại xác nhận (*Xóa tất cả* / *Giữ lại dữ liệu*) mô tả hệ quả, nói rõ *"Bản đồng bộ trên máy chủ không bị xóa"* và người dùng đang đăng nhập Google sẽ bị đăng xuất, nhắc xuất sao lưu trước (nút *Xuất bản sao lưu trước* chuyển focus tới nút xuất). Hành vi: `SPEC-FUNC-01` `UC-08`.
- Mọi thay đổi tùy chọn đi qua `usePreferenceUpdate` (lỗi lưu hiện inline). Bố cục dạng trang con/ô lọc (`UX-NAV-49`) **chưa làm** (Tồn đọng).

---

## 5. Đa ngôn ngữ Giao diện (`i18n`) & Accessibility (A11y)

- **Từ điển Giao diện**: chuỗi giao diện nằm ở `src/locales/vi/<namespace>.json` (mỗi file là **thân** của namespace, tên file = khóa cấp 1; khóa vẫn là `uxOverlay.modal.close`...), gộp bởi `src/locales/index.ts` (import tĩnh). `t()` hỗ trợ số nhiều theo `Intl.PluralRules` (`<key>_one`/`_other`, fallback `<key>`) và fallback từng khóa về `vi`. Nạp locale khác động qua `LOCALE_LOADERS`/`loadLocale`/`registerLocale`/`setLocale` (chưa có `en`; thêm bằng `() => import('./en/...')`, không vào entry). **Mọi chuỗi UI mới đi qua `t()`**; ESLint `no-restricted-syntax` (mức `warn`) chặn `JSXText` chứa chữ tiếng Việt trong `src/**/*.tsx`; `npm run check:locales` fail khi thiếu khóa tĩnh trong `t('…')`, lệch `{{var}}` hoặc lệch khóa giữa locale (khóa không dùng chỉ cảnh báo).
- **Quy tắc Screen Reader & Timer**: Đặt `aria-live="off"` trên bộ đếm từng giây để không đọc số át tiếng AI; chỉ phát `aria-live="assertive"` tại các mốc thông báo `30s`, `10s`, và `0s (Hết giờ)`. **Trạng thái lượt nói chỉ có một vùng `aria-live="polite"` (Turn Pill, §4.3)**, phát khi đổi chủ lượt, theo `AppSettings.srAnnouncements` (`off`/`short`/`full`); Waveform không có vùng live. Transcript là `role="log"` (§4.5).
- **Tap-to-Toggle PTT (A11y)**: Ngoài nhấn-giữ `Space`/nút chạm, hỗ trợ tùy chọn bật **Tap-to-Toggle PTT** (*Chạm một lần để bật/tắt mic*) trong Cài đặt › Trợ năng cho người hạn chế vận động hoặc khi dùng VoiceOver/TalkBack (§4.8).
- **Khóa Phím tắt khi đang gõ**: Mọi phím tắt đơn (`Space`, `H`, `R`, `T`, `Esc`) tự động vô hiệu hóa khi `document.activeElement` nằm trong `INPUT`, `TEXTAREA`, hoặc `[contenteditable]` (ngoại trừ `Esc` để đóng Modal).
- **Phím tắt một phím tắt được (WCAG 2.1.4)**: `AppSettings.singleKeyShortcuts` (mặc định `true`); khi `false`, `H`/`R`/`T` vô hiệu và thay bằng `Alt+H/R/T` (đọc `event.code`, nhãn footer/dock đổi theo). `Space` làm PTT kể cả khi focus ở nút do chuột (không `:focus-visible`); nút được focus bằng bàn phím giữ `Space` cho chính nó; dialog `aria-modal="true"` chặn phím tắt Stage. `Esc` ở Stage hỏi xác nhận trước khi kết thúc phiên (§4.4; `AppSettings.confirmEndSession`).
- **Gia hạn thời gian** (WCAG 2.2.1): `AppSettings.drillTimeExtension` (`1`/`1.5`/`2`) cho bài luyện có đồng hồ; **không áp dụng cho Thi thử** (`exam_sim`). *Hiện mới có UI và lưu trữ; các runner Drill chưa đọc giá trị này (nối ở `WP-2.6`).*

### 5.1. Focus & Forced Colors

- Vòng focus bàn phím = `box-shadow` hai lớp (`--bg-surface` 2px + `--ring-focus` 2px) khi `html[data-modality='keyboard']`; chuột/chạm không hiện vòng.
- **Không dùng `outline: none`** cho phần tử tương tác: dùng `outline: 2px solid transparent` + `outline-offset` để `@media (forced-colors: active)` biến thành `outline: 2px solid CanvasText` (áp cho `.lingo-focusable`, `.lingo-field`, `.ll-btn`, `.ll-icon-btn`, `.ll-input`, `.ll-card--interactive`). Còn nhiều `focus-visible:outline-none` trong `.tsx` cũ chưa chuyển sang `.lingo-focusable` (di chuyển dần theo gói sở hữu từng file).

### 5.2. Hợp đồng Overlay (`ModalShell`, `Sheet`, `useDialogFocus`)

- **Portal & khóa cuộn**: `ModalShell` render qua `createPortal(…, document.body)`; khóa cuộn bằng `documentElement.style.overflow = 'hidden'` và khôi phục đúng giá trị cũ khi đóng; thân modal `overscroll-contain`; `max-h-[min(90dvh,calc(100dvh-2rem-safe-area))]`; `backdrop-blur` tắt ở `max-sm`; nền dùng `--scrim`.
- **Đóng bằng backdrop** chỉ khi **cả `pointerdown` lẫn `click` đều ở backdrop** (kéo bôi chữ trong modal rồi thả ra ngoài **không** đóng). `closeOnBackdrop` mặc định `true`.
- **Stack dialog cấp module** (`useDialogFocus`): chỉ dialog trên cùng xử lý `Esc`/`Tab`; mở dialog thì đặt `inert` lên **mọi con trực tiếp của `<body>` trừ lớp chứa dialog trên cùng** (phần tử vốn đã `inert` được giữ nguyên khi đóng; dialog lồng nhau thì dialog dưới cũng `inert`). Selector focusable gồm `a[href]`, `area[href]`, `summary`, `audio/video[controls]`, `[contenteditable]` (bỏ `input[type=hidden]`), lọc `checkVisibility()` khi có. `closeTopDialog(): boolean` export để điều hướng Back đóng dialog trên cùng.
- **Bàn phím ảo**: focus vào `input/textarea/select/[contenteditable]` trong dialog → `scrollIntoView({block:'nearest'})`, lặp lại khi `visualViewport` đổi kích thước.
- **Props `ModalShell`** (đều tùy chọn): `role` (`dialog` | `alertdialog`), `descriptionId` (→ `aria-describedby`), `closeOnBackdrop`, `hideCloseButton`, `placement` (`center` | `sheet`). Nút đóng mặc định có tên qua `t('uxOverlay.modal.close')`.
- **`alertdialog`** dành cho xác nhận hành động **không thể hoàn tác** (`ConfirmEndExamModal`); `Sheet` = `ModalShell placement="sheet"`: bottom sheet ở mobile (`items-end`, bo góc trên, đệm safe-area đáy), căn giữa từ `sm`, dùng chung toàn bộ hợp đồng trên.
- **Giới hạn đã biết**: vùng `aria-live` (`ToastRegion`) nằm trong `#root` sẽ bị `inert` khi modal mở (thông báo không được đọc trong lúc modal chặn tương tác) — chấp nhận ở UX-1; nếu cần, mount vùng live bằng portal riêng và thêm ngoại lệ trong `syncPageLock`.

### 5.3. `SelectField` & `SegmentedControl`

- **`SelectField`** vẫn là `<select>` thật (bàn phím/AT mặc định không mất). Có chỉ báo focus khi đóng (`data-focus-visible` trên wrapper + viền/ring trên mặt giả); `<select>` có `aria-expanded`, `aria-controls` (khi mở), `aria-activedescendant` (đổi theo `↑/↓/Home/End`); option có `id`; `role="listbox"` chỉ bọc các option (tiêu đề nhóm `role="presentation"`, tiêu đề mobile ngoài listbox); `Esc` khi popover mở **chỉ đóng popover** (không đóng `ModalShell`/Stage); option và nút đóng `min-h-11` trên mobile; scrim `--scrim`; chiều cao `54dvh`.
- **`SegmentedControl`** có `semantics?: 'group' | 'radio'`. Mặc định `group` giữ nguyên (`role="group"` + `aria-pressed`). `radio`: `radiogroup`/`radio`/`aria-checked`, roving tabindex (radio đang chọn là điểm dừng Tab duy nhất), `←/→/↑/↓` chuyển + chọn (vòng, bỏ qua `disabled`), `Home`/`End`.

### 5.4. Thông báo & Lỗi (`ErrorSurface`, `InlineAlert`, `ToastRegion`)

`ErrorSurface` là bề mặt lỗi toàn cục duy nhất, quyết định theo `AppError.severity` (đặc tả mã lỗi: `SPEC-ERR-01` §2):

| Severity | Bề mặt | Đóng | Phát thanh |
| :--- | :--- | :--- | :--- |
| `FATAL` (có đường khôi phục) | Khối chặn `role="alert"` | Không có nút đóng (`FATAL` + `recoveryAction: 'NONE'`, vd `LL-CNT-702`, **vẫn đóng được** để UI không kẹt) | `assertive` |
| `RECOVERABLE` | Banner đỏ + CTA 1 chạm | Đóng được | `assertive` ngoài phiên |
| `DEGRADED` | Banner vàng | Đóng được | `polite` |
| `INFO` và `LL-DB-601` | Pill tự ẩn sau 5 giây (`LL-DB-601` còn xóa `lastAppError`) | Tự ẩn | `polite` |

- **Trong phiên** (`Connecting`/`SetupPending`/`Ready`/`Reconnecting`): mọi mức trừ `FATAL` phát `polite` (`role="status"`) để không át tiếng AI.
- CTA ánh xạ 1-1 với `recoveryAction` qua `onAction(action)`; `RELOAD_PWA` **ẩn khi phiên đang chạy** (`BR-31`). Mã `LL-*` hiện nhỏ phía dưới thông điệp, có nút **Sao chép** (thông điệp trước, mã sau: `"<thông điệp> (Mã: LL-…)"`).
- **`InlineAlert`**: `tone` = `info | success | warning | danger`; `role` mặc định `alert` chỉ cho `danger`. Dùng cho lỗi gắn field/panel.
- **`ToastRegion`**: một vùng `aria-live="polite"` luôn gắn ở `App`, tối đa 3 toast, tự ẩn 5s; đẩy qua `useToastStore.push({ tone, message, ttlMs? })`.
- Thông điệp lỗi chỉ dùng thuật ngữ trong UI Glossary (`DOC-00`): "Sao lưu", "Sổ lỗi", "Tải lại"; không lộ `SYNC_TOKEN`/`LWW`/`D1`/`WebSocket`/`TPM`/`SQLite`/`IndexedDB`/`WAV`. Lỗi không phải `AppError` hiển thị `errors.generic`, **không** lộ `err.message` thô.

### 5.5. Điều hướng & Landmark

- Skip link *"Bỏ qua tới nội dung chính"* (focus `main` của màn); `<nav aria-label="Điều hướng chính">`; `AppErrorBoundary` không lồng thêm `<main>`; `document.title` = `<màn> · LingoLive` (`useDocumentTitle`).
- Header: `padding-top: var(--safe-top, env(safe-area-inset-top))` + đệm trái/phải theo safe-area.

### 5.6. Offline & PWA

- Mất mạng: pill **Ngoại tuyến** ở header + banner thông tin (`useOnlineStatus`); **không chặn điều hướng**. Lần đầu sẵn sàng offline: toast *"Ứng dụng đã sẵn sàng dùng ngoại tuyến."*.
- `vite:preloadError` (chunk lỗi): `preventDefault()`; ở `Idle`/`Debrief` hiện cảnh báo vàng đề nghị **Tải lại** (người dùng bấm mới reload); trong phiên chỉ báo phần này tạm chưa tải được và **không** reload (`BR-31`). Logic reload tập trung ở `src/ui/utils/reloadApp.ts` (`canReloadNow()` = `Idle|Debrief`).
- `AppErrorBoundary`: nút primary *Tải lại ứng dụng* + nút phụ *Về trang chủ*; trong phiên sống chỉ có *Thử lại* (render lại) và câu giải thích, **không** reload.
- Prefetch chunk lúc idle sau bootstrap (`KeyVaultModal`, `WarmupScreen`, `StageScreen`; bỏ qua khi `saveData`) và `Library`/`Settings` khi hover/focus nút điều hướng.

### 5.7. Trạng thái Tải (Skeleton)

- `!bootstrapped` → skeleton theo màn (`data-testid="app-boot-skeleton"`), **không** render Home hay banner "chưa có key" trước khi dữ liệu nạp. `Suspense` fallback là skeleton theo màn (Library: thanh tab + 3 thẻ; Settings: 3 nhóm; còn lại: hero + 2 thẻ). Khởi tạo thất bại (`!bootstrapped && lastAppError`) hiện khối chặn chỉ có *Thử lại* (nạp lại adapter).

### 5.8. Theme & Meta

- `theme-boot.js` (tài sản tĩnh `'self'`, **không** script inline — CSP `script-src 'self'`; chặn render, ~430 B gzip) đọc `localStorage['lingo.theme.v1']` trước khi vẽ: `dark|light` → đặt `data-theme` và cả hai thẻ `theme-color`; `system`/rỗng/lỗi storage → theo ưu tiên OS. `App` mirror lựa chọn vào cùng khóa, lắng nghe `matchMedia('(prefers-color-scheme: light)')` khi `theme='system'`, và đặt `meta[name=theme-color]` từ `--bg-canvas` đã tính (fallback `#090b10`/`#f6f7fa`).
- `index.html`: hai thẻ `theme-color` theo `media` (dark `#090b10`, light `#f6f7fa`); `apple-mobile-web-app-status-bar-style=black`; `apple-touch-icon` `180×180`; boot skeleton dùng đúng token (dark `#11141c`, light `#f6f7fa`/`#fff`), tôn trọng `[data-theme]`, `100dvh`, `env(safe-area-inset-top)`.
- Manifest: `theme_color`/`background_color` = `#090b10` (= `--bg-canvas` dark); icon `any` 192/512 **và** `maskable` 192/512 tách riêng.

### 5.9. Cổng Accessibility tự động

- **Vitest** (jsdom): helper `tests/ui/helpers/axeScan.ts` (`seriousAxeViolations`, tắt `color-contrast` vì jsdom không có layout) — mọi primitive/overlay phải **0** vi phạm `serious+critical`. Tương phản được kiểm riêng bằng `scripts/contrast-pairs.json`.
- **Playwright** (`mobile-chromium`, Pixel 7): `ux-v2-a11y-smoke.spec.ts` chạy `@axe-core/playwright` (WCAG 2.2 AA) trên Home/Library/Settings theo **ratchet** `serious+critical` (số vi phạm không được tăng so với baseline). Baseline `2026-12-09`: Home `1` (`label-content-name-mismatch`, nút mục tiêu mỗi ngày có `aria-label` khác chữ hiển thị), Library `0`, Settings `0`. Số `0` **không** nghĩa là đạt AA: axe không quyết định được nhiều cặp tương phản (gradient/biến CSS).
- **Lighthouse** (sau deploy, `SPEC-OPS-01` §3 Workflow 2): `accessibility >= 0.90` ở 3 route.

---

## 6. Ngân sách & Ràng buộc nền tảng của UI

- Chunk web (gzip-9): `StageScreen <= 30 KiB`, CSS `<= 20 KiB`, mỗi `*Modal-*` `<= 10 KiB` (`scripts/check-bundle.mjs`, `CHUNK_BUDGET_BYTES`); entry JS web tuân `SPEC-OPS-01` (`< 180 KiB`, mục tiêu UX v2 `159.970 B`).
- Primitive nằm ngoài entry nếu chỉ được màn `lazy()` dùng; thêm vào entry phải đo và ghi `CHANGELOG`.
