/**
 * 이 파일이 하는 일
 * 기획서 13.1 단위 테스트 44건입니다. 원가, 축별 점수, 리스크 감점, 충돌, 추출, 판정,
 * 프롬프트, 해시 재현, 시뮬레이터를 기획서 정답과 비교합니다.
 * 필요한 환경변수: 없음
 */

import { describe, expect, it } from "vitest";
import { company } from "@/lib/data/company";
import { confirmedProjects, references } from "@/lib/data/references";
import { staff } from "@/lib/data/staff";
import { rfps, getRfp } from "@/lib/data/rfps";
import { ANSWERS } from "@/lib/data/answers";
import { PROBABILITY_DEFAULTS } from "@/lib/data/dictionaries";
import { computeCost } from "@/lib/engine/cost";
import { scoreS1 } from "@/lib/engine/score-s1";
import { scoreS2 } from "@/lib/engine/score-s2";
import { scoreS3 } from "@/lib/engine/score-s3";
import { scoreS4 } from "@/lib/engine/score-s4";
import { scoreS5 } from "@/lib/engine/score-s5";
import { applyRiskPenalties } from "@/lib/engine/risk";
import { detectConflicts } from "@/lib/engine/conflicts";
import { extractRequirements } from "@/lib/engine/extract";
import { buildPrompt } from "@/lib/engine/prompt";
import { analyzeAllSamples, analyzeRfp } from "@/lib/engine/analyze";
import { simulate, defaultCandidates } from "@/lib/engine/simulate";
import type { CostPlan, Requirement, Rfp, ScoreDetail } from "@/lib/types";

const sample = (id: string): Rfp => {
  const rfp = getRfp(id);
  if (!rfp) throw new Error(`샘플 없음: ${id}`);
  return rfp;
};

const analysisOf = (id: string) => analyzeRfp(sample(id));
const details: ScoreDetail[] = [];

describe("판정 재현 (U01~U06)", () => {
  it("U01 R-01은 Go, 규칙 3, 최종 81", () => {
    const result = analysisOf("R-01");
    expect(result.verdict.label).toBe("GO");
    expect(result.verdict.rule).toBe(3);
    expect(result.scores.final).toBe(81);
  });

  it("U02 R-02는 Go, 규칙 3, 최종 80", () => {
    const result = analysisOf("R-02");
    expect(result.verdict.label).toBe("GO");
    expect(result.verdict.rule).toBe(3);
    expect(result.scores.final).toBe(80);
  });

  it("U03 R-03은 Conditional Go, 규칙 2, 최종 56, 초과 0.6MM", () => {
    const result = analysisOf("R-03");
    expect(result.verdict.label).toBe("CONDITIONAL");
    expect(result.verdict.rule).toBe(2);
    expect(result.scores.final).toBe(56);
    expect(result.verdict.overloadMM).toBeCloseTo(0.6, 5);
  });

  it("U04 R-04는 No-Go, 규칙 1, 해소 불가 3개, 최종 18", () => {
    const result = analysisOf("R-04");
    expect(result.verdict.label).toBe("NO_GO");
    expect(result.verdict.rule).toBe(1);
    expect(result.verdict.blockingCount).toBe(3);
    expect(result.scores.final).toBe(18);
  });

  it("U05 R-05는 Conditional Go, 규칙 2, 실적 갭, 최종 71", () => {
    const result = analysisOf("R-05");
    expect(result.verdict.label).toBe("CONDITIONAL");
    expect(result.verdict.rule).toBe(2);
    expect(result.verdict.resolvableGaps).toEqual(["R-05-Q1"]);
    expect(result.scores.final).toBe(71);
  });

  it("U06 R-06은 No-Go, 규칙 1, 해소 불하 2개, 최종 19", () => {
    const result = analysisOf("R-06");
    expect(result.verdict.label).toBe("NO_GO");
    expect(result.verdict.rule).toBe(1);
    expect(result.verdict.blockingCount).toBe(2);
    expect(result.scores.final).toBe(19);
  });
});

