/**
 * 이 파일이 하는 일
 * 8장 연간 시뮬레이터 계산입니다. 후보 포함 여부와 판정별 수주 확률로 확정 매출, 가중 파이프라인,
 * 목표 대비 달성률, 팀원별 월 부하, 조합 추천을 계산합니다. 승인 건은 가중에서 빠져 확정으로 이동하며,
 * 승인 건이라도 후보 포함을 해제하면 확정 매출과 부하 계산에서 함께 빠집니다.
 * 필요한 환경변수: 없음
 */

import type {
  AnalysisResult,
  ComboRecommendation,
  ConfirmedProject,
  CostPlan,
  SimulationInput,
  SimulationResult,
  SimulationCandidate,
  Staff,
} from "@/lib/types";
import { CONFIRMED_REVENUE, REVENUE_TARGET } from "@/lib/data/company";
import { detectConflicts } from "@/lib/engine/conflicts";
import { round1, round2 } from "@/lib/engine/cost";

export interface SimulateContext {
  analyses: Record<string, AnalysisResult>;
  staff: Staff[];
  confirmed: ConfirmedProject[];
}

function candidateProbability(c: SimulationCandidate, input: SimulationInput): number {
  if (c.approved) return 0;
  if (typeof c.probability === "number") return c.probability;
  if (c.verdict === "GO") return input.probabilityDefaults.GO;
  if (c.verdict === "CONDITIONAL") return input.probabilityDefaults.CONDITIONAL;
  return input.probabilityDefaults.NO_GO;
}

function comboMetrics(
  ids: string[],
  ctx: SimulateContext,
): { budget: number; margin: number; marginRate: number; overloadMM: number } {
  const plans: CostPlan[] = ids
    .map((id) => ctx.analyses[id]?.cost)
    .filter((p): p is CostPlan => Boolean(p));
  const budget = ids.reduce((sum, id) => sum + (ctx.analyses[id]?.cost ? ctx.analyses[id].fields.budget ?? 0 : 0), 0);
  const budgetFromAnalysis = ids.reduce((sum, id) => {
    const a = ctx.analyses[id];
    if (!a) return sum;
    const plan: CostPlan | undefined = a.cost;
    return sum + (plan.margin + plan.totalCost);
  }, 0);
  const margin = ids.reduce((sum, id) => sum + (ctx.analyses[id]?.cost.margin ?? 0), 0);
  const totalBudget = budget > 0 ? budget : budgetFromAnalysis;
  const conflict = detectConflicts(plans, ctx.staff, ctx.confirmed);
  return {
    budget: round2(totalBudget / 10000),
    margin: round2(margin / 10000),
    marginRate: totalBudget > 0 ? round2((margin / totalBudget) * 100) : 0,
    overloadMM: conflict.overloadMM,
  };
}

function combos(ids: string[], size: number): string[][] {
  if (size === 0) return [[]];
  if (ids.length < size) return [];
  const [head, ...rest] = ids;
  return [...combos(rest, size - 1).map((c) => [head, ...c]), ...combos(rest, size)];
}

function recommendedCombos(candidates: SimulationCandidate[], ctx: SimulateContext): ComboRecommendation[] {
  const eligible = candidates
    .filter((c) => c.included && (c.verdict === "GO" || c.verdict === "CONDITIONAL"))
    .map((c) => c.rfpId)
    .sort();
  const all: ComboRecommendation[] = [];
  for (let size = 1; size <= Math.min(4, eligible.length); size += 1) {
    for (const combo of combos(eligible, size)) {
      const m = comboMetrics(combo, ctx);
      all.push({ combo, ...m, overloaded: m.overloadMM > 0 });
    }
  }
  const clean = all.filter((c) => !c.overloaded);
  clean.sort((a, b) => {
    const diff = Math.abs(a.marginRate - b.marginRate);
    if (diff <= 2) return b.budget - a.budget;
    return b.marginRate - a.marginRate;
  });
  const dirty = all
    .filter((c) => c.overloaded)
    .sort((a, b) => b.marginRate - a.marginRate)
    .slice(0, 2);
  return [...clean.slice(0, 4), ...dirty];
}

