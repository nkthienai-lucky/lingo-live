# ADR-001: Lựa chọn Stack Đa nền tảng (Vite + React + TS + Capacitor + Cloudflare Pages)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-001` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [06-tech-stack-and-deployment.md](../06-tech-stack-and-deployment.md) · [04-architecture-and-audio-engine.md](../04-architecture-and-audio-engine.md) |

---

## 1. Bối cảnh (Context)
LingoLive cần chạy **nhẹ, nhanh, chính xác** trên cả **Web/PWA (Desktop & Mobile browser)** lẫn **App Mobile cài đặt (Android/iOS)**, với chi phí vận hành hạ tầng bằng 0 (BYOK local-first) và không phải viết lại logic khi mở rộng nền tảng.

## 2. Các Tiêu chí Quyết định (Decision Drivers)
1. **First-load Web cực nhẹ**: JS khởi đầu `< 180KB gzipped`.
2. **File cài Mobile gọn nhẹ**: APK `< 12MB`.
3. **1 Codebase duy nhất** cho logic Gemini Live WebSocket, State Machine, Scoring, Storage và UI.
4. **Chuẩn Web Audio & CJK DOM**: Hỗ trợ mượt `AudioWorklet` 16k/24k, render `<ruby>` Furigana và chọn/chạm từ trên transcript.

## 3. Các Phương án đã Cân nhắc (Considered Options)
1. **Vite 6 + React 19 + TypeScript + Tailwind v4 + Zustand + Thin Raw WS/fetch + Capacitor (+ Tauri v2 tùy chọn)** trên **Cloudflare Pages**.
2. **Flutter (Web WASM + Mobile)**: Mạnh trên mobile nhưng Web tải ~2–4MB WASM, text selection & HTML `<ruby>` trên Canvas kém tự nhiên.
3. **Expo / React Native + RN Web**: APK nặng ~30–50MB, vẫn phải viết Native Audio Module cho PCM 16k/24k.
4. **Svelte 5 + Capacitor**: Nhẹ tương đương nhưng hệ sinh thái testing và Capacitor plugin ít chuẩn mẫu hơn React.

## 4. Quyết định (Decision Outcome)
**Chọn Phương án 1** với **Thin Raw `WebSocket` + `fetch` client (~4KB)** thay cho SDK nặng trên frontend để kiểm soát trực tiếp giao thức `BidiGenerateContent` và giữ bundle ban đầu ở mức `~85–110KB gzipped`.

### Hệ quả (Consequences)
- **Tích cực**: Deploy Web tức thì miễn phí trên Cloudflare Pages (có sẵn HTTPS cho `getUserMedia`); tái sử dụng 100% UI/Core khi đóng gói Capacitor Android/iOS ở cột mốc `M3`; dễ dàng gắn thêm 1 Cloudflare Worker cấp Ephemeral Token nếu mở rộng thành SaaS sau này.
- **Đánh đổi cần kiểm soát**: Cần triển khai plugin `LingoAudioPlugin` mỏng bằng Swift/Kotlin ở `M3` (tuân thủ `AudioEngineAdapter`) để tận dụng hardware AEC và Bluetooth HFP mượt trên điện thoại.
