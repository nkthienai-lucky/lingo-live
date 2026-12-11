# 05 — Mô hình Dữ liệu, IndexedDB Schemas & Prompt Engineering

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-05` |
| **Phiên bản** | `v1.6` *(UX-1.5: hai trường **tùy chọn** mới — `AppSettings.speakingJourneyByLanguage` (`JourneyAnchor` theo ngôn ngữ) và `SessionRecord.xpAwarded` (`SessionXpAward`); ghi `AppSettings.theme` mặc định `'light'`; **không migration**, không đổi `DB_VERSION`/`schemaVersion`; trước đó `v1.5` — UX-2 lượt B + UX-3: thêm trường **tùy chọn** `SessionRecord.reconnectPausedSec`, `ExamQuestionItem.imageAltVi`, `MistakeEntry.dismissedAt`, `PhrasebookEntry.mastery`, `turnIndex` của `upgradeLadder[]`/`extractedMistakes[]`; prompt Pronunciation A0 + `[Correction Policy]` + *Turn Index Rule*; khóa `localStorage` mới; người đọc mới của `hapticsEnabled`/`motionPreference`/`drillTimeExtension`; không đổi `DB_VERSION`/`schemaVersion`; trước đó `v1.4` — UX-2 lượt A: **không đổi schema lưu bền** — chỉ ghi chú trạng thái runtime và khóa `localStorage` mới, và các trường `AppSettings` đã có nay được Cài đặt/Stage đọc; trước đó `v1.3` UX-1: 12 trường `AppSettings` tùy chọn của UX v2, `EvaluationResult.isLocalPlaceholder`, `examStrictness` runtime; trước đó `v1.2`: Store #8 `vaultMeta`, `updatedAt`/`deletedAt`, D1 chống clock-skew & `PBKDF2 600_000`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) · [scoring-and-rubric-spec.md](specs/scoring-and-rubric-spec.md) · [sdlc-and-cicd-spec.md](specs/sdlc-and-cicd-spec.md) |

Tài liệu này định nghĩa chính xác các cấu trúc dữ liệu TypeScript, schema & index lưu trữ cục bộ `IndexedDB`, định dạng JSON cho `ScenarioPack` / `ExamPack` và bộ khuôn Prompt (`systemInstruction` + Structured Output JSON Schema).

---

## 1. Cấu trúc Dữ liệu Lõi (TypeScript Interfaces & IndexedDB Stores)

Sử dụng `IndexedDB` (qua `idb`) với `navigator.storage.persist()` khi khởi tạo. Bảng tóm tắt `keyPath` & `indexes` cho **8 Object Stores**:

| Store | `keyPath` | Indexes bắt buộc | Ghi chú vận hành |
| :--- | :--- | :--- | :--- |
| `apiKeys` | `id` | `isActive`, `updatedAt` | Trên Web lưu envelope WebCrypto `{ v: 1, alg: 'AES-GCM', ivBase64, ctBase64 }`; trên Native Mobile `M3` chỉ lưu metadata (key nằm ở Keychain/Keystore). |
| `settings` | `id` | — | Singleton `id: 'default'`. Không bao giờ chứa `SYNC_TOKEN` hay `Sync Passphrase`. |
| `sessions` | `id` | `createdAt`, `[language+createdAt]`, `updatedAt` | Lưu vĩnh viễn ngay cả khi blob audio cũ bị dọn FIFO (lọc `deletedAt == null` trên UI). |
| `audioBlobs` | `id` | `sessionId`, `createdAt` | Query theo `createdAt` để xóa FIFO `> 50MB / 15 phiên` trong 1 transaction. Không sync lên D1. |
| `mistakes` | `id` | `[language+status]`, `lastSeenAt`, `updatedAt` | Lấy nhanh top-2 lỗi `open` cho ngôn ngữ đang luyện (`deletedAt == null`). |
| `phrasebook` | `id` | `language`, `createdAt`, `updatedAt` | Sổ tay cụm câu hay đã ghim (`deletedAt == null`). |
| `customScenarios` | `id` | `createdAt`, `updatedAt` | Kịch bản BYO / 1 dòng tự tạo (`deletedAt == null`). |
| `vaultMeta` | `id` | — | **Store #8 cục bộ tuyệt đối**: lưu `wrappingKey` (WebCrypto non-extractable `CryptoKey`) và `syncToken` (đã bọc WebCrypto). **Cấm đưa vào Backup JSON hay Cloud Sync.** |

```typescript
export type LanguageCode = 'en' | 'zh' | 'ja' | 'ko' | string;
export type TrackId = 'beginner' | 'everyday' | 'workplace' | 'exam' | 'byo';
export type TrainingMode =
  | 'roleplay'
  | 'coach'
  | 'exam_sim'
  | 'shadowing'
  | 'placement'
  | 'diary'       // M3
  | 'drill_432'   // M3
  | 'debate'      // M3
  | 'interpret';  // M3

