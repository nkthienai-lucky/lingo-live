import { z } from 'zod';
import {
  DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  resolveModelFallbackCandidates,
  runWithEvalModelFallback,
} from '../../core/gemini/modelFallback';
import type { GeminiRestClient } from '../../core/gemini/RestClient';
import { stripJaRubyAnnotations } from '../../core/languages/JaRubyParser';
import type { LanguageCode, RetellPassage, ScenarioPack } from '../../core/storage/types';
import {
  clearTimer,
  commitAiDraftTurn,
  ensureActiveUserTurn,
  finalizeActiveUserTurn,
  syncMicGate,
  transitionReadySubState,
} from '../sessionStateOps';
import type { SessionRuntime, SessionRuntimeDeps } from '../sessionTypes';

const RETELL_GENERATE_TIMEOUT_MS = 8_000;

const RetellPassagePayloadSchema = z.object({
  titleVi: z.string().min(1).optional(),
  storyText: z.string().min(10),
  keyPoints: z.array(z.string().min(1)).min(2).max(5),
});

const RETELL_PASSAGE_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    titleVi: { type: 'STRING' },
    storyText: { type: 'STRING' },
    keyPoints: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['storyText', 'keyPoints'],
};

const OFFLINE_RETELL_TEMPLATES: Record<string, { basic: RetellPassage; advanced: RetellPassage }> =
  {
    en: {
      basic: {
        titleVi: 'Buổi sáng bị lỡ tàu điện',
        storyText:
          'Yesterday morning, Minh woke up ten minutes late because his alarm did not ring. He ran to the station, but the 8:15 train had already left. Instead of panicking, he took a bus to the city center and texted his manager on the way. He arrived only five minutes after the meeting started and still presented his slides clearly.',
        keyPoints: [
          'Minh dậy muộn 10 phút vì chuông báo thức không reo',
          'Anh ấy bị lỡ chuyến tàu lúc 8:15',
          'Minh bắt xe buýt thay thế và nhắn tin báo quản lý',
          'Anh ấy đến muộn 5 phút nhưng vẫn thuyết trình tốt',
        ],
      },
      advanced: {
        titleVi: 'Thỏa thuận gia hạn dự án phần mềm',
        storyText:
          'During Friday’s client review, our product team discovered a latency spike in the payment webhook under peak load. Rather than rushing an untested patch into production, the engineering lead proposed a 48-hour freeze with automated rollback checks. Although the client initially worried about the launch date, seeing the clear risk mitigation plan convinced them to approve the short extension.',
        keyPoints: [
          'Đội sản phẩm phát hiện lỗi tăng độ trễ webhook thanh toán khi tải cao',
          'Trưởng nhóm kỹ thuật đề xuất đóng băng 48 giờ thay vì vá vội',
          'Kế hoạch có kiểm tra tự động và cơ chế rollback',
          'Khách hàng đồng ý gia hạn ngắn sau khi xem phương án giảm rủi ro',
        ],
      },
    },
    zh: {
      basic: {
        titleVi: 'Cuối tuần đổi lịch hẹn quán trà',
        storyText:
          '星期六上午下起了大雨，小李和朋友本来约好去公园散步。因为路上堵车，他们临时决定改去地铁站旁边的一家安静茶馆。两个人一边喝热茶，一边聊下个月的旅行计划，过得非常开心。',
        keyPoints: [
          'Sáng thứ Bảy trời mưa to',
          'Tiểu Lý và bạn đổi kế hoạch từ công viên sang quán trà gần ga tàu điện',
          'Hai người uống trà nóng và bàn kế hoạch du lịch tháng tới',
        ],
      },
      advanced: {
        titleVi: 'Điều chỉnh quy trình giao hàng',
        storyText:
          '由于近期订单量增长了百分之三十，仓库在高峰时段出现了打包延迟。运营团队重新调整了早班和晚班的交接时间，并把热销商品提前摆放在打包台附近。两周后，平均发货时间缩短了一半，客户投诉也明显减少。',
        keyPoints: [
          'Đơn hàng tăng 30% gây chậm đóng gói giờ cao điểm',
          'Đội vận hành điều chỉnh giờ bàn giao ca sáng và ca tối',
          'Hàng bán chạy được đặt sẵn gần bàn đóng gói',
          'Sau hai tuần thời gian giao trung bình giảm một nửa',
        ],
      },
    },
    ja: {
      basic: {
        titleVi: 'Quên ô ở quán cà phê',
        storyText:
          '{昨日|きのう}の{夕方|ゆうがた}、{田中|たなか}さんは{駅|えき}の{近|ちか}くのカフェで{本|ほん}を{読|よ}んでいました。{店|みせ}を{出|で}るときに{急|いそ}いでいたので、{傘|かさ}をテーブルの{横|よこ}に{忘|わす}れてしまいました。{五分|ごふん}ほど{歩|ある}いてから{気|き}づいて{戻|もど}ると、{店員|てんいん}さんがカウンターで{大切|たいせつ}に{預|あず}かってくれていました。',
        keyPoints: [
          'Chiều hôm qua anh Tanaka đọc sách ở quán cà phê gần ga',
          'Vì vội lúc rời quán nên anh quên chiếc ô cạnh bàn',
          'Đi bộ khoảng 5 phút mới nhớ ra và quay lại',
          'Nhân viên quán đã giữ giúp cẩn thận ở quầy',
        ],
      },
      advanced: {
        titleVi: 'Đề xuất cải tiến cuộc họp tuần',
        storyText:
          '{先週|せんしゅう}の{定例|ていれい}{会議|かいぎ}では、{報告|ほうこく}が{長|なが}くなって{議論|ぎろん}の{時間|じかん}が{不足|ふそく}しました。そこで{佐藤|さとう}さんは、{事前|じぜん}に{共有|きょうゆう}ドキュメントへ{進捗|しんちょく}をまとめ、{会議|かいぎ}では{課題|かだい}の{解決|かいけつ}だけに{集中|しゅうちゅう}する{方法|ほうほう}を{提案|ていあん}しました。その結果、{会議|かいぎ}{時間|じかん}が{三十分|さんじゅっぷん}に{短縮|たんしゅく}され、{決定|けってい}もスムーズになりました。',
        keyPoints: [
          'Cuộc họp tuần trước báo cáo dài khiến thiếu thời gian thảo luận',
          'Sato đề xuất cập nhật tiến độ trước vào tài liệu chung',
          'Trong cuộc họp chỉ tập trung giải quyết các vấn đề tồn đọng',
          'Thời lượng họp giảm còn 30 phút và ra quyết định nhanh hơn',
        ],
      },
    },
    ko: {
      basic: {
        titleVi: 'Tìm lại ví bị rơi trên xe buýt',
        storyText:
          '어제 아침 지민 씨는 출근길 버스에서 내린 뒤에 지갑이 없어진 것을 알았습니다. 곧바로 버스 회사에 전화를 걸어 탄 시간과 좌석 위치를 설명했습니다. 다행히 기사님이 종점에서 지갑을 찾아 보관해 주셔서 점심시간에 무사히 돌려받았습니다.',
        keyPoints: [
          'Sáng hôm qua Jimin phát hiện mất ví sau khi xuống xe buýt đi làm',
          'Cô gọi ngay cho hãng xe buýt báo giờ đi và vị trí ghế ngồi',
          'Tài xế tìm thấy ví ở bến cuối và giữ giúp',
          'Cô nhận lại ví nguyên vẹn vào giờ nghỉ trưa',
        ],
      },
      advanced: {
        titleVi: 'Thử nghiệm làm việc linh hoạt theo nhóm',
        storyText:
          '우리 부서는 석 달 동안 오전 집중 근무 시간과 유연 출퇴근 제도를 함께 시범 운영했습니다. 처음에는 팀 간 협업이 느려질까 걱정했지만, 매일 아침 짧은 온라인 체크인을 도입하면서 소통 공백을 줄였습니다. 시범 기간이 끝난 뒤 직원 만족도와 프로젝트 마감 준수율이 모두 높아졌습니다.',
        keyPoints: [
          'Phòng ban thử nghiệm giờ làm tập trung buổi sáng và giờ linh hoạt trong 3 tháng',
          'Ban đầu lo ngại chậm phối hợp giữa các nhóm',
          'Áp dụng check-in trực tuyến ngắn mỗi sáng để giữ liên lạc',
          'Kết quả tăng cả mức độ hài lòng nhân viên lẫn tỷ lệ đúng hạn',
        ],
      },
    },
  };

