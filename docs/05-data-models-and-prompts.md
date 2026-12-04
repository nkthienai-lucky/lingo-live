# 05 — Mô hình Dữ liệu, IndexedDB Schemas & Prompt Engineering

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-05` |
| **Phiên bản** | `v1.1` *(Đã vá sau Kiểm toán Kiến trúc `AUDIT-01`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) · [scoring-and-rubric-spec.md](specs/scoring-and-rubric-spec.md) · [sdlc-and-cicd-spec.md](specs/sdlc-and-cicd-spec.md) |

Tài liệu này định nghĩa chính xác các cấu trúc dữ liệu TypeScript, schema & index lưu trữ cục bộ `IndexedDB`, định dạng JSON cho `ScenarioPack` / `ExamPack` và bộ khuôn Prompt (`systemInstruction` + Structured Output JSON Schema).

---

## 1. Cấu trúc Dữ liệu Lõi (TypeScript Interfaces & IndexedDB Stores)

Sử dụng `IndexedDB` (qua `idb`) với `navigator.storage.persist()` khi khởi tạo. Bảng tóm tắt `keyPath` & `indexes` cho 7 Object Stores:

| Store | `keyPath` | Indexes bắt buộc | Ghi chú vận hành |
| :--- | :--- | :--- | :--- |
| `apiKeys` | `id` | `isActive` | Trên Native Mobile `M3` **không** lưu `apiKey` ở store này (dùng Keychain/Keystore). |
| `settings` | `id` | — | Singleton `id: 'default'`. |
| `sessions` | `id` | `createdAt`, `[language+createdAt]` | Lưu vĩnh viễn ngay cả khi blob audio cũ bị dọn FIFO. |
| `audioBlobs` | `id` | `sessionId`, `createdAt` | Query theo `createdAt` để xóa FIFO `> 50MB / 15 phiên` trong 1 transaction. |
| `mistakes` | `id` | `[language+status]`, `lastSeenAt` | Lấy nhanh top-2 lỗi `open` cho ngôn ngữ đang luyện. |
| `phrasebook` | `id` | `language`, `createdAt` | Sổ tay cụm câu hay đã ghim. |
| `customScenarios` | `id` | `createdAt` | Kịch bản BYO / 1 dòng tự tạo. |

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
  micMode: 'hands_free' | 'push_to_talk';
  a11yTapToTogglePtt: boolean;  // Bật chế độ chạm-để-bật/tắt PTT cho A11y
  vadSilenceMs: 800 | 1200 | 2500;
  slowModeRate: 0.85 | 1.0;
  transcriptLevel: 0 | 1 | 2 | 3; // 0: Ẩn, 1: Gốc, 2: Phiên âm, 3: Chi tiết + Tra từ
  voiceByLanguage: Record<LanguageCode, string>;
  audioQuotaMb: number;         // Mặc định 50MB
  maxAudioSessions: number;     // Mặc định 15 phiên
}

// Store 3: `sessions`
export interface SessionRecord {
  id: string;
  createdAt: number;
  endedAt?: number;
  language: LanguageCode;
  track: TrackId;
  mode: TrainingMode;
  targetBand: string;
  modelUsed: string;
  scenarioId: string;
  topicTitle: string;
  activeSpeakingSec: number;    // Chỉ tính thời gian user thực sự nói
  totalWordCount: number;
  speedMetric: number | null;   // null nếu activeSpeakingSec < 6s
  speedUnit: 'wpm' | 'spm' | 'cpm'; // EN: wpm, ZH/KO: spm, JA: cpm
  fillerCount: number;
  injectedMistakeIds: string[]; // Tối đa 2 ID lỗi đã gài vào prompt buổi này
  turns: TurnRecord[];
  evaluation?: EvaluationResult;
  evaluationMode?: 'multimodal_audio' | 'text_fallback';
}

export interface TurnRecord {
  id: string;                   // Khớp turnId của TurnWavRecorder
  speaker: 'user' | 'ai';
  text: string;
  phonetics?: string;           // Pinyin / Romanization / {kanji|kana}
  durationSec: number;
  hasAudioClip: boolean;        // Trỏ sang `audioBlobs` qua `${sessionId}_${id}`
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
  upgradeLadder: Array<{
    userSaid: string;
    naturalTargetBand: string;
    plusOneBand: string;
    whyBetterVi: string;
  }>;
  extractedMistakes: Array<{
    category: MistakeCategory;
    patternSummary: string;
    userUtterance: string;
    correctedUtterance: string;
    explanationVi: string;
  }>;
  resolvedMistakeIds: string[];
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
  createdAt: number;
}

// Store 7: `customScenarios`
export interface CustomScenarioRecord {
  id: string;
  createdAt: number;
  pack: ScenarioPack;
}
```

