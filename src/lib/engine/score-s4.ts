/**
 * 이 파일이 하는 일
 * 6.6 S4 수익성 15점입니다. 마진점(0~7), 규모점(0~5), 가격점(0~3)을 더합니다.
 * 구간 경계는 하한 포함, 상한 미포함입니다.
 * 필요한 환경변수: 없음
 */

import type { ScoreDetail } from "@/lib/types";
import { round2 } from "@/lib/engine/cost";

export interface S4Result {
  score: number;
  marginPoint: number;
  scalePoint: number;
  pricePoint: number;
  details: ScoreDetail[];
}

export function marginPoint(marginRate: number): number {
  if (marginRate >= 28) return 7;
  if (marginRate >= 26) return 6;
  if (marginRate >= 24) return 5;
  if (marginRate >= 22) return 4;
  if (marginRate >= 20) return 3;
  if (marginRate >= 18) return 2;
  if (marginRate >= 16) return 1;
  return 0;
}

export function scalePoint(budget: number): number {
  const eok = budget / 10000;
  if (eok < 2) return 0;
  if (eok < 5) return 1;
  if (eok < 8) return 3;
  return 5;
}

export function pricePoint(priceWeight: number): number {
  if (priceWeight <= 10) return 3;
  if (priceWeight <= 20) return 2;
  if (priceWeight <= 30) return 1;
  return 0;
}

export function scoreS4(marginRate: number, budget: number, scoring: { tech: number; price: number }): S4Result {
  const mp = marginPoint(marginRate);
  const sp = scalePoint(budget);
  const pp = pricePoint(scoring.price);
  const details: ScoreDetail[] = [
    {
      axis: "수익성과 예상 마진",
      item: "마진율",
      clauseRef: "원가 계산",
      companyValue: `예산 ${(budget / 10000).toFixed(1)}억, 마진율 ${round2(marginRate).toFixed(2)}%`,
      gap: mp === 7 ? "28% 이상" : mp === 0 ? "16% 미만" : "구간 적용",
      score: `S4 ${mp}`,
    },
    {
      axis: "수익성과 예상 마진",
      item: "사업 규모",
      clauseRef: "사업 개요",
      companyValue: `예산 ${(budget / 10000).toFixed(1)}억`,
      gap: "규모 구간",
      score: `S4 ${sp}`,
    },
    {
      axis: "수익성과 예상 마진",
      item: "가격 배점",
      clauseRef: "평가 기준",
      companyValue: `가격 ${scoring.price}점`,
      gap: scoring.price > 30 ? "가격 경쟁 부담 큼" : "가격 부담 낮음",
      score: `S4 ${pp}`,
    },
  ];
  return { score: mp + sp + pp, marginPoint: mp, scalePoint: sp, pricePoint: pp, details };
}
