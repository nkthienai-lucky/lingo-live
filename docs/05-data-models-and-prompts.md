# 05 — Mô hình Dữ liệu, IndexedDB Schemas & Prompt Engineering

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-05` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) · [scoring-and-rubric-spec.md](specs/scoring-and-rubric-spec.md) |

Tài liệu này định nghĩa chính xác các cấu trúc dữ liệu TypeScript, schema lưu trữ cục bộ `IndexedDB`, định dạng JSON cho các gói kịch bản/đề thi và bộ khuôn Prompt (`systemInstruction` + Structured Output JSON Schema) để đội ngũ phát triển triển khai nhất quán.

---

## 1. Cấu trúc Dữ liệu Lõi (TypeScript Interfaces & IndexedDB Stores)

Sử dụng `IndexedDB` (qua `idb` hoặc `Dexie`) với 7 Object Stores chính:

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

// Store 1: `apiKeys`
export interface ApiKeyProfile {
  id: string;
  label: string;                // vd: "AI Studio Cá nhân 1"
  apiKey: string;               // Lưu trên IndexedDB / Native Keychain
  isActive: boolean;
  discoveredLiveModels: string[];
  discoveredEvalModels: string[];
  lastError?: string;
  updatedAt: number;
}

// Store 2: `settings` (singleton id: "default")
export interface AppSettings {
  id: 'default';
  liveModelId: string;          // vd: "gemini-3.8-live" hoặc "gemini-4-live"
  evaluatorModelId: string;     // vd: "gemini-3.8-flash"
  translateModelId: string;     // M3: "gemini-3.5-live-translate-preview" / "gemini-4-live-translate"
  preferredLanguage: LanguageCode;
  preferredTrack: TrackId;
  preferredBand: string;        // vd: "IELTS 6.5", "HSK 4", "N3", "A0"
  micMode: 'hands_free' | 'push_to_talk';
  vadSilenceMs: 1200 | 2500;
  transcriptLevel: 0 | 1 | 2 | 3; // 0: Ẩn, 1: Gốc, 2: Phiên âm, 3: Chi tiết + Tra từ
  voiceByLanguage: Record<LanguageCode, string>;
  audioQuotaMb: number;         // Mặc định 50MB
  maxAudioSessions: number;     // Mặc định 15 phiên
}

// Store 3: `sessions`
export interface SessionRecord {
  id: string;
  createdAt: number;
  language: LanguageCode;
  track: TrackId;
  mode: TrainingMode;
  targetBand: string;
  scenarioId: string;
  topicTitle: string;
  activeSpeakingSec: number;    // Chỉ tính thời gian user thực sự nói
  totalWordCount: number;
  wpm: number;
  fillerCount: number;
  turns: TurnRecord[];
  evaluation?: EvaluationResult;
  evaluationMode?: 'multimodal_audio' | 'text_fallback';
}

export interface TurnRecord {
  id: string;
  speaker: 'user' | 'ai';
  text: string;
  phonetics?: string;           // Pinyin / Romanization / {kanji|kana}
  durationSec: number;
  hasAudioClip: boolean;        // Trỏ sang store `audioBlobs` qua turnId
  timestampMs: number;
}

// Store 4: `audioBlobs` (tách riêng để query lịch sử cực nhanh; dọn FIFO > 50MB / 15 phiên)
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

// Store 5: `mistakes` (Sổ lỗi sai thông minh)
export interface MistakeEntry {
  id: string;
  language: LanguageCode;
  category:
    | 'ending_sound'
    | 'tone'
    | 'pitch_mora'
    | 'particle'
    | 'honorifics'
    | 'grammar_tense'
    | 'word_choice'
    | 'fluency_filler';
  patternSummary: string;       // vd: "Thiếu âm cuối -ed /d/ sau động từ quá khứ"
  userUtterance: string;
  correctedUtterance: string;
  explanationVi: string;
  occurrences: number;
  resolvedCount: number;        // Đạt 3 -> status = 'resolved'
  status: 'open' | 'resolved';
  lastSeenAt: number;
}

// Store 6: `phrasebook` (Ghim cụm câu hay)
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

// Store 7: `customScenarios` (BYO Content & Kịch bản 1 dòng)
export interface CustomScenarioRecord {
  id: string;
  createdAt: number;
  pack: ScenarioPack;
}
```

### Chính sách Sao lưu An toàn (`BackupExportPayload`)
```typescript
export interface BackupExportPayload {
  schemaVersion: 1;
  exportedAt: number;
  includeApiKeys: false | true; // Mặc định BẮT BUỘC là false (strip raw apiKey)
  settings: AppSettings;
  sessions: SessionRecord[];    // Không kèm raw WAV blobs để file JSON chỉ nặng vài trăm KB
  mistakes: MistakeEntry[];
  phrasebook: PhrasebookEntry[];
  customScenarios: CustomScenarioRecord[];
  apiKeys?: ApiKeyProfile[];    // Chỉ có khi user xác nhận tick thủ công
}
```

---

## 2. Schema Gói Kịch bản & Đề thi Tĩnh (`ScenarioPack` & `ExamPack`)