describe("원가와 마진 (U07~U13)", () => {
  it("U07 R-01 원가 25,295.0, 마진율 20.95", () => {
    const cost = computeCost(sample("R-01").costPlan, 32000);
    expect(cost.totalCost).toBeCloseTo(25295, 5);
    expect(cost.marginRate).toBeCloseTo(20.95, 5);
    expect(cost.margin).toBeCloseTo(6705, 5);
  });

  it("U08 R-02 원가 53,673.0, 마진율 28.44", () => {
    const cost = computeCost(sample("R-02").costPlan, 75000);
    expect(cost.totalCost).toBeCloseTo(53673, 5);
    expect(cost.marginRate).toBeCloseTo(28.44, 5);
  });

  it("U09 R-03 원가 14,593.5, 마진율 18.93", () => {
    const cost = computeCost(sample("R-03").costPlan, 18000);
    expect(cost.totalCost).toBeCloseTo(14593.5, 5);
    expect(cost.marginRate).toBeCloseTo(18.93, 5);
  });

  it("U10 R-04 원가 99,490.0, 마진율 17.09", () => {
    const cost = computeCost(sample("R-04").costPlan, 120000);
    expect(cost.totalCost).toBeCloseTo(99490, 5);
    expect(cost.marginRate).toBeCloseTo(17.09, 5);
    expect(cost.totalMM).toBeCloseTo(83, 5);
  });

  it("U11 R-05 원가 41,580.5, 마진율 23.00", () => {
    const cost = computeCost(sample("R-05").costPlan, 54000);
    expect(cost.totalCost).toBeCloseTo(41580.5, 5);
    expect(cost.marginRate).toBeCloseTo(23, 5);
  });

  it("U12 R-06 원가 76,336.0, 마진율 15.18", () => {
    const cost = computeCost(sample("R-06").costPlan, 90000);
    expect(cost.totalCost).toBeCloseTo(76336, 5);
    expect(cost.marginRate).toBeCloseTo(15.18, 5);
  });

  it("U13 R-05 투찰률 90%는 지분 비용 14,580, 마진율 17.78", () => {
    const cost = computeCost(sample("R-05").costPlan, 54000);
    const scenario = cost.bidScenarios.find((s) => s.rate === 90);
    expect(scenario).toBeTruthy();
    expect(scenario!.cost).toBeCloseTo(39960.5, 5);
    expect(scenario!.marginRate).toBeCloseTo(17.78, 5);
  });
});

describe("축별 점수 (U14~U24)", () => {
  it("U14 R-04 S1 인증점 0, 인력점 10, 총 10", () => {
    const result = scoreS1(analysisOf("R-04").requirements, company);
    expect(result.certScore).toBe(0);
    expect(result.staffScore).toBe(10);
    expect(result.score).toBe(10);
  });

  it("U15 R-06 S1 인증점 15, 인력점 5, 총 20", () => {
    const result = scoreS1(analysisOf("R-06").requirements, company);
    expect(result.certScore).toBe(15);
    expect(result.staffScore).toBe(5);
    expect(result.score).toBe(20);
  });

  it("U16 R-01 S2 매칭 P-03, P-04, 22점", () => {
    const result = scoreS2(analysisOf("R-01").requirements, references, company);
    expect(result.matchedRefIds).toEqual(["P-03", "P-04"]);
    expect(result.score).toBe(22);
  });

  it("U17 R-04 S2 건수점 12, 금액 감점 -10, 4점", () => {
    const result = scoreS2(analysisOf("R-04").requirements, references, company);
    expect(result.countScore).toBe(12);
    expect(result.amountPenalty).toBe(-10);
    expect(result.score).toBe(4);
  });

  it("U18 R-05 S2 10점", () => {
    expect(scoreS2(analysisOf("R-05").requirements, references, company).score).toBe(10);
  });

  it("U19 R-03 S3 h -0.2, 초과 0.6MM, 6점", () => {
    const rfp = sample("R-03");
    const result = scoreS3(rfp.costPlan, staff, confirmedProjects, rfp.period, analysisOf("R-03").requirements);
    expect(result.h).toBeCloseTo(-0.2, 5);
    expect(result.overloadMM).toBeCloseTo(0.6, 5);
    expect(result.score).toBe(6);
  });

  it("U20 R-06 S3 불가달 1, 일반인력감점 8, 상주감점 6, 3점", () => {
    const rfp = sample("R-06");
    const result = scoreS3(rfp.costPlan, staff, confirmedProjects, rfp.period, analysisOf("R-06").requirements);
    expect(result.unavailableCount).toBe(1);
    expect(result.penalties.general).toBe(8);
    expect(result.penalties.onsite).toBe(6);
    expect(result.score).toBe(3);
  });

  it("U21 S4 마진율 28.44, 예산 7.5억, 가격 20점이면 12점", () => {
    expect(scoreS4(28.44, 75000, { tech: 80, price: 20 }).score).toBe(12);
  });

  it("U22 S4 마진율 20.00 경계는 하한 포함으로 마진점 3", () => {
    expect(scoreS4(20, 50000, { tech: 80, price: 20 }).marginPoint).toBe(3);
  });

  it("U23 R-05 S5 연속성 4, 총 10점", () => {
    const rfp = sample("R-05");
    const result = scoreS5(rfp, company, references, confirmedProjects);
    expect(result.continuityPoint).toBe(4);
    expect(result.score).toBe(10);
  });

  it("U24 R-02 S5 업종 실적 P-02, K-01로 9점", () => {
    const result = scoreS5(sample("R-02"), company, references, confirmedProjects);
    expect(result.continuityPoint).toBe(3);
    expect(result.score).toBe(9);
  });
});

