import { selectTopInjectedMistakes } from '../scoring/MistakeBankManager';
import type {
  AiPaceStyle,
  CorrectionIntensity,
  CorrectionLevel,
  DebateSessionConfig,
  ExamPack,
  LanguageCode,
  MistakeEntry,
  PersonaMood,
  ScenarioPack,
  TrackId,
  TrainingMode,
  TurnRecord,
} from '../storage/types';
import type { SelectedAudioClip } from './RestClient';

/** Input parameters for compiling the 5-block Gemini Live `systemInstruction` (`DOC-05` §3.1). */
export interface CompileLiveSystemInstructionParams {
  language: LanguageCode;
  languageLabel?: string;
  bcp47?: string;
  track: TrackId;
  targetBand: string;
  mode: TrainingMode;
  scenario?: ScenarioPack;
  examPack?: ExamPack;
  debateConfig?: DebateSessionConfig | null;
  injectedMistakes?: MistakeEntry[];
  targetMistakeIds?: string[];
  targetPhrases?: string[];
  targetSentences?: string[];
  correctionIntensity?: CorrectionIntensity;
  /** Per-mode correction knob (`UX-BM-03`): only Roleplay and Coach correct live; Exam never does. */
  correctionLevel?: CorrectionLevel;
  aiPaceStyle?: AiPaceStyle;
  personaMood?: PersonaMood;
  customPersona?: string;
}

/** Input parameters for building a Multimodal Evaluator `generateContent` request (`DOC-05` §3.2). */
export interface BuildEvaluatorRequestParams {
  language: LanguageCode;
  languageLabel?: string;
  bcp47?: string;
  track: TrackId;
  targetBand: string;
  mode: TrainingMode;
  examType?: ExamPack['examType'];
  turns: TurnRecord[];
  clips?: SelectedAudioClip[];
  injectedMistakeIds?: string[];
  injectedMistakes?: Array<Pick<MistakeEntry, 'id' | 'category' | 'patternSummary'>>;
  targetPhrases?: Array<{ id: string; phrase: string }>;
  pronunciationTargetSentences?: string[];
  retellKeyPoints?: string[];
  topicTitle?: string;
  textOnlyFallback?: boolean;
}

/** Payload ready to be passed into `GeminiRestClient.evaluateJson()`. */
export interface EvaluatorRequestPayload {
  promptText: string;
  responseSchema: Record<string, unknown>;
  clips: SelectedAudioClip[];
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  zh: 'Mandarin Chinese',
  ja: 'Japanese',
  ko: 'Korean',
};

const WORKPLACE_REGISTER_NOTES: Record<string, string> = {
  ja: 'Use polite business Japanese (Keigo / Desu-Masu) consistently.',
  ko: 'Use polite formal Korean (Jondaetmal / 해요체 or 하십시오체) consistently.',
  zh: 'Use professional, polite workplace Mandarin.',
  en: 'Use natural, professional workplace English.',
};

const CONTEXTUAL_FILLER_CANDIDATES: Record<string, string> = {
  en: 'um, uh, er, like (hesitation only), you know, actually (filler only), well (filler only)',
  zh: '那个, 就是 (filler only), 然后 (filler only), 嗯, 呃',
  ja: 'あの, えーと, その (filler only), まあ, うーん',
  ko: '어, 음, 그 (filler only), 이제 (filler only), 저기',
};

