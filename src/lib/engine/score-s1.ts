/**
 * 이 파일이 하는 일
 * 6.3 S1 자격 적합 30점입니다. 필수 인증 보유 비율로 인증점 15점, 미충족 인력 요건 수로
 * 인력점 15점을 계산합니다. 착수 기한 조건이 있고 상주 요건이 미충족이면 인력 미충족으로 1건 더 셉니다.
 * 필요한 환경변수: 없음
 */

import type { Company, Requirement, ScoreDetail } from "@/lib/types";

export interface S1Result {
  score: number;
  certScore: number;
  staffScore: number;
  certIds: string[];
  heldCount: number;
  unmetStaff: number;
  details: ScoreDetail[];
}

export function scoreS1(requirements: Requirement[], company: Company): S1Result {
  const certReqs = requirements.filter((r) => r.kind === "cert" && r.mandatory);
  const certIds = [...new Set(certReqs.flatMap((r) => r.params.certIds ?? []))].sort();
  const heldCount = certIds.filter((id) => company.certifications.find((c) => c.id === id)?.held).length;
  const certScore = certIds.length === 0 ? 15 : Math.round((15 * heldCount) / certIds.length);

  const unmetStaffReqs = requirements.filter(
    (r) => (r.kind === "staff" || r.kind === "onsite") && r.mandatory && r.status !== "met",
  );
  const startReq = requirements.find(
    (r) => r.kind === "contract" && typeof r.params.withinDays === "number",
  );
  const onsiteUnmet = requirements.some((r) => r.kind === "onsite" && r.status !== "met");
  const startPenalty = startReq && onsiteUnmet ? 1 : 0;
  const unmetStaff = unmetStaffReqs.length + startPenalty;
  const staffScore = Math.max(0, 15 - 5 * unmetStaff);

  const details: ScoreDetail[] = [];
  const certReq = certReqs[0];
  details.push({
    axis: "역량과 레퍼런스",
    item: "필수 인증 보유",
    clauseRef: certReq?.clauseRef ?? "제5조",
    companyValue: certIds.length > 0 ? `${certIds.join(", ")} 중 ${heldCount}건 보유` : "필수 인증 없음",
    gap: certIds.length - heldCount > 0 ? `${certIds.length - heldCount}건 미보유` : "충족",
    score: `S1 ${certScore}/15`,
  });

  for (const req of unmetStaffReqs) {
    details.push({
      axis: "역량과 레퍼런스",
      item: req.label,
      clauseRef: req.clauseRef,
      companyValue: req.evidence,
      gap: "미충족",
      score: "S1 −5",
    });
  }
  if (startPenalty > 0 && startReq) {
    details.push({
      axis: "역량과 레퍼런스",
      item: "착수 기한과 상주 인력",
      clauseRef: startReq.clauseRef,
      companyValue: startReq.evidence,
      gap: "상주 요건 미충족과 겹침",
      score: "S1 −5",
    });
  }

  return { score: certScore + staffScore, certScore, staffScore, certIds, heldCount, unmetStaff, details };
}