export type MistakeCategory =
  | 'ending_sound'
  | 'tone'
  | 'pitch_mora'
  | 'particle'
  | 'honorifics'
  | 'grammar_tense'
  | 'word_choice'
  | 'fluency_filler';

// Store 1: `apiKeys` (Web lưu bản đã bọc WebCrypto AES-GCM)
export interface ApiKeyProfile {
  id: string;
  label: string;                // vd: "AI Studio Cá nhân 1"
  apiKey: string;               // Trên Web: cipher/envelope WebCrypto; trên Native: chỉ lưu metadata, key ở Keychain/Keystore
  isActive: boolean;
  discoveredLiveModels: string[];
  discoveredEvalModels: string[];
  lastError?: string;
  updatedAt: number;
}

// Store 2: `settings`
export interface AppSettings {
  id: 'default';
  liveModelId: string;          // vd: "gemini-3.8-live" hoặc "gemini-4-live"
  evaluatorModelId: string;     // vd: "gemini-3.8-flash"
  translateModelId: string;     // M3: "gemini-3.5-live-translate-preview" / "gemini-4-live-translate"
  preferredLanguage: LanguageCode;
  preferredTrack: TrackId;
  preferredBand: string;        // vd: "IELTS 6.5", "HSK 4", "N3", "A0"
  micMode: 'hands_free' | 'push_to_talk'; // mặc định 'push_to_talk' (Nhấn và giữ); 'hands_free' là tùy chọn
  a11yTapToTogglePtt: boolean;  // Bật chế độ chạm-để-bật/tắt PTT cho A11y
  vadSilenceMs: 800 | 1200 | 2500;
  slowModeRate: 0.85 | 1.0;
  transcriptLevel: 0 | 1 | 2 | 3; // 0: Ẩn, 1: Gốc, 2: Phiên âm, 3: Chi tiết + Tra từ
  voiceByLanguage: Record<LanguageCode, string>;
  audioQuotaMb: number;         // Mặc định 50MB
  maxAudioSessions: number;     // Mặc định 15 phiên
  syncEnabled: boolean;         // FR-19: Bật/tắt Cloud Sync (tuyệt đối không lưu SYNC_TOKEN/Passphrase ở đây)
  syncIncludeApiKeys: boolean;  // Chỉ upload encryptedKeyVault khi user chủ động nhập Passphrase
  syncEndpointUrl?: string;     // M3 Capacitor/Tauri trỏ về https://<app>.pages.dev/api/sync
  syncCursor?: string | null;   // Composite cursor đồng bộ delta gần nhất
  lastSyncedAt?: number | null;
  studyPathProgress?: Record<string, { completedLessonIds: string[]; updatedAt: number }>; // M3
  // --- UX v2 (UX-1 / WP-1.0): tất cả TÙY CHỌN; bản ghi cũ không có trường => đọc qua resolveUxSettings() ---
  singleKeyShortcuts?: boolean;             // Mặc định true: bật phím tắt đơn (Space/H/R/T)
  transcriptFontScale?: 'sm' | 'md' | 'lg'; // Mặc định 'md'
  hapticsEnabled?: boolean;                 // Mặc định true
  motionPreference?: 'system' | 'reduce';   // Mặc định 'system'
  drillTimeExtension?: 1 | 1.5 | 2;         // Mặc định 1: hệ số kéo dài thời gian drill (a11y)
  srAnnouncements?: 'off' | 'short' | 'full'; // Mặc định 'short': độ chi tiết thông báo cho trình đọc màn hình
  confirmEndSession?: boolean;              // Mặc định true: hỏi xác nhận trước khi kết thúc phiên
  examStrictnessDefault?: 'strict' | 'practice'; // Mặc định 'practice'
  correctionLevel?: 'none' | 'light' | 'thorough'; // Mặc định 'light'
  celebrationsEnabled?: boolean;            // Mặc định true
  weeklyGoalMinutes?: number;               // Không có mặc định; số nguyên 1..10080 (kiểu do triển khai chọn, kế hoạch không nêu)
  onboarding?: { completedAt?: number; skippedAt?: number; trialDoneAt?: number }; // epoch ms
  theme?: 'system' | 'dark' | 'light';      // UX-1.5: mặc định 'light' (trước là 'system'); migrate một lần 'system' → 'light' (SPEC-UX-01 §5.8)
  // --- UX-1.5 (WP-1.5c): TÙY CHỌN, không migration ---
  speakingJourneyByLanguage?: Partial<Record<LanguageCode, JourneyAnchor>>; // Mốc hành trình theo ngôn ngữ (BR-38)
  updatedAt: number;
}

