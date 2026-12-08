import {
  deriveTrackFromCatalog,
  mapCatalogLevelToTargetBand,
  resolveSituationNativeLevel,
} from '../languages/LanguageRegistry';
import type { CatalogSituation, CefrLevel, PersonaMood, ScenarioPack } from '../storage/types';

export interface CompileCatalogOptions {
  twistIndex?: number | null;
  personaMood?: PersonaMood;
}

const LEVEL_HINTS_VI: Record<CefrLevel, [string, string, string]> = {
  A0: [
    'Ưu tiên câu ngắn 3–6 từ, nói chậm và rõ từng âm cuối hoặc thanh điệu.',
    'Dùng mẫu câu chào hỏi, cảm ơn và từ khóa chính thay vì cố ghép câu dài.',
    'Nếu chưa nghe kịp, mạnh dạn nhờ đối phương lặp lại hoặc nói chậm hơn.',
  ],
  A1: [
    'Giữ cấu trúc câu đơn giản (Chủ ngữ + Động từ + Tân ngữ) để truyền đạt đúng ý chính.',
    'Kết hợp 1 câu trả lời trực tiếp và 1 câu hỏi lại ngắn để giữ nhịp hội thoại.',
    'Tận dụng các câu mẫu gợi ý để mở đầu tự tin trong 5 giây đầu tiên.',
  ],
  A2: [
    'Mở rộng ý bằng liên từ quen thuộc như "vì", "nhưng", "và" để câu nói tự nhiên hơn.',
    'Nêu rõ chi tiết cơ bản (thời gian, số lượng, địa điểm hoặc lựa chọn ưu tiên).',
    'Chủ động xác nhận lại thông tin khi đối phương đưa ra thay đổi nhỏ.',
  ],
  B1: [
    'Trình bày ý chính kèm 1 lý do hoặc ví dụ ngắn gọn để câu trả lời có chiều sâu.',
    'Phản ứng linh hoạt khi gặp tình huống phát sinh (Twist) và đề xuất phương án thay thế.',
    'Giữ nhịp nói liền mạch, hạn chế từ đệm bằng cách nối ý rõ ràng.',
  ],
  B2: [
    'Sử dụng từ nối lập luận và sắc thái lịch sự phù hợp với bối cảnh giao tiếp.',
    'Chủ động thương lượng, so sánh lựa chọn hoặc giải thích nguyên nhân - hệ quả rõ ràng.',
    'Điều chỉnh giọng điệu tự nhiên theo thái độ của bạn đối thoại.',
  ],
  C1: [
    'Dùng từ vựng chính xác theo ngữ cảnh, sắc thái trang trọng hoặc thân mật chuẩn bản xứ.',
    'Cấu trúc lập luận súc tích, cân bằng các đánh đổi và dẫn dắt hướng giải quyết.',
    'Ứng biến mượt mà trước câu hỏi phản biện hoặc tình huống bất ngờ.',
  ],
  C2: [
    'Diễn đạt tự nhiên như người bản xứ với thành ngữ tinh tế, ẩn dụ và sắc thái ngữ dụng chuẩn xác.',
    'Lập luận sắc bén, phản biện đa chiều và xử lý câu hỏi xoáy hoặc tình huống nhạy cảm một cách điềm tĩnh.',
    'Linh hoạt chuyển đổi thanh điệu, kính ngữ hoặc văn phong theo từng đối tượng giao tiếp phức tạp.',
  ],
};

const LEVEL_GUIDANCE_EN: Record<CefrLevel, string> = {
  A0: 'use ultra-simple high-frequency words, very short sentences (4-8 words), and warm patience',
  A1: 'use simple present/past everyday phrases, short sentences, and clear pacing',
  A2: 'use clear everyday vocabulary with simple connectors and straightforward follow-up questions',
  B1: 'use natural intermediate phrasing, realistic follow-up prompts, and moderate complexity',
  B2: 'use fluent upper-intermediate expressions, nuanced negotiation, and natural conversational speed',
  C1: 'use sophisticated idiomatic phrasing, subtle register, and probing follow-up questions',
  C2: 'use effortless native-level nuance, idiomatic precision, pragmatic mastery, and challenging abstract follow-ups',
};

const PERSONA_MOOD_NOTES_EN: Record<PersonaMood, string> = {
  friendly: 'Tone: friendly, encouraging, and patient.',
  busy: 'Tone: busy, brisk, and direct; expect concise answers.',
  skeptical: 'Tone: skeptical and detail-oriented; challenge vague claims politely.',
};