const EXAM_RUBRIC_INSTRUCTIONS: Record<NonNullable<ExamPack['examType']>, string> = {
  ielts_speaking:
    'Rubric: IELTS Speaking 4 equal criteria (25% each): FC (Fluency & Coherence), LR (Lexical Resource), GRA (Grammatical Range & Accuracy), PR (Pronunciation from audio). Integer sub-scores 0..9; overallBand in 0.5 steps (e.g., "6.5").',
  toeic_speaking:
    'Rubric: TOEIC Speaking 5 ETS task groups: Q1-Q2 (maxScore 6), Q3-Q4 (maxScore 6), Q5-Q7 (maxScore 9), Q8-Q10 (maxScore 9), Q11 (maxScore 5). Provide scaledNumericScore on 0-200.',
  hskk_basic:
    'Rubric: HSKK Basic (0-100, pass >= 60): tone_pronunciation (35%), fluency (25%), grammar_vocab (25%), task_completion (15%). Each dimension maxScore 100.',
  hskk_inter:
    'Rubric: HSKK Intermediate (0-100, pass >= 60): tone_pronunciation (35%), fluency (25%), grammar_vocab (25%), task_completion (15%). Each dimension maxScore 100.',
  hskk_adv:
    'Rubric: HSKK Advanced (0-100, pass >= 60): tone_pronunciation (35%), fluency (25%), grammar_vocab (25%), task_completion (15%). Each dimension maxScore 100.',
  topik_speaking:
    'Rubric: TOPIK Speaking (0-200 -> Level 1-6): 4 equal criteria (25% each): honorifics_register (높임말), grammar_particles, pronunciation_batchim, fluency_task. Score honorifics_register on overall speech quality BEFORE applying the -15% formal 반말 deduction; set inappropriateBanmal=true ONLY if formal contexts used inappropriate casual/반말 speech (and honorificPenaltyApplied=false so the client scaler applies the -15% deduction once).',
  bjt: 'Rubric: BJT Business Japanese (0-800 -> J5..J1+): Score 4 dimensions (key: "keigo_accuracy", "business_appropriateness", "fluency", "pronunciation", maxScore: 200 each) evaluating Keigo accuracy, business appropriateness, fluency, and pronunciation.',
};

const MODE_BEHAVIOR_INSTRUCTIONS: Record<TrainingMode, string> = {
  roleplay:
    'Mode Roleplay: Stay strictly in character, advance naturally through the objective checklist, and ask 1 concise follow-up question per turn.',
  coach:
    'Mode Coach: After each learner turn, identify at most 1–2 core errors (never overwhelm with a long list), include [RECAST: <natural sentence>] in your written transcript when gently recasting a learner error, clearly read the corrected sentence aloud as a model, and invite the learner to repeat/retry that corrected sentence before moving on.',
  exam_sim:
    'Mode Exam Sim: Act as a strict official examiner. Read each exam prompt verbatim as instructed. Give NO praise, NO hints, NO error corrections, and NO mid-test feedback.',
  shadowing:
    'Mode Shadowing: Read verbatim ONLY the exact sample sentence inside <read_aloud>...</read_aloud> provided via clientContent. Do NOT improvise, switch into free conversation, speak or echo XML tags/speaker labels, or reply after user imitation turns.',
  interpret:
    'Mode Live Interpret: Translate utterances accurately and concisely between Vietnamese and the target language without adding commentary.',
  placement:
    'Mode Placement: Assess speaking proficiency progressively from warm-up to abstract questions without lecturing.',
  diary:
    'Mode Diary (120s Monologue): Listen SILENTLY while the learner speaks for up to 120 seconds. Do NOT speak, interrupt, or output audio during the monologue; only transcribe the learner input accurately.',
  drill_432:
    'Mode 4-3-2 Fluency Drill: Remain silent while the learner speaks during each timed fluency round (180s/120s/90s). Do NOT interrupt until the client ends the turn.',
  debate:
    'Mode Debate: Adopt the opposing stance to the learner and challenge their argument concisely (1–2 crisp points + 1 sharp counter-question per turn).',
  reflex:
    'Mode Reflex (Quick Response): Keep turns short (1–2 sentences) and end with a direct question so the learner must respond spontaneously under time pressure.',
  pronunciation:
    'Mode Pronunciation & Rhythm: Read target sentences inside <read_aloud>...</read_aloud> clearly when asked; after the learner repeats, give brief target-language praise and point out 1 focused pronunciation or intonation fix. In pronunciation mode only, add 1 ultra-short Vietnamese tip in parentheses naming the exact sound/tone to adjust.',
  retell:
    'Mode Listen & Retell: Read the passage inside <read_aloud>...</read_aloud> clearly in Phase 1, listen silently while the learner retells it in Phase 2, then ask 2 concise verification questions in Phase 3.',
};

