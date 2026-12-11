# 00 — Thuật ngữ Chuẩn, Quy ước Tài liệu & Ma trận Truy vết (Glossary & Traceability)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-00` |
| **Phiên bản** | `v1.6` *(UX-1.5 (gộp sau UX-2 lượt B/UX-3): UI Glossary §4.1 thêm XP, Chặng, Bước, Checkpoint, Mốc hành trình, Bóng, Mục tiêu; ma trận truy vết ghi chú `FR-22` (lớp v3) và thêm `FR-26` (`M5`) với `BR-36..38`, `ADR-006`, `TC-91..97`; dải ID `FR-26`, `BR-38`, `ADR-006`, `TC-97`; trước đó `v1.5` — UX-2 lượt B + UX-3: UI Glossary §4.1 thêm thuật ngữ Home v2/Ôn tập/Onboarding/Exam, ma trận truy vết `TC-75..90`, `FR-22..25`, `UC-12..14`, dải `TC` đến `TC-90`; trước đó `v1.4` — UX-2 lượt A: UI Glossary §4.1 thêm 6 thuật ngữ, ma trận truy vết `TC-66..74`, dải `TC` đến `TC-74`; trước đó `v1.3` UX-1: UI Glossary §4.1, ma trận truy vết `TC-59..65`, dải `TC` đến `TC-65`; trước đó `v1.2`: `ADR-005`, `UC-10..11`, `TC-43..50` & Phase Specs split)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [README.md](../README.md) · [PROJECT_STATE.md](PROJECT_STATE.md) · [01-product-prd.md](01-product-prd.md) · [functional-spec.md](specs/functional-spec.md) · [sdlc-and-cicd-spec.md](specs/sdlc-and-cicd-spec.md) |

---

## 1. Cấu trúc Phân tầng Hệ thống Tài liệu

Bộ tài liệu dự án **LingoLive** được chuẩn hóa thành 4 tầng rõ ràng để phục vụ đồng thời cả **Sản phẩm / Sư phạm / Thiết kế UI** lẫn **Kỹ thuật / Kiểm thử / Triển khai**:

| Tầng | Mã / Thư mục | Mục đích | Tài liệu thuộc tầng |
| :--- | :--- | :--- | :--- |
| **Tầng 1: Định hướng & Tổng quan** | `STATE-01`, `DOC-00` → `DOC-07` (`docs/`) | Trạng thái dự án thực tế (`PROJECT_STATE.md`), khung sản phẩm, sư phạm, UX, kiến trúc, dữ liệu, tech stack & lộ trình. | `PROJECT_STATE.md`, `00-glossary-and-conventions.md` → `07-roadmap-and-risk-register.md` |
| **Tầng 2: Đặc tả Chính thức (Formal Specs)** | `SPEC-*` (`docs/specs/`) | Đặc tả Use Case (`UC`), Business Rules (`BR`), công thức chấm điểm, design tokens, hợp đồng API/WS, mã lỗi `LL-*`, Test Cases (`TC`), PLM/CI/CD và quy trình toàn trình. | `functional-spec.md`, `scoring-and-rubric-spec.md`, `ui-ux-spec.md`, `interface-and-protocol-spec.md`, `error-codes-and-logging-spec.md`, `qa-and-test-spec.md`, `sdlc-and-cicd-spec.md`, `end-to-end-playbook.md` |
| **Tầng 3: Quyết định Kiến trúc (ADRs)** | `ADR-001` → `ADR-005` (`docs/adr/`) | Lý do chọn/loại bỏ các giải pháp kỹ thuật cốt lõi theo chuẩn MADR. | `ADR-001` → `ADR-005` |
| **Tầng 4: Đặc tả Phase & Kiểm toán** | `docs/superpowers/specs/` | Master Index (`SPEC-MASTER`), 4 Phase Specs (`SPEC-P0-M0` → `SPEC-P3-M3`), Báo cáo Phản biện & `AUDIT-01`. | `2026-12-04-lingo-live-design.md`, `2026-12-04-phase-*-design.md`, `2026-12-04-lingo-live-review.md`, `2026-12-04-full-docs-audit.md` |

---

## 2. Quy ước Vòng đời & Quản lý Thay đổi Tài liệu

1. **Vòng đời trạng thái** (`DocStatus` chuẩn ↔ Nhãn hiển thị trong bảng đầu tài liệu):
   - `DRAFT` (`Draft — Chờ duyệt`) → `IN_REVIEW` (`Review — Đang rà soát`) → `APPROVED` (`Approved — Đã chốt`) → `DEPRECATED` (`Deprecated — Thay thế`).
