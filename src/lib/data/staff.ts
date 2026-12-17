/**
 * 이 파일이 하는 일
 * 핵심 인력 A~D와 일반 수행 인력 풀 G의 가용 공수, 투입 불가 달, 월 원가단가를 정의합니다.
 * 월별 기본 가용 공수는 1월~12월 순서이고 다음 해(2027년 1~3월)는 1.0으로 이어집니다.
 * 필요한 환경변수: 없음
 */

import type { Staff } from "@/lib/types";

const full = 1.0;

export const staff: Staff[] = [
  {
    id: "A",
    role: "AX 전략 리드, 사업 PM",
    years: 14,
    skillTags: ["AX전략", "공공PM", "제안발표", "PM"],
    monthlyCapacity: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0, 0.8, 0.8, 0.8, 0.8],
    unavailableMonths: [8],
    unitCost: 1400,
    conflictCheck: true,
  },
  {
    id: "B",
    role: "데이터 플랫폼 아키텍트",
    years: 10,
    skillTags: ["데이터파이프라인", "클라우드", "데이터진단", "데이터 아키텍트"],
    monthlyCapacity: [full, full, full, full, full, full, full, full, full, full, full, full],
    unavailableMonths: [],
    unitCost: 1200,
    conflictCheck: true,
  },
  {
    id: "C",
    role: "생성형 AI 엔지니어",
    years: 6,
    skillTags: ["LLM", "RAG", "업무자동화", "금융도메인"],
    monthlyCapacity: [full, full, full, full, full, full, full, full, full, full, full, 0],
    unavailableMonths: [12],
    unitCost: 1100,
    conflictCheck: true,
  },
  {
    id: "D",
    role: "서비스 기획 및 UX",
    years: 4,
    skillTags: ["서비스기획", "UX리서치", "화면설계"],
    monthlyCapacity: [full, 0, full, full, full, full, full, full, full, full, full, full],
    unavailableMonths: [2],
    unitCost: 800,
    conflictCheck: true,
  },
  {
    id: "G",
    role: "일반 수행 인력 풀 (8명)",
    years: 0,
    skillTags: ["데이터 실무", "AI 개발", "기획 실무", "운영"],
    monthlyCapacity: [8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8],
    unavailableMonths: [],
    unitCost: 700,
    conflictCheck: false,
  },
];

export const coreStaff = staff.filter((s) => s.conflictCheck);
export const poolStaff = staff.find((s) => s.id === "G")!;

export function getStaff(id: string): Staff {
  const found = staff.find((s) => s.id === id);
  if (!found) throw new Error(`알 수 없는 팀원 ID: ${id}`);
  return found;
}

/** 해당 월의 기본 가용 공수 (13~15월은 다음 해로 보고 1.0 가정) */
export function capacityOf(id: string, month: number): number {
  const s = getStaff(id);
  if (month >= 1 && month <= 12) return s.monthlyCapacity[month - 1];
  return s.conflictCheck ? 1.0 : s.monthlyCapacity[0];
}