function isFoundationalBand(targetBand: string): boolean {
  const upper = targetBand.toUpperCase();
  return (
    upper.includes('A0') ||
    upper.includes('A1') ||
    upper.includes('A2') ||
    upper.includes('HSK 1') ||
    upper.includes('HSK 2') ||
    upper.includes('N5') ||
    upper.includes('N4') ||
    upper.includes('TOPIK 1') ||
    upper.includes('TOPIK 2')
  );
}

/** Returns a concise static offline `RetellPassage` tailored to `language` and `targetBand`. */
export function buildStaticRetellPassage(
  language: LanguageCode,
  targetBand: string,
  scenario?: ScenarioPack | null,
): RetellPassage {
  const templates = OFFLINE_RETELL_TEMPLATES[language] ?? OFFLINE_RETELL_TEMPLATES.en;
  const base = isFoundationalBand(targetBand) ? templates.basic : templates.advanced;
  return {
    titleVi: scenario?.titleVi ? `${base.titleVi} · ${scenario.titleVi}` : base.titleVi,
    storyText: base.storyText,
    keyPoints: [...base.keyPoints],
  };
}

export interface PrepareRetellPassageOptions {
  language: LanguageCode;
  targetBand: string;
  scenario?: ScenarioPack | null;
  providedPassage?: RetellPassage;
  apiKey?: string;
  evalModelId?: string;
  discoveredEvalModels?: ReadonlyArray<string>;
  restClient?: Pick<GeminiRestClient, 'evaluateJson'>;
  isOnline?: boolean;
}

