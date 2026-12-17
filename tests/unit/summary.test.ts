/**
 * 이 파일이 하는 일
 * 의사결정 요약 뷰(V01~V12)를 고정합니다. 기본 화면 모드, 판정 배너, 4대 KPI, 5축 적합도,
 * 질문 TOP 3, 연간 목표 기여도가 기획서 수치와 맞는지 확인합니다. 6건 전체에 대해 요약 값이
 * 엔진 결과와 어긋나지 않는지도 함께 봅니다.
 * 필요한 환경변수: 없음
 */

import { describe, expect, it } from "vitest";
import { getRfp, rfps } from "@/lib/data/rfps";
import { staff } from "@/lib/data/staff";
import { confirmedProjects } from "@/lib/data/references";
import { PROBABILITY_DEFAULTS } from "@/lib/data/dictionaries";
import { analyzeAllSamples, analyzeRfp } from "@/lib/engine/analyze";
import { defaultCandidates, simulate } from "@/lib/engine/simulate";
import {
  DEFAULT_VIEW,
  VIEW_LABEL,
  buildDecisionSummary,
  goalContribution,
  nextView,
  type SummaryGoal,
} from "@/lib/engine/summary";
import type { Rfp } from "@/lib/types";

const sample = (id: string): Rfp => {
  const rfp = getRfp(id);
  if (!rfp) throw new Error(`샘플 없음: ${id}`);
  return rfp;
};

const analysisOf = (id: string) => analyzeRfp(sample(id));

function sampleGoal(id: string): SummaryGoal {
  const analyses = analyzeAllSamples();
  const candidates = defaultCandidates(analyses, PROBABILITY_DEFAULTS);
  const ctx = { analyses, staff, confirmed: confirmedProjects };
  const base = simulate(candidates, ctx);
  const approved = simulate(
    {
      ...candidates,
      candidates: candidates.candidates.map((candidate) =>
        candidate.rfpId === id ? { ...candidate, approved: true } : candidate,
      ),
    },
    ctx,
  );
  const cost = analyses[id].cost;
  return goalContribution({
    revenueManwon: cost.margin + cost.totalCost,
    approved: false,
    weightedBefore: base.achievement.weighted,
    weightedAfter: approved.achievement.weighted,
    targetManwon: 240000,
    confirmedManwon: 96000,
  });
}

describe("화면 모드 (V01)", () => {
  it("V01 기본 화면은 의사결정 요약이고 두 모드 사이를 오간다", () => {
    expect(DEFAULT_VIEW).toBe("summary");
    expect(VIEW_LABEL.summary).toBe("의사결정 요약");
    expect(VIEW_LABEL.detail).toBe("실무 디테일");
    expect(nextView("summary", "detail")).toBe("detail");
    expect(nextView("detail", "summary")).toBe("summary");
    expect(nextView("detail", "detail")).toBe("detail");
  });
});

describe("판정 배너 (V02~V04)", () => {
  it("V02 R-05 배너는 Conditional Go 71점과 규칙 2 사유를 담는다", () => {
    const summary = buildDecisionSummary(analysisOf("R-05"));
    expect(summary.verdict.label).toBe("CONDITIONAL");
    expect(summary.verdict.labelKo).toBe("Conditional Go");
    expect(summary.verdict.final).toBe(71);
    expect(summary.verdict.ruleText).toContain("규칙 2");
    expect(summary.verdict.reason).toContain("조건부로 묶였습니다");
    expect(summary.verdict.condition).toContain("공동수급 확보");
    expect(summary.verdict.condition).toContain("83점");
    expect(summary.verdict.action).toContain("조건을 먼저 확보");
  });

  it("V03 R-04는 No-Go 18점, 참여하지 않는 쪽을 권한다", () => {
    const summary = buildDecisionSummary(analysisOf("R-04"));
    expect(summary.verdict.label).toBe("NO_GO");
    expect(summary.verdict.final).toBe(18);
    expect(summary.verdict.ruleText).toContain("규칙 1");
    expect(summary.verdict.action).toContain("참여하지 않는");
    expect(summary.verdict.condition).toBeNull();
  });

  it("V04 리스크 감점과 총 공수를 배너에 함께 남긴다", () => {
    const analysis = analysisOf("R-04");
    const summary = buildDecisionSummary(analysis);
    expect(summary.riskPenalty).toBe(analysis.scores.penalty);
    expect(summary.riskPenalty).toBe(12);
    expect(summary.meta.totalMM).toBeCloseTo(83, 5);
    expect(summary.meta.deadline).toBe("2026-02-06");
  });
});

