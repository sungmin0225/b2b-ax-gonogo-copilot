/**
 * 이 파일이 하는 일
 * 기획서 4.7절의 정답 값(점수, 원가, 마진율, 총 MM, 판정)을 고정해 둡니다. 테스트와 화면의
 * 정답 비교에만 쓰고, 엔진 계산에는 쓰지 않습니다. 값을 바꿀 때는 기획서 개정 사유를 함께 남깁니다.
 * 필요한 환경변수: 없음
 */

import type { VerdictLabel } from "@/lib/types";

export interface AnswerRow {
  id: string;
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  s5: number;
  base: number;
  penalty: number;
  final: number;
  rule: 1 | 2 | 3;
  verdict: VerdictLabel;
  blockingCount: number;
  resolvableGaps: string[];
  overloadMM: number;
  totalCost: number;
  margin: number;
  marginRate: number;
  totalMM: number;
  budget: number;
}

export const ANSWERS: Record<string, AnswerRow> = {
  "R-01": {
    id: "R-01",
    s1: 30,
    s2: 22,
    s3: 18,
    s4: 7,
    s5: 7,
    base: 84,
    penalty: 3,
    final: 81,
    rule: 3,
    verdict: "GO",
    blockingCount: 0,
    resolvableGaps: [],
    overloadMM: 0,
    totalCost: 25295,
    margin: 6705,
    marginRate: 20.95,
    totalMM: 26.5,
    budget: 32000,
  },
  "R-02": {
    id: "R-02",
    s1: 30,
    s2: 20,
    s3: 15,
    s4: 12,
    s5: 9,
    base: 86,
    penalty: 6,
    final: 80,
    rule: 3,
    verdict: "GO",
    blockingCount: 0,
    resolvableGaps: [],
    overloadMM: 0,
    totalCost: 53673,
    margin: 21327,
    marginRate: 28.44,
    totalMM: 39.9,
    budget: 75000,
  },
  "R-03": {
    id: "R-03",
    s1: 30,
    s2: 18,
    s3: 6,
    s4: 4,
    s5: 6,
    base: 64,
    penalty: 8,
    final: 56,
    rule: 2,
    verdict: "CONDITIONAL",
    blockingCount: 0,
    resolvableGaps: ["R-03-Q4"],
    overloadMM: 0.6,
    totalCost: 14593.5,
    margin: 3406.5,
    marginRate: 18.93,
    totalMM: 16.8,
    budget: 18000,
  },
  "R-04": {
    id: "R-04",
    s1: 10,
    s2: 4,
    s3: 2,
    s4: 8,
    s5: 6,
    base: 30,
    penalty: 12,
    final: 18,
    rule: 1,
    verdict: "NO_GO",
    blockingCount: 3,
    resolvableGaps: [],
    overloadMM: 0,
    totalCost: 99490,
    margin: 20510,
    marginRate: 17.09,
    totalMM: 83,
    budget: 120000,
  },
  "R-05": {
    id: "R-05",
    s1: 30,
    s2: 10,
    s3: 16,
    s4: 9,
    s5: 10,
    base: 75,
    penalty: 4,
    final: 71,
    rule: 2,
    verdict: "CONDITIONAL",
    blockingCount: 0,
    resolvableGaps: ["R-05-Q1"],
    overloadMM: 0,
    totalCost: 41580.5,
    margin: 12419.5,
    marginRate: 23,
    totalMM: 27.9,
    budget: 54000,
  },
  "R-06": {
    id: "R-06",
    s1: 20,
    s2: 0,
    s3: 3,
    s4: 5,
    s5: 6,
    base: 34,
    penalty: 15,
    final: 19,
    rule: 1,
    verdict: "NO_GO",
    blockingCount: 2,
    resolvableGaps: ["R-06-Q4"],
    overloadMM: 0,
    totalCost: 76336,
    margin: 13664,
    marginRate: 15.18,
    totalMM: 62.4,
    budget: 90000,
  },
};

/** 기획서 4.7절 합계 값 */
export const TOTALS = {
  goBudget: 107000,
  goCost: 79000,
  goMargin: 28000,
  goMarginRate: 26.2,
  fourBudget: 179000,
  fourCost: 135100,
  fourMargin: 43900,
  fourMarginRate: 24.5,
  weightedPipeline: 5.72,
  weightedAchievement: 63.83,
};