/** Strict Gemini `responseSchema` for the post-session Multimodal Evaluator (`DOC-05` §3.2). */
export const EVALUATOR_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    overallBand: { type: 'STRING' },
    cefrEquivalent: { type: 'STRING' },
    scaledNumericScore: { type: 'NUMBER' },
    dimensions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          key: { type: 'STRING' },
          labelVi: { type: 'STRING' },
          score: { type: 'NUMBER' },
          maxScore: { type: 'NUMBER' },
        },
        required: ['key', 'labelVi', 'score', 'maxScore'],
      },
    },
    audioPronunciationNotesVi: { type: 'STRING' },
    contextualFillerCount: { type: 'INTEGER' },
    inappropriateBanmal: { type: 'BOOLEAN' },
    honorificPenaltyApplied: { type: 'BOOLEAN' },
    upgradeLadder: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          turnIndex: { type: 'INTEGER' },
          userSaid: { type: 'STRING' },
          naturalTargetBand: { type: 'STRING' },
          plusOneBand: { type: 'STRING' },
          meaningVi: { type: 'STRING' },
          whyBetterVi: { type: 'STRING' },
        },
        required: ['userSaid', 'naturalTargetBand', 'plusOneBand', 'meaningVi', 'whyBetterVi'],
      },
    },
    extractedMistakes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          turnIndex: { type: 'INTEGER' },
          category: {
            type: 'STRING',
            enum: [
              'ending_sound',
              'tone',
              'pitch_mora',
              'particle',
              'honorifics',
              'grammar_tense',
              'word_choice',
              'fluency_filler',
            ],
          },
          patternSummary: { type: 'STRING' },
          userUtterance: { type: 'STRING' },
          correctedUtterance: { type: 'STRING' },
          explanationVi: { type: 'STRING' },
        },
        required: [
          'category',
          'patternSummary',
          'userUtterance',
          'correctedUtterance',
          'explanationVi',
        ],
      },
    },
    resolvedMistakeIds: { type: 'ARRAY', items: { type: 'STRING' } },
    matchedPhraseIds: { type: 'ARRAY', items: { type: 'STRING' } },
    diaryNaturalRewrite: { type: 'STRING' },
    diaryPlusOneRewrite: { type: 'STRING' },
    pronunciationSentenceResults: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          promptText: { type: 'STRING' },
          passed: { type: 'BOOLEAN' },
          attempts: { type: 'INTEGER' },
          feedbackVi: { type: 'STRING' },
        },
        required: ['promptText', 'passed'],
      },
    },
    retellKeyPointsCovered: {
      type: 'OBJECT',
      properties: {
        covered: { type: 'INTEGER' },
        total: { type: 'INTEGER' },
        missedPointsVi: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['covered', 'total', 'missedPointsVi'],
    },
  },
  required: [
    'overallBand',
    'cefrEquivalent',
    'dimensions',
    'audioPronunciationNotesVi',
    'upgradeLadder',
    'extractedMistakes',
    'resolvedMistakeIds',
  ],
};

function getLanguageName(language: LanguageCode, languageLabel?: string): string {
  return languageLabel?.trim() || LANGUAGE_LABELS[language] || language;
}

function formatLanguageTag(language: LanguageCode, bcp47?: string): string {
  const trimmedBcp47 = bcp47?.trim();
  return trimmedBcp47 ? `${language} / ${trimmedBcp47}` : language;
}

function describeBandCalibration(track: TrackId, targetBand: string): string {
  const upper = targetBand.toUpperCase();
  if (track === 'beginner' || upper === 'A0') {
    return 'Speak slowly and clearly using short 3–5 word sentences, simple pauses between phrases, and high-frequency survival vocabulary only.';
  }
  if (
    upper.includes('A1') ||
    upper.includes('A2') ||
    upper.includes('HSK 1') ||
    upper.includes('HSK 2') ||
    upper.includes('N5') ||
    upper.includes('N4') ||
    upper.includes('J5') ||
    upper.includes('J4') ||
    upper.includes('TOPIK 1') ||
    upper.includes('TOPIK 2')
  ) {
    return 'Use short, simple sentences at a clear, measured pace with everyday vocabulary.';
  }
  if (
    upper.includes('C2') ||
    upper.includes('HSK 7') ||
    upper.includes('HSK 8') ||
    upper.includes('HSK 9') ||
    upper.includes('N1+') ||
    upper.includes('J1+') ||
    upper.includes('8.5') ||
    upper.includes('8.0') ||
    upper.includes('9.0') ||
    upper.includes('8.') ||
    upper.includes('9.') ||
    upper.includes('TOEIC 180+')
  ) {
    return 'Speak at effortless native mastery with sophisticated idioms, collocations, nuanced pragmatics/register, and incisive abstract follow-ups.';
  }
  if (
    upper.includes('C1') ||
    upper.includes('HSK 6') ||
    upper.includes('N1') ||
    upper.includes('J1') ||
    upper.includes('TOPIK 6') ||
    upper.includes('7.5')
  ) {
    return 'Speak at a natural native-like pace incorporating idioms, collocations, nuanced register, and probing follow-up questions.';
  }
  if (
    upper.includes('B2') ||
    upper.includes('HSK 5') ||
    upper.includes('N2') ||
    upper.includes('J2') ||
    upper.includes('TOPIK 4') ||
    upper.includes('TOPIK 5') ||
    upper.includes('6.5') ||
    upper.includes('7.0')
  ) {
    return 'Speak at a natural conversational pace with varied sentence structures and topic-appropriate vocabulary.';
  }
  return 'Speak at a moderate, clear conversational pace with connected everyday sentences.';
}