### Chính sách Sao lưu An toàn (`BackupExportPayload`)
```typescript
export interface BackupExportPayload {
  schemaVersion: 1;             // Kiểm tra & migrate nếu import từ phiên bản khác
  exportedAt: number;
  includeApiKeys: boolean;      // Mặc định false -> BẮT BUỘC omit trường `encryptedApiKeys` (`undefined`)
  settings: AppSettings;
  sessions: SessionRecord[];    // Không kèm raw WAV blobs
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  customScenarios: CustomScenarioRecord[];
  encryptedApiKeys?: {          // Chỉ xuất nếu user tick chọn & nhập mật khẩu bảo vệ
    algorithm: 'PBKDF2-AES-GCM';
    saltBase64: string;
    ivBase64: string;
    ciphertextBase64: string;
  };
}
```

### Schema Đồng bộ Cloud Tùy chọn (`Cloudflare D1` & Delta API — `ADR-005`)
```sql
-- Bảng duy nhất trong Cloudflare D1 SQLite (KHÔNG lưu audioBlobs WAV)
CREATE TABLE IF NOT EXISTS sync_items (
  entity_type TEXT NOT NULL,   -- 'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios' | 'encryptedKeyVault'
  entity_id   TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER,         -- Soft-delete tombstone để đồng bộ xóa giữa nhiều máy
  PRIMARY KEY (entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_updated_at ON sync_items(updated_at);
```
```typescript
export interface SyncEntityEnvelope {
  entityType: 'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios' | 'encryptedKeyVault';
  entityId: string;
  payloadJson: string;          // JSON string (E2EE PBKDF2-AES-GCM nếu là 'encryptedKeyVault')
  updatedAt: number;
  deletedAt?: number | null;
}

export interface SyncDeltaRequest {
  sinceUpdatedAt: number;       // Mốc đồng bộ cuối cùng trên thiết bị này (0 cho lần đầu)
  upserts: SyncEntityEnvelope[];
}

export interface SyncDeltaResponse {
  serverTime: number;
  changes: SyncEntityEnvelope[]; // Các bản ghi mới hơn `sinceUpdatedAt` từ thiết bị khác
  appliedCount: number;
}
```

---

## 2. Schema Gói Kịch bản & Đề thi (`ScenarioPack` & `ExamPack`)

Dữ liệu đóng gói dạng JSON tĩnh đặt trong `public/packs/` (tải theo nhu cầu qua `fetch()` để không làm phình initial JS bundle):

```typescript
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
  prepSeconds: number;
  speakSeconds: number;
  hasScratchpad: boolean;
  promptText: string;
  imageAssetPath?: string;      // Đường dẫn file .webp <= 50KB
  audioAssetPath?: string;      // Dành cho câu Nghe-nhắc-lại HSKK (lazy-load)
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
   - `Beginner A0 Anti-Accent-Bleed`: **Chỉ phát âm thuần ngôn ngữ đích** (tuyệt đối không nói xen tiếng Việt gây lơ lớ; phần giải thích tiếng Việt hiển thị qua UI text).
4. **Spaced Mistake Injection (Tối đa 2 lỗi mở từ Mistake Bank)**:
   > *"Subtly steer 1–2 turns in this conversation to give the learner opportunities to practice past weak points: [1] past tense -ed endings, [2] polite deadline excuses. Do NOT lecture them unless in Coach mode."*

### 3.2. Prompt & JSON Schema cho Multimodal Evaluator (`generateContent`)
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
          "whyBetterVi": { "type": "STRING" }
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
          "explanationVi": { "type": "STRING" }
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
