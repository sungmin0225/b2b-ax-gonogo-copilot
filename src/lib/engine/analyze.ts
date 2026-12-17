/**
 * 이 파일이 하는 일
 * 엔진 진입 함수입니다. 추출 → 원가 → 축별 점수 → 리스크 감점 → 판정 → 조건 시나리오 →
 * 질문 → 제안 뼈대 → 해시 순서로 묶어 화면이 쓰는 하나의 결과 객체를 만듭니다.
 * 모든 계산은 순수 함수이고, 같은 입력에는 같은 결과가 나옵니다.
 * 필요한 환경변수: 없음
 */

import type {
  AnalysisResult,
  ConditionScenario,
  CostPlan,
  ExtractionFields,
  Rfp,
  Requirement,
  ScoreBreakdown,
  StaffId,
  Verdict,
} from "@/lib/types";
import { company, CONFIRMED_REVENUE, REVENUE_TARGET } from "@/lib/data/company";
import { confirmedProjects, references } from "@/lib/data/references";
import { staff } from "@/lib/data/staff";
import { getRfp, rfps } from "@/lib/data/rfps";
import { periodMonths, confirmedMonthly } from "@/lib/engine/conflicts";
import { computeCost, round1, round2 } from "@/lib/engine/cost";
import { decide, emptyVerdict, type VerdictCore } from "@/lib/engine/decide";
import { applyRiskPenalties, type RiskResult } from "@/lib/engine/risk";
import { extractRequirements } from "@/lib/engine/extract";
import { evaluateRequirements } from "@/lib/engine/evaluate";
import { scoreS1 } from "@/lib/engine/score-s1";
import { scoreS2 } from "@/lib/engine/score-s2";
import { scoreS3 } from "@/lib/engine/score-s3";
import { scoreS4 } from "@/lib/engine/score-s4";
import { scoreS5 } from "@/lib/engine/score-s5";
import { buildDiscovery } from "@/lib/engine/discovery";
import { buildProposal } from "@/lib/engine/proposal";
import { hashOf } from "@/lib/engine/hash";

export interface AnalyzeOverrides {
  budget?: number | null;
  period?: { start: string; end: string } | null;
  deadline?: string | null;
  scoring?: { tech: number; price: number } | null;
}

function mergeFields(fields: ExtractionFields, overrides?: AnalyzeOverrides): ExtractionFields {
  if (!overrides) return fields;
  const period = overrides.period && overrides.period.start && overrides.period.end ? overrides.period : fields.period;
  return {
    ...fields,
    budget: overrides.budget === undefined ? fields.budget : overrides.budget,
    period,
    deadline: overrides.deadline === undefined ? fields.deadline : overrides.deadline,
    scoring: overrides.scoring ?? fields.scoring,
  };
}

export interface AnalysisOptions {
  resolution?: string[];
  planOverride?: CostPlan;
  overrides?: AnalyzeOverrides;
}

interface EngineCore {
  requirements: Requirement[];
  cost: CostPlan;
  scores: ScoreBreakdown;
  risks: RiskResult;
  verdictCore: VerdictCore;
  s3: ReturnType<typeof scoreS3>;
  fields: ExtractionFields;
}

function runCore(
  rfp: Rfp,
  extractedRequirements: Requirement[],
  fields: ExtractionFields,
  plan: CostPlan,
  options: AnalysisOptions,
): EngineCore {
  const budget = fields.budget ?? rfp.budget;
  const period = fields.period ?? rfp.period;
  const deadline = fields.deadline ?? rfp.deadline;
  const scoring = fields.scoring ?? rfp.scoring;
  const effectivePlan = options.planOverride ?? plan;
  const cost = computeCost(effectivePlan, budget);

  const requirements = evaluateRequirements(extractedRequirements, {
    company,
    references,
    confirmed: confirmedProjects,
    staff,
    plan: effectivePlan,
    period,
    deadline,
    resolution: options.resolution ?? [],
  });

  const s1 = scoreS1(requirements, company);
  const s2 = scoreS2(requirements, references, company);
  const s3 = scoreS3(effectivePlan, staff, confirmedProjects, period, requirements);
  const s4 = scoreS4(cost.marginRate, budget, scoring);
  const s5 = scoreS5({ ...rfp, taskTags: fields.taskTags.length > 0 ? fields.taskTags : rfp.taskTags, industry: fields.industry ?? rfp.industry, period } as Rfp, company, references, confirmedProjects);
  const base = s1.score + s2.score + s3.score + s4.score + s5.score;

  const risks = applyRiskPenalties({ rfp, requirements, s3, cost, company });
  const final = Math.max(0, base - risks.penalty);

  const scores: ScoreBreakdown = {
    s1: s1.score,
    s2: s2.score,
    s3: s3.score,
    s4: s4.score,
    s5: s5.score,
    base,
    penalty: risks.penalty,
    final,
    details: [...s1.details, ...s2.details, ...s3.details, ...s4.details, ...s5.details],
  };

  const verdictCore = decide({ requirements, scores, overloadMM: s3.overloadMM });

  return { requirements, cost, scores, risks, verdictCore, s3, fields };
}