// UX-1.5 — Mốc hành trình (chặng hiện tại của từng ngôn ngữ, SPEC-SCORE-01 §2.9)
export type JourneySource = 'placement' | 'checkpoint' | 'self';
export interface JourneyAnchor {
  cefr: CefrLevel;        // Chặng = CEFR này (A0..C2)
  anchoredAt: number;     // epoch ms; XP trong chặng = XP các phiên có createdAt >= anchoredAt
  source: JourneySource;  // 'placement'/'checkpoint' = đã xác minh (chấm audio); 'self' = suy từ band, chưa xác minh
}
// Ghi: 'placement' sau Quick Placement hợp lệ (cùng saveSettings với trục cài đặt); 'self' một lần sau phiên đầu
// (mapBandToCefrFloor, src/core/languages/bandCefrFloor.ts) và chỉ đi theo band khi người dùng chọn thẳng
// (SetupAxisPatch.bandEditedByUser); 'checkpoint' thuộc WP-3.10. Không bao giờ hạ cấp tự động.
// Gộp sync/restore: mergeJourneyAnchors() trong settingsSync.ts (SPEC-API-01 §2.3); thiếu trường → không xóa mốc cục bộ.
// Mặc định nằm ở src/core/storage/uxSettingsDefaults.ts (UX_V2_SETTINGS_DEFAULTS, không phụ thuộc zod để appStore
// không kéo schema vào entry). Các trường trên có trong zod, đi qua BackupCrypto.sanitizeSettingsForBackup và Cloud
// Sync (null từ D1 => undefined). Không đổi DB_VERSION IndexedDB và không đổi BackupExportPayload.schemaVersion (=1);
// bản app cũ bỏ qua trường lạ khi parse.
// Runtime (không lưu IndexedDB): StartSessionParams.examStrictness?: 'strict' | 'practice' và state `examStrictness`
// (mặc định `params ?? settings.examStrictnessDefault ?? 'practice'`); UX-2 lượt B: có hành vi (`strict` ẩn Hint/Transcript/đồng hồ nói; track `beginner` luôn `practice`), chọn ở SetupSheet.
//
// UX-2 lượt A (WP-2.1..2.4) — KHÔNG thêm trường lưu bền, không đổi schemaVersion/DB_VERSION:
// - Cài đặt nay có UI ghi: `a11yTapToTogglePtt`, `vadSilenceMs` (UI chỉ đưa 1200/2500), `singleKeyShortcuts`,
//   `hapticsEnabled`, `confirmEndSession`, `motionPreference`, `transcriptFontScale`, `srAnnouncements`, `drillTimeExtension`.
//   Đã có người đọc: `singleKeyShortcuts`, `confirmEndSession`, `srAnnouncements`, `transcriptFontScale`, `a11yTapToTogglePtt`;
//   (Cập nhật UX-2 lượt B/UX-3: `hapticsEnabled` nay được đọc bởi `lightImpact`/`useHoldPttPointer`/`vibrateShort`; `motionPreference` đặt `data-motion="reduce"` trên `<html>` (`tokens.css` phản chiếu `prefers-reduced-motion`); `drillTimeExtension` nhân đồng hồ Nhật ký (120s) và 4-3-2 (180/120/90s) qua `src/state/drillTime.ts` + ngưỡng Retell 60/90s, KHÔNG áp Exam (BR-05).
//    Còn CHƯA có người đọc/điều khiển: `weeklyGoalMinutes` (mục tiêu tuần luôn = mục tiêu ngày × 5), `onboarding` (chỉ đi qua Backup; trạng thái onboarding thật nằm ở localStorage), và không có điều khiển UI cho `correctionLevel`/`celebrationsEnabled`.)
// - Runtime-only (store, không lưu): sessionStore `aiFinishing: boolean`, `reconnectAttempt: 1..3`,
//   `reconnectReason: 'network'|'mic_mode_switch'|'direction_swap'|'tpm_rollover'` (chỉ hiển thị, không vào `shouldMicGateBeOpen`);
//   `evaluationProgressStore` (pha chấm: chuẩn bị/gửi/chấm/lưu, số đoạn + dung lượng); appStore `keySyncUnlocked: boolean`
//   (true khi Sync Passphrase đang nằm trong RAM; cùng `settings.syncIncludeApiKeys` quyết định copy `KeySyncNotice`).
// - `localStorage` mới: `lingo_live_last_backup_at` (dấu "Sao lưu lần cuối"); được xóa bởi "Xóa toàn bộ dữ liệu trên máy này"
//   cùng `lingo_live_catalog_warmup_v1` và `lingo.wordLookupCache.v1`.
// - `EvaluationResult`/`SessionRecord` không đổi ở UX-2 lượt A: Next Best Action (`SPEC-SCORE-01` §2.5) đọc dữ liệu hiện có.
//
// UX-2 lượt B & UX-3 (WP-2.5..3.4) — chỉ thêm trường TÙY CHỌN (bản ghi cũ hợp lệ; Zod phải khai báo vì lược bỏ khóa lạ):
// - `SessionRecord.reconnectPausedSec?: number` (int >= 0): tổng giây đồng hồ Exam bị dừng vì `Reconnecting`
//   (`getExamReconnectPausedSec()`); schema có, NHƯNG `sessionStore` CHƯA gán khi dựng bản ghi exam => hiện chưa được lưu.
// - `ExamQuestionItem.imageAltVi?: string` (1–240 ký tự): `alt` tiếng Việt cho ảnh đề; chưa pack nào có.
// - `MistakeEntry.dismissedAt?: number | null`: người dùng báo "Không phải lỗi" (ẩn, không chèn BR-18, không mở lại khi merge; không xóa vật lý).
// - `PhrasebookEntry.mastery?: 'new' | 'practicing' | 'usable'`: nhãn mặc định suy từ `practiceCount`; CHỈ đổi khi người dùng chạm.
// - `EvaluationResult.upgradeLadder[].turnIndex?` / `extractedMistakes[].turnIndex?`: số nguyên >= 1, chỉ số 1-based `[n]` của dòng USER
//   trong transcript gửi Evaluator (xem 3.2); Zod `.nullish().catch(undefined)`; không thuộc `required`.
// - Runtime-only (không lưu): `uiEphemeralStore` (bộ lọc/trang Kho, `exploreTab`, `scrollY`), `onboardingStore` (`pendingIntent`,
//   `levelConfirmed`), `toastStore`, `evaluationProgressStore`, `examState.phase = 'ready'` cho Diary/4-3-2 (`diaryState.phase`/`drill432State.phase`),
//   `retellState.elapsedSec`, `rt.retellStoryTurnOpen`.
// - `localStorage` mới (không đồng bộ, KHÔNG nằm trong Backup): `lingo.theme.v1` (UX-1, giữ khi xóa dữ liệu), `lingo.pwaUpdatePostponed.v1`
//   (sessionStorage), `lingo_live_onboarding_dismissed_v1`, `lingo_live_onboarding_level_v1`, `lingo.completedSessions.v1`,
//   `lingo.installPrompt.snoozedAt.v1`. Xóa toàn bộ dữ liệu cục bộ còn xóa `lingo_live_last_pushed_at` (watermark + `pendingVaultEnvelope`).
// - Tài nguyên tĩnh: `public/audio/exam-beep.wav` (880 Hz, 150 ms, 4,8 KB; chưa precache), `public/theme-boot.js`.
//
// UX-1.5 — `localStorage` mới: `lingo.themeDefaultLight.v1` (cờ đã migrate theme 'system' → 'light' một lần;
//   "Xóa toàn bộ dữ liệu" giữ cờ này như `lingo.theme.v1`). Hai trường mới ở trên có trong zod
//   (`safeRecord(JourneyAnchorSchema).nullish()`, `SessionXpAwardSchema.nullish()`), đi qua Backup/Import và Sync.