describe("리스크 감점 (U25~U27)", () => {
  it("U25 R-02 태그 T02, T03, T04에 감점 6", () => {
    const result = analysisOf("R-02");
    expect(result.risks.map((risk) => risk.id).sort()).toEqual(["T02", "T03", "T04"]);
    expect(result.scores.penalty).toBe(6);
  });

  it("U26 R-06 태그 T09~T13에 감점 15", () => {
    const result = analysisOf("R-06");
    expect(result.risks.map((risk) => risk.id).sort()).toEqual(["T09", "T10", "T11", "T12", "T13"]);
    expect(result.scores.penalty).toBe(15);
  });

  it("U27 태그 합이 20을 넘으면 20에서 멈춘다", () => {
    const rfp: Rfp = {
      ...sample("R-06"),
      rawText:
        "지정 솔루션사 연동이 협력 필수 조건입니다. 발주처는 자료 제공 의무가 있고 착수 후 2주 내 보고서 제출. 보안 심사 1회.",
      budget: 15000,
      period: { start: "2026-01", end: "2027-03" },
      scoring: { tech: 50, price: 50 },
      taskTags: ["생성형AI", "데이터진단"],
      includesOperation: true,
      costPlan: {
        allocations: [],
        externals: [{ label: "외부 상주 PM", amount: 1000, kind: "fixed", role: "onsite" }],
        laborCost: 0,
        overhead: 0,
        externalCost: 1000,
        totalCost: 1000,
        margin: 14000,
        marginRate: 93.33,
        bidScenarios: [],
        totalMM: 0,
      },
    };
    const base = (id: string, kind: Requirement["kind"], params: Requirement["params"], status: Requirement["status"]): Requirement => ({
      id,
      kind,
      clauseRef: "제5조",
      quote: "",
      label: "",
      params,
      mandatory: true,
      status,
      evidence: "",
    });
    const requirements: Requirement[] = [
      base("X-Q1", "reference", { jointAllowed: true }, "gapResolvable"),
      base("X-Q2", "cert", { certIds: ["C-04"], bonusCertIds: ["C-04"] }, "gapBlocking"),
      base("X-Q3", "onsite", { count: 8, months: 10 }, "gapBlocking"),
      base("X-Q4", "contract", { noReplace: true, withinDays: 7, penaltyRate: 0.3 }, "met"),
    ];
    const result = applyRiskPenalties({
      rfp,
      requirements,
      s3: {
        score: 0,
        h: 0,
        overloadMM: 0,
        unavailableCount: 0,
        generalMax: 0,
        onsiteMonths: 10,
        penalties: { headroom: 5, overload: 0, unavailable: 0, general: 0, onsite: 5 },
        details,
      },
      cost: rfp.costPlan,
      company,
    });
    expect(result.penalty).toBe(20);
    expect(result.tags.reduce((sum, tag) => sum + tag.penalty, 0)).toBe(20);
    expect(result.tags.length).toBeLessThan(15);
  });
});