function normalizeTitleVi(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

/** Returns 3 static Vietnamese speaking strategy hints tailored to a CEFR level (`A0..C2`). */
export function buildStaticLevelHints(level: CefrLevel): string[] {
  return [...LEVEL_HINTS_VI[level]];
}

/**
 * Filters `incoming` catalog situations so none duplicate `existing` (or earlier `incoming`)
 * titles using normalized trim + collapsed-whitespace + lowercase Vietnamese comparison.
 */
export function dedupeCatalogTitles(
  existing: Array<Pick<CatalogSituation, 'titleVi'>>,
  incoming: CatalogSituation[],
): CatalogSituation[] {
  const seen = new Set<string>(existing.map((item) => normalizeTitleVi(item.titleVi)));
  const unique: CatalogSituation[] = [];
  for (const item of incoming) {
    const key = normalizeTitleVi(item.titleVi);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

/**
 * Synchronously compiles a `CatalogSituation` (plus optional `twistIndex` and `personaMood`)
 * into a ready-to-launch `ScenarioPack` in 0ms without any network call (`SPEC-P4-M4` §3.1).
 */
export function compileCatalogSituationToScenario(
  situation: CatalogSituation,
  opts?: CompileCatalogOptions,
): ScenarioPack {
  const track = deriveTrackFromCatalog(situation.level, situation.domain);
  const targetBand = mapCatalogLevelToTargetBand(
    situation.language,
    resolveSituationNativeLevel(situation),
  );
  const levelGuidance = LEVEL_GUIDANCE_EN[situation.level];
  const twistIdx = opts?.twistIndex;
  const selectedTwist =
    typeof twistIdx === 'number' &&
    Number.isInteger(twistIdx) &&
    twistIdx >= 0 &&
    twistIdx < situation.twists.length
      ? situation.twists[twistIdx]
      : undefined;

  const moodNote = opts?.personaMood ? ` ${PERSONA_MOOD_NOTES_EN[opts.personaMood]}` : '';
  const twistNote = selectedTwist
    ? ` [MID-SESSION TWIST (wait until Turn 2 or [MID-SESSION TWIST] cue before springing this complication): ${selectedTwist}]`
    : '';

  const aiPersona =
    `Role: ${situation.aiRole}. Setting: ${situation.setting}. Learner role: ${situation.userRole}. ` +
    `CEFR Level: ${situation.level} (${levelGuidance}).${moodNote}${twistNote}`;

  const openingPrompt =
    situation.level === 'A0' || situation.level === 'A1'
      ? `Begin the roleplay in ${situation.setting} as ${situation.aiRole}. Greet the learner with one very short, clear ${situation.level} sentence and ask one simple question.`
      : `Begin the roleplay in ${situation.setting} as ${situation.aiRole} at ${situation.level} proficiency (${levelGuidance}). Set the scene concisely and invite the learner's response.`;

  const objectiveChecklist = [
    `Mở đầu đúng vai "${situation.userRole}" trong tình huống: ${situation.titleVi}`,
    `Đạt mục tiêu giao tiếp: ${situation.goalVi}`,
    selectedTwist
      ? `Ứng biến xử lý biến cố: ${selectedTwist}`
      : 'Đặt ít nhất 1 câu hỏi phản hồi hoặc xác nhận lại thông tin',
  ];

  const templates = situation.starterSentences.map((pattern, index) => ({
    pattern,
    hintVi:
      index === 0
        ? 'Câu mở đầu gợi ý'
        : index === 1
          ? 'Câu trao đổi thông tin chính'
          : 'Câu xác nhận hoặc xử lý tình huống',
  }));

  return {
    id: situation.id,
    language: situation.language,
    track,
    minBand: targetBand,
    maxBand: targetBand,
    titleVi: situation.titleVi,
    aiPersona,
    openingPrompt,
    objectiveChecklist,
    warmupPhrases: [],
    templates,
    staticHints: buildStaticLevelHints(situation.level),
    catalogMeta: {
      ...situation,
      twists: [...situation.twists] as [string, string, string],
      starterSentences: [...situation.starterSentences] as [string, string, string],
      ...(situation.recommendedModes !== undefined
        ? { recommendedModes: [...situation.recommendedModes] }
        : {}),
    },
  };
}