function excessByStaff(plan: CostPlan, period: { start: string; end: string }): Record<string, number> {
  const confirmed = confirmedMonthly(confirmedProjects, staff);
  const months = periodMonths(period.start, period.end);
  const excess: Record<string, number> = {};
  for (const a of plan.allocations) {
    const member = staff.find((s) => s.id === a.staffId);
    if (!member || !member.conflictCheck) continue;
    for (const m of a.months) {
      if (m < 1 || m > 12 || !months.includes(m)) continue;
      const residual = member.monthlyCapacity[m - 1] - (confirmed[a.staffId]?.[m - 1] ?? 0);
      const over = residual - a.mm;
      if (over < 0) excess[a.staffId] = round1((excess[a.staffId] ?? 0) + Math.abs(over));
    }
  }
  return excess;
}

function alternativeCost(excess: Record<string, number>): number {
  let cost = 0;
  for (const [id, mm] of Object.entries(excess)) {
    const member = staff.find((s) => s.id === id);
    if (!member) continue;
    if (id === "D") {
      cost += mm * 1.5 * 700 * 1.15 - mm * member.unitCost * 1.15;
    } else if (id === "A") {
      cost += 0;
    } else {
      cost += mm * 1500 - mm * member.unitCost * 1.15;
    }
  }
  return round1(cost);
}

function planWithReduced(plan: CostPlan, staffId: StaffId, from: number, to: number, externalAmount: number): CostPlan {
  return {
    ...plan,
    allocations: plan.allocations.map((a) =>
      a.staffId === staffId && a.mm === from ? { ...a, mm: to } : { ...a, months: [...a.months] },
    ),
    externals: [
      ...plan.externals.map((e) => ({ ...e })),
      { label: "외부 데이터 진단 전문가 0.6MM (월 1,500)", amount: externalAmount, kind: "fixed" as const },
    ],
  };
}

