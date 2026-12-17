/**
 * 이 파일이 하는 일
 * 데모의 가상 회사 '넥스트웨이브 AX 컨설팅' 프로필과 보유 인증, 고정 기준값을 정의합니다.
 * 모든 금액 단위는 만 원이고, 기준일과 실적 인정 시작일은 데이터에 고정되어 있습니다.
 * 필요한 환경변수: 없음
 */

import type { Company } from "@/lib/types";

export const company: Company = {
  id: "NW",
  name: "넥스트웨이브 AX 컨설팅",
  foundedAt: "2021-03",
  headcount: 12,
  coreBusinessTags: ["AX전략", "AI서비스기획", "데이터플랫폼", "생성형AI"],
  revenueTarget: 240000,
  confirmedRevenue: 96000,
  baseDate: "2026-01-05",
  referenceStartDate: "2023-01-01",
  certifications: [
    { id: "C-01", name: "소프트웨어사업자 신고", held: true, leadTimeDays: 30 },
    { id: "C-02", name: "정보보호 인증 IS-27", held: true, leadTimeDays: 90 },
    { id: "C-03", name: "벤처기업 확인", held: true, leadTimeDays: 60 },
    { id: "C-04", name: "데이터 품질 인증 DQ-2", held: false, leadTimeDays: 120 },
    { id: "C-05", name: "클라우드 보안 인증 CS-1", held: false, leadTimeDays: 150 },
  ],
};

/** 데모 기준일 (2026-01-05) */
export const BASE_DATE = "2026-01-05";
/** 2026년 확정 매출 9.6억 (만 원) */
export const CONFIRMED_REVENUE = 96000;
/** 2026년 매출 목표 24.0억 (만 원) */
export const REVENUE_TARGET = 240000;
/** 간접비율 15% */
export const OVERHEAD_RATE = 0.15;
/** 일반 수행 인력 풀 8명 */
export const POOL_HEADCOUNT = 8;

export function getCertification(id: string) {
  return company.certifications.find((c) => c.id === id) ?? null;
}

export function heldCertificationIds(): string[] {
  return company.certifications.filter((c) => c.held).map((c) => c.id);
}
