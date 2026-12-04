# Quy chuẩn Quy trình Toàn trình (End-to-End Engineering Playbook)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-FLOW-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [PROJECT_STATE.md](../PROJECT_STATE.md) · [sdlc-and-cicd-spec.md](sdlc-and-cicd-spec.md) · [error-codes-and-logging-spec.md](error-codes-and-logging-spec.md) · [qa-and-test-spec.md](qa-and-test-spec.md) |

Tài liệu này chuẩn hóa **toàn bộ quy trình làm việc thống nhất từ Nghiên cứu → Đặc tả → Thiết kế/Kế hoạch → Lập trình → Review → QA → Release/Deploy → Vận hành** cho mọi thành viên và AI agent tham gia dự án **LingoLive**.

---

## 1. Sơ đồ Quy trình 8 Giai đoạn (End-to-End Lifecycle)

```mermaid
flowchart LR
    S1["1. Research & Spike"] --> S2["2. Spec & ADR"]
    S2 --> S3["3. Plan & State Sync"]
    S3 --> S4["4. Dev & TDD"]
    S4 --> S5["5. Self-Audit & Review"]
    S5 --> S6["6. Automated & Real-Device QA"]
    S6 --> S7["7. Release & Deploy"]
    S7 --> S8["8. Ops, Canary & Post-Mortem"]
    S8 -. "Bug / Model Change / New FR" .-> S1
```

---

## 2. Chi tiết Từng Giai đoạn (Entry → Actions → Exit Gate)

### Giai đoạn 1 — Nghiên cứu & Spike Kỹ thuật (`Research & Spike`)
- **Đầu vào**: Yêu cầu mới từ người dùng, thay đổi API từ Google, hoặc lỗi sản phẩm phức tạp.
- **Hành động bắt buộc**:
  1. Tra cứu tài liệu chính thức (Gemini API Docs / MCP `gemini_search_docs`, chuẩn W3C Web Audio/CSP, chuẩn ETS/IELTS/HSKK/TOPIK) — **tuyệt đối không đoán từ trí nhớ** các tham số giao thức hay tên model.
  2. Nếu liên quan đến rủi ro kỹ thuật chưa kiểm chứng (vd kết nối WS, âm thanh iOS, codec Bluetooth), chạy một **Spike ngắn cô lập** (`M0` hoặc nhánh `spike/*`) để lấy số liệu thực đo trước khi thiết kế chính thức.
- **Đầu ra & Gate**: Kết quả xác minh thực tế + danh sách giả định/ràng buộc được ghi nhận vào `DOC-*` / `DOC-07`.

### Giai đoạn 2 — Chuẩn hóa Đặc tả & Quyết định Kiến trúc (`Spec & ADR`)
- **Đầu vào**: Kết quả Stage 1.
- **Hành động bắt buộc**:
  1. Cập nhật đúng tầng tài liệu: Yêu cầu (`DOC-01`/`SPEC-FUNC-01`), Chấm điểm (`SPEC-SCORE-01`), UI/UX (`SPEC-UX-01`), Giao thức (`SPEC-API-01`), Mã lỗi (`SPEC-ERR-01`), Kiểm thử (`SPEC-QA-01`), Vận hành (`SPEC-OPS-01`).
  2. Mọi thay đổi nền tảng công nghệ hoặc đánh đổi lớn phải lập/cập nhật một `ADR-xxx` trong `docs/adr/`.
  3. Cập nhật bảng truy vết tại `DOC-00` (`FR ↔ UC ↔ BR ↔ ADR ↔ TC`) và chạy kiểm tra chéo (audit) nếu thay đổi phạm vi lớn.
- **Đầu ra & Gate**: Bộ Specs không mâu thuẫn, link markdown hợp lệ 100%, trạng thái chuyển sang `APPROVED` khi user chốt.

### Giai đoạn 3 — Lập Kế hoạch & Đồng bộ Trạng thái (`Plan & State Sync`)
- **Đầu vào**: Tài liệu Spec/ADR đã duyệt.
- **Hành động bắt buộc**:
  1. Chia nhỏ công việc thành các task/PR độc lập có thể kiểm chứng (`Vertical Slice`), gắn rõ mã `FR-xx`, `UC-xx`, `TC-xx`.
  2. Mở `docs/PROJECT_STATE.md` (`STATE-01`), cập nhật trạng thái Milestone (`IN_PROGRESS`) và các `FR` đang thực hiện (`IN_SPIKE` / `IN_DEV`).
- **Đầu ra & Gate**: Kế hoạch từng bước rõ ràng, có lệnh verify sau mỗi bước.