function buildConditions(
  rfp: Rfp,
  core: EngineCore,
  extractedRequirements: Requirement[],
  plan: CostPlan,
  options: AnalysisOptions,
): ConditionScenario[] {
  const scenarios: ConditionScenario[] = [];
  const resolvable = core.requirements.filter((r) => r.mandatory && r.status === "gapResolvable");

  for (const req of resolvable.slice(0, 2)) {
    if (req.kind === "reference" && req.params.jointAllowed) {
      const result = runCore(rfp, extractedRequirements, core.fields, plan, {
        ...options,
        resolution: [...(options.resolution ?? []), req.id],
      });
      scenarios.push({
        label: `공동수급 확보 (구성원 단일 ${req.params.minSingle ?? "-"}억 실적)`,
        finalScore: result.scores.final,
        marginRate: result.cost.marginRate,
        verdict: result.verdictCore.label,
        note: "실적 갭을 공동수급으로 해소하면 S2와 리스크 감점이 함께 바뀝니다.",
      });
      continue;
    }
    if (req.kind === "contract" && req.params.noReplace) {
      const reduced = planWithReduced(plan, "B", 0.5, 0.3, 900);
      const result = runCore(rfp, extractedRequirements, core.fields, reduced, {
        ...options,
        resolution: [...(options.resolution ?? []), req.id],
      });
      scenarios.push({
        label: "B 투입 0.3 축소, 외부 데이터 진단 전문가 0.6MM 대체",
        finalScore: result.scores.final,
        marginRate: result.cost.marginRate,
        verdict: result.verdictCore.label,
        note: "교체 불가 조항을 피하려면 B 투입률을 낮추고 외부 전문가를 공동 투입 인력으로 명시해야 합니다.",
      });
      continue;
    }
    const result = runCore(rfp, extractedRequirements, core.fields, plan, {
      ...options,
      resolution: [...(options.resolution ?? []), req.id],
    });
    scenarios.push({
      label: `${req.label} 조건 해소`,
      finalScore: result.scores.final,
      marginRate: result.cost.marginRate,
      verdict: result.verdictCore.label,
      note: req.evidence,
    });
  }

  if (core.s3.overloadMM > 0) {
    const excess = excessByStaff(plan, rfp.period);
    const extra = alternativeCost(excess);
    const revenue = core.cost.margin + core.cost.totalCost;
    const margin = round1(core.cost.margin - extra);
    const detail = Object.entries(excess)
      .map(([id, mm]) => `${id} ${mm.toFixed(1)}MM`)
      .join(", ");
    scenarios.push({
      label: `외부 전문가 대체 (초과 ${detail})`,
      finalScore: core.scores.final,
      marginRate: round2((margin / revenue) * 100),
      verdict: core.verdictCore.label === "GO" ? "CONDITIONAL" : core.verdictCore.label,
      note: `대체 인력 추가 원가 ${extra.toFixed(1)}만 원을 반영했습니다. 초과 공수 자체는 조건 해소 대상입니다.`,
    });
  }

  return scenarios;
}

/** 공고문 텍스트에 맞는 원가 계획을 추정합니다 (샘플이 아닌 새 공고용) */
export function estimatePlan(fields: ExtractionFields, rfp: Rfp): CostPlan {
  const budget = fields.budget ?? rfp.budget;
  const period = fields.period ?? rfp.period;
  const months = periodMonths(period.start, period.end);
  const count = Math.max(1, months.length);
  const totalMM = Math.max(2, round1(budget / 10000 / 0.18));
  const monthly = totalMM / count;
  const scope = months.slice(0, 12);
  return {
    allocations: [
      { staffId: "A", months: scope, mm: round1(monthly * 0.1) },
      { staffId: "B", months: scope, mm: round1(monthly * 0.1) },
      { staffId: "C", months: scope, mm: round1(monthly * 0.1) },
      { staffId: "D", months: scope, mm: round1(monthly * 0.2) },
      { staffId: "G", months: scope, mm: round1(monthly * 0.5) },
    ],
    externals: [],
    laborCost: 0,
    overhead: 0,
    externalCost: 0,
    totalCost: 0,
    margin: 0,
    marginRate: 0,
    bidScenarios: [],
    totalMM: 0,
  };
}

export function customRfp(rawText: string, kind: "rfp" | "inquiry"): Rfp {
  const extracted = extractRequirements(rawText, kind, "custom");
  const fields = extracted.fields;
  const period = fields.period ?? { start: "2026-03", end: "2026-08" };
  const budget = fields.budget ?? 0;
  const base: Rfp = {
    id: "custom",
    title: "붙여넣은 공고 (새 공고)",
    client: fields.industry ? `${fields.industry} 고객사` : "고객사",
    sector: "private",
    summary: "사용자가 붙여넣은 공고문",
    rawText,
    requirements: extracted.requirements,
    budget,
    period,
    deadline: fields.deadline,
    scoring: fields.scoring ?? { tech: 80, price: 20 },
    taskTags: fields.taskTags,
    industry: fields.industry ?? "미분류",
    includesOperation: /운영/.test(rawText),
    costPlan: {
      allocations: [],
      externals: [],
      laborCost: 0,
      overhead: 0,
      externalCost: 0,
      totalCost: 0,
      margin: 0,
      marginRate: 0,
      bidScenarios: [],
      totalMM: 0,
    },
    extractionConfidence: extracted.confidence,
  };
  base.costPlan = estimatePlan(fields, base);
  return base;
}

