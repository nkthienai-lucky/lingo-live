import { z } from 'zod';
import { LingoAppError } from '../errors/AppError';
import type { GeminiRestClient, SelectedAudioClip } from '../gemini/RestClient';
import { parseWithSchema } from '../storage/schemas';
import type { LanguageCode, LanguageProfile, TrackId } from '../storage/types';

z.config({ jitless: true });

export type PlacementLevel = 'A0' | 'A1' | 'A2' | 'B1+' | 'B2' | 'C1' | 'C2';

export interface PlacementRungSpec {
  rungIndex: 1 | 2 | 3 | 4;
  durationLimitSec: 20 | 30 | 45 | 60;
  labelVi: string;
  promptHintVi: string;
}

export const PLACEMENT_RUNGS: ReadonlyArray<PlacementRungSpec> = [
  {
    rungIndex: 1,
    durationLimitSec: 20,
    labelVi: 'Nấc 1 · Chào hỏi & giới thiệu (20s)',
    promptHintVi: 'Nói tên, nghề nghiệp hoặc nơi sống trong 1–2 câu ngắn.',
  },
  {
    rungIndex: 2,
    durationLimitSec: 30,
    labelVi: 'Nấc 2 · Thói quen hằng ngày (30s)',
    promptHintVi: 'Kể bạn thường làm gì vào buổi sáng hoặc cuối tuần.',
  },
  {
    rungIndex: 3,
    durationLimitSec: 45,
    labelVi: 'Nấc 3 · Kể chuyện quá khứ (45s)',
    promptHintVi: 'Kể ngắn một trải nghiệm hoặc chuyến đi đáng nhớ gần đây.',
  },
  {
    rungIndex: 4,
    durationLimitSec: 60,
    labelVi: 'Nấc 4 · Ý kiến ngắn (60s)',
    promptHintVi: 'Nêu quan điểm và 1 lý do về thói quen học hoặc làm việc từ xa.',
  },
];

export interface PlacementTurnInput {
  rungIndex: 1 | 2 | 3 | 4;
  durationLimitSec: 20 | 30 | 45 | 60;
  transcript: string;
  activeSpeakingSec: number;
  hasAudioClip?: boolean;
}

export interface EvaluatePlacementParams {
  language: LanguageCode;
  targetProfile?: LanguageProfile;
  turns: PlacementTurnInput[];
  skipped: boolean;
  activeSpeakingSec: number;
  clips?: SelectedAudioClip[];
  apiKey?: string;
  modelId?: string;
  restClient?: Pick<GeminiRestClient, 'evaluateJson'>;
}

export interface PlacementOutcome {
  recommendedLevel: PlacementLevel;
  recommendedTrack: TrackId;
  recommendedBand: string;
  rationaleVi: string;
  usedRestCall: boolean;
  fallbackUsed?: boolean;
  warningCode?: 'LL-AUD-307';
}

const PlacementRestOutputSchema = z.object({
  recommendedLevel: z.enum(['A0', 'A1', 'A2', 'B1+', 'B2', 'C1', 'C2']),
  rationaleVi: z.string().min(1),
});

const PLACEMENT_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    recommendedLevel: { type: 'STRING', enum: ['A0', 'A1', 'A2', 'B1+', 'B2', 'C1', 'C2'] },
    rationaleVi: { type: 'STRING' },
  },
  required: ['recommendedLevel', 'rationaleVi'],
};

const BAND_MAPPING_BY_LANGUAGE: Record<
  string,
  Record<PlacementLevel, { track: TrackId; band: string }>
> = {
  en: {
    A0: { track: 'beginner', band: 'A0' },
    A1: { track: 'beginner', band: 'A1' },
    A2: { track: 'everyday', band: 'A2' },
    'B1+': { track: 'everyday', band: 'B1' },
    B2: { track: 'everyday', band: 'B2' },
    C1: { track: 'everyday', band: 'C1' },
    C2: { track: 'everyday', band: 'C2' },
  },
  zh: {
    A0: { track: 'beginner', band: 'A0' },
    A1: { track: 'beginner', band: 'HSK 1' },
    A2: { track: 'everyday', band: 'HSK 2' },
    'B1+': { track: 'everyday', band: 'HSK 4' },
    B2: { track: 'everyday', band: 'HSK 5' },
    C1: { track: 'everyday', band: 'HSK 6' },
    C2: { track: 'everyday', band: 'HSK 7' },
  },
  ja: {
    A0: { track: 'beginner', band: 'A0' },
    A1: { track: 'beginner', band: 'N5' },
    A2: { track: 'everyday', band: 'N4' },
    'B1+': { track: 'everyday', band: 'N3' },
    B2: { track: 'everyday', band: 'N2' },
    C1: { track: 'everyday', band: 'N1' },
    C2: { track: 'everyday', band: 'N1+' },
  },
  ko: {
    A0: { track: 'beginner', band: 'A0' },
    A1: { track: 'beginner', band: 'TOPIK 1' },
    A2: { track: 'everyday', band: 'TOPIK 2' },
    'B1+': { track: 'everyday', band: 'TOPIK 3' },
    B2: { track: 'everyday', band: 'TOPIK 5' },
    C1: { track: 'everyday', band: 'TOPIK 6' },
    C2: { track: 'everyday', band: 'TOPIK 6' },
  },
};