describe("4대 KPI (V05~V08)", () => {
  it("V05 R-05 KPI는 투찰가, 리소스, 통과 조건, 목표 순서로 4개다", () => {
    const summary = buildDecisionSummary(analysisOf("R-05"));
    expect(summary.kpis).toHaveLength(4);
    expect(summary.kpis.map((kpi) => kpi.key)).toEqual(["margin", "resource", "condition", "goal"]);
    expect(summary.kpis[0].label).toBe("예상 수주액 · 마진");
    expect(summary.kpis[1].label).toBe("리소스 · 인력 병목");
    expect(summary.kpis[2].label).toBe("통과 조건 · 핵심 리스크");
    expect(summary.kpis[3].label).toBe("연간 목표 기여도");
  });

  it("V06 R-05 투찰가 5.40억, 마진 23.00% (1.24억)", () => {
    const margin = buildDecisionSummary(analysisOf("R-05")).kpis[0];
    expect(margin.value).toBe("투찰 5.40억");
    expect(margin.sub).toContain("23.00%");
    expect(margin.sub).toContain("1.24억");
    expect(margin.tone).toBe("neutral");
  });

  it("V07 투찰률 90%는 투찰 4.86억, 마진 17.78%로 다시 계산한다", () => {
    const margin = buildDecisionSummary(analysisOf("R-05"), { bidRate: 90 }).kpis[0];
    expect(margin.value).toBe("투찰 4.86억");
    expect(margin.sub).toContain("17.78%");
  });

  it("V08 R-05는 리소스 충돌 없음, 실적 0.8억 갭을 공동수급으로 메운다", () => {
    const [margin, resource, condition] = buildDecisionSummary(analysisOf("R-05")).kpis;
    expect(margin.key).toBe("margin");
    expect(resource.value).toBe("충돌 없음 (여유)");
    expect(resource.tone).toBe("go");
    expect(condition.value).toBe("실적 0.8억 갭");
    expect(condition.tone).toBe("conditional");
    expect(condition.sub).toContain("공동수급");
    expect(condition.sub).toContain("83점");
  });
});

describe("리소스와 통과 조건 (V09~V10)", () => {
  it("V09 R-03은 B 데이터 아키텍트 +0.6MM 초과와 인력 교체 불가 갭을 보여준다", () => {
    const summary = buildDecisionSummary(analysisOf("R-03"));
    const resource = summary.kpis[1];
    const condition = summary.kpis[2];
    expect(resource.value).toContain("B 데이터 아키텍트 +0.6MM");
    expect(resource.tone).toBe("warn");
    expect(condition.value).toBe("제안 인력 교체 불가 갭");
    expect(condition.sub).toContain("65점");
  });

  it("V10 R-04는 해소 불가 3건을 즉시 No-Go로 표시한다", () => {
    const condition = buildDecisionSummary(analysisOf("R-04")).kpis[2];
    expect(condition.value).toBe("해소 불가 3건");
    expect(condition.tone).toBe("nogo");
    expect(condition.sub).toContain("즉시 No-Go");
  });
});