### Giai đoạn 4 — Lập trình & Kỷ luật Mã nguồn (`Dev & Coding Standards`)
- **Hành động bắt buộc**:
  1. Tạo nhánh ngắn từ `main` (`feat/*`, `fix/*`, `docs/*`, `perf/*`, `refactor/*`).
  2. Tuân thủ **Kiến trúc phụ thuộc một chiều**:
     ```text
     src/ui/ ──> src/state/ ──> src/core/ (gemini, scoring, turn-wav, tpm) ──> src/adapters/ (Web / Capacitor)
     ```
     **Cấm** import trực tiếp `AudioContext`, `AudioWorklet`, `@capacitor/*` hay `IndexedDB` bên trong `src/ui/` hoặc `src/core/`.
  3. **TDD cho các module lõi**: Viết unit test trước/song song khi code `src/core/{audio,gemini,scoring,storage}` và `src/adapters/`.
  4. **Xử lý lỗi chuẩn hóa**: Mọi lỗi bắt buộc quy về `AppError` dùng đúng mã `LL-<DOMAIN>-<NNN>` trong `SPEC-ERR-01`; mọi log đi qua `scrubSecrets()`.
  5. **Kỷ luật Bundle & An toàn**: Không import tĩnh JSON packs hay `pinyin-pro` vào entry chunk; không dùng `dangerouslySetInnerHTML`; không dùng `SharedArrayBuffer`.
- **Đầu ra & Gate**: Code sạch, pass `eslint`, `prettier --check`, `tsc --noEmit`, `Vitest`.

### Giai đoạn 5 — Tự Kiểm định & Code Review (`Self-Audit & Review`)
- **Hành động bắt buộc**:
  1. Chạy đầy đủ pipeline local trước khi mở PR: lint + typecheck + Vitest + `vite build` + kiểm tra bundle `< 180KB gzipped` + link check docs.
  2. Điền đầy đủ `.github/PULL_REQUEST_TEMPLATE.md` (ghi rõ `FR/UC/TC`, cập nhật `docs/PROJECT_STATE.md` và `CHANGELOG.md` nếu `feat:`/`fix:`/`perf:`).
  3. Kiểm tra bảo mật thủ công: không chứa `AIza...`, không lộ `?key=` trong REST `fetch`, không log `apiKey`.
- **Đầu ra & Gate**: PR sẵn sàng cho CI tự động.

### Giai đoạn 6 — Kiểm thử Tự động & Thiết bị Thật (`QA`)
- **Hành động bắt buộc**:
  1. `ci.yml` pass 100%: `Vitest` coverage `>= 80%` trên `src/core/{audio,gemini,scoring,storage}` và `src/adapters/`, `Playwright` Chromium (fake media) + WebKit (mock `AudioEngineAdapter`), `gitleaks`, `npm audit --omit=dev`.
  2. Với PR đụng tới Audio/WS/Timer/PWA: mở **Cloudflare PR Preview URL (HTTPS)** test trực tiếp trên **Chrome Desktop + iOS Safari thật** theo `Real-Device Audio Matrix` (`SPEC-QA-01`).
  3. Cập nhật `FR` trong `docs/PROJECT_STATE.md` sang `IN_QA` → `DONE` khi pass hết `TC` liên quan.
- **Đầu ra & Gate**: Đạt đủ tiêu chí `Gate M0 / M1 / M2 / M3`.

### Giai đoạn 7 — Phát hành & Triển khai Đa Nền tảng (`Release & Deploy`)
- **Hành động bắt buộc**:
  1. Gộp PR vào `main` → `deploy-web.yml` đẩy bản Web/PWA lên **Cloudflare Pages Production** kèm `_headers` CSP & Cache-Control + kiểm tra Lighthouse (`Perf/A11y >= 90`) + manifest/SW assertions.
  2. Khi cắt bản phát hành Mobile/Desktop (`M3`): chạy `scripts/sync-version.mjs` đồng bộ SemVer & `versionCode`, tạo tag (`vX.Y.Z-rc.N` hoặc `vX.Y.Z`), `release-mobile.yml` xuất APK/AAB ký số + `SHA256SUMS.txt` lên GitHub Releases.
  3. Cập nhật `CHANGELOG.md` (chuyển `[Unreleased]` thành `[X.Y.Z]`) và `docs/PROJECT_STATE.md` (Milestone `COMPLETED`, Release Tag mới).
- **Đầu ra & Gate**: Production hoạt động ổn định, không tăng tỷ lệ lỗi `LL-*`.

### Giai đoạn 8 — Vận hành, Giám sát & Khắc phục Sự cố (`Ops & Continuous Improvement`)
- **Vận hành định kỳ**: `maintenance.yml` chạy mỗi thứ Hai quét CVE và chạy canary `GET /v1beta/models` phát hiện sớm model Gemini Live đổi tên hoặc sắp đóng (`R-01`).
- **Quy trình Xử lý Sự cố (Incident Loop)**:
  1. Thu thập file chẩn đoán `lingo-live-diag-*.json` (đã redaction 100%), tra mã `LL-*` và `wsCloseCode`/`httpStatus`.
  2. Nếu Web Production lỗi nghiêm trọng: bấm **1-click Instant Rollback** trên Cloudflare Pages (`< 30s`); client cũ tự kích hoạt fallback `LL-DB-601` chống `VersionError`.
  3. **Post-Mortem bắt buộc**: Mọi lỗi mức `P0/P1` sau khi vá xong phải bổ sung thêm ít nhất **1 `TC` hồi quy** trong `SPEC-QA-01` (và `BR` mới nếu là lỗ hổng thiết kế) để lỗi không bao giờ lặp lại.