/**
 * Prepares a `RetellPassage` (`storyText` + `3–4 keyPoints`) via Gemini 4 Flash when online,
 * or falls back seamlessly to curated level-matched static templates when offline/rate-limited.
 */
export async function prepareRetellPassage(
  opts: PrepareRetellPassageOptions,
): Promise<{ passage: RetellPassage; fallbackUsed: boolean }> {
  if (
    opts.providedPassage &&
    opts.providedPassage.storyText.trim().length > 0 &&
    opts.providedPassage.keyPoints.length > 0
  ) {
    return { passage: opts.providedPassage, fallbackUsed: false };
  }

  const online =
    opts.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
  if (!online || !opts.apiKey?.trim() || !opts.restClient) {
    return {
      passage: buildStaticRetellPassage(opts.language, opts.targetBand, opts.scenario),
      fallbackUsed: true,
    };
  }

  const evalCandidates = resolveModelFallbackCandidates(
    opts.evalModelId,
    opts.discoveredEvalModels ?? [],
    3,
    DEFAULT_GEMINI4_EVAL_FALLBACK_MODEL,
  );
  const topicNote = opts.scenario?.titleVi ? `Topic context: "${opts.scenario.titleVi}".` : '';
  const jaRule =
    opts.language === 'ja'
      ? ' Annotate Kanji in storyText using {kanji|kana} notation with one "|" per brace.'
      : '';
  const promptText = [
    `Generate a short realistic 4-5 sentence story in language "${opts.language}" calibrated for proficiency band "${opts.targetBand}" for a Listen & Retell speaking exercise.${topicNote}${jaRule}`,
    'Return JSON with titleVi (concise Vietnamese title), storyText (pure target-language story), and keyPoints (3-4 concise Vietnamese bullet points summarizing the core facts).',
  ].join('\n');

  try {
    const { result } = await runWithEvalModelFallback(evalCandidates, (modelId) =>
      opts.restClient!.evaluateJson<unknown>({
        apiKey: opts.apiKey!,
        modelId,
        promptText,
        responseSchema: RETELL_PASSAGE_RESPONSE_SCHEMA,
        timeoutMs: RETELL_GENERATE_TIMEOUT_MS,
        retryOnTimeout: false,
      }),
    );
    const parsed = RetellPassagePayloadSchema.safeParse(result);
    if (parsed.success) {
      return {
        passage: {
          ...(parsed.data.titleVi ? { titleVi: parsed.data.titleVi } : {}),
          storyText: parsed.data.storyText.trim(),
          keyPoints: parsed.data.keyPoints.map((kp) => kp.trim()).filter(Boolean),
        },
        fallbackUsed: false,
      };
    }
  } catch {
    // Graceful offline / 429 / 503 fallback to static templates
  }

  return {
    passage: buildStaticRetellPassage(opts.language, opts.targetBand, opts.scenario),
    fallbackUsed: true,
  };
}

