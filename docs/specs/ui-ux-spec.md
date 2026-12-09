# Đặc tả Giao diện, Design System & Tương tác (UI/UX Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-UX-01` |
| **Phiên bản** | `v1.3` *(UX-1 Nền tảng: token v2 đối chiếu `tokens.css`, cặp `--on-*`, viền control `>= 3:1`, primitive & `PhaseBar`, `ModalShell`/`Sheet`/`SelectField`/`SegmentedControl`, `ErrorSurface`/Toast, landmark/offline/theme, cổng a11y axe)* |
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
| `< 640px` | Mobile dọc (PWA / Capacitor) | 1 cột; thanh điều khiển Mic/PTT, Hint & Slow đặt cố định trong **25% đáy màn hình** + `padding-bottom: var(--safe-bottom)`; nút Mic `>= 64×64px`; Hint/Scratchpad trượt dạng bottom-sheet (`Sheet`, §4.2); mọi nút/icon tương tác `>= 44px` (`.ll-btn`, `.ll-icon-btn`, `.lingo-hit`); `.ll-input` `16px` để iOS không zoom khi focus. |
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
| `WaveformStage` | Sóng phẳng tĩnh | Nhịp pulse *"Đang kết nối..."* | Đỏ (User `rmsEnergy`), xanh (AI 24kHz) | Xám mờ trong pha `ReadingPrompt` / `Prep`; trạng thái vàng nhẹ khi `Reconnecting` (`goAway`) | Đỏ đứt đoạn + nút *Nối lại* khi rớt WS |
| `MicPttControl` | Nhãn *"Giữ SPACE / Chạm giữ"* (PTT) hoặc *"Chạm để bật/tắt"* (Hands-Free / A11y Toggle) | Chờ `setupComplete` | Đỏ phát sáng + rung `15ms` + Active Time; Hands-Free hỗ trợ Tạm dừng (`audioStreamEnd`) | **Khóa cứng** trong `ReadingPrompt` & `Prep` Exam Sim | Lỗi `NotAllowedError` / `NotFoundError` (không tìm thấy micro) kèm hướng dẫn cấp quyền |
| `TranscriptPane` | *"Bắt đầu nói để hiện hội thoại..."* | Typing `...` theo `interimInputTranscription` | 4 mức (Ẩn / Gốc / Phiên âm / Chạm từ); kèm nút **Nghe lại câu AI vừa nói** (cache RAM, 0 token) | Làm mờ khi `Ẩn hoàn toàn` | Giữ nguyên text đã thu khi mất mạng |
| `ExamControlHeader` | Hiện tổng số câu & thời gian | Pha `ReadingPrompt` (chờ AI đọc hết đề) | Đếm ngược `tabular-nums` (Prep → Bíp → Speak) | Khóa nút đổi VAD | Nút *Tạm dừng* / *Nộp sớm* |
| `Scratchpad` | Placeholder *"Ghi nhanh 3–4 từ khóa..."* | — | Nhập text tự do suốt pha Prep (`Prep >= 30s`) | Chuyển `readOnly` khi sang pha nói | Giữ nháp khi chuyển câu trong cùng phiên |
| `ShadowingStage` | Hiện danh sách câu mẫu | Chờ phát câu mẫu `i` | Tách 2 pha: **Nghe mẫu (AI)** → **Nhại lại (PTT WAV)** + phát đối chiếu A/B | Khóa nhảy câu khi đang thu | Báo nếu mic không thu được tiếng |
| `TpmGuardMeter` | `0 / 65K` (hoặc `20K` Translate) | — | Thanh xanh `< 75%`, đồng bộ `usageMetadata` | — | Vàng cảnh báo `>= 75%` + gợi ý nén/kết thúc phiên sạch |
| `SilenceNudgeBanner` | Ẩn | — | Tự hiện sau `> 4.5s` im lặng (PTT: từ `activityEnd`; Hands-Free: từ lúc VAD im vượt `silenceDurationMs`) | Ẩn ngay khi AI phát tiếng | Bấm **[Nhắc AI trả lời]** gửi `clientContent` |
| `HintRescueSheet` / `GuidedTemplates` | Thu gọn | Instant `< 50ms` từ JSON; spinner nhẹ nếu bấm *Gợi ý theo câu vừa nghe* | Hiện `templates[]` (A0) hoặc `staticHints[]` + phiên âm | — | Hiện gợi ý tĩnh khi REST `429` |
| `WordLookupModal` | Đóng | Spinner nếu tra từ ngoài bài qua REST | Hiện nghĩa Việt, phiên âm (`{kanji\|kana}` cho JA) & nút **Ghim Phrasebook** | — | Báo offline nếu không tra được từ ngoài JSON |
| `ConfirmEndExamModal` | Đóng | — | `role="alertdialog"` dựng trên `ModalShell`: cảnh báo nếu chưa làm hết 11 câu TOEIC / 3 Part IELTS; focus đầu vào *Tiếp tục làm bài* | Không có nút X, **không đóng bằng backdrop** (`closeOnBackdrop={false}`); `Esc` = hủy | Hủy hoặc Xác nhận chấm phần đã làm |
| `DebriefScoreCard` | *"Chưa có buổi luyện"* | Skeleton *"Đang phân tích phát âm..."* | Band tổng, 4 tiêu chí (hoặc **5 Tasks TOEIC**), Playback từng lượt, Upgrade Ladder | Vô hiệu nút *Chấm lại* nếu không có WAV | Banner vàng *"Chấm qua Transcript (`429` Fallback)"* + nút thử lại |
| `MistakeBankPanel` & `PhrasebookPanel` | Trạng thái trống + CTA luyện buổi đầu | Đọc từ `IndexedDB` | Lọc theo ngôn ngữ, trạng thái `open/resolved`, đếm số lần gài bẫy | — | Xác nhận trước khi xóa vĩnh viễn |
| `ByoContentModal` | Ô nhập 1 dòng hoặc dán text (`<= 4,000` ký tự) | Spinner sinh `ScenarioPack` qua REST | Đếm ký tự realtime + chọn thái độ AI | Khóa nút Tạo nếu `> 4,000` ký tự | Nếu `429`, cho phép **Vào nói thẳng** bằng prompt gốc |
| `PwaUpdateBanner` & `KeyVaultModal` | Ẩn banner khi chưa có bản mới | Kiểm tra `GET /v1beta/models` | Banner cập nhật **chỉ hiện ở `Idle`/`Debrief` (`BR-31`)**, chữ không bị cắt (`role="status"` chỉ bọc dòng chữ), nút `>= 44px`, có **Để sau** (nhớ trong `sessionStorage['lingo.pwaUpdatePostponed.v1']`); KeyVault đổi active key 1 chạm | Khóa reload khi `SessionState !== 'Idle' && SessionState !== 'Debrief'` | Báo lỗi `401/403/429` từng key |
| `CloudSyncSettingsPanel` | Tắt (`Local-First`) kèm nút bật & nhập `SYNC_TOKEN` | Đang `POST /api/sync` | Hiện mốc `lastSyncedAt` & số mục đồng bộ | Khóa nút xóa dữ liệu Cloud khi đang Sync | `401` → `LL-SYNC-801` (nhập lại token); Offline/`503` → `LL-SYNC-802` (vẫn học bình thường); khóa URL tương đối trên non-web targets |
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