/** `UX-BM-03`: Roleplay = implicit recast + Debrief, Coach = elicitation (one retry); none = no live correction. */
const CORRECTION_POLICY_NOTES: Partial<Record<TrainingMode, Record<CorrectionLevel, string>>> = {
  roleplay: {
    none: 'Do NOT correct or recast the learner during the conversation; every language point is left to the post-session Debrief.',
    light:
      'Recast implicitly: when the learner makes a clear error, restate the correct form naturally inside your next reply without naming the error, and never interrupt or ask the learner to repeat. All other errors are left to the post-session Debrief.',
    thorough:
      'Recast implicitly every notable error inside your next reply (at most 2 per turn) without naming it, and never interrupt or ask the learner to repeat. All remaining errors are left to the post-session Debrief.',
  },
  coach: {
    none: 'Do NOT correct or recast the learner during the session; every language point is left to the post-session Debrief.',
    light:
      'Use elicitation: for the single most important error per turn, say the corrected sentence once and ask the learner to retry it ONCE, then move on whether or not the retry is perfect.',
    thorough:
      'Use elicitation: correct up to 2 errors per turn, say each corrected sentence once and ask the learner to retry each ONCE, then move on.',
  },
};

const CORRECTION_INTENSITY_NOTES: Record<CorrectionIntensity, string> = {
  gentle:
    'Correction Intensity (gentle): Be warm and encouraging; only correct major breakdowns in meaning and praise communication effort.',
  balanced:
    'Correction Intensity (balanced): Correct 1–2 high-impact errors naturally per turn without interrupting conversational flow.',
  strict:
    'Correction Intensity (strict): Catch and explicitly correct grammar, pronunciation, and word-choice errors immediately with exact natural phrasing.',
};

const AI_PACE_STYLE_NOTES: Record<AiPaceStyle, string> = {
  slow_clear:
    'Speaking Pace (slow_clear): Speak noticeably slower, enunciate clearly, and leave brief pauses between clauses.',
  natural:
    'Speaking Pace (natural): Speak at a comfortable, natural native conversational cadence.',
  fast_challenging:
    'Speaking Pace (fast_challenging): Speak briskly at full real-world native speed with compact, challenging turns.',
};

const PERSONA_MOOD_NOTES: Record<PersonaMood, string> = {
  friendly: 'Partner Mood (friendly): Friendly, patient, and encouraging.',
  busy: 'Partner Mood (busy): Busy, brisk, and time-pressured; expect concise answers.',
  skeptical:
    'Partner Mood (skeptical): Skeptical and detail-oriented; challenge vague claims politely.',
};

const MAX_TARGETED_RETRY_MISTAKES = 5;

function resolveTargetedRetryMistakes(
  mistakes: ReadonlyArray<MistakeEntry>,
  targetMistakeIds: ReadonlyArray<string>,
  language: LanguageCode,
): MistakeEntry[] {
  const byId = new Map<string, MistakeEntry>();
  for (const m of mistakes) {
    if (m.language === language && m.status === 'open' && !m.deletedAt && !m.dismissedAt) {
      byId.set(m.id, m);
    }
  }
  const seen = new Set<string>();
  const resolved: MistakeEntry[] = [];
  for (const id of targetMistakeIds) {
    const cleanId = id.trim();
    if (!cleanId || seen.has(cleanId)) {
      continue;
    }
    seen.add(cleanId);
    const match = byId.get(cleanId);
    if (match) {
      resolved.push(match);
      if (resolved.length >= MAX_TARGETED_RETRY_MISTAKES) {
        break;
      }
    }
  }
  return resolved;
}

/**
 * Compiles the 5-block `systemInstruction` for Gemini Live WebSocket sessions (`DOC-05` §3.1):
 * Role & Language Lock, Band Calibration, Mode Behavior, Beginner A0 Anti-Accent-Bleed,
 * Speaking Partner Controls, Target Sentences, and Mistake Injection (bypassing top-2 truncation
 * when `targetMistakeIds` is supplied for `Retry Drill`).
 */