export function simulate(input: SimulationInput, ctx: SimulateContext): SimulationResult {
  const included = input.candidates.filter((c) => c.included);
  const approved = input.candidates.filter((c) => c.approved && c.included);

  const approvedBudget = approved.reduce((sum, c) => {
    const a = ctx.analyses[c.rfpId];
    return sum + (a ? a.cost.margin + a.cost.totalCost : 0);
  }, 0);
  const approvedMargin = approved.reduce((sum, c) => sum + (ctx.analyses[c.rfpId]?.cost.margin ?? 0), 0);

  const confirmedRevenue = CONFIRMED_REVENUE + approvedBudget;

  let weightedPipeline = 0;
  let weightedMargin = 0;
  for (const c of included) {
    if (c.approved) continue;
    const a = ctx.analyses[c.rfpId];
    if (!a) continue;
    const budget = a.cost.margin + a.cost.totalCost;
    const prob = candidateProbability(c, input) / 100;
    weightedPipeline += budget * prob;
    weightedMargin += a.cost.margin * prob;
  }
  weightedPipeline = round1(weightedPipeline);
  weightedMargin = round1(weightedMargin);

  const plans = included
    .filter((c) => c.verdict === "GO" || c.verdict === "CONDITIONAL")
    .map((c) => ctx.analyses[c.rfpId]?.cost)
    .filter((p): p is CostPlan => Boolean(p));
  const conflict = detectConflicts(plans, ctx.staff, ctx.confirmed);

  const remainingGap = round1(REVENUE_TARGET - confirmedRevenue - weightedPipeline);
  const goProb = input.probabilityDefaults.GO / 100;
  const requiredNewBudget = remainingGap > 0 && goProb > 0 ? round1(remainingGap / goProb) : 0;

  const recommendations = recommendedCombos(input.candidates, ctx);
  const first = recommendations[0];
  const emptySlotNote =
    first && remainingGap > 0
      ? `1순위 ${first.combo.join(" + ")} 기준 남은 목표 갭은 ${(remainingGap / 10000).toFixed(2)}억입니다. Go 수주 확률 ${input.probabilityDefaults.GO}%를 가정하면 ${(
          requiredNewBudget / 10000
        ).toFixed(2)}억 규모 후보가 더 필요합니다.`
      : "선택한 조합으로 목표 갭을 대부분 메웁니다.";

  return {
    confirmedRevenue: round2(confirmedRevenue / 10000),
    confirmedMargin: round2(approvedMargin / 10000),
    weightedPipeline: round2(weightedPipeline / 10000),
    weightedMargin: round2(weightedMargin / 10000),
    achievement: {
      confirmed: round2((confirmedRevenue / REVENUE_TARGET) * 100),
      weighted: round2(((confirmedRevenue + weightedPipeline) / REVENUE_TARGET) * 100),
    },
    remainingGap: round2(remainingGap / 10000),
    requiredNewBudget: round2(requiredNewBudget / 10000),
    load: conflict.load,
    overloads: conflict.overloads,
    overloadMM: conflict.overloadMM,
    excessByStaff: conflict.excessByStaff,
    recommendations,
    emptySlotNote,
  };
}

/** 8.5 기본 상태(6건 모두 후보, 승인 0건) 후보 목록 */
export function defaultCandidates(analyses: Record<string, AnalysisResult>, defaults: SimulationInput["probabilityDefaults"]): SimulationInput {
  const candidates: SimulationCandidate[] = Object.values(analyses)
    .filter((a) => !a.custom)
    .sort((a, b) => a.rfpId.localeCompare(b.rfpId))
    .map((a) => ({
      rfpId: a.rfpId,
      included: true,
      approved: false,
      probability:
        a.verdict.label === "GO"
          ? defaults.GO
          : a.verdict.label === "CONDITIONAL"
            ? defaults.CONDITIONAL
            : defaults.NO_GO,
      verdict: a.verdict.label,
    }));
  return { candidates, probabilityDefaults: defaults, decisions: {} };
}