---

## 5. Đa ngôn ngữ Giao diện (`i18n`) & Accessibility (A11y)

- **Từ điển Giao diện**: chuỗi giao diện nằm ở `src/locales/vi/<namespace>.json` (mỗi file là **thân** của namespace, tên file = khóa cấp 1; khóa vẫn là `uxOverlay.modal.close`...), gộp bởi `src/locales/index.ts` (import tĩnh). `t()` hỗ trợ số nhiều theo `Intl.PluralRules` (`<key>_one`/`_other`, fallback `<key>`) và fallback từng khóa về `vi`. Nạp locale khác động qua `LOCALE_LOADERS`/`loadLocale`/`registerLocale`/`setLocale` (chưa có `en`; thêm bằng `() => import('./en/...')`, không vào entry). **Mọi chuỗi UI mới đi qua `t()`**; ESLint `no-restricted-syntax` (mức `warn`) chặn `JSXText` chứa chữ tiếng Việt trong `src/**/*.tsx`; `npm run check:locales` fail khi thiếu khóa tĩnh trong `t('…')`, lệch `{{var}}` hoặc lệch khóa giữa locale (khóa không dùng chỉ cảnh báo).
- **Quy tắc Screen Reader & Timer**: Đặt `aria-live="off"` trên bộ đếm từng giây để không đọc số át tiếng AI; chỉ phát `aria-live="assertive"` tại các mốc thông báo `30s`, `10s`, và `0s (Hết giờ)`. Các trạng thái lượt nói dùng `aria-live="polite"`.
- **Tap-to-Toggle PTT (A11y)**: Ngoài nhấn-giữ `Space`/nút chạm, hỗ trợ tùy chọn bật **Tap-to-Toggle PTT** trong Settings cho người hạn chế vận động hoặc khi dùng VoiceOver/TalkBack.
- **Khóa Phím tắt khi đang gõ**: Mọi phím tắt đơn (`Space`, `H`, `R`, `T`, `Esc`) tự động vô hiệu hóa khi `document.activeElement` nằm trong `INPUT`, `TEXTAREA`, hoặc `[contenteditable]` (ngoại trừ `Esc` để đóng Modal).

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