function coerceAllowedTrack(preferredTrack: TrackId, targetProfile?: LanguageProfile): TrackId {
  if (!targetProfile || targetProfile.availableTracks.length === 0) {
    return preferredTrack;
  }
  if (targetProfile.availableTracks.includes(preferredTrack)) {
    return preferredTrack;
  }
  return targetProfile.availableTracks[0];
}

function resolveTrackAndBand(
  language: LanguageCode,
  level: PlacementLevel,
  targetProfile?: LanguageProfile,
): { track: TrackId; band: string } {
  const normalizedLanguage = language.trim().toLowerCase();
  const builtin = BAND_MAPPING_BY_LANGUAGE[normalizedLanguage];
  if (builtin) {
    const mapped = builtin[level];
    return {
      track: coerceAllowedTrack(mapped.track, targetProfile),
      band: mapped.band,
    };
  }
  if (level === 'A0') {
    return {
      track: coerceAllowedTrack('beginner', targetProfile),
      band: targetProfile?.bandOptions[0] ?? 'A0',
    };
  }
  const preferredTrack: TrackId =
    level === 'A1' &&
    targetProfile?.availableTracks.includes('beginner') &&
    !targetProfile.availableTracks.includes('everyday')
      ? 'beginner'
      : 'everyday';
  const track = coerceAllowedTrack(preferredTrack, targetProfile);
  const options = targetProfile?.bandOptions ?? ['A0', 'A1', 'A2', 'B1'];
  if (options.includes(level)) {
    return { track, band: level };
  }
  const idx =
    level === 'A1'
      ? Math.min(1, options.length - 1)
      : level === 'A2'
        ? Math.min(2, options.length - 1)
        : level === 'B1+'
          ? Math.min(3, options.length - 1)
          : level === 'B2'
            ? Math.min(4, options.length - 1)
            : level === 'C1'
              ? Math.min(5, options.length - 1)
              : Math.min(6, options.length - 1);
  return { track, band: options[idx] ?? level };
}

function areEarlyStepsInsufficient(turns: PlacementTurnInput[]): boolean {
  if (turns.length === 0) {
    return true;
  }
  const earlyTurns = turns.filter((t) => t.rungIndex <= 2);
  if (earlyTurns.length === 0) {
    return true;
  }
  const earlyActiveSec = earlyTurns.reduce((sum, t) => sum + Math.max(0, t.activeSpeakingSec), 0);
  const earlyHasSpeechContent = earlyTurns.some(
    (t) => t.transcript.trim().length > 0 || Boolean(t.hasAudioClip),
  );
  return earlyActiveSec < 2 || !earlyHasSpeechContent;
}

function buildShortCircuitOutcome(
  params: EvaluatePlacementParams,
  reason: 'skipped' | 'insufficient',
): PlacementOutcome {
  const mapped = resolveTrackAndBand(params.language, 'A0', params.targetProfile);
  if (reason === 'skipped') {
    return {
      recommendedLevel: 'A0',
      recommendedTrack: mapped.track,
      recommendedBand: mapped.band,
      rationaleVi:
        'Bạn đã bỏ qua bài kiểm tra nhanh; hệ thống xếp lộ trình Beginner A0 để làm quen từng bước.',
      usedRestCall: false,
    };
  }
  return {
    recommendedLevel: 'A0',
    recommendedTrack: mapped.track,
    recommendedBand: mapped.band,
    rationaleVi:
      'Chưa ghi nhận đủ giọng nói ở Nấc 1–2 (< 2 giây). Hệ thống xếp bạn vào Beginner A0 kèm khung câu gợi ý.',
    usedRestCall: false,
    warningCode: 'LL-AUD-307',
  };
}