export function compileLiveSystemInstruction(params: CompileLiveSystemInstructionParams): string {
  const langName = getLanguageName(params.language, params.languageLabel);
  const langTag = formatLanguageTag(params.language, params.bcp47);
  const persona =
    params.customPersona?.trim() ||
    params.scenario?.aiPersona ||
    (params.mode === 'exam_sim'
      ? `an official ${params.examPack?.titleVi ?? langName} speaking examiner`
      : `a supportive ${langName} speaking partner`);

  const registerNote =
    params.track === 'workplace'
      ? (WORKPLACE_REGISTER_NOTES[params.language] ?? 'Use polite, professional register.')
      : 'Use natural, context-appropriate politeness.';

  const languageLock =
    params.mode === 'interpret'
      ? `You are a bilingual interpreter between Vietnamese and ${langName}.`
      : `You are ${persona}. Speak ONLY natural ${langName} (${langTag}). ${registerNote}`;

  const objectiveLine = params.scenario?.objectiveChecklist?.length
    ? `\nConversation Objectives: ${params.scenario.objectiveChecklist.map((o, i) => `(${i + 1}) ${o}`).join(' ')}`
    : '';
  const openingPromptLine =
    params.scenario?.openingPrompt?.trim() &&
    params.mode !== 'shadowing' &&
    params.mode !== 'interpret' &&
    params.mode !== 'exam_sim'
      ? `\nSuggested Opening Turn: ${params.scenario.openingPrompt.trim()}`
      : '';
  const examLine = params.examPack
    ? `\nExam Context: ${params.examPack.titleVi} (${params.examPack.examType}).`
    : '';
  const debateLine = params.debateConfig
    ? `\nDebate Motion: "${params.debateConfig.motion}". Learner stance: ${params.debateConfig.userStance.toUpperCase()}; AI stance (MANDATORY OPPOSING): ${params.debateConfig.userStance === 'pro' ? 'CON' : 'PRO'}.`
    : '';

  const block1 = `[1. Role & Language Lock]\n${languageLock}${objectiveLine}${openingPromptLine}${examLine}${debateLine}`;

  const block2 = `[2. Band Calibration]\nTarget Band: ${params.targetBand} (Track: ${params.track}). ${describeBandCalibration(params.track, params.targetBand)}`;

  const isBeginnerA0 = params.track === 'beginner' || params.targetBand.toUpperCase() === 'A0';
  // `OD-06`, `BR-08`: A0 pronunciation audio never carries the Vietnamese tip (UI text only).
  const modeBehavior =
    params.mode === 'pronunciation' && isBeginnerA0
      ? `Mode Pronunciation & Rhythm: Read target sentences inside <read_aloud>...</read_aloud> clearly when asked; after the learner repeats, give brief ${langName} praise and point out 1 focused pronunciation or intonation fix, entirely in ${langName}.`
      : MODE_BEHAVIOR_INSTRUCTIONS[params.mode];
  const block3 = `[3. Mode Behavior]\n${modeBehavior}`;
  const block4 =
    params.mode === 'interpret'
      ? '[4. Audio Stream Rule]\nKeep translations concise and natural in the target output language.'
      : params.mode === 'pronunciation' && isBeginnerA0
        ? `[4. Beginner A0 Anti-Accent-Bleed]\nCRITICAL AUDIO RULE: Output PURE ${langName} only on the AI audio stream. NEVER speak Vietnamese or mix Vietnamese words/explanations into audio; any Vietnamese pronunciation tip is shown as UI text only.`
        : params.mode === 'pronunciation'
          ? `[4. Pronunciation Audio & Tip Rule]\nRead model sentences in PURE ${langName}. After the learner repeats, give brief ${langName} praise and 1 focused fix; in pronunciation mode only, add 1 ultra-short Vietnamese tip in parentheses naming the exact sound/tone to adjust.`
          : isBeginnerA0
            ? `[4. Beginner A0 Anti-Accent-Bleed]\nCRITICAL AUDIO RULE: Output PURE ${langName} only on the AI audio stream. NEVER speak Vietnamese or mix Vietnamese words/explanations into audio (Vietnamese scaffolding is shown on UI text only).`
            : `[4. Audio Language Lock]\nMaintain PURE ${langName} pronunciation on the AI audio stream without switching to Vietnamese.`;

  const blocks = [block1, block2, block3, block4];

  if (params.language === 'ja' && params.mode !== 'shadowing') {
    blocks.push(
      '[Japanese Ruby Notation Rule]\nFor any written Japanese text annotations or examples (never pronounce braces or pipes aloud on the audio stream), annotate Kanji readings using {kanji|kana} notation with ONE "|" per brace (e.g., {会議|かいぎ}).',
    );
  }

  const allowsPartnerControls =
    params.mode !== 'exam_sim' && params.mode !== 'shadowing' && params.mode !== 'interpret';
  if (allowsPartnerControls) {
    const partnerLines: string[] = [];
    const allowsLiveCorrection =
      params.mode !== 'diary' && params.mode !== 'drill_432' && params.mode !== 'retell';
    const policyNote =
      params.correctionLevel && allowsLiveCorrection
        ? CORRECTION_POLICY_NOTES[params.mode]?.[params.correctionLevel]
        : undefined;
    if (policyNote) {
      blocks.push(
        `[Correction Policy]\n${policyNote} This policy overrides any conflicting correction instruction below.`,
      );
    }
    if (
      params.correctionIntensity &&
      allowsLiveCorrection &&
      !(policyNote && params.correctionLevel === 'none')
    ) {
      partnerLines.push(CORRECTION_INTENSITY_NOTES[params.correctionIntensity]);
    }
    if (params.aiPaceStyle) {
      partnerLines.push(AI_PACE_STYLE_NOTES[params.aiPaceStyle]);
    }
    if (params.personaMood) {
      partnerLines.push(PERSONA_MOOD_NOTES[params.personaMood]);
    }
    if (partnerLines.length > 0) {
      blocks.push(`[Speaking Partner Controls]\n${partnerLines.join('\n')}`);
    }
  }

  const cleanTargetSentences = (params.targetSentences ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (
    cleanTargetSentences.length > 0 &&
    params.mode !== 'exam_sim' &&
    params.mode !== 'interpret'
  ) {
    const formattedTargets = cleanTargetSentences.map((s, idx) => `(${idx + 1}) ${s}`).join('\n');
    blocks.push(
      `[Target Drill Sentences]\nPractice and drill these exact target sentences with the learner:\n${formattedTargets}`,
    );
  }

  const allowsMistakeSteering =
    params.mode !== 'exam_sim' && params.mode !== 'shadowing' && params.mode !== 'interpret';
  if (allowsMistakeSteering && params.injectedMistakes?.length) {
    if (params.targetMistakeIds?.length) {
      const targeted = resolveTargetedRetryMistakes(
        params.injectedMistakes,
        params.targetMistakeIds,
        params.language,
      );
      if (targeted.length > 0) {
        const formattedTargeted = targeted
          .map(
            (m, idx) =>
              `[${idx + 1}] ${m.patternSummary}${m.correctedUtterance ? ` (target form: "${m.correctedUtterance}")` : ''}`,
          )
          .join('; ');
        blocks.push(
          `[5. Targeted Retry Drill Mistakes]\nFocus this drill directly on helping the learner practice and self-correct these specific mistakes: ${formattedTargeted}.`,
        );
      }
    } else {
      const topMistakes = selectTopInjectedMistakes(params.injectedMistakes, params.language, 2, {
        preferDueSrs: true,
        includeRetentionCheck: true,
      });
      if (topMistakes.length > 0) {
        const formattedList = topMistakes
          .map((m, idx) => `[${idx + 1}] ${m.patternSummary}`)
          .join(', ');
        blocks.push(
          `[5. Spaced Mistake Injection]\nSubtly steer 1–2 turns in this conversation to give the learner opportunities to practice past weak points: ${formattedList}. Do NOT lecture them unless in Coach mode.`,
        );
      }
    }
  }

  const cleanTargetPhrases = (params.targetPhrases ?? [])
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 3);
  if (allowsMistakeSteering && cleanTargetPhrases.length > 0) {
    const formattedPhrases = cleanTargetPhrases.map((p, idx) => `(${idx + 1}) "${p}"`).join(', ');
    blocks.push(
      `[6. Active Phrasebook Challenge]\nNaturally create conversational openings encouraging the learner to use these 2–3 pinned phrases (${formattedPhrases}), and gently reinforce them when used accurately.`,
    );
  }

  return blocks.join('\n\n');
}

