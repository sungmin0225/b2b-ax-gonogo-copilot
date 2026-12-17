/**
 * 이 파일이 하는 일
 * 의사결정 요약 뷰의 모델을 만듭니다. 최종 판정과 한 줄 사유, 4대 KPI(예상 수주액과 마진,
 * 리소스 병목, 통과 조건, 연간 목표 기여도), 5축 적합도, 필수 확인 질문 TOP 3를 순수 함수로
 * 계산해 화면이 숫자를 다시 해석하지 않게 합니다. 화면 전환 상태(요약/디테일)의 기본값도 여기에서 정합니다.
 * 필요한 환경변수: 없음
 */

import type { AnalysisResult, DiscoveryQuestion, Priority, VerdictLabel } from "@/lib/types";
import { company } from "@/lib/data/company";
import { confirmedProjects, references } from "@/lib/data/references";
import { staff as defaultStaff } from "@/lib/data/staff";
import { detectConflicts } from "@/lib/engine/conflicts";
import { scoreS2 } from "@/lib/engine/score-s2";
import { VERDICT_KO, eok, pct } from "@/lib/format";

/** 화면 모드: 요약이 기본, 디테일은 실무 확인용 */
export type ViewMode = "summary" | "detail";

export const DEFAULT_VIEW: ViewMode = "summary";

export const VIEW_LABEL: Record<ViewMode, string> = {
  summary: "의사결정 요약",
  detail: "실무 디테일",
};

export const VIEW_HINT: Record<ViewMode, string> = {
  summary: "판정과 4대 지표만 3초 안에 봅니다",
  detail: "추출 카드, 근거표, 원가 분해, 질문 전체, 제안 편집기까지 봅니다",
};

/** 요약/디테일 전환. 같은 값을 다시 누르면 그대로 둡니다. */
export function nextView(current: ViewMode, requested: ViewMode): ViewMode {
  return current === requested ? current : requested;
}

export type KpiTone = "go" | "conditional" | "nogo" | "warn" | "neutral";

export interface SummaryAxis {
  key: "s1" | "s2" | "s3" | "s4" | "s5";
  label: string;
  detail: string;
  score: number;
  max: number;
}

export interface SummaryKpi {
  key: "margin" | "resource" | "condition" | "goal";
  label: string;
  value: string;
  sub: string;
  tone: KpiTone;
}

export interface SummaryVerdict {
  label: VerdictLabel;
  labelKo: string;
  final: number;
  ruleText: string;
  reason: string;
  action: string;
  condition: string | null;
}

export interface SummaryMeta {
  rfpId: string;
  deadline: string | null;
  period: string;
  totalMM: number;
  bidRate: number;
}

export interface DecisionSummary {
  verdict: SummaryVerdict;
  kpis: SummaryKpi[];
  axes: SummaryAxis[];
  riskPenalty: number;
  topQuestions: DiscoveryQuestion[];
  meta: SummaryMeta;
}

/** 연간 목표 기여도 계산에 쓰는 값 (금액 단위 억 원, 달성률 %) */
export interface SummaryGoal {
  before: number | null;
  after: number;
  revenue: number;
  approved: boolean;
  target: number;
  confirmed: number;
}

const AXES: SummaryAxis[] = [
  { key: "s1", label: "자격", detail: "인증과 필수 인력", score: 0, max: 30 },
  { key: "s2", label: "실적", detail: "유사 실적 건수와 금액", score: 0, max: 25 },
  { key: "s3", label: "리소스", detail: "핵심 인력 가용 공수", score: 0, max: 20 },
  { key: "s4", label: "수익성", detail: "마진율과 가격 배점", score: 0, max: 15 },
  { key: "s5", label: "전략", detail: "업종 연속성과 재사용", score: 0, max: 10 },
];

const RULE_TEXT: Record<1 | 2 | 3, string> = {
  1: "규칙 1 · 해소 불가 요건",
  2: "규칙 2 · 해소 가능 갭",
  3: "규칙 3 · 점수 구간",
};

const STAFF_SHORT: Record<string, string> = {
  A: "AX 전략",
  B: "데이터 아키텍트",
  C: "AI 엔지니어",
  D: "서비스 기획",
};

const PRIORITY_RANK: Record<Priority, number> = { 상: 0, 중: 1, 하: 2 };

function pct1(value: number): string {
  return `${value.toFixed(1)}%`;
}

function eok1(manwon: number): string {
  return `${(manwon / 10000).toFixed(1)}억`;
}

function periodLabel(period: { start: string; end: string }): string {
  return `${period.start} ~ ${period.end}`;
}