Dữ liệu đóng gói sẵn dạng JSON để mở buổi học trong **< 5 giây**, không tốn REST quota:

```typescript
export interface WarmupPhrase {
  phrase: string;
  phonetics?: string;           // Pinyin / {kanji|kana} / Romanization / IPA
  meaningVi: string;
  example: string;
}

export interface GuidedTemplate {
  pattern: string;              // vd: "We hit a blocker with [tên vấn đề], so [hướng xử lý]."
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
  aiPersona: string;            // vd: "Tech Lead khó tính nhưng thực tế"
  openingPrompt: string;        // Câu AI nói mở màn
  warmupPhrases: WarmupPhrase[];
  templates: GuidedTemplate[];  // Phao câu cho A0 / Hint nhanh 0ms
  staticHints: string[];        // Gợi ý cứu nguy dự phòng offline
}
```

### Ví dụ JSON Đề thi TOEIC Speaking (Q8–Q10 HTML Schedule Card)
```json
{
  "id": "toeic-q8-10-conf-01",
  "part": "respond_using_info",
  "prepSeconds": 45,
  "infoCard": {
    "title": "ANNUAL PRODUCT SUMMIT — SCHEDULE",
    "subtitle": "Grand Hall B · May 14",
    "rows": [
      { "time": "09:00 – 09:30", "label": "Registration & Badge Pickup", "note": "Main Lobby" },
      { "time": "09:45 – 11:00", "label": "Keynote: AI in Logistics", "note": "Dr. Sarah Lin (Room 204)" },
      { "time": "12:00 – 13:15", "label": "Networking Lunch", "note": "Terrace Cafe (Vegetarian options)" }
    ]
  },
  "questions": [
    { "qNum": 8, "speakSeconds": 15, "prompt": "Where and when does the registration take place?" },
    { "qNum": 9, "speakSeconds": 15, "prompt": "I heard Dr. Chen is giving the keynote speech, is that right?" },
    { "qNum": 10, "speakSeconds": 30, "prompt": "Could you tell me all the details about the morning sessions?" }
  ]
}
```

---

## 3. Bộ khuôn Prompt Production (`Prompt Blueprints`)

### 3.1. Trình biên dịch `systemInstruction` cho Gemini Live
Mỗi phiên WebSocket ghép từ 5 khối rõ ràng:
1. **Role & Language Lock**: Khóa ngôn ngữ đích và cấp độ lịch sự (vd: *You are a Japanese corporate client; always speak natural Japanese in Keigo/Desu-Masu*).
2. **Band Calibration**: Quy định tốc độ, độ dài câu (A0: câu 3–5 từ; B2: tự nhiên; C1: dùng idioms/collocations).
3. **Mode Behavior**:
   - `Roleplay`: Giữ mạch hội thoại tự nhiên, hỏi tiếp 1 câu ngắn mỗi lượt, không giảng bài dài dòng.
   - `Coach`: Nghe 1 câu của user → chỉ ra tối đa 1–2 lỗi quan trọng nhất (bằng từ ngữ ngắn gọn) → đọc mẫu lại → mời user nói lại câu đó.
   - `Exam Sim`: Đóng vai giám khảo nghiêm túc; đọc đúng câu hỏi trong kịch bản; **tuyệt đối không khen, không sửa lỗi, không gợi ý** giữa bài thi.
   - `Beginner A0 Anti-Accent-Bleed`: **Chỉ nói thuần ngôn ngữ đích** (tuyệt đối không đọc xen tiếng Việt gây lơ lớ, trừ khi user nói chêm tiếng Việt nhờ dịch thì cung cấp 1 câu mẫu ngắn rồi quay lại ngôn ngữ đích).
4. **Spaced Mistake Injection (Tối đa 2 lỗi mở từ Mistake Bank)**:
   > *"Subtly steer 1–2 turns in this conversation to give the learner opportunities to practice past weak points: [1] past tense -ed endings, [2] polite deadline excuses. Do NOT lecture them unless in Coach mode."*

### 3.2. Prompt & JSON Schema cho Multimodal Evaluator (`generateContent`)
Gửi kèm **3–5 clip WAV** + **Full Transcript** + **Rubric** với `responseMimeType: "application/json"` và `responseSchema` bắt buộc:

```json
{
  "type": "OBJECT",
  "properties": {
    "overallBand": { "type": "STRING" },
    "cefrEquivalent": { "type": "STRING" },
    "dimensions": {
      "type": "OBJECT",
      "properties": {
        "fluency": { "type": "NUMBER" },
        "vocabulary": { "type": "NUMBER" },
        "grammar": { "type": "NUMBER" },
        "pronunciation": { "type": "NUMBER" }
      },
      "required": ["fluency", "vocabulary", "grammar", "pronunciation"]
    },
    "audioPronunciationNotesVi": { "type": "STRING" },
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
          "category": { "type": "STRING" },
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
  "required": ["overallBand", "cefrEquivalent", "dimensions", "audioPronunciationNotesVi", "upgradeLadder", "extractedMistakes"]
}
```
