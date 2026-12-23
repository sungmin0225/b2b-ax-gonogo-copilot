/**
 * 이 파일이 하는 일
 * POST /api/agent/run이 부르는 조립 함수입니다. 입력을 검사하고 민감정보를 마스킹한 뒤,
 * LLM 키가 있으면 실제 tool calling 루프(runAgentLoop)를, 없거나 호출이 실패하면 demo_fallback을 실행합니다.
 * 무료 LLM 호출 외에 비용이 드는 동작이나 외부 전송은 없습니다.
 * 필요한 환경변수: GROQ_API_KEY, GEMINI_API_KEY (llm.ts가 읽음)
 */

import type { AgentRunInput, AgentRunResult } from "@/lib/agent/types";
import { createLlmRuntime, type LlmEnv } from "@/lib/agent/llm";
import { runAgentLoop } from "@/lib/agent/loop";
import { runDemoAgent } from "@/lib/agent/demo";
import { getAgentPreset } from "@/lib/agent/presets";
import { getRfp } from "@/lib/data/rfps";
import { redactSensitive } from "@/lib/agent/redact";
import { validatePublicUrl } from "@/lib/agent/ssrf";

export const MAX_RAW_TEXT_LENGTH = 12_000;
export const MIN_RAW_TEXT_LENGTH = 80;

export interface InputValidation {
  ok: boolean;
  code?: string;
  message?: string;
  input?: AgentRunInput;
  redactions?: number;
}

export async function validateAgentInput(body: unknown): Promise<InputValidation> {
  if (!body || typeof body !== "object") {
    return { ok: false, code: "INVALID_JSON", message: "요청 본문이 비어 있습니다." };
  }
  const raw = body as Record<string, unknown>;
  const presetId = typeof raw.presetId === "string" ? raw.presetId.trim() : "";
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  const rawText = typeof raw.rawText === "string" ? raw.rawText.trim() : "";

  if (presetId) {
    if (!getAgentPreset(presetId) && !getRfp(presetId)) {
      return { ok: false, code: "UNKNOWN_PRESET", message: `알 수 없는 프리셋입니다: ${presetId}` };
    }
    return { ok: true, input: { presetId }, redactions: 0 };
  }
  if (url) {
    const check = await validatePublicUrl(url);
    if (!check.ok) {
      return { ok: false, code: "URL_BLOCKED", message: check.reason ?? "허용되지 않는 URL입니다." };
    }
    return { ok: true, input: { url }, redactions: 0 };
  }
  if (rawText) {
    if (rawText.length < MIN_RAW_TEXT_LENGTH) {
      return { ok: false, code: "TEXT_TOO_SHORT", message: `공고 원문이 너무 짧습니다. 최소 ${MIN_RAW_TEXT_LENGTH}자 이상 입력해 주세요.` };
    }
    if (rawText.length > MAX_RAW_TEXT_LENGTH) {
      return { ok: false, code: "TEXT_TOO_LONG", message: `공고 원문은 ${MAX_RAW_TEXT_LENGTH.toLocaleString()}자까지 입력할 수 있습니다.` };
    }
    const redacted = redactSensitive(rawText);
    return { ok: true, input: { rawText: redacted.text }, redactions: redacted.count };
  }
  return { ok: false, code: "INPUT_REQUIRED", message: "프리셋을 고르거나 공고 원문, 공개 URL 중 하나를 입력해 주세요." };
}

function newRunId(): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `run_${Date.now().toString(36)}_${random}`;
}

export async function runAgent(input: AgentRunInput, redactions: number, env: LlmEnv = process.env as LlmEnv): Promise<AgentRunResult> {
  const runId = newRunId();
  const runtime = createLlmRuntime(env);
  if (runtime.status.mode === "live" && runtime.caller) {
    try {
      const result = await runAgentLoop({
        input,
        caller: runtime.caller,
        provider: runtime.status.provider,
        model: runtime.status.model,
        ...(runtime.status.reason ? { fallbackReason: runtime.status.reason } : {}),
        runId,
        redactions,
      });
      const used = runtime.getLastUsed();
      if (used.provider !== result.provider || used.model !== result.model) {
        return {
          ...result,
          provider: used.provider,
          model: used.model,
          fallbackReason:
            used.provider === "gemini" && runtime.status.provider === "groq"
              ? "Groq 무료 등급의 분당 토큰 한도 도달로 이후 스텝은 Gemini 폴백으로 실행했습니다."
              : result.fallbackReason,
        };
      }
      return result;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const demo = await runDemoAgent(input, {
        runId,
        redactions,
        fallbackReason: `LLM 호출 실패로 demo_fallback으로 전환했습니다: ${reason.slice(0, 1100)}`,
      });
      return demo;
    }
  }
  return runDemoAgent(input, {
    runId,
    redactions,
    fallbackReason: runtime.status.reason ?? "LLM 키가 설정되지 않아 demo_fallback으로 실행했습니다.",
  });
}
