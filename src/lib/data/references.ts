/**
 * 이 파일이 하는 일
 * 수행 실적 P-01~P-05와 확정 사업 K-01을 정의합니다. 실적 인정 여부는 기준일(2026-01-05)에서
 * 최근 3년(2023-01-01 이후 완료)인지로 계산하며, K-01은 실적이 아니라 진행 예정 사업입니다.
 * 필요한 환경변수: 없음
 */

import type { ConfirmedProject, Reference } from "@/lib/types";

export const references: Reference[] = [
  {
    id: "P-01",
    client: "한빛공공데이터원",
    title: "공공데이터 개방 플랫폼 고도화",
    sector: "public",
    amount: 4.2,
    start: "2024-03",
    end: "2024-11",
    taskTags: ["데이터플랫폼"],
    industry: "공공데이터",
  },
  {
    id: "P-02",
    client: "서우금융그룹",
    title: "생성형 AI 상담 업무 자동화 1단계",
    sector: "private",
    amount: 2.8,
    start: "2025-02",
    end: "2025-08",
    taskTags: ["생성형AI"],
    industry: "금융",
  },
  {
    id: "P-03",
    client: "대한스마트시티협회",
    title: "스마트시티 AX 전략 수립",
    sector: "public",
    amount: 1.6,
    start: "2025-04",
    end: "2025-09",
    taskTags: ["AX전략"],
    industry: "도시행정",
  },
  {
    id: "P-04",
    client: "청람물류공사",
    title: "AI 수요예측 서비스 기획",
    sector: "public",
    amount: 1.2,
    start: "2023-05",
    end: "2023-10",
    taskTags: ["AI서비스기획"],
    industry: "물류",
  },
  {
    id: "P-05",
    client: "미래교통연구원",
    title: "교통 데이터 통합 플랫폼 구축",
    sector: "public",
    amount: 5.6,
    start: "2022-02",
    end: "2022-12",
    taskTags: ["데이터플랫폼"],
    industry: "교통",
  },
];

export const confirmedProjects: ConfirmedProject[] = [
  {
    id: "K-01",
    client: "서우금융그룹",
    title: "생성형 AI 상담 자동화 2단계",
    amount: 3.5,
    industry: "금융",
    start: "2026-03",
    end: "2026-09",
    allocations: [
      { staffId: "B", months: [6, 7, 8, 9], mm: 0.7 },
      { staffId: "C", months: [3, 4], mm: 0.3 },
    ],
  },
];

export function getReference(id: string) {
  return references.find((r) => r.id === id) ?? null;
}
