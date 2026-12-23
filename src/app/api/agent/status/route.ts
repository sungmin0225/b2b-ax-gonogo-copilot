/**
 * 이 파일이 하는 일
 * GET /api/agent/status 라우트입니다. 화면이 LIVE AGENT 또는 DEMO FALLBACK 배지를 정확히 표시하도록
 * 현재 LLM 설정 상태(키 존재 여부와 모델 이름만, 키 값은 제외)와 도구 목록을 돌려줍니다.
 * 필요한 환경변수: GROQ_API_KEY, GROQ_MODEL(선택), GEMINI_API_KEY(선택), GEMINI_MODEL(선택)
 */

import { NextResponse } from "next/server";
import { resolveLlmStatus } from "@/lib/agent/llm";
import { AGENT_TOOL_CATALOG } from "@/lib/agent/tools";
import { MAX_AGENT_STEPS } from "@/lib/agent/loop";
import type { AgentStatusResponse } from "@/lib/agent/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const status = resolveLlmStatus();
  const url = new URL(request.url);
  const probe: { groq?: string; gemini?: string } = {};
  if (url.searchParams.get("probe") === "1") {
    const safe = (text: string) => text.replace(/AIza[0-9A-Za-z_-]{10,}|gsk_[0-9A-Za-z]{10,}/g, "[redacted]").slice(0, 240);
    if (process.env.GROQ_API_KEY) {
      try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, "content-type": "application/json" },
          body: JSON.stringify({ model: status.groqModel, messages: [{ role: "user", content: "ping" }], max_completion_tokens: 8 }),
          signal: AbortSignal.timeout(12000),
        });
        probe.groq = res.ok ? "ok" : `${res.status} ${safe((await res.text()).slice(0, 240))}`;
      } catch (error) {
        probe.groq = `fetch_error ${safe(error instanceof Error ? error.message : String(error))}`;
      }
    } else probe.groq = "missing_key";
    if (process.env.GEMINI_API_KEY) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(status.geminiModel)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "ping" }] }], generationConfig: { maxOutputTokens: 8 } }),
          signal: AbortSignal.timeout(12000),
        });
        probe.gemini = res.ok ? "ok" : `${res.status} ${safe((await res.text()).slice(0, 240))}`;
      } catch (error) {
        probe.gemini = `fetch_error ${safe(error instanceof Error ? error.message : String(error))}`;
      }
    } else probe.gemini = "missing_key";
  }
  const body: AgentStatusResponse = {
    mode: status.mode,
    provider: status.provider,
    model: status.model,
    maxSteps: MAX_AGENT_STEPS,
    tools: AGENT_TOOL_CATALOG,
    reason: status.reason,
  };
  return NextResponse.json(url.searchParams.get("probe") === "1" ? { ...body, probe } : body);
}