describe("5축 적합도와 질문 (V11~V12)", () => {
  it("V11 5축은 자격 30, 실적 25, 리소스 20, 수익성 15, 전략 10 만점이다", () => {
    const analysis = analysisOf("R-05");
    const summary = buildDecisionSummary(analysis);
    expect(summary.axes.map((axis) => axis.label)).toEqual(["자격", "실적", "리소스", "수익성", "전략"]);
    expect(summary.axes.map((axis) => axis.max)).toEqual([30, 25, 20, 15, 10]);
    expect(summary.axes.map((axis) => axis.score)).toEqual([
      analysis.scores.s1,
      analysis.scores.s2,
      analysis.scores.s3,
      analysis.scores.s4,
      analysis.scores.s5,
    ]);
  });

  it("V12 질문 TOP 3는 우선순위 상부터 세 건을 고른다", () => {
    const questions = buildDecisionSummary(analysisOf("R-05")).topQuestions;
    expect(questions).toHaveLength(3);
    expect(questions.every((question) => question.priority === "상")).toBe(true);
    expect(questions[0].text).toContain("공동수급");
    const r01 = buildDecisionSummary(analysisOf("R-01")).topQuestions;
    expect(r01.map((question) => question.priority)).toEqual(["상", "중", "하"]);
  });
});

describe("연간 목표 기여도 (V13~V14)", () => {
  it("V13 R-05 수주 시 가중 달성률 63.8%에서 81.8%로 오른다", () => {
    const summary = buildDecisionSummary(analysisOf("R-05"), { goal: sampleGoal("R-05") });
    const goal = summary.kpis[3];
    expect(goal.value).toBe("63.8% → 81.8%");
    expect(goal.sub).toContain("목표 24.0억");
  });

  it("V14 이미 승인된 건은 확정 달성률로 표시하고, 시뮬레이터에 없는 공고는 매출만 보여준다", () => {
    const approvedGoal = goalContribution({
      revenueManwon: 54000,
      approved: true,
      weightedBefore: null,
      weightedAfter: 81.83,
      targetManwon: 240000,
      confirmedManwon: 150000,
    });
    const approved = buildDecisionSummary(analysisOf("R-05"), { goal: approvedGoal }).kpis[3];
    expect(approved.value).toBe("달성률 81.8%");
    expect(approved.sub).toContain("이미 확정 반영됨");

    const custom = buildDecisionSummary(analysisOf("R-05"), { goal: null }).kpis[3];
    expect(custom.value).toBe("5.4억");
    expect(custom.sub).toContain("시뮬레이터");
    expect(custom.tone).toBe("neutral");

    const notInSimulator = goalContribution({
      revenueManwon: 54000,
      approved: false,
      weightedBefore: null,
      weightedAfter: 0,
      targetManwon: 240000,
      confirmedManwon: 96000,
    });
    const share = buildDecisionSummary(analysisOf("R-05"), { goal: notInSimulator }).kpis[3];
    expect(share.value).toBe("5.4억 기여");
    expect(share.sub).toContain("22.5%");
  });
});

describe("6건 전체 일관성 (V15)", () => {
  it("V15 요약 값이 엔진 결과와 어긋나지 않는다", () => {
    for (const rfp of rfps) {
      const analysis = analyzeRfp(rfp);
      const summary = buildDecisionSummary(analysis);
      expect(summary.verdict.final).toBe(analysis.scores.final);
      expect(summary.kpis[0].sub).toContain(`${analysis.cost.marginRate.toFixed(2)}%`);
      if (analysis.verdict.overloadMM > 0) expect(summary.kpis[1].tone).toBe("warn");
      else expect(summary.kpis[1].value).toBe("충돌 없음 (여유)");
      if (analysis.verdict.blockingCount > 0) {
        expect(summary.kpis[2].value).toBe(`해소 불가 ${analysis.verdict.blockingCount}건`);
      }
      expect(summary.meta.rfpId).toBe(analysis.rfpId);
    }
  });
});