function buildRubricInstruction(params: BuildEvaluatorRequestParams): string {
  if (params.examType) {
    return EXAM_RUBRIC_INSTRUCTIONS[params.examType];
  }
  return `Rubric (${params.track} track, target ${params.targetBand}): Score 4 dimensions (key: "fluency", "lexical", "grammar", "pronunciation", maxScore: 10) aligned with CEFR and target band ${params.targetBand}.`;
}

function formatTranscript(turns: TurnRecord[]): string {
  if (turns.length === 0) {
    return '(No transcript turns recorded)';
  }
  return turns
    .map((turn, idx) => {
      const speaker = turn.speaker === 'user' ? 'USER' : 'AI';
      const targetSuffix =
        turn.speaker === 'user' && turn.targetPromptText
          ? ` [target: "${turn.targetPromptText}"]`
          : '';
      return `[${idx + 1}] ${speaker} (${turn.durationSec.toFixed(1)}s)${targetSuffix}: ${turn.text}`;
    })
    .join('\n');
}

/**
 * Builds the Multimodal Evaluator prompt and strict `EVALUATOR_RESPONSE_SCHEMA` payload
 * ready for `GeminiRestClient.evaluateJson()` (`DOC-05` §3.2, `SPEC-SCORE-01`, `BR-11`).
 */
