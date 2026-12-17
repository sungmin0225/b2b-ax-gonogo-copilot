/**
 * 이 파일이 하는 일
 * 6.5 S3 리소스 가용 20점입니다. K-01 투입을 뺀 잔여 가용 공수에서 계획 투입을 뺀 여유의
 * 최솟값, 초과 MM, 투입 불가 달, 일반 인력 최대 수요, 상주 개월로 감점을 계산합니다.
 * 필요한 환경변수: 없음
 */

import type { ConfirmedProject, CostPlan, Requirement, ScoreDetail, Staff } from "@/lib/types";
import { periodMonths, resourceProfile } from "@/lib/engine/conflicts";

export interface S3Result {
  score: number;
  h: number;
  overloadMM: number;
  unavailableCount: number;
  generalMax: number;
  onsiteMonths: number;
  penalties: { headroom: number; overload: number; unavailable: number; general: number; onsite: number };
  details: ScoreDetail[];
}

function headroomPenalty(h: number): number {
  if (h >= 0.5) return 0;
  if (h >= 0.2) return 2;
  if (h > 0) return 3;
  return 5;
}

function generalPenalty(generalMax: number): number {
  if (generalMax <= 6) return 0;
  if (generalMax <= 8) return 8;
  return 10;
}

export function scoreS3(
  plan: CostPlan,
  staff: Staff[],
  confirmed: ConfirmedProject[],
  period: { start: string; end: string },
  requirements: Requirement[],
): S3Result {
  const months = periodMonths(period.start, period.end);
  const profile = resourceProfile(plan.allocations, staff, confirmed, months);
  const onsiteReq = requirements.find((r) => r.kind === "onsite");
  const onsiteMonths = onsiteReq?.params.months ?? 0;

  const penalties = {
    headroom: headroomPenalty(profile.h),
    overload: Math.round(15 * profile.overloadMM * 10) / 10,
    unavailable: profile.unavailableCount,
    general: generalPenalty(profile.generalMax),
    onsite: onsiteMonths * 0.5,
  };
  const total = penalties.headroom + penalties.overload + penalties.unavailable + penalties.general + penalties.onsite;
  const score = Math.max(0, Math.round(20 - total));

  const details: ScoreDetail[] = [
    {
      axis: "리소스",
      item: "최소 여유 공수",
      clauseRef: "사업 기간",
      companyValue: profile.hasAllocation ? `최소 여유 ${profile.h.toFixed(1)}MM` : "핵심 인력 투입 없음",
      gap: profile.h >= 0.5 ? "충족" : profile.h <= 0 ? "여유 없음" : "여유 부족",
      score: `S3 −${penalties.headroom}`,
    },
  ];
  if (profile.overloadMM > 0) {
    details.push({
      axis: "리소스",
      item: "초과 공수",
      clauseRef: "사업 기간",
      companyValue: `${profile.overloadMM.toFixed(1)}MM 초과`,
      gap: "계획 초과",
      score: `S3 −${penalties.overload}`,
    });
  }
  if (profile.unavailableCount > 0) {
    details.push({
      axis: "리소스",
      item: "투입 불가 달",
      clauseRef: "사업 기간",
      companyValue: `${profile.unavailableCount}명의 불가 달이 사업 기간에 포함`,
      gap: "일정 조정 필요",
      score: `S3 −${penalties.unavailable}`,
    });
  }
  if (penalties.general > 0) {
    details.push({
      axis: "리소스",
      item: "일반 인력 수요",
      clauseRef: "과업 범위",
      companyValue: `월 최대 ${profile.generalMax.toFixed(1)}MM`,
      gap: "8.0MM 초과 수요",
      score: `S3 −${penalties.general}`,
    });
  }
  if (penalties.onsite > 0) {
    details.push({
      axis: "리소스",
      item: "상주 인원",
      clauseRef: onsiteReq?.clauseRef ?? "제6조",
      companyValue: `상주 ${onsiteMonths}개월`,
      gap: "상주 부담",
      score: `S3 −${penalties.onsite}`,
    });
  }

  return {
    score,
    h: profile.h,
    overloadMM: profile.overloadMM,
    unavailableCount: profile.unavailableCount,
    generalMax: profile.generalMax,
    onsiteMonths,
    penalties,
    details,
  };
}
