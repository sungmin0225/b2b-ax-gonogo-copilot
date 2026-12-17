/**
 * 이 파일이 하는 일
 * 6.2 원가와 마진 계산식입니다. 직접 인건비, 간접비 15%, 명시된 외주와 경비, 지분형 비용을
 * 합산하고 투찰률 100/95/90% 시나리오를 만듭니다. 소수 반올림은 마지막 단계에서 한 번만 합니다.
 * 필요한 환경변수: 없음
 */

import type { BidScenario, CostPlan, ExternalCost, Staff } from "@/lib/types";
import { OVERHEAD_RATE } from "@/lib/data/company";
import { getStaff } from "@/lib/data/staff";

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function totalMM(plan: CostPlan): number {
  const labor = plan.allocations.reduce((sum, a) => sum + a.mm * a.months.length, 0);
  const external = plan.externals.reduce((sum, e) => sum + (e.mm ?? 0), 0);
  return round1(labor + external);
}

function externalCostAt(externals: ExternalCost[], revenue: number): number {
  return externals.reduce((sum, e) => {
    if (e.kind === "revenueShare" && typeof e.rate === "number") {
      return sum + revenue * e.rate;
    }
    return sum + e.amount;
  }, 0);
}

/**
 * 원가와 마진을 계산해 계산 필드를 채운 새 계획을 돌려줍니다.
 * 입력 계획은 변경하지 않습니다.
 */
export function computeCost(plan: CostPlan, budget: number, bidRates: number[] = [100, 95, 90]): CostPlan {
  const laborCost = plan.allocations.reduce((sum, a) => {
    const unit = getStaff(a.staffId).unitCost;
    return sum + a.mm * a.months.length * unit;
  }, 0);
  const overhead = laborCost * OVERHEAD_RATE;
  const externalCost = externalCostAt(plan.externals, budget);
  const totalCost = round1(laborCost + overhead + externalCost);
  const margin = round1(budget - totalCost);
  const marginRate = budget > 0 ? round2((margin / budget) * 100) : 0;

  const bidScenarios: BidScenario[] = bidRates.map((rate) => {
    const revenue = round1((budget * rate) / 100);
    const cost = round1(laborCost + overhead + externalCostAt(plan.externals, revenue));
    const m = round1(revenue - cost);
    return { rate, revenue, cost, margin: m, marginRate: revenue > 0 ? round2((m / revenue) * 100) : 0 };
  });

  return {
    ...plan,
    allocations: plan.allocations.map((a) => ({ ...a, months: [...a.months] })),
    externals: plan.externals.map((e) => ({ ...e })),
    laborCost: round1(laborCost),
    overhead: round1(overhead),
    externalCost: round1(externalCost),
    totalCost,
    margin,
    marginRate,
    bidScenarios,
    totalMM: totalMM(plan),
  };
}

/** 팀원별 월 투입 공수 (1~12월) */
export function monthlyByStaff(plan: CostPlan, staff: Staff[]): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  for (const s of staff) map[s.id] = new Array(12).fill(0);
  for (const a of plan.allocations) {
    const arr = map[a.staffId];
    if (!arr) continue;
    for (const m of a.months) {
      if (m >= 1 && m <= 12) arr[m - 1] = round1(arr[m - 1] + a.mm);
    }
  }
  return map;
}

/** 외주와 경비 합계 (투찰률 100% 기준) */
export function fixedExternalTotal(externals: ExternalCost[]): number {
  return externals.filter((e) => e.kind === "fixed").reduce((sum, e) => sum + e.amount, 0);
}