function actionText(label: VerdictLabel, condition: string | null): string {
  if (label === "GO") return "지금 조건으로 참여를 권합니다. 제안 준비로 넘어가세요.";
  if (label === "CONDITIONAL") {
    return condition
      ? "조건을 먼저 확보하면 참여할 만합니다. 확보 실패 시 참여를 보류하세요."
      : "조건을 확인한 뒤 참여 여부를 정하세요.";
  }
  if (label === "NO_GO") return "이번 공고는 참여하지 않는 쪽이 낫습니다.";
  return "예산과 사업 기간을 채우면 판정이 완성됩니다.";
}

function conditionLine(analysis: AnalysisResult): string | null {
  const first = analysis.verdict.conditions[0];
  if (!first) return null;
  return `${first.label} → 최종 ${first.finalScore}점 (${VERDICT_KO[first.verdict]})`;
}

function marginKpi(analysis: AnalysisResult, bidRate: number): SummaryKpi {
  const scenario = analysis.cost.bidScenarios.find((s) => s.rate === bidRate) ?? analysis.cost.bidScenarios[0];
  if (!scenario) {
    return {
      key: "margin",
      label: "예상 수주액 · 마진",
      value: "계산 불가",
      sub: "예산이 입력되지 않았습니다",
      tone: "warn",
    };
  }
  const tone: KpiTone = scenario.marginRate < 10 || scenario.marginRate > 40 ? "warn" : "neutral";
  return {
    key: "margin",
    label: "예상 수주액 · 마진",
    value: `투찰 ${eok(scenario.revenue)}`,
    sub: `마진 ${pct(scenario.marginRate)} (${eok(scenario.margin)}) · 원가 ${eok(scenario.cost)}`,
    tone,
  };
}

function resourceKpi(analysis: AnalysisResult): SummaryKpi {
  const conflict = detectConflicts([analysis.cost], defaultStaff, confirmedProjects);
  const excess = Object.entries(conflict.excessByStaff)
    .filter(([, mm]) => mm > 0)
    .sort((a, b) => b[1] - a[1]);
  const overload = analysis.verdict.overloadMM;
  if (excess.length === 0 && overload <= 0) {
    return {
      key: "resource",
      label: "리소스 · 인력 병목",
      value: "충돌 없음 (여유)",
      sub: `핵심 인력 초과 없음 · 총 ${analysis.cost.totalMM.toFixed(1)}MM`,
      tone: "go",
    };
  }
  const names = excess.map(([id, mm]) => `${id} ${STAFF_SHORT[id] ?? id} +${mm.toFixed(1)}MM`).join(", ");
  return {
    key: "resource",
    label: "리소스 · 인력 병목",
    value: names || `초과 ${overload.toFixed(1)}MM`,
    sub: `핵심 인력 월 가용 공수 초과 · 외부 대체나 일정 조정 필요`,
    tone: "warn",
  };
}

function conditionKpi(analysis: AnalysisResult): SummaryKpi {
  const blocking = analysis.requirements.filter((r) => r.mandatory && r.status === "gapBlocking");
  if (blocking.length > 0) {
    const labels = blocking.slice(0, 2).map((r) => r.label);
    const more = blocking.length > labels.length ? ` 외 ${blocking.length - labels.length}건` : "";
    return {
      key: "condition",
      label: "통과 조건 · 핵심 리스크",
      value: `해소 불가 ${blocking.length}건`,
      sub: `${labels.join(" · ")}${more} · 즉시 No-Go`,
      tone: "nogo",
    };
  }

  const gap = analysis.requirements.find((r) => r.mandatory && r.status === "gapResolvable");
  const first = analysis.verdict.conditions[0];
  if (gap) {
    const s2 = scoreS2(analysis.requirements, references, company);
    const minSingle = gap.params.minSingle;
    if (gap.kind === "reference" && typeof minSingle === "number" && s2.maxAmount < minSingle) {
      const shortage = minSingle - s2.maxAmount;
      return {
        key: "condition",
        label: "통과 조건 · 핵심 리스크",
        value: `실적 ${shortage.toFixed(1)}억 갭`,
        sub: `${gap.params.jointAllowed ? "공동수급 확보 시" : "실적 보완 시"} ${
          first ? `최종 ${first.finalScore}점 (${VERDICT_KO[first.verdict]})` : "요건 충족"
        } · 단일 최대 ${s2.maxAmount.toFixed(1)}억 / 기준 ${minSingle}억`,
        tone: "conditional",
      };
    }
    return {
      key: "condition",
      label: "통과 조건 · 핵심 리스크",
      value: `${gap.label} 갭`,
      sub: first
        ? `${first.label} → 최종 ${first.finalScore}점 (${VERDICT_KO[first.verdict]})`
        : gap.evidence,
      tone: "conditional",
    };
  }

  const penalty = analysis.scores.penalty;
  if (analysis.risks.length === 0) {
    return {
      key: "condition",
      label: "통과 조건 · 핵심 리스크",
      value: "걸림돌 없음",
      sub: "적용된 리스크 태그가 없습니다",
      tone: "neutral",
    };
  }
  return {
    key: "condition",
    label: "통과 조건 · 핵심 리스크",
    value: `${analysis.risks.length}건 (감점 ${penalty}점)`,
    sub: analysis.risks
      .slice(0, 2)
      .map((r) => r.name)
      .join(" · "),
    tone: penalty >= 6 ? "warn" : "neutral",
  };
}