2. **Quy tắc sửa đổi**:
   - Mọi thay đổi ảnh hưởng đến `Business Rule (BR-xx)`, `Protocol Contract`, hoặc `Scoring Formula` bắt buộc phải cập nhật đồng thời bảng truy vết tại `DOC-00` và đánh số lại phiên bản (`v1.0` → `v1.1`).
   - Không được viết code triển khai trái với một `ADR-*` đang ở trạng thái `Approved` nếu chưa tạo `ADR` thay thế mới.

---

## 3. Quy ước Mã định danh (ID & Naming Conventions)

| Tiền tố / Kiểu | Phạm vi sử dụng | Ví dụ chuẩn |
| :--- | :--- | :--- |
| `FR-xx` | Yêu cầu Chức năng trong PRD (`DOC-01`) và `STATE-01` | `FR-01` → `FR-26` *(`FR-22..26` là UI/UX v2 — `M5`; `FR-26` thêm ở `UX-1.5`; xem `STATE-01` §4)* |
| `NFR-xx` | Yêu cầu Phi chức năng | `NFR-01` (Bundle < 180KB), `NFR-02` (Time-to-Speak < 5s) |
| `UC-xx` | Ca sử dụng chính thức trong SRS (`SPEC-FUNC-01`) | `UC-01` → `UC-14` |
| `BR-xx` | Quy tắc Nghiệp vụ bất biến (`SPEC-FUNC-01`, `SPEC-OPS-01`) | `BR-01` → `BR-38` |
| `SPEC-*-01` | Mã tài liệu Đặc tả chính thức | `SPEC-FUNC-01`, `SPEC-SCORE-01`, `SPEC-UX-01`, `SPEC-API-01`, `SPEC-ERR-01`, `SPEC-QA-01`, `SPEC-OPS-01`, `SPEC-FLOW-01` |
| `STATE-01` | Tài liệu Trạng thái & Tiến độ Dự án | `docs/PROJECT_STATE.md` |
| `LL-<DOM>-<NNN>` | Mã lỗi chuẩn hóa (`SPEC-ERR-01`) | `LL-AUTH-102`, `LL-NET-205`, `LL-AUD-301`, `LL-EVAL-503`, `LL-SYNC-802` |
| `ADR-xxx` | Quyết định Kiến trúc | `ADR-001` → `ADR-006` |
| `TC-xx` | Kịch bản Kiểm thử (`SPEC-QA-01`) | `TC-01` → `TC-97` *(`TC-75..90` UX-2 lượt B/`UX-3`, `TC-91..97` `UX-1.5`)* |
| `R-xx` | Mã Rủi ro trong Risk Register (`DOC-07`) | `R-01` → `R-07` |
| `UX-<NHÓM>-<nn>` | ID phát hiện của 7 báo cáo audit UI/UX (`AUDIT-UX-01..07`) dùng trong kế hoạch/delta/`CHANGELOG` | `UX-STG-02`, `UX-DBF-13`, `UX-NAV-17`, `UX-MODE-06`, `UX-XC-41`, `UX-BM-03`, `UX-AV-07` |
| `WP-x.y` / `OD-nn` / `D-n` | Gói công việc UX v2 (`PLAN-UX-V2`); quyết định mở của chủ sản phẩm (`STATE-01` §5); quyết định riêng cần chủ sản phẩm duyệt (`PLAN-UX-V2` §7) | `WP-2.8`, `OD-07`, `D-1` |
| `LanguageCode` | Mã ngôn ngữ chuẩn ISO 639-1 (lowercase) | `'en' \| 'zh' \| 'ja' \| 'ko' \| string` |
| `TrackId` | Mã Lộ trình học (snake/lowercase) | `'beginner' \| 'everyday' \| 'workplace' \| 'exam' \| 'byo'` |
| `TrainingMode` | Mã Chế độ luyện (snake_case) | `'roleplay' \| 'coach' \| 'exam_sim' \| 'shadowing' \| 'placement' \| 'diary' \| 'drill_432' \| 'debate' \| 'interpret'` |

---

## 4. Từ điển Thuật ngữ Song ngữ (Canonical Bilingual Glossary)

