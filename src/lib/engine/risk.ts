/**
 * 이 파일이 하는 일
 * 6.8 리스크 감점 0~20입니다. 태그 ID 순으로 발동 조건을 평가해 감점을 합산하고,
 * 합계는 20에서 멈춥니다. 태그의 문장 사전(대응 방안, 담당)은 risk-tags 데이터에서 가져옵니다.
 * 필요한 환경변수: 없음
 */

import type { Company, CostPlan, Requirement, Rfp, RiskTag } from "@/lib/types";
import { RISK_CATALOG } from "@/lib/data/risk-tags";
import { periodMonths } from "@/lib/engine/conflicts";
import type { S3Result } from "@/lib/engine/score-s3";

export interface RiskInput {
  rfp: Rfp;
  requirements: Requirement[];
  s3: S3Result;
  cost: CostPlan;
  company: Company;
}

export interface RiskResult {
  tags: RiskTag[];
  penalty: number;
  appliedIds: string[];
}

function conditionHolds(id: string, input: RiskInput): boolean {
  const { rfp, requirements, s3, cost, company } = input;
  const text = rfp.rawText;
  const months = periodMonths(rfp.period.start, rfp.period.end).length;
  const referenceReq = requirements.find((r) => r.kind === "reference");
  const certReqs = requirements.filter((r) => r.kind === "cert");
  const onsiteReq = requirements.find((r) => r.kind === "onsite");
  const noReplace = requirements.some((r) => r.params.noReplace);
  const startReq = requirements.find((r) => typeof r.params.withinDays === "number");
  const penaltyReq = requirements.find((r) => typeof r.params.penaltyRate === "number");
  const bonusCertIds = [...new Set(certReqs.flatMap((r) => r.params.bonusCertIds ?? []))];

  switch (id) {
    case "T01":
      return /자료\s*(제공|협조)/.test(text) && /착수\s*후\s*[0-9]+\s*(일|주)\s*내[^\n]{0,24}?보고/.test(text);
    case "T02":
      return /지정/.test(text) && /협력\s*필수/.test(text) && /솔루션/.test(text);
    case "T03":
      return s3.h <= 0;
    case "T04":
      return /보안\s*심사|보안성\s*검토/.test(text);
    case "T05":
      return noReplace && s3.h <= 0;
    case "T06":
      return rfp.budget < 20000 && rfp.taskTags.length >= 2;
    case "T07":
      return certReqs.some((r) => r.status === "gapBlocking");
    case "T08":
      return Boolean(onsiteReq && onsiteReq.status === "gapBlocking" && cost.externals.some((e) => e.role === "onsite"));
    case "T09":
      return months >= 10;
    case "T10":
      return rfp.scoring.price > 30;
    case "T11":
      return Boolean(penaltyReq && (penaltyReq.params.penaltyRate ?? 0) >= 0.3);
    case "T12":
      return Boolean(startReq && (startReq.params.withinDays ?? 999) <= 14);
    case "T13":
      return rfp.includesOperation && Number(rfp.period.end.slice(0, 4)) >= 2027;
    case "T14":
      return Boolean(
        referenceReq && referenceReq.status === "gapResolvable" && referenceReq.params.jointAllowed,
      );
    case "T15":
      return bonusCertIds.some((id2) => !company.certifications.find((c) => c.id === id2)?.held);
    default:
      return false;
  }
}

export function applyRiskPenalties(input: RiskInput): RiskResult {
  const tags: RiskTag[] = [];
  let penalty = 0;
  for (const entry of RISK_CATALOG) {
    if (!conditionHolds(entry.id, input)) continue;
    if (penalty >= 20) break;
    const applied = Math.min(entry.penalty, 20 - penalty);
    penalty += applied;
    tags.push({
      id: entry.id,
      name: entry.name,
      penalty: applied,
      likelihood: entry.likelihood,
      impact: entry.impact,
      response: entry.response,
      owner: entry.owner,
      clauseRef: entry.clauseRef,
    });
  }
  return { tags, penalty, appliedIds: tags.map((t) => t.id) };
}