// Store 3: `sessions`
export interface SessionRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;    // Soft-delete tombstone cho D1 Sync
  endedAt?: number;
  language: LanguageCode;
  track: TrackId;
  mode: TrainingMode;
  targetBand: string;
  modelUsed: string;
  scenarioId: string;
  topicTitle: string;
  examType?: ExamPack['examType'];
  examPartFilter?: string;
  maxRawScore?: number;
  activeSpeakingSec: number;    // Chỉ tính thời gian user thực sự nói
  totalWordCount: number;
  speedMetric: number | null;   // null nếu activeSpeakingSec < 6s
  speedUnit: 'wpm' | 'spm' | 'cpm'; // EN: wpm, ZH/KO: spm, JA: cpm
  fillerCount: number;
  injectedMistakeIds: string[]; // Tối đa 2 ID lỗi đã gài vào prompt buổi này
  turns: TurnRecord[];
  evaluation?: EvaluationResult;
  evaluationMode?: 'multimodal_audio' | 'text_fallback';
  xpAwarded?: SessionXpAward;   // UX-1.5: XP đã trao, ghi ở lần lưu đầu sau chấm; không tính lại (BR-36)
}

// UX-1.5 — XP đã trao của một phiên (SPEC-SCORE-01 §2.9). Thiếu trường (phiên cũ hoặc phép tính lỗi) → engine
// dựng lại tại chỗ theo rulesVersion hiện tại (resolveSessionXp). Đổi hằng số ở bản sau không đụng giá trị đã ghi.
export interface SessionXpAward {
  speaking: number;      // >= 0
  completion: number;    // >= 0
  mistakes: number;      // >= 0 (bội số của 25)
  rulesVersion: number;  // số nguyên >= 0; hiện XP_RULES_VERSION = 1
}