| Thuật ngữ | Định nghĩa chuẩn trong dự án LingoLive |
| :--- | :--- |
| **BYOK (Bring Your Own Key)** | Mô hình người dùng tự tạo và nhập Gemini API key cá nhân ngay trên thiết bị, app kết nối thẳng tới Google API mà không qua server trung gian thu phí. |
| **Active Speaking Minutes** | Thời gian thực sự người dùng phát âm vào micro (tính bằng tổng thời lượng các khung PCM vượt ngưỡng RMS khi mic mở và loa AI im), **không** cộng thời gian AI nói hay khoảng lặng suy nghĩ. |
| **Barge-in** | Hành động người học nói chen vào khi AI đang phát âm; Live API phát sự kiện `interrupted: true` buộc client xóa ngay hàng đợi phát audio (`flushPlayback()`) trong `< 50ms` (Web) / `< 100ms` (Native). |
| **Hybrid VAD** | Cơ chế kết hợp phát hiện giọng nói trên server với cổng kiểm soát micro phía client: gửi `audioStreamEnd` khi tạm dừng mic để ngắt lượt tức thì không cần đóng kết nối WebSocket. |
| **Push-to-Talk (PTT)** | Chế độ giữ phím `Space` hoặc giữ nút cảm ứng để nói; tắt auto-VAD phía server (`automaticActivityDetection.disabled = true`) và gửi cặp tín hiệu `activityStart` / `activityEnd`. |
| **Turn-Segmented WAV** | Cơ chế thu âm `Self-Playback` tại `TurnWavRecorder` (Shared Core) bằng cách đóng gói trực tiếp các chunk PCM 16kHz theo từng lượt nói (`turnId`) trên main thread, loại bỏ hoàn toàn `MediaRecorder` song song. |
| **Band Upgrade Ladder** | Bảng so sánh 3 cấp cho một câu người học vừa nói: *(1) Câu gốc đã nói → (2) Câu tự nhiên đúng Band mục tiêu → (3) Câu nâng +1 Band*. |
| **Mistake Bank** | Kho lỗi lặp lại cá nhân lưu cục bộ theo phân loại (`ending_sound`, `tone`, `particle`, `honorifics`, `grammar_tense`...), có vòng đời `open` → `resolved`. |
| **Spaced Mistake Injection** | Kỹ thuật tự động nhúng tối đa 2 lỗi đang `open` từ `Mistake Bank` vào `systemInstruction` buổi học tiếp theo để AI dẫn dắt tình huống giúp người học tự sửa. |
| **Bilingual Scaffolding** | Cơ chế nâng đỡ người mới bắt đầu (A0): hiển thị hướng dẫn và khung câu tiếng Việt trên UI theo cấp độ giảm dần. |
| **Accent Bleed** | Hiện tượng 1 giọng Native Audio bị lơ lớ khi bị ép đọc trộn tiếng Việt và ngôn ngữ đích trong cùng một lượt. LingoLive cấm trộn ngôn ngữ trên luồng audio (đẩy tiếng Việt sang UI Text). |
| **TPM Guard** | Bộ đếm ước lượng token theo thời gian thực (`~25 tokens/giây audio` + ước lượng text) cảnh báo trước khi phiên Live chạm trần `65K TPM` (hoặc `20K TPM` cho Translate). |
| **Proactive Audio** | Tính năng mặc định trên `gemini-3.8-live` cho phép model chủ động im lặng nếu nhận định tín hiệu thu được không phải lời gọi trả lời; LingoLive xử lý bằng nút nhắc sau `4.5s`. |
| **Session Resumption** | Cơ chế lưu `handle` từ `sessionResumptionUpdate` để nối lại phiên WebSocket khi nhận `goAway` (~10 phút) hoặc đứt mạng tạm thời mà không mất mạch hội thoại. |
| **Ephemeral Token** | Token ngắn hạn cấp bởi backend (dành cho kịch bản mở rộng SaaS sau này qua Cloudflare Worker), giúp không lộ API key chính trên trình duyệt công cộng. |
| **ITP Eviction** | Chính sách của Apple WebKit/Safari xóa dữ liệu `IndexedDB` của trang web nếu người dùng không mở lại trong 7 ngày liên tiếp (khắc phục bằng PWA Home Screen, Export JSON, hoặc Capacitor app). |

### 4.1. UI Glossary — thuật ngữ hiển thị cho người học (`UX-XC-21`)

