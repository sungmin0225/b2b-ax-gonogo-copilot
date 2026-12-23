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

export async function GET() {
  const status = resolveLlmStatus();
  const body: AgentStatusResponse = {
    mode: status.mode,
    provider: status.provider,
    model: status.model,
    maxSteps: MAX_AGENT_STEPS,
    tools: AGENT_TOOL_CATALOG,
    reason: status.reason,
  };
  return NextResponse.json(body);
}