export interface TurnRecord {
  id: string;                   // Khớp turnId của TurnWavRecorder
  speaker: 'user' | 'ai';
  text: string;
  phonetics?: string;           // Pinyin / Romanization / {kanji|kana}
  reconnectPausedSec?: number;  // UX-2.B: tổng giây đồng hồ Exam dừng vì Reconnecting (int >= 0; chưa được sessionStore ghi)
  durationSec: number;
  hasAudioClip: boolean;        // Trỏ sang `audioBlobs` qua `${sessionId}_${id}`
  examQuestionNum?: number;     // TOEIC Q1–Q11, IELTS/TOPIK/HSKK question index
  targetPromptText?: string;    // Câu mẫu mục tiêu cho Shadowing (`FR-15`)
  roundIndex?: number;          // Vòng 1..3 cho 4-3-2 Fluency Drill (`M3`)
  timestampMs: number;
}

export interface EvaluationDimensionScore {
  key: string;                  // vd: "fluency", "toeic_q1_2", "register_keigo"
  labelVi: string;
  score: number;
  maxScore: number;             // vd: 9 (IELTS), 3 hoặc 5 (TOEIC task), 100 (HSKK)
}

export interface EvaluationResult {
  overallBand: string;
  cefrEquivalent: string;
  scaledNumericScore?: number;  // vd: TOEIC 0–200, HSKK 0–100
  dimensions: EvaluationDimensionScore[];
  audioPronunciationNotesVi: string;
  contextualFillerCount?: number; // Đếm bởi Evaluator theo ngữ cảnh (`SPEC-SCORE-01` §2.3)
  upgradeLadder: Array<{
    userSaid: string;
    naturalTargetBand: string;
    plusOneBand: string;
    whyBetterVi: string;
    turnIndex?: number;         // UX-3: 1-based `[n]` của dòng USER chứa `userSaid`; thiếu/không khớp => Debrief ẩn A/B
  }>;
  extractedMistakes: Array<{
    category: MistakeCategory;
    patternSummary: string;
    userUtterance: string;
    correctedUtterance: string;
    explanationVi: string;
    turnIndex?: number;         // UX-3: như trên, theo `userUtterance`
  }>;
  resolvedMistakeIds: string[];
  /** Cờ lưu bền, TÙY CHỌN: chỉ buildTextFallbackEvaluation (chấm dự phòng cục bộ) đặt `true`; overallBand lúc này chỉ là
   *  band mục tiêu, KHÔNG phải điểm thật. getEvaluationTrustLevel() coi là `placeholder` khi có cờ (hoặc chuỗi ghi chú cũ
   *  của bản ghi trước UX-1) và không có `decisionCalibration`. Bản ghi cũ vẫn hợp lệ. */
  isLocalPlaceholder?: true;
}

// Store 4: `audioBlobs`
export interface TurnAudioBlob {
  id: string;                   // `${sessionId}_${turnId}`
  sessionId: string;
  turnId: string;
  mimeType: 'audio/wav';
  sampleRate: 16000;
  sizeBytes: number;
  durationSec: number;
  blob: Blob;
  createdAt: number;
}

// Store 5: `mistakes`
export interface MistakeEntry {
  id: string;
  language: LanguageCode;
  category: MistakeCategory;
  patternSummary: string;
  userUtterance: string;
  correctedUtterance: string;
  explanationVi: string;
  occurrences: number;
  resolvedCount: number;        // Đạt 3 -> status = 'resolved'
  status: 'open' | 'resolved';
  lastSeenAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  dismissedAt?: number | null;  // UX-3: "Không phải lỗi (báo sai)"; ẩn + không chèn BR-18 + không mở lại; bump updatedAt để Sync nhận
}

// Store 6: `phrasebook`
export interface PhrasebookEntry {
  id: string;
  language: LanguageCode;
  phrase: string;
  phonetics?: string;
  meaningVi: string;
  targetBand: string;
  contextNote?: string;
  mastery?: 'new' | 'practicing' | 'usable'; // UX-3: người dùng chạm mới đổi; mặc định suy từ practiceCount
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
}