Chuỗi giao diện và thông điệp lỗi (`src/locales/vi/err.json`) chỉ dùng các từ dưới đây; thuật ngữ kỹ thuật ở cột phải **không** xuất hiện trong copy chính (có thể có trong tooltip "Chi tiết kỹ thuật" hoặc tài liệu).

| Thuật ngữ hiển thị | Thay cho (không dùng ở copy chính) |
| :--- | :--- |
| **Sao lưu** / **Khôi phục** | `Export`/`Import JSON`, `Backup payload` |
| **Sổ lỗi** | `Mistake Bank` |
| **Sổ cụm từ** | `Phrasebook` |
| **Tổng kết** | `Debrief` |
| **Tải lại** / **Tải lại ứng dụng** | `Reload PWA`, `skipWaiting` |
| **Micro**, **Rảnh tay** | `Mic`, `Hands-Free`/`VAD` |
| **Máy chủ chấm điểm đang bận**, **chấm theo lời thoại** | `HTTP 503`, `text_fallback`, `Evaluator` |
| **Hạn mức** / **giới hạn lượt gọi** | `TPM`, `429`, `RESOURCE_EXHAUSTED` |
| **Dữ liệu trên máy** | `IndexedDB`, `SQLite` |
| **Bản ghi âm** | `WAV`, `Turn WAV` |
| **Mất kết nối với AI** | `WebSocket`, `1006` |
| **Đồng bộ** | `D1`, `LWW`, `SYNC_TOKEN` |
| **Xóa dữ liệu trên máy này** | `Wipe`, `eraseAllData`, `Reset DB` |
| **Ngưỡng im lặng** (*Nhanh* / *Thong thả*) | `VAD`, `silenceDurationMs`, `vadSilenceMs` |
| **Chạm một lần để bật/tắt mic** | `Tap-to-Toggle PTT` |
| **Nhấn giữ** / **Chạm bật-tắt** | `Push-to-Talk`, `PTT` |
| **Lượt của bạn** / **Đến lượt AI** | `Listening`/`AiSpeaking`, `turnOwner` |
| **Cách tính** | `trustLevel`, `scoring formula` |
| **Lời thoại** | `Transcript`, `TranscriptPane` |
| **Nói ngay** · **Đổi bài** · **Tùy chỉnh buổi nói** | `Start`/`Bắt đầu ngay`, `Catalog`/`QuickSetupBar`, `Setup sheet` |
| **Bài hôm nay** · **Ôn nhanh** · **Gợi ý khác** | `plan.primary`, `Quick review`, `More suggestions` |
| **Khám phá** · **Ôn tập** | `Catalog`/`Explore`, `Library`/`Review` (tên tab; mã nội bộ `explore`, `review`, `library → review`) |
| **Thiết lập nhanh** · **Nói thử** | `FirstRunWizard`, `Trial`/`TryWithoutKey` (nói thử không cần key) |
| **phút nói** | `token`, `TPM` (ước lượng *"≈ X phút nói"*) |
| **Nộp bài** · **Thi nghiêm ngặt** / **Luyện tập** · **Chế độ luyện** | `Submit early`/`Nộp sớm`, `examStrictness = strict / practice` |
| **Bắt đầu nói** · **Ôn ngay** | pha `ready` của Nhật ký/4-3-2 (`startDrillSpeaking`), `plan-drill-mistakes` |
| **Không phải lỗi** · **Đã báo sai** | `dismissedAt` |
| **Mới / Đang luyện / Dùng được** | `PhrasebookEntry.mastery = new / practicing / usable` |
| **Mục tiêu tuần** | `weeklyGoalMinutes`, `computeWeeklySpeakingGoal` |
| **Chấm tạm thời** (điểm ước lượng) · **Ước lượng từ chữ** | `isLocalPlaceholder`, `trustLevel = placeholder / estimated` |
| **XP** (điểm công sức nói) | `xpAwarded`, `SessionXpAward`, `rulesVersion` |
| **Chặng** (Khởi động · Làm quen · Bắt nhịp · Tự tin · Trôi chảy · Linh hoạt · Về đích = A0…C2) | `stageIndex`, `JOURNEY_STAGES`, "level" |
| **Bước** (mỗi `100 XP` trong chặng, chip "Bước n/N") | `STEP_XP`, `stepIndex`, `stepsTotal` |
| **Checkpoint** (bài thi lên chặng, chấm bằng giọng nói) | `checkpointUnlocked`, `JOURNEY_CHECKPOINT_ENABLED` |
| **Mốc hành trình** / **chưa xác minh** | `JourneyAnchor`, `speakingJourneyByLanguage`, `source: 'self'` |
| **Bóng** (linh vật bong bóng thoại; chỉ trang trí) | `BongWave`/`BongSleep`…, `ll-mascot` |
| **Mục tiêu** (band người học nhắm tới, khác Chặng) | `preferredBand`, `targetBand` |

