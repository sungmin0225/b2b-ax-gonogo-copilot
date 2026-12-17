/**
 * 이 파일이 하는 일
 * POST /api/simulate 라우트입니다. 후보 목록과 판정별 기본 확률을 받아 확정 매출, 가중 파이프라인,
 * 달성률, 초과 공수, 조합 추천을 돌려줍니다. 저장은 하지 않습니다.
 * 필요한 환경변수: 없음
 */

import { NextResponse } from "next/server";
import { analyzeAllSamples } from "@/lib/engine/analyze";
import { simulate } from "@/lib/engine/simulate";
import { staff } from "@/lib/data/staff";
import { confirmedProjects } from "@/lib/data/references";
import { PROBABILITY_DEFAULTS } from "@/lib/data/dictionaries";
import type { SimulationCandidate } from "@/lib/types";

interface SimulateBody {
  candidates?: { rfpId: string; included: boolean; approved: boolean; probability?: number }[];
  probabilityDefaults?: { GO: number; CONDITIONAL: number; NO_GO: number };
}

export async function POST(request: Request) {
  let body: SimulateBody;
  try {
    body = (await request.json()) as SimulateBody;
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }
  const analyses = analyzeAllSamples();
  const defaults = body.probabilityDefaults ?? PROBABILITY_DEFAULTS;
  const candidates: SimulationCandidate[] = (body.candidates ?? []).map((item: { rfpId: string; included: boolean; approved: boolean; probability?: number }) => ({
    rfpId: item.rfpId,
    included: item.included,
    approved: item.approved,
    probability:
      typeof item.probability === "number"
        ? item.probability
        : analyses[item.rfpId]?.verdict.label === "GO"
          ? defaults.GO
          : analyses[item.rfpId]?.verdict.label === "CONDITIONAL"
            ? defaults.CONDITIONAL
            : defaults.NO_GO,
    verdict: analyses[item.rfpId]?.verdict.label ?? "NO_GO",
  }));

  const result = simulate(
    { candidates, probabilityDefaults: defaults, decisions: {} },
    { analyses, staff, confirmed: confirmedProjects },
  );
  return NextResponse.json(result);
}