export function buildEvaluatorRequest(
  params: BuildEvaluatorRequestParams,
): EvaluatorRequestPayload {
  const langName = getLanguageName(params.language, params.languageLabel);
  const langTag = formatLanguageTag(params.language, params.bcp47);
  const clips = params.clips ?? [];
  const evalModeLabel =
    params.textOnlyFallback || clips.length === 0
      ? 'text_fallback (transcript-only evaluation)'
      : `multimodal_audio (${clips.length} WAV audio clip(s) attached — evaluate pronunciation directly from audio)`;

  const injectedIds = Array.from(
    new Set([
      ...(params.injectedMistakeIds ?? []),
      ...(params.injectedMistakes?.map((m) => m.id) ?? []),
    ]),
  );

  const mistakeMap = new Map((params.injectedMistakes ?? []).map((m) => [m.id, m] as const));

  const injectedDetails = injectedIds
    .map((id) => {
      const m = mistakeMap.get(id);
      return m ? `- ${m.id} [${m.category}]: ${m.patternSummary}` : `- ${id}`;
    })
    .join('\n');

  const fillerGuide =
    CONTEXTUAL_FILLER_CANDIDATES[params.language] ??
    'hesitation sounds and discourse fillers used without lexical meaning';

  const sections: string[] = [
    `You are an expert ${langName} (${langTag}) speaking evaluator writing learner feedback in concise Vietnamese.`,
    `Session Context: mode=${params.mode}, track=${params.track}, targetBand=${params.targetBand}${params.examType ? `, examType=${params.examType}` : ''}${params.topicTitle ? `, topic="${params.topicTitle}"` : ''}, evaluationMode=${evalModeLabel}.`,
    buildRubricInstruction(params),
    `Contextual Filler Counting (contextualFillerCount): Count ONLY genuine hesitation fillers (${fillerGuide}) and exclude meaningful lexical uses; output the integer total in contextualFillerCount.`,
    'Upgrade Ladder Rules (upgradeLadder): Quote userSaid verbatim from the learner transcript, and produce 2–4 upgrades showing clear escalation from naturalTargetBand (natural spoken phrasing at targetBand) to plusOneBand (stronger +1 proficiency band expression), with meaningVi (concise Vietnamese translation/meaning of naturalTargetBand) and concise Vietnamese whyBetterVi.',
    'Turn Index Rule (turnIndex): For every upgradeLadder and extractedMistakes item, set turnIndex to the [n] number of the USER transcript line that contains the quoted userSaid / userUtterance. Use only numbers of USER lines; omit turnIndex when you cannot identify the exact line.',
    'Vietnamese Output Rule: Write labelVi, audioPronunciationNotesVi, meaningVi, whyBetterVi, and explanationVi in natural, constructive Vietnamese.',
  ];

  if (params.language === 'ja') {
    sections.push(
      'Japanese Furigana Rule (MANDATORY): In audioPronunciationNotesVi (for any Japanese phrases quoted), upgradeLadder (userSaid, naturalTargetBand, plusOneBand), and extractedMistakes (userUtterance, correctedUtterance), wrap Kanji words with {kanji|kana} notation using EXACTLY one "|" per brace block representing a single word or compound (e.g., {会議|かいぎ}, {変更|へんこう}, {申し訳|もうしわけ}); NEVER split readings across multiple pipes like {変更|へん|こう}.',
    );
  }

  if (params.mode === 'diary') {
    sections.push(
      'Daily Voice Diary Rewrite Rule: Populate diaryNaturalRewrite with a natural, cohesive version of the learner monologue at their targetBand, and diaryPlusOneRewrite with a stronger version elevated by +1 proficiency band.',
    );
  }

  if (params.mode === 'pronunciation' || params.pronunciationTargetSentences?.length) {
    const targetList = (params.pronunciationTargetSentences ?? [])
      .map((s, idx) => `${idx + 1}. ${s}`)
      .join('\n');
    sections.push(
      `Pronunciation Sentence Evaluation Rule: Evaluate each target sentence from the attached audio clips and transcript, populating pronunciationSentenceResults ([{ promptText, passed, attempts, feedbackVi }]) with concise Vietnamese feedback.${targetList ? `\nTarget Sentences:\n${targetList}` : ''}`,
    );
  }

  if (params.mode === 'retell' || params.retellKeyPoints?.length) {
    const keyPointsList = (params.retellKeyPoints ?? [])
      .map((kp, idx) => `${idx + 1}. ${kp}`)
      .join('\n');
    sections.push(
      `Retell Coverage Evaluation Rule: Populate retellKeyPointsCovered ({ covered, total, missedPointsVi }) checking how many key story points the learner accurately retold, listing any missed points in concise Vietnamese.${keyPointsList ? `\nStory Key Points:\n${keyPointsList}` : ''}`,
    );
  }

  if (injectedIds.length > 0) {
    sections.push(
      `Injected Mistake Verification (resolvedMistakeIds): Check the learner's turns against these previously open mistakes:\n${injectedDetails}\nInclude an ID in resolvedMistakeIds ONLY if the learner actively used that structure accurately without repeating the error in this session.`,
    );
  } else {
    sections.push(
      'Injected Mistake Verification: No prior mistakes injected; return resolvedMistakeIds as [].',
    );
  }

  const activePhrases = (params.targetPhrases ?? [])
    .map((p) => ({ id: p.id.trim(), phrase: p.phrase.trim() }))
    .filter((p) => p.id.length > 0 && p.phrase.length > 0)
    .slice(0, 3);
  if (activePhrases.length > 0) {
    const phraseList = activePhrases.map((p) => `- ${p.id}: "${p.phrase}"`).join('\n');
    sections.push(
      `[6. Active Phrasebook Challenge] (matchedPhraseIds): Check the learner's turns against these pinned target phrases:\n${phraseList}\nReturn in matchedPhraseIds the IDs of any target phrases the learner actually used naturally in their speech (including conjugated, inflected, or Kana forms of the phrase).`,
    );
  }

  sections.push(`Full Session Transcript:\n${formatTranscript(params.turns)}`);

  return {
    promptText: sections.join('\n\n'),
    responseSchema: EVALUATOR_RESPONSE_SCHEMA,
    clips,
  };
}

