# Phase 3 / M3 — Native Mobile Apps, Optional Desktop & Advanced Modes Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P3-M3` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-phase-2-m2-4lang-beginner-exams-design.md](2026-12-04-phase-2-m2-4lang-beginner-exams-design.md) · [06-tech-stack-and-deployment.md](../../06-tech-stack-and-deployment.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [sdlc-and-cicd-spec.md](../../specs/sdlc-and-cicd-spec.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

Đưa ứng dụng web đã ổn định ở `M1–M2` lên **Mobile App gốc (Android & iOS qua Capacitor)** giải quyết triệt để Bluetooth HFP, Hardware AEC và lưu trữ bền vững, kết hợp các chế độ luyện Speaking nâng cao và pipeline phát hành tự động hoàn chỉnh.

### In-Scope
1. **Capacitor Mobile Apps — Android & iOS (`FR-18`)**:
   - Build cờ `VITE_TARGET=capacitor`: **tắt hoàn toàn Service Worker PWA** và loại bỏ `sw.js`/`_headers` khỏi `cap sync`.
   - Triển khai `LingoAudioPlugin` (Swift `AVAudioSession.voiceChat` + Kotlin `AudioRecord`/`AcousticEchoCanceler`/`AudioTrack`) cùng wrapper `NativeCapacitorAudioEngine` thực thi chuẩn `AudioEngineAdapter` (`onPcmChunk`, `onPlaybackStateChanged`, `onAudioRouteChanged`, `onAudioInterruption`, `onAudioError`).
   - Triển khai `SecureKeyStorageAdapter` dùng **iOS Keychain / Android Keystore** (cấm lưu `apiKey` vào `IndexedDB`/`SQLite`) và `LocalDbAdapter` dùng **`@capacitor-community/sqlite`** (chống rủi ro iOS dọn `WKWebView` storage).
   - Đồng bộ SemVer & `versionCode` (`X*1M + Y*10K + Z*100 + RC`) qua `scripts/sync-version.mjs`; kích hoạt `release-mobile.yml` xuất `.apk` sideload + `.aab` + `SHA256SUMS.txt` và TestFlight/Simulator `.app`.
   - Đáp ứng Store Compliance: Apple `PrivacyInfo.xcprivacy`, Play Data Safety, Android `R8/ProGuard` keep rules cho `@CapacitorPlugin`, kích thước APK **`< 12MB`**.
2. **Desktop App (Tùy chọn — `Tauri v2`)**:
   - Bọc `dist/` (`~6–10MB`), bổ sung Global Shortcut Push-to-Talk và workflow `release-desktop.yml`.
3. **Các Chế độ Luyện Nâng cao (`FR-16`, `FR-17`)**:
   - **Daily Voice Diary**: Nói nhật ký 2 phút không bị ngắt → bản viết lại tự nhiên + bản nâng `+1` band.
   - **4-3-2 Fluency Drill (`BR-29`)**: 3 vòng rút ngắn `180s → 120s → 90s` cùng 1 chủ đề, tối đa 2 điểm sửa giữa các vòng.
   - **Debate Mode**: AI đứng phe đối lập hỏi vặn liên tục cho band cao (`7.0+`).
   - **Live Interpret (`BR-30`)**: Dùng `translateModelId` với `setup.generationConfig.translationConfig` (cấm `sendClientContent`) và theo dõi riêng ngưỡng cảnh báo **`15K / 20K TPM`**.
   - **Study Path (15–30 bài), Weakness Radar & Anki CSV Export** (`UC-08`).
4. **Canary Ops (`maintenance.yml`)**: Quét dependency CVE + canary `GET /v1beta/models` hàng tuần mở tối đa 1 Issue cảnh báo nếu model Live thay đổi (`R-01`).

---

## 2. Ranh giới Kỹ thuật Chống phá vỡ Code Lõi
- Không sửa logic State Machine hay `TurnWavRecorder` khi đóng gói Mobile — chỉ hoán đổi 3 Adapter (`AudioEngineAdapter`, `SecureKeyStorageAdapter`, `LocalDbAdapter`) tại điểm khởi tạo ứng dụng (`src/adapters/capacitor/`).

---

## 3. Tiêu chí Nghiệm thu (`Gate M3` Exit Criteria)

- [ ] Build Android `.apk` ký số dung lượng **`< 12MB`**; cài và chạy pass kiểm thử trên thiết bị Android & iOS thật với **tai nghe Bluetooth HFP** và **gián đoạn cuộc gọi đến (`onAudioInterruption`)**.
- [ ] Xác nhận API key nằm trong Keychain/Keystore và dữ liệu lưu bền trong SQLite khi tắt/mở máy.
- [ ] Pass Store Compliance checklist + kiểm thử toàn bộ `FR-16`, `FR-17`, `FR-18`.
- [ ] Cập nhật `docs/PROJECT_STATE.md` (`M3 = COMPLETED`, `FR-16..18 = DONE`) và `CHANGELOG.md` tag `v1.0.0`.