// Store 7: `customScenarios`
export interface CustomScenarioRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  pack: ScenarioPack;
}

// Store 8: `vaultMeta` (Cục bộ tuyệt đối — không xuất Backup / Sync)
export type VaultMetaRecord =
  | { id: 'wrappingKey'; key: CryptoKey; updatedAt: number }
  | { id: 'syncToken'; envelopeJson: string; updatedAt: number };
```

### Chính sách Sao lưu & E2EE (`BackupExportPayload` / `EncryptedVaultEnvelope`)
```typescript
export interface EncryptedVaultEnvelope {
  version: 1;
  algorithm: 'PBKDF2-AES-GCM';
  kdf: 'SHA-256';
  iterations: 600000;
  saltBase64: string;           // 16 bytes CSPRNG random mỗi lần ghi
  ivBase64: string;             // 12 bytes CSPRNG random mỗi lần ghi
  ciphertextBase64: string;     // AES-256-GCM ciphertext của ApiKeyProfile[] raw
}

export interface BackupExportPayload {
  schemaVersion: 1;             // Kiểm tra & migrate nếu import từ phiên bản khác
  exportedAt: number;
  includeApiKeys: boolean;      // Mặc định false -> BẮT BUỘC omit trường `encryptedApiKeys` (`undefined`)
  settings: AppSettings;
  sessions: SessionRecord[];    // Không kèm raw WAV blobs
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  customScenarios: CustomScenarioRecord[];
  encryptedApiKeys?: EncryptedVaultEnvelope; // Chỉ xuất nếu user tick chọn & nhập mật khẩu bảo vệ
}
```

### Schema Đồng bộ Cloud Tùy chọn (`Cloudflare D1` & Delta API — `ADR-005`)
```sql
-- Bảng duy nhất trong Cloudflare D1 SQLite (KHÔNG lưu audioBlobs WAV)
CREATE TABLE IF NOT EXISTS sync_items (
  entity_type       TEXT NOT NULL,   -- 'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios' | 'encryptedKeyVault'
  entity_id         TEXT NOT NULL,
  payload_json      TEXT NOT NULL,
  client_updated_at INTEGER NOT NULL,
  server_updated_at INTEGER NOT NULL, -- Mốc đơn điệu server dùng để phân trang cursor chống clock-skew
  deleted_at        INTEGER,          -- Soft-delete tombstone để đồng bộ xóa giữa nhiều máy
  PRIMARY KEY (entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_cursor
  ON sync_items(server_updated_at, entity_type, entity_id);
```
```typescript
export type SyncEntityType =
  | 'settings'
  | 'sessions'
  | 'mistakes'
  | 'phrasebook'
  | 'customScenarios'
  | 'encryptedKeyVault';

export interface SyncEntityEnvelope {
  entityType: SyncEntityType;
  entityId: string;
  payloadJson: string;          // EncryptedVaultEnvelope JSON nếu là 'encryptedKeyVault'
  updatedAt: number;            // Client timestamp (clamped <= serverNow + 300_000)
  serverUpdatedAt?: number;     // Server gán khi ghi D1
  deletedAt?: number | null;
}

export interface SyncDeltaRequest {
  cursor: string | null;        // Composite cursor "<serverUpdatedAt>:<entityType>:<entityId>" (null cho lần đầu)
  limit?: number;               // Mặc định & tối đa 200 bản ghi/lần pull
  upserts: SyncEntityEnvelope[]; // Tối đa 100 items/request
}

export interface SyncDeltaResponse {
  serverTime: number;
  changes: SyncEntityEnvelope[];
  conflicts: Array<{ entityType: SyncEntityType; entityId: string; serverRecord: SyncEntityEnvelope }>;
  appliedCount: number;
  nextCursor: string | null;
  hasMore: boolean;
}
```

---

## 2. Schema Ngôn ngữ, Gói Kịch bản & Đề thi (`LanguageProfile`, `ScenarioPack` & `ExamPack`)

Dữ liệu đóng gói dạng JSON tĩnh đặt trong `public/packs/` (tải theo nhu cầu qua `fetch()` để không làm phình initial JS bundle):

```typescript
export interface LanguageProfile {
  code: LanguageCode;           // 'en' | 'zh' | 'ja' | 'ko' | custom
  nameVi: string;
  bcp47: string;                // vd: 'en-US', 'cmn-CN', 'ja-JP', 'ko-KR'
  speedUnit: 'wpm' | 'spm' | 'cpm';
  phoneticsMode: 'none' | 'pinyin_lazy' | 'ruby_ast' | 'hangul_rr';
  defaultVoiceName: string;
  bandOptions: string[];
  availableTracks: TrackId[];
}

export interface WarmupPhrase {
  phrase: string;
  phonetics?: string;           // Pinyin / {kanji|kana} / Romanization / IPA
  meaningVi: string;
  example: string;
}

export interface GuidedTemplate {
  pattern: string;
  phonetics?: string;
  hintVi: string;
}

export interface ScenarioPack {
  id: string;
  language: LanguageCode;
  track: TrackId;
  minBand: string;
  maxBand: string;
  titleVi: string;
  aiPersona: string;
  openingPrompt: string;
  objectiveChecklist: string[]; // 2–3 mục tiêu giao tiếp để user biết khi nào hoàn thành tình huống
  warmupPhrases: WarmupPhrase[];
  templates: GuidedTemplate[];
  staticHints: string[];
}

export interface ExamQuestionItem {
  qNum: number;
  partId: string;               // vd: "read_aloud" | "picture" | "questions" | "info" | "opinion" | "ielts_p2"
  turnControlMode?: 'locked_timer' | 'flexible_ptt'; // IELTS P1/P3 dùng 'flexible_ptt'
  promptSource?: 'ai_live' | 'static_audio' | 'text_only'; // HSKK Nghe-nhắc-lại dùng 'static_audio'
  infoReadingSeconds?: number;  // TOEIC Q8 đọc bảng 45s trước `prepSeconds: 3`
  sharedPrepGroupId?: string;   // Nhóm Q8–Q10 hoặc HSKK Sơ cấp chia sẻ Prep/Bảng
  sharedPrepSeconds?: number;
  prepSeconds: number;
  speakSeconds: number;
  hasScratchpad: boolean;
  cueCardBullets?: string[];    // IELTS Part 2 Cue Card
  promptText: string;
  imageAssetPath?: string;      // Đường dẫn file .webp <= 50KB
  imageAltVi?: string;          // UX-2.B: `alt` tiếng Việt (1–240 ký tự) cho ảnh đề; vắng => dùng nhãn mặc định
  audioAssetPath?: string;      // Đường dẫn file .m4a <= 40KB cho HSKK Nghe-nhắc-lại (lazy-load)
  infoCard?: {
    title: string;
    subtitle?: string;
    rows: Array<{ time?: string; label: string; note?: string }>;
  };
}

export interface ExamPack {
  id: string;
  examType: 'toeic_speaking' | 'ielts_speaking' | 'hskk_basic' | 'hskk_inter' | 'hskk_adv' | 'topik_speaking' | 'bjt';
  language: LanguageCode;
  titleVi: string;
  questions: ExamQuestionItem[];
}
```

> **Quy tắc Render An toàn cho `{kanji|kana}`**: Parser chỉ chuyển đổi cú pháp `{kanji|kana}` thành mảng các React element `<ruby>{k}<rt>{r}</rt></ruby>`. **Cấm tuyệt đối** dùng `dangerouslySetInnerHTML` để ngăn XSS khi nạp nội dung `BYO` hoặc Import JSON.

---

## 3. Bộ khuôn Prompt Production (`Prompt Blueprints`)

### 3.1. Trình biên dịch `systemInstruction` cho Gemini Live
Mỗi phiên WebSocket ghép từ 5 khối rõ ràng:
1. **Role & Language Lock**: Khóa ngôn ngữ đích và cấp độ lịch sự (vd: *You are a Japanese corporate client; speak ONLY natural Japanese using Keigo/Desu-Masu*).
2. **Band Calibration**: Quy định tốc độ, độ dài câu (`A0`: câu ngắn 3–5 từ, tách cụm; `B2`: tự nhiên; `C1`: idioms/collocations).
3. **Mode Behavior**:
   - `Roleplay`: Giữ mạch hội thoại tự nhiên theo `objectiveChecklist`, hỏi tiếp 1 câu ngắn mỗi lượt.
   - `Coach`: Nghe 1 câu của user → chỉ ra tối đa 1–2 lỗi quan trọng nhất → đọc mẫu lại → mời user nói lại câu đó.
   - `Exam Sim`: Đóng vai giám khảo nghiêm túc; đọc đúng câu hỏi theo kịch bản; **tuyệt đối không khen, không sửa lỗi, không gợi ý** giữa bài thi.
   - `Shadowing`: Đọc nguyên văn từng câu mẫu được gửi qua `clientContent`; không chuyển sang hội thoại tự do.
   - `Beginner A0 Anti-Accent-Bleed`: **Chỉ phát âm thuần ngôn ngữ đích** (tuyệt đối không nói xen tiếng Việt gây lơ lớ; phần giải thích tiếng Việt hiển thị qua UI text). *Áp cho cả `pronunciation`* (`OD-06`, `BR-08`): với `mode = 'pronunciation'` và `track = 'beginner'` hoặc band `A0`, khối 3 **không** còn chỉ thị *"add 1 ultra-short Vietnamese tip"*; khối 4 là `[4. Beginner A0 Anti-Accent-Bleed]` ... *"any Vietnamese pronunciation tip is shown as UI text only"*. `B1` trở lên giữ nguyên.
   - `[Correction Policy]` (UX-2.B, `AppSettings.correctionLevel` = `none | light | thorough`, mặc định `light`): chỉ chèn cho **Roleplay** (recast ngầm, không ngắt, dồn về Debrief; `none` = không sửa) và **Coach** (elicitation, nói lại **một** lần; `thorough` tối đa 2 lỗi/lượt, mỗi lỗi một lần). **Exam Sim không có khối này** bất kể cài đặt. Khi cả `correctionIntensity` (thanh đối tác) lẫn policy cùng có, policy ghi *"overrides any conflicting correction instruction"*; `none` bỏ hẳn dòng intensity. Tham số: `CompileLiveSystemInstructionParams.correctionLevel` (store luôn truyền `resolveUxSettings().correctionLevel`).
4. **Spaced Mistake Injection (Tối đa 2 lỗi mở từ Mistake Bank)**:
   > *"Subtly steer 1–2 turns in this conversation to give the learner opportunities to practice past weak points: [1] past tense -ed endings, [2] polite deadline excuses. Do NOT lecture them unless in Coach mode."*

### 3.2. Prompt & JSON Schema cho Multimodal Evaluator (`generateContent`)

> **UX-3 — `turnIndex`**: `upgradeLadder[]` và `extractedMistakes[]` có thêm `turnIndex: { "type": "INTEGER" }` (tùy chọn, **không** trong `required`). Prompt có *Turn Index Rule*: dùng số `[n]` của dòng USER chứa câu trích, bỏ trống khi không chắc. Không đổi số clip hay cấu trúc request.
- Gửi kèm **tối đa 3–5 clip WAV (`<= 5.5 MB` Base64)** + **Full Transcript** + **Rubric** của Track/Kỳ thi + `injectedMistakeIds`.
- Yêu cầu riêng cho tiếng Nhật (`ja`): Mọi câu ví dụ trong `upgradeLadder` và `extractedMistakes` **bắt buộc** bọc Kanji theo định dạng `{kanji|kana}`.
- Yêu cầu `generationConfig.responseMimeType = "application/json"` và `responseSchema`:

```json
{
  "type": "OBJECT",
  "properties": {
    "overallBand": { "type": "STRING" },
    "cefrEquivalent": { "type": "STRING" },
    "scaledNumericScore": { "type": "NUMBER" },
    "dimensions": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "key": { "type": "STRING" },
          "labelVi": { "type": "STRING" },
          "score": { "type": "NUMBER" },
          "maxScore": { "type": "NUMBER" }
        },
        "required": ["key", "labelVi", "score", "maxScore"]
      }
    },
    "audioPronunciationNotesVi": { "type": "STRING" },
    "contextualFillerCount": { "type": "NUMBER" },
    "upgradeLadder": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "userSaid": { "type": "STRING" },
          "naturalTargetBand": { "type": "STRING" },
          "plusOneBand": { "type": "STRING" },
          "whyBetterVi": { "type": "STRING" },
          "turnIndex": { "type": "INTEGER" }
        },
        "required": ["userSaid", "naturalTargetBand", "plusOneBand", "whyBetterVi"]
      }
    },
    "extractedMistakes": {
      "type": "ARRAY",
      "items": {
        "type": "OBJECT",
        "properties": {
          "category": {
            "type": "STRING",
            "enum": [
              "ending_sound",
              "tone",
              "pitch_mora",
              "particle",
              "honorifics",
              "grammar_tense",
              "word_choice",
              "fluency_filler"
            ]
          },
          "patternSummary": { "type": "STRING" },
          "userUtterance": { "type": "STRING" },
          "correctedUtterance": { "type": "STRING" },
          "explanationVi": { "type": "STRING" },
          "turnIndex": { "type": "INTEGER" }
        },
        "required": ["category", "patternSummary", "userUtterance", "correctedUtterance", "explanationVi"]
      }
    },
    "resolvedMistakeIds": { "type": "ARRAY", "items": { "type": "STRING" } }
  },
  "required": [
    "overallBand",
    "cefrEquivalent",
    "dimensions",
    "audioPronunciationNotesVi",
    "upgradeLadder",
    "extractedMistakes",
    "resolvedMistakeIds"
  ]
}
```