describe("리소스 충돌 (U28~U31)", () => {
  const plansOf = (ids: string[]): CostPlan[] => ids.map((id) => sample(id).costPlan);

  it("U28 R-03 단건은 B가 6~8월 0.2씩 초과해 합계 0.6MM", () => {
    const result = detectConflicts(plansOf(["R-03"]), staff, confirmedProjects);
    const cells = result.overloads.filter((cell) => cell.staffId === "B");
    expect(cells.map((cell) => cell.month)).toEqual([6, 7, 8]);
    cells.forEach((cell) => expect(cell.excess).toBeCloseTo(0.2, 5));
    expect(result.overloadMM).toBeCloseTo(0.6, 5);
  });

  it("U29 R-01 + R-02는 C가 5~7월 0.2씩 초과하고 D는 초과 없음", () => {
    const result = detectConflicts(plansOf(["R-01", "R-02"]), staff, confirmedProjects);
    const cells = result.overloads.filter((cell) => cell.staffId === "C");
    expect(cells.map((cell) => cell.month)).toEqual([5, 6, 7]);
    expect(result.excessByStaff.C).toBeCloseTo(0.6, 5);
    expect(result.excessByStaff.D).toBe(0);
  });

  it("U30 R-01 + R-02 + R-03은 D가 6~7월 0.4씩 초과해 0.8MM", () => {
    const result = detectConflicts(plansOf(["R-01", "R-02", "R-03"]), staff, confirmedProjects);
    const cells = result.overloads.filter((cell) => cell.staffId === "D");
    expect(cells.map((cell) => cell.month)).toEqual([6, 7]);
    expect(result.excessByStaff.D).toBeCloseTo(0.8, 5);
  });

  it("U31 R-02 + R-05는 C가 6~10월 0.6씩 초과해 3.0MM", () => {
    const result = detectConflicts(plansOf(["R-02", "R-05"]), staff, confirmedProjects);
    const cells = result.overloads.filter((cell) => cell.staffId === "C");
    expect(cells.map((cell) => cell.month)).toEqual([6, 7, 8, 9, 10]);
    expect(result.excessByStaff.C).toBeCloseTo(3, 5);
  });
});

describe("요건 추출 (U32~U37)", () => {
  it("U32 사업예산 금 5.4억은 54,000만 원", () => {
    expect(extractRequirements("사업예산 금 5.4억 원", "rfp").fields.budget).toBeCloseTo(54000, 5);
  });

  it("U33 사업비 33,000,000원 부가세 포함은 3,000만 원", () => {
    expect(extractRequirements("사업비 33,000,000원(부가세 포함)", "rfp").fields.budget).toBeCloseTo(3000, 5);
  });

  it("U34 단일 5억 이상 표기에서 minSingle 5를 찾는다", () => {
    expect(extractRequirements("그중 단일 5억 이상 1건", "rfp").fields.minSingle).toBe(5);
  });

  it("U35 PM 경력 10년 이상 1명은 인력 요건으로 추출된다", () => {
    const result = extractRequirements("제5조 3항: PM 경력 10년 이상 1명", "rfp");
    const req = result.requirements.find((item) => item.kind === "staff");
    expect(req).toBeTruthy();
    expect(req!.params.role).toBe("PM");
    expect(req!.params.years).toBe(10);
  });

  it("U36 착수 후 2주 내 현황 분석 보고는 착수 기한이 아니라 산출물로 분류된다", () => {
    const result = extractRequirements("4.2 착수 후 2주 내 현황 분석 보고서 제출", "rfp");
    expect(result.fields.startWithinDays).toBeNull();
    expect(result.requirements.every((req) => req.kind !== "start")).toBe(true);
    expect(result.requirements.some((req) => req.kind === "deliverable")).toBe(true);
  });

  it("U37 샘플 6건은 신뢰도 1.0이고 정답 요건 24개가 모두 일치한다", () => {
    let total = 0;
    for (const rfp of rfps) {
      const extracted = extractRequirements(rfp.rawText, "rfp", rfp.id);
      expect(extracted.confidence).toBe(1);
      expect(extracted.requirements).toHaveLength(4);
      for (const answer of rfp.requirements) {
        const found = extracted.requirements.find((req) => req.id === answer.id);
        expect(found).toBeTruthy();
        expect(found!.kind).toBe(answer.kind);
        expect(found!.clauseRef).toBe(answer.clauseRef);
        expect(found!.params).toEqual(answer.params);
        expect(found!.mandatory).toBe(answer.mandatory);
        total += 1;
      }
    }
    expect(total).toBe(24);
  });
});