function goalKpi(analysis: AnalysisResult, goal?: SummaryGoal | null): SummaryKpi {
  const revenue = (analysis.cost.margin + analysis.cost.totalCost) / 10000;
  if (!goal) {
    return {
      key: "goal",
      label: "연간 목표 기여도",
      value: eok1(analysis.cost.margin + analysis.cost.totalCost),
      sub: "연간 시뮬레이터에 반영되지 않는 공고입니다",
      tone: "neutral",
    };
  }
  if (goal.approved) {
    return {
      key: "goal",
      label: "연간 목표 기여도",
      value: `달성률 ${pct1(goal.after)}`,
      sub: `이미 확정 반영됨 · 확정 ${eok1(goal.confirmed * 10000)} / 목표 ${eok1(goal.target * 10000)}`,
      tone: goal.after >= 100 ? "go" : "neutral",
    };
  }
  if (goal.before === null) {
    const share = goal.target > 0 ? (revenue / goal.target) * 100 : 0;
    return {
      key: "goal",
      label: "연간 목표 기여도",
      value: `${eok1(analysis.cost.margin + analysis.cost.totalCost)} 기여`,
      sub: `연간 목표 ${eok1(goal.target * 10000)}의 ${pct1(share)} · 확정 ${eok1(
        goal.confirmed * 10000,
      )}에 더해집니다`,
      tone: "neutral",
    };
  }
  return {
    key: "goal",
    label: "연간 목표 기여도",
    value: `${pct1(goal.before)} → ${pct1(goal.after)}`,
    sub: `이 건을 수주로 확정했을 때 연간 가중 달성률 · 목표 ${eok1(goal.target * 10000)}`,
    tone: goal.after >= 100 ? "go" : "neutral",
  };
}

export function buildDecisionSummary(
  analysis: AnalysisResult,
  options: { bidRate?: number; goal?: SummaryGoal | null } = {},
): DecisionSummary {
  const bidRate = options.bidRate ?? 100;
  const condition = conditionLine(analysis);
  const topQuestions = [...analysis.discovery]
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
    .slice(0, 3);

  return {
    verdict: {
      label: analysis.verdict.label,
      labelKo: VERDICT_KO[analysis.verdict.label],
      final: analysis.scores.final,
      ruleText: analysis.verdict.rule ? RULE_TEXT[analysis.verdict.rule] : "입력 보완 필요",
      reason: analysis.verdict.summary,
      action: actionText(analysis.verdict.label, condition),
      condition,
    },
    kpis: [
      marginKpi(analysis, bidRate),
      resourceKpi(analysis),
      conditionKpi(analysis),
      goalKpi(analysis, options.goal),
    ],
    axes: AXES.map((axis) => ({ ...axis, score: analysis.scores[axis.key] })),
    riskPenalty: analysis.scores.penalty,
    topQuestions,
    meta: {
      rfpId: analysis.rfpId,
      deadline: analysis.fields.deadline ?? null,
      period: periodLabel(analysis.fields.period ?? { start: "-", end: "-" }),
      totalMM: analysis.cost.totalMM,
      bidRate,
    },
  };
}

/** 연간 목표 기여도 값 만들기. 시뮬레이터 달성률 두 개(현재, 이 건 확정 시)를 그대로 받습니다. */
export function goalContribution(input: {
  revenueManwon: number;
  approved: boolean;
  weightedBefore: number | null;
  weightedAfter: number;
  targetManwon: number;
  confirmedManwon: number;
}): SummaryGoal {
  return {
    before: input.weightedBefore,
    after: input.weightedAfter,
    revenue: input.revenueManwon / 10000,
    approved: input.approved,
    target: input.targetManwon / 10000,
    confirmed: input.confirmedManwon / 10000,
  };
}
