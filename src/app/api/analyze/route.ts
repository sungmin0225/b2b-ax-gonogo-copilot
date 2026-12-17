/**
 * 이 파일이 하는 일
 * POST /api/analyze 라우트입니다. 샘플 ID 또는 텍스트를 받아 엔진 결과 요약을 돌려줍니다.
 * 화면은 엔진을 브라우저에서 직접 호출하고, 이 라우트는 외부 확인과 테스트용 얇은 계층입니다.
 * 필요한 환경변수: 없음
 */

import { NextResponse } from "next/server";
import type { AnalysisResult } from "@/lib/types";
import { analyzeSample, analyzeText } from "@/lib/engine/analyze";
import { getRfp } from "@/lib/data/rfps";

interface AnalyzeBody {
  sampleId?: string | null;
  rawText?: string | null;
  kind?: "rfp" | "inquiry";
}

export async function POST(request: Request) {
  let body: AnalyzeBody;
  try {
    body = (await request.json()) as AnalyzeBody;
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  if (body.sampleId) {
    if (!getRfp(body.sampleId)) return NextResponse.json({ error: "SAMPLE_NOT_FOUND" }, { status: 404 });
    const analysis = analyzeSample(body.sampleId);
    if (!analysis) return NextResponse.json({ error: "SAMPLE_NOT_FOUND" }, { status: 404 });
    return NextResponse.json(toResponse(analysis));
  }

  const text = (body.rawText ?? "").trim();
  if (text.length < 200) {
    return NextResponse.json({ error: "TEXT_TOO_SHORT", length: text.length }, { status: 400 });
  }
  const analysis = analyzeText(text, body.kind ?? "rfp");
  return NextResponse.json(toResponse(analysis));
}

function toResponse(analysis: AnalysisResult) {
  return {
    rfpId: analysis.rfpId,
    confidence: analysis.confidence,
    cost: {
      totalCost: analysis.cost.totalCost,
      margin: analysis.cost.margin,
      marginRate: analysis.cost.marginRate,
      totalMM: analysis.cost.totalMM,
    },
    scores: analysis.scores,
    risks: analysis.risks.map((risk) => risk.id),
    verdict: {
      label: analysis.verdict.label,
      rule: analysis.verdict.rule,
      resolvableGaps: analysis.verdict.resolvableGaps,
      overloadMM: analysis.verdict.overloadMM,
    },
    discovery: analysis.discovery.map((question) => ({
      id: question.id,
      text: question.text,
      priority: question.priority,
    })),
    missing: analysis.missing,
    hash: analysis.hash,
  };
}
