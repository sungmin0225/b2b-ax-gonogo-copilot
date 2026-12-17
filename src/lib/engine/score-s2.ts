/**
 * 이 파일이 하는 일
 * 6.4 S2 실적 적합 25점입니다. 최근 3년 인정 실적 중 RFP 유사 태그가 겹치는 실적을 세어
 * 건수점(0~18), 초과 보유 보너스(0~2), 최근성 보너스(0~2), 단일 금액 미달 감점(−10)을 적용합니다.
 * 필요한 환경변수: 없음
 */

import type { Company, Requirement, ScoreDetail } from "@/lib/types";

export interface S2Result {
  score: number;
  matchedRefIds: string[];
  countScore: number;
  bonus: number;
  recency: number;
  amountPenalty: number;
  requiredCount: number;
  maxAmount: number;
  details: ScoreDetail[];
}

interface RefLike {
  id: string;
  client: string;
  amount: number;
  end: string;
  taskTags: string[];
  industry: string;
}

function recognitionStart(baseDate: string, years: number): string {
  return `${Number(baseDate.slice(0, 4)) - years}-01-01`;
}

export function scoreS2(requirements: Requirement[], references: RefLike[], company: Company): S2Result {
  const req = requirements.find((r) => r.kind === "reference");
  if (!req) {
    return {
      score: 0,
      matchedRefIds: [],
      countScore: 0,
      bonus: 0,
      recency: 0,
      amountPenalty: 0,
      requiredCount: 0,
      maxAmount: 0,
      details: [],
    };
  }
  const tags = req.params.tags ?? [];
  const startDate = recognitionStart(company.baseDate, req.params.years ?? 3);
  const matched = references.filter(
    (ref) => ref.end >= startDate && tags.some((tag) => ref.taskTags.includes(tag) || ref.industry === tag),
  );
  const requiredCount = req.params.count ?? 1;
  const countScore = Math.round(18 * Math.min(1, matched.length / requiredCount));
  const bonus = matched.length > requiredCount ? 2 : 0;
  const latestYear = matched.reduce((max, ref) => Math.max(max, Number(ref.end.slice(0, 4))), 0);
  const recency = latestYear >= 2025 ? 2 : latestYear === 2024 ? 1 : 0;
  const maxAmount = matched.reduce((max, ref) => Math.max(max, ref.amount), 0);
  const minSingle = req.params.minSingle;
  const amountPenalty =
    typeof minSingle === "number" && maxAmount < minSingle && req.status !== "met" ? -10 : 0;
  const score = Math.max(0, Math.min(25, countScore + bonus + recency + amountPenalty));

  const details: ScoreDetail[] = [
    {
      axis: "역량과 레퍼런스",
      item: "유사 실적 건수",
      clauseRef: req.clauseRef,
      companyValue:
        matched.length > 0
          ? matched.map((ref) => `${ref.id} ${ref.amount}억`).join(", ")
          : "유사 실적 없음",
      gap: matched.length >= requiredCount ? "충족" : `${requiredCount}건 중 ${matched.length}건`,
      score: `S2 ${countScore + bonus + recency}`,
    },
  ];
  if (typeof minSingle === "number") {
    details.push({
      axis: "역량과 레퍼런스",
      item: "단일 실적 금액",
      clauseRef: req.clauseRef,
      companyValue: `최대 ${maxAmount.toFixed(1)}억`,
      gap:
        maxAmount >= minSingle
          ? "충족"
          : `${(minSingle - maxAmount).toFixed(1)}억 부족 (${Math.round((maxAmount / minSingle) * 100)}%)`,
      score: amountPenalty < 0 ? "S2 −10" : "충족",
    });
  }

  return {
    score,
    matchedRefIds: matched.map((ref) => ref.id),
    countScore,
    bonus,
    recency,
    amountPenalty,
    requiredCount,
    maxAmount,
    details,
  };
}