function buildPlacementPrompt(params: EvaluatePlacementParams): string {
  const turnsSummary = params.turns
    .map(
      (t) =>
        `Rung ${t.rungIndex} (limit ${t.durationLimitSec}s, active ${t.activeSpeakingSec.toFixed(1)}s): ${t.transcript.trim() || '(audio only / empty transcript)'}`,
    )
    .join('\n');

  return [
    `Assess the learner's Quick Placement speaking sample for language="${params.language}" (total activeSpeakingSec=${params.activeSpeakingSec.toFixed(1)}s).`,
    'Assign recommendedLevel strictly as one of: "A0" (cannot form basic phrases), "A1" (isolated memorized phrases), "A2" (simple everyday sentences), "B1+" (connected speech with past/opinion), "B2" (fluent varied structures and reasoning), "C1" (natural near-native nuance and idioms), or "C2" (effortless mastery).',
    'Write rationaleVi in concise, encouraging Vietnamese (1–2 sentences).',
    `Placement Turns:\n${turnsSummary}`,
  ].join('\n\n');
}

function estimateHeuristicPlacement(params: EvaluatePlacementParams): PlacementLevel {
  const combinedChars = params.turns.map((t) => t.transcript.trim()).join('').length;
  const maxRung = params.turns.length > 0 ? Math.max(...params.turns.map((t) => t.rungIndex)) : 1;
  const spokenRungsCount = params.turns.filter(
    (t) => t.activeSpeakingSec > 0 || Boolean(t.hasAudioClip),
  ).length;

  if (params.activeSpeakingSec >= 2 && combinedChars === 0) {
    if (params.activeSpeakingSec >= 45 && spokenRungsCount >= 3) {
      return 'B1+';
    }
    if (params.activeSpeakingSec >= 20 && spokenRungsCount >= 2) {
      return 'A2';
    }
    return 'A1';
  }

  if (params.activeSpeakingSec >= 25 && maxRung >= 3 && combinedChars >= 80) {
    return 'B1+';
  }
  if (params.activeSpeakingSec >= 10 && combinedChars >= 30) {
    return 'A2';
  }
  return 'A1';
}

/**
 * Evaluates 4-rung Quick Placement (`20s/30s/45s/60s`) per `FR-11` / `TC-37`.
 * Short-circuits locally to `'A0'` with `0` REST calls when skipped, `< 2s` speaking (`LL-AUD-307`),
 * or insufficient Steps 1–2 input.
 */
export async function evaluatePlacementResponse(
  params: EvaluatePlacementParams,
): Promise<PlacementOutcome> {
  if (params.skipped) {
    return buildShortCircuitOutcome(params, 'skipped');
  }
  if (params.activeSpeakingSec < 2 || areEarlyStepsInsufficient(params.turns)) {
    return buildShortCircuitOutcome(params, 'insufficient');
  }

  if (!params.restClient || !params.apiKey?.trim() || !params.modelId?.trim()) {
    const level = estimateHeuristicPlacement(params);
    const mapped = resolveTrackAndBand(params.language, level, params.targetProfile);
    return {
      recommendedLevel: level,
      recommendedTrack: mapped.track,
      recommendedBand: mapped.band,
      rationaleVi: `Ước lượng cục bộ từ ${params.activeSpeakingSec.toFixed(0)}s nói thực tế: đề xuất mức ${level}.`,
      usedRestCall: false,
      fallbackUsed: true,
    };
  }

  try {
    const raw = await params.restClient.evaluateJson<unknown>({
      apiKey: params.apiKey,
      modelId: params.modelId,
      promptText: buildPlacementPrompt(params),
      responseSchema: PLACEMENT_RESPONSE_SCHEMA,
      clips: params.clips,
    });
    const parsed = parseWithSchema(PlacementRestOutputSchema, raw, 'LL-EVAL-502');
    const mapped = resolveTrackAndBand(
      params.language,
      parsed.recommendedLevel,
      params.targetProfile,
    );
    return {
      recommendedLevel: parsed.recommendedLevel,
      recommendedTrack: mapped.track,
      recommendedBand: mapped.band,
      rationaleVi: parsed.rationaleVi,
      usedRestCall: true,
    };
  } catch (err) {
    if (err instanceof LingoAppError && err.code === 'LL-AUTH-102') {
      throw err;
    }
    const level = estimateHeuristicPlacement(params);
    const mapped = resolveTrackAndBand(params.language, level, params.targetProfile);
    return {
      recommendedLevel: level,
      recommendedTrack: mapped.track,
      recommendedBand: mapped.band,
      rationaleVi: `Không thể gọi Evaluator trực tuyến; ước lượng tạm mức ${level} dựa trên thời lượng nói.`,
      usedRestCall: true,
      fallbackUsed: true,
    };
  }
}