function assemble(
  rfp: Rfp,
  extracted = extractRequirements(rfp.rawText, "rfp", rfp.id),
  options: AnalysisOptions = {},
): AnalysisResult {
  const fields = mergeFields(extracted.fields, options.overrides);
  const plan = rfp.costPlan;
  const core = runCore(rfp, extracted.requirements, fields, plan, options);

  const missing = [
    ...extracted.missing,
    ...core.requirements.filter((r) => r.status === "unknown").map((r) => `${r.id} 판정 불가`),
  ];

  if (!fields.budget || !fields.period) {
    return {
      rfpId: rfp.id,
      title: rfp.title,
      client: rfp.client,
      sector: rfp.sector,
      confidence: extracted.confidence,
      fields,
      requirements: core.requirements,
      cost: core.cost,
      scores: core.scores,
      risks: core.risks.tags,
      discovery: buildDiscovery(rfp, core.requirements, core.risks.tags, fields, missing),
      verdict: emptyVerdict(
        `${!fields.budget ? "예산" : "사업 기간"}이 비어 있어 판정을 보류했습니다. 직접 입력해 주세요.`,
      ),
      axis: {
        profit: core.scores.s4,
        capability: core.scores.s1 + core.scores.s2 + core.scores.s5,
        resource: core.scores.s3,
        risk: -core.scores.penalty,
      },
      proposal: buildProposal(rfp, emptyVerdict("판정 보류"), core.scores, core.requirements, references, company),
      missing,
      hash: hashOf({ rfpId: rfp.id, missing }),
      custom: rfp.id === "custom",
    };
  }

  const conditions = buildConditions(rfp, core, extracted.requirements, plan, options);
  const verdict: Verdict = {
    label: core.verdictCore.label,
    rule: core.verdictCore.rule,
    summary: core.verdictCore.summary,
    blockingCount: core.verdictCore.blockingCount,
    resolvableGaps: core.verdictCore.resolvableGaps,
    overloadMM: core.verdictCore.overloadMM,
    conditions,
    userDecision: null,
  };

  const proposal = buildProposal(rfp, verdict, core.scores, core.requirements, references, company);
  const discovery = buildDiscovery(rfp, core.requirements, core.risks.tags, fields, missing);

  const hash = hashOf({
    rfpId: rfp.id,
    scores: core.scores,
    verdict: { label: verdict.label, rule: verdict.rule, final: core.scores.final },
    cost: core.cost,
    requirements: core.requirements.map((r) => ({ id: r.id, status: r.status })),
    discovery: discovery.map((q) => q.id),
  });

  return {
    rfpId: rfp.id,
    title: rfp.title,
    client: rfp.client,
    sector: rfp.sector,
    confidence: extracted.confidence,
    fields,
    requirements: core.requirements,
    cost: core.cost,
    scores: core.scores,
    risks: core.risks.tags,
    discovery,
    verdict,
    axis: {
      profit: core.scores.s4,
      capability: core.scores.s1 + core.scores.s2 + core.scores.s5,
      resource: core.scores.s3,
      risk: -core.scores.penalty,
    },
    proposal,
    missing,
    hash,
    custom: rfp.id === "custom",
  };
}

export function analyzeRfp(rfp: Rfp, options: AnalysisOptions = {}): AnalysisResult {
  return assemble(rfp, extractRequirements(rfp.rawText, "rfp", rfp.id), options);
}

export function analyzeSample(id: string, options: AnalysisOptions = {}): AnalysisResult | null {
  const rfp = getRfp(id);
  if (!rfp) return null;
  return analyzeRfp(rfp, options);
}

export function analyzeText(rawText: string, kind: "rfp" | "inquiry", options: AnalysisOptions = {}): AnalysisResult {
  const rfp = customRfp(rawText, kind);
  return assemble(rfp, extractRequirements(rawText, kind, "custom"), options);
}

export function analyzeAllSamples(): Record<string, AnalysisResult> {
  const out: Record<string, AnalysisResult> = {};
  for (const rfp of rfps) out[rfp.id] = analyzeRfp(rfp);
  return out;
}

export const DEMO_TOTALS = {
  target: REVENUE_TARGET / 10000,
  confirmed: CONFIRMED_REVENUE / 10000,
};
