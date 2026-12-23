/**
 * 이 파일이 하는 일
 * POST /api/agent/run 라우트입니다. 프리셋, 자유 원문, 공개 URL 중 하나를 받아 v2 수주 에이전트를 실행하고
 * 스텝별 Trace와 최종 브리프를 돌려줍니다. LLM 키가 없거나 호출이 실패하면 demo_fallback 결과를 돌려주며
 * 응답의 mode 필드로 정직하게 구분합니다. IP별 분당 요청 수 제한이 있고 저장은 하지 않습니다.
 * 필요한 환경변수: GROQ_API_KEY, GROQ_MODEL(선택), GEMINI_API_KEY(선택), GEMINI_MODEL(선택)
 */

import { NextResponse } from "next/server";
import { runAgent, validateAgentInput } from "@/lib/agent/run";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 8;
const hits = new Map<string, number[]>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((ts) => now - ts < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 500) {
    for (const [k, list] of hits) {
      if (list.every((ts) => now - ts > WINDOW_MS)) hits.delete(k);
    }
  }
  return false;
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "unknown";
}

export async function POST(request: Request) {
  if (rateLimited(clientKey(request))) {
    return NextResponse.json(
      { error: "RATE_LIMITED", message: "요청이 너무 많습니다. 1분 뒤 다시 시도해 주세요." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON", message: "요청 본문을 읽지 못했습니다." }, { status: 400 });
  }

  const validation = await validateAgentInput(body);
  if (!validation.ok || !validation.input) {
    return NextResponse.json(
      { error: validation.code ?? "INVALID_INPUT", message: validation.message ?? "입력을 확인해 주세요." },
      { status: 400 },
    );
  }

  try {
    const result = await runAgent(validation.input, validation.redactions ?? 0);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error: "AGENT_FAILED",
        message: "에이전트 실행 중 오류가 발생했습니다.",
        detail: error instanceof Error ? error.message.slice(0, 200) : undefined,
      },
      { status: 500 },
    );
  }
}