/** Ticks `retellState.elapsedSec` once per second while the learner retells (not while paused). */
function startRetellElapsedInterval(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
  }
  rt.monologueTimer = setInterval(() => {
    if (rt.seq !== deps.getActiveSeq() || rt.isEnding || rt.intentionalDisconnect) {
      clearRetellElapsedInterval(rt);
      return;
    }
    const state = deps.get();
    if (state.retellState?.phase !== 'user_retell') {
      clearRetellElapsedInterval(rt);
      return;
    }
    if (state.isMicPaused || state.sessionState !== 'Ready') {
      return;
    }
    deps.set((prev) => ({
      retellState: prev.retellState
        ? { ...prev.retellState, elapsedSec: (prev.retellState.elapsedSec ?? 0) + 1 }
        : null,
    }));
  }, 1_000);
}

function clearRetellElapsedInterval(rt: SessionRuntime): void {
  if (rt.monologueTimer !== null) {
    clearInterval(rt.monologueTimer);
    rt.monologueTimer = null;
  }
}

/** Sends Phase 1 (`listen_story`) `<read_aloud>` story prompt or replays cached story audio. */
export function replayRetellStoryOps(
  deps: SessionRuntimeDeps,
  rt: SessionRuntime,
  rate?: 0.85 | 1.0,
): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'retell' || !state.retellState) {
    return;
  }
  if (state.retellState.phase !== 'listen_story') {
    return;
  }

  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.adapters.audio.setMicGate(false);
  rt.adapters.audio.flushPlayback();
  rt.adapters.audio.setPlaybackRate(rate ?? state.slowModeRate);

  const cachedChunks = rt.retellStoryCacheTurnId
    ? rt.aiCache.getTurnChunks(rt.retellStoryCacheTurnId)
    : null;
  if (cachedChunks && cachedChunks.length > 0) {
    rt.replayingAi = true;
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ReadingPrompt', {
      isPttPressed: false,
    });
    for (const chunk of cachedChunks) {
      rt.adapters.audio.enqueuePlaybackPcm24k(chunk);
    }
    if (!rt.adapters.audio.isPlaying()) {
      rt.replayingAi = false;
      rt.adapters.audio.setPlaybackRate(deps.get().slowModeRate);
      transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
      syncMicGate(deps.get, rt);
    }
    return;
  }

  rt.replayingAi = false;
  rt.aiTurnActive = false;
  rt.aiAudioLock = false;
  rt.pendingTurnComplete = false;
  rt.aiCache.discardCurrentTurn();
  rt.awaitingRetellStory = true;
  rt.retellStoryTurnOpen = true;

  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'ReadingPrompt', {
    isPttPressed: false,
  });

  const spokenStory = stripJaRubyAnnotations(state.retellState.passage.storyText);
  const isIdle = !rt.aiAudioLock && !rt.adapters.audio.isPlaying();
  const sent = rt.wsClient.sendClientContent(
    [
      {
        role: 'user',
        parts: [{ text: `<read_aloud>${spokenStory}</read_aloud>` }],
      },
    ],
    true,
    isIdle,
  );
  if (!sent) {
    rt.awaitingRetellStory = false;
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
    syncMicGate(deps.get, rt);
  }
}

/** Starts Phase 1 (`listen_story`) when a `retell` session enters `Ready`. */
export function startRetellSession(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  replayRetellStoryOps(deps, rt);
}

/** Handles post-playback drain completion for `retell` Phase 1 (`listen_story`) and Phase 3 (`qa`). */
export function onRetellAiDrainComplete(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'retell' || !state.retellState) {
    return;
  }
  if (rt.awaitingRetellStory) {
    rt.awaitingRetellStory = false;
  }
  rt.adapters.audio.setPlaybackRate(state.slowModeRate);
  const nextSub =
    state.retellState.phase === 'qa' && state.isPttPressed ? 'UserSpeaking' : 'Listening';
  transitionReadySubState(deps.set, deps.get, rt.nowFn, nextSub);
  syncMicGate(deps.get, rt);
}