export const DRILL_432_INTER_ROUND_TIP_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    tips: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['tips'],
};

/** Builds a lightweight text-only REST prompt returning <= 2 concise tips between 4-3-2 rounds. */
export function buildDrill432InterRoundTipPrompt(params: {
  language: LanguageCode;
  languageLabel?: string;
  roundIndex: 1 | 2;
  transcript: string;
  speedMetric: number | null;
  speedUnit: 'wpm' | 'spm' | 'cpm';
}): { promptText: string; responseSchema: Record<string, unknown> } {
  const langName = getLanguageName(params.language, params.languageLabel);
  const nextSec = params.roundIndex === 1 ? 120 : 90;
  return {
    promptText: [
      `Learner just completed Round ${params.roundIndex} of a 4-3-2 Fluency Drill in ${langName}.`,
      `Speed: ${params.speedMetric ?? 0} ${params.speedUnit}. Next round is ${nextSec}s on the same topic.`,
      `Give AT MOST 2 very concise, actionable bullet tips in Vietnamese (under 15 words each) to speak more smoothly and faster in Round ${params.roundIndex + 1}.`,
      `Round ${params.roundIndex} transcript:\n${params.transcript.trim() || '(no transcript)'}`,
    ].join('\n\n'),
    responseSchema: DRILL_432_INTER_ROUND_TIP_SCHEMA,
  };
}