describe("프롬프트와 재현 (U38~U41)", () => {
  it("U38 P1 클로드 프롬프트는 치환되지 않은 변수가 없고 금지 표현을 담는다", () => {
    const rfp = sample("R-05");
    const analysis = analyzeRfp(rfp);
    const prompt = buildPrompt("P1", "claude", { rfp, analysis, company });
    expect(prompt.text.includes("{{")).toBe(false);
    expect(prompt.text).toContain("혁신적");
  });

  it("U39 P4 제미나이 프롬프트는 원문 9,000자를 요약으로 바꾸고 8,000자 이하", () => {
    const rfp: Rfp = { ...sample("R-05"), rawText: "가상 공고 원문 ".repeat(1200) };
    const analysis = analyzeRfp(sample("R-05"));
    const prompt = buildPrompt("P4", "gemini", { rfp, analysis, company });
    expect(prompt.truncated).toBe(true);
    expect(prompt.length).toBeLessThanOrEqual(8000);
  });

  it("U40 프롬프트는 이메일과 전화번호를 [삭제됨]으로 바꾼다", () => {
    const rfp: Rfp = {
      ...sample("R-05"),
      rawText: "문의: plan@example.com / 010-1234-5678 로 연락 주세요. 사업예산 금 5.4억 원",
    };
    const analysis = analyzeRfp(sample("R-05"));
    const prompt = buildPrompt("P4", "claude", { rfp, analysis, company });
    expect(prompt.text).toContain("[삭제됨]");
    expect(prompt.text).not.toContain("plan@example.com");
    expect(prompt.text).not.toContain("010-1234-5678");
  });

  it("U41 같은 입력을 10회 실행하면 결과 해시가 모두 같다", () => {
    for (const rfp of rfps) {
      const hashes = Array.from({ length: 10 }, () => analyzeRfp(rfp).hash);
      expect(new Set(hashes).size).toBe(1);
    }
  });
});

describe("변형과 시뮬레이터 (U42~U44)", () => {
  it("U42 R-02 납기 1개월 단축은 S3 0, 최종 65, Conditional Go", () => {
    const rfp = sample("R-02");
    const months = [5, 6, 7, 8, 9];
    const plan = rfp.costPlan;
    const scaled: CostPlan = {
      ...plan,
      allocations: plan.allocations.map((allocation) => ({
        ...allocation,
        months,
        mm: Math.round(((allocation.mm * allocation.months.length) / months.length) * 100) / 100,
      })),
    };
    const result = analyzeRfp(rfp, { planOverride: scaled, overrides: { period: { start: "2026-05", end: "2026-09" } } });
    expect(result.scores.s3).toBe(0);
    expect(result.scores.final).toBe(65);
    expect(result.verdict.label).toBe("CONDITIONAL");
  });

  it("U43 6건 기본 상태의 가중 파이프라인 5.72억, 가중 달성률 63.83%", () => {
    const analyses = analyzeAllSamples();
    const result = simulate(defaultCandidates(analyses, PROBABILITY_DEFAULTS), {
      analyses,
      staff,
      confirmed: confirmedProjects,
    });
    expect(result.weightedPipeline).toBeCloseTo(5.72, 2);
    expect(result.achievement.weighted).toBeCloseTo(63.83, 2);
    expect(result.confirmedRevenue).toBeCloseTo(9.6, 2);
  });

  it("U44 조합 추천 1순위 R-02, 2순위 R-01 + R-05", () => {
    const analyses = analyzeAllSamples();
    const result = simulate(defaultCandidates(analyses, PROBABILITY_DEFAULTS), {
      analyses,
      staff,
      confirmed: confirmedProjects,
    });
    expect(result.recommendations[0].combo).toEqual(["R-02"]);
    expect(result.recommendations[1].combo).toEqual(["R-01", "R-05"]);
  });

  it("U45 승인 건의 후보 포함을 해제하면 확정 매출과 부하 계산에서 빠진다", () => {
    const analyses = analyzeAllSamples();
    const base = defaultCandidates(analyses, PROBABILITY_DEFAULTS);
    const approved = {
      ...base,
      candidates: base.candidates.map((c) => (c.rfpId === "R-01" ? { ...c, approved: true } : c)),
    };
    const excluded = {
      ...approved,
      candidates: approved.candidates.map((c) => (c.rfpId === "R-01" ? { ...c, included: false } : c)),
    };
    const ctx = { analyses, staff, confirmed: confirmedProjects };
    expect(simulate(approved, ctx).confirmedRevenue).toBeCloseTo(12.8, 2);
    expect(simulate(excluded, ctx).confirmedRevenue).toBeCloseTo(9.6, 2);
    expect(simulate(excluded, ctx).weightedPipeline).toBeCloseTo(simulate(approved, ctx).weightedPipeline, 5);
  });
});

describe("정답 표와의 합계 비교", () => {
  it("6건 최종 점수와 마진율이 정답 표와 같다", () => {
    for (const rfp of rfps) {
      const result = analyzeRfp(rfp);
      const answer = ANSWERS[rfp.id];
      expect(result.scores.final).toBe(answer.final);
      expect(result.cost.marginRate).toBeCloseTo(answer.marginRate, 2);
      expect(result.cost.totalCost).toBeCloseTo(answer.totalCost, 1);
      expect(result.cost.totalMM).toBeCloseTo(answer.totalMM, 1);
    }
  });
});