/** Phase 2 (`user_retell`): unlocks mic and sends `activityStart` for 60–90s continuous retell. */
export function startRetellSpeakingOps(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'retell' || !state.retellState) {
    return;
  }
  if (state.retellState.phase !== 'listen_story') {
    return;
  }

  rt.drainTimer = clearTimer(rt.drainTimer);
  rt.silenceNudgeTimer = clearTimer(rt.silenceNudgeTimer);
  rt.awaitingRetellStory = false;
  rt.replayingAi = false;
  rt.aiAudioLock = false;
  rt.aiTurnActive = false;
  rt.pendingTurnComplete = false;
  rt.adapters.audio.flushPlayback();
  // The story may still be streaming when the learner starts retelling (`UX-MODE-17` (a)): commit
  // the draft now so it counts as a story turn below instead of surfacing later as a Q&A turn.
  commitAiDraftTurn(deps, rt);

  deps.set((prev) => ({
    isMicPaused: false,
    isPttPressed: false,
    retellState: prev.retellState
      ? {
          ...prev.retellState,
          phase: 'user_retell',
          isSpeakingRetell: true,
          storyTurnCount: prev.turns.filter((turn) => turn.speaker === 'ai').length,
          elapsedSec: 0,
        }
      : null,
  }));
  ensureActiveUserTurn(deps.get, rt);
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
  syncMicGate(deps.get, rt);
  rt.wsClient.sendActivityStart();
  startRetellElapsedInterval(deps, rt);
}

/** Phase 2 -> Phase 3 (`qa`): locks mic, sends `activityEnd`, finalizes retell turn, awaits AI Q&A. */
export function finishRetellSpeakingOps(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (state.sessionState !== 'Ready' || state.activeMode !== 'retell' || !state.retellState) {
    return;
  }
  if (state.retellState.phase !== 'user_retell') {
    return;
  }

  clearRetellElapsedInterval(rt);
  rt.adapters.audio.setMicGate(false);
  rt.wsClient.sendActivityEnd();
  finalizeActiveUserTurn(deps, rt);

  const keyPointsHint = state.retellState.passage.keyPoints
    .slice(0, 4)
    .map((kp, idx) => `(${idx + 1}) ${kp}`)
    .join('; ');
  rt.wsClient.sendClientContent(
    [
      {
        role: 'user',
        parts: [
          {
            text: `[Phase 3 Q&A transition] The learner finished retelling. Ask 1–2 concise keypoint verification questions strictly in ${state.activeLanguage}${keyPointsHint ? ` covering: ${keyPointsHint}` : ''}. Do NOT switch to Vietnamese.`,
          },
        ],
      },
    ],
    true,
    true,
  );

  deps.set((prev) => ({
    isPttPressed: false,
    retellState: prev.retellState
      ? {
          ...prev.retellState,
          phase: 'qa',
          isSpeakingRetell: false,
        }
      : null,
  }));
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'WaitingAI');
}

/** Records completion of a Phase 3 (`qa`) PTT answer turn. */
export function onRetellQaUserTurnFinished(deps: SessionRuntimeDeps): void {
  deps.set((prev) => ({
    retellState: prev.retellState
      ? {
          ...prev.retellState,
          qaTurnsCompleted: prev.retellState.qaTurnsCompleted + 1,
        }
      : null,
  }));
}

/** Restores `retell` phase and mic gate cleanly after WebSocket reconnect. */
export function resumeRetellAfterReconnect(deps: SessionRuntimeDeps, rt: SessionRuntime): void {
  const state = deps.get();
  if (!state.retellState) {
    return;
  }
  rt.awaitingRetellStory = false;
  if (state.retellState.phase === 'user_retell' && state.retellState.isSpeakingRetell) {
    ensureActiveUserTurn(deps.get, rt);
    transitionReadySubState(deps.set, deps.get, rt.nowFn, 'UserSpeaking');
    syncMicGate(deps.get, rt);
    rt.wsClient.sendActivityStart();
    startRetellElapsedInterval(deps, rt);
    return;
  }
  transitionReadySubState(deps.set, deps.get, rt.nowFn, 'Listening');
  syncMicGate(deps.get, rt);
}