*(Bản dịch tiếng Anh `src/locales/en/*.json` (`WP-3.9`) dùng cặp thuật ngữ tương ứng, ví dụ Sổ lỗi → *Mistake log*, Sổ cụm từ → *Phrasebook*, Tổng kết → *Summary*, Cách tính → *How it's scored*; xem `SPEC-UX-01` §5.)*

*(Từ điển còn được mở rộng ở các đợt UX-2/UX-3; nguồn chân lý là `src/locales/vi/*.json`, được kiểm bởi `npm run check:locales`.)*

---

## 5. Ma trận Truy vết Đầu–Cuối (End-to-End Traceability Matrix)

| Yêu cầu (`FR`) | Ca sử dụng (`UC`) | Quy tắc (`BR`) | Quyết định Kiến trúc (`ADR`) | Test Cases (`TC`) | Cột mốc |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `FR-01` Key Vault & Model Discovery | `UC-01` | `BR-01`, `BR-02`, `BR-03` | `ADR-001` | `TC-01` → `TC-04` | `M1` |
| `FR-02` Session Lifecycle, TPM & PWA Safe Update | `UC-04`, `UC-05` | `BR-04`, `BR-13`, `BR-14`, `BR-24`, `BR-31` | `ADR-001`, `ADR-002` | `TC-05` → `TC-08`, `TC-36` | `M1` |
| `FR-03` Dual Mic Modes & Barge-in | `UC-04` | `BR-05`, `BR-06`, `BR-24`, `BR-33` | `ADR-002` | `TC-09` → `TC-12` | `M1` |
| `FR-04` Turn-Segmented Self-Playback | `UC-04`, `UC-06` | `BR-07`, `BR-12` | `ADR-002` | `TC-13`, `TC-14` | `M1` |
| `FR-05` Roleplay & Coach Modes | `UC-03`, `UC-04` | `BR-08`, `BR-09`, `BR-32` | `ADR-003` | `TC-15`, `TC-16`, `TC-38` | `M1` |
| `FR-06` Hybrid Multimodal Debrief | `UC-06` | `BR-15`, `BR-16`, `BR-17` | `ADR-003` | `TC-17` → `TC-20` | `M1` |
| `FR-07` Mistake Bank & Auto-Injection | `UC-07` | `BR-18`, `BR-19` | `ADR-003` | `TC-21`, `TC-22` | `M1` |
| `FR-08` Multi-Language & CJK Phonetics | `UC-04`, `UC-06` | `BR-10`, `BR-11` | `ADR-004` | `TC-23` → `TC-25` | `M1`/`M2` |
| `FR-09` Exam Sim (TOEIC 5P & IELTS) | `UC-05` | `BR-05`, `BR-20`, `BR-21` | `ADR-002`, `ADR-003` | `TC-26` → `TC-28` | `M1`/`M2` |
| `FR-10` Exam Sim (HSKK/TOPIK/BJT) | `UC-05` | `BR-05`, `BR-20` | `ADR-003`, `ADR-004` | `TC-29` | `M2` |
| `FR-11` Beginner A0→A1 Suite | `UC-02`, `UC-03`, `UC-04` | `BR-08`, `BR-09`, `BR-33` | `ADR-003`, `ADR-004` | `TC-30`, `TC-37` | `M2` |
| `FR-12` Scaffolding, Hint & Phrasebook | `UC-04`, `UC-07` | `BR-14`, `BR-26`, `BR-34` | `ADR-003` | `TC-31` | `M1` |
| `FR-13` Bring Your Own Content | `UC-03` | `BR-27` | `ADR-003` | `TC-32`, `TC-39` | `M2` |
| `FR-14` Local Storage, Rollback & Diagnostics | `UC-08` | `BR-22`, `BR-23`, `BR-25` | `ADR-001`, `ADR-002` | `TC-33`, `TC-34`, `TC-40` | `M1` |
| `FR-15` Shadowing Drill | `UC-04` | `BR-28` | `ADR-002`, `ADR-003` | `TC-35` | `M2` |
| `FR-16` Advanced Drills (Diary/4-3-2/Debate/Path) | `UC-10`, `UC-11` | `BR-29` | `ADR-001` | `TC-47`, `TC-48`, `TC-49` | `M3` |
| `FR-17` Live Interpret (`Translate`) | `UC-10` | `BR-13`, `BR-30` | `ADR-001` | `TC-48` | `M3` |
| `FR-18` Native Mobile & Desktop Apps | `UC-01`, `UC-08`, `UC-11` | `BR-07`, `BR-24`, `BR-33` | `ADR-001`, `ADR-002` | `TC-43` → `TC-46` | `M3` |
| `FR-19` Optional Cloud Sync (Cloudflare D1) | `UC-09` | `BR-35` | `ADR-005` | `TC-41`, `TC-42`, `TC-44` | `M1`/`M3` |
| `SPEC-OPS-01` PLM, CI/CD & Diagnostics | `UC-08` | `BR-31` | `ADR-001` | `TC-36`, `TC-40`, `TC-50` | `M1`–`M3` |
| `FR-20` Kho 2.900 Tình huống `A0..C2`, 14 Đề & Speaking-First Home *(Home nay là Home v2: kho ở tab Khám phá, `FR-24`)* | `UC-03` | `BR-09`, `BR-27` | `ADR-001` | `TC-51` → `TC-54` | `M4` |
| `FR-21` Chế độ Speaking Sâu (`reflex`, `pronunciation`, `retell`) & Retry Drill | `UC-04`, `UC-07` | `BR-08`, `BR-19` | `ADR-002`, `ADR-003` | `TC-55` → `TC-58` | `M4` |
| `FR-22` Design System & A11y *(UX v2 — `M5`; `UX-1.5` a1/a2/a3/b thêm lớp v3 "Sticker ấm": token v3 sáng mặc định, font Nunito, lớp sticker, guard màu, primitive v3, Bóng)* | — | `BR-07`, `BR-08`, `BR-10`, `BR-17`, `BR-31` | `ADR-001`, `ADR-002`, `ADR-004`, `ADR-006` | `TC-59` → `TC-65`, `TC-90`, `TC-91` → `TC-95` | `M5` |
| `FR-23` Stage & chế độ v2 (mic/lượt, transcript, Exam Focus, Drill, native) *(UX v2 — `M5`)* | `UC-04`, `UC-05`, `UC-10` | `BR-05`, `BR-07`, `BR-08`, `BR-19`, `BR-29`, `BR-33` | `ADR-002`, `ADR-003` | `TC-66` → `TC-70`, `TC-75` → `TC-78`, `TC-88`, `TC-89` | `M5` |
| `FR-24` IA 4 tab, Home v2, Onboarding & Cài đặt *(UX v2 — `M5`)* | `UC-03`, `UC-08`, `UC-12`, `UC-13`, `UC-14` | `BR-09`, `BR-22`, `BR-31`, `BR-35` | `ADR-002`, `ADR-005` | `TC-73`, `TC-74`, `TC-79` → `TC-84` | `M5` |
| `FR-25` Ôn tập, Debrief & tiến độ *(UX v2 — `M5`)* | `UC-06`, `UC-07` | `BR-17`, `BR-18`, `BR-19`, `BR-28` | `ADR-003` | `TC-71`, `TC-72`, `TC-85` → `TC-87` | `M5` |
| `FR-26` Hành trình nói: XP, Chặng, Checkpoint (`UX-1.5` c: engine + mốc; Checkpoint `WP-3.10`) | `UC-02` | `BR-35`, `BR-36`, `BR-37`, `BR-38` | `ADR-005` | `TC-96`, `TC-97` | `M5` |
| `SPEC-UX-V2` đợt `UX-1` Nền tảng UI/UX v2 *(nay gắn `FR-22..25`, xem `STATE-01` §4)* | — | `BR-07`, `BR-17`, `BR-31` | `ADR-001`, `ADR-002` | `TC-59` → `TC-65` | `M5` |
| `SPEC-UX-V2` đợt `UX-2` lượt A Trải nghiệm lõi (Mic/Stage, Transcript, Debrief, Cài đặt) *(nay gắn `FR-22..25`, xem `STATE-01` §4)* | `UC-04`, `UC-06`, `UC-08` | `BR-07`, `BR-08`, `BR-17`, `BR-19`, `BR-22`, `BR-31`, `BR-33`, `BR-35` | `ADR-002`, `ADR-005` | `TC-66` → `TC-74` | `M5` |
