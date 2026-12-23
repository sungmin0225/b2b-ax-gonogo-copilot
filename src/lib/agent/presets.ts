/**
 * 이 파일이 하는 일
 * v2 수주 에이전트가 원클릭으로 실행하는 가상 RFP 프리셋 3건을 정의합니다.
 * ① 대기업 임직원 AX 해커톤(예산 충분, 일정 촉박, Go) ② 공공 AI 실증 챌린지(보안 요건 높음, 정보 누락 많음, Conditional Go)
 * ③ 초저마진 단기 운영 대행(No-Go 유도)입니다. 모든 회사, 기관, 금액은 가상이며 실존 조직과 관계가 없습니다.
 * 규칙 엔진이 그대로 분석할 수 있도록 v1 샘플과 같은 Rfp 구조로 정의합니다.
 * 필요한 환경변수: 없음
 */

import type { CostPlan, Rfp } from "@/lib/types";

function plan(allocations: CostPlan["allocations"], externals: CostPlan["externals"] = []): CostPlan {
  return {
    allocations,
    externals,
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

export interface AgentPresetMeta {
  id: string;
  badge: string;
  name: string;
  tagline: string;
  budgetEok: number;
  periodLabel: string;
  expectation: string;
  /** 첫 자기검증에서 근거가 약하다고 나올 항목 (화면 안내용) */
  expectedGaps: string[];
}

export const agentPresetMeta: AgentPresetMeta[] = [
  {
    id: "AG-01",
    badge: "프리셋 1",
    name: "대기업 임직원 AX 해커톤",
    tagline: "예산 충분, 일정 촉박",
    budgetEok: 4.2,
    periodLabel: "2026.03 ~ 2026.05 (3개월)",
    expectation: "규칙 엔진 Go 권역. 일정 촉박과 행사 운영 병목을 마진 시뮬레이션으로 확인",
    expectedGaps: [],
  },
  {
    id: "AG-02",
    badge: "프리셋 2",
    name: "공공 AI 실증 챌린지",
    tagline: "보안 요건 높음, 정보 누락 많음",
    budgetEok: 3.0,
    periodLabel: "2026.04 ~ 2026.10 (7개월)",
    expectation: "규칙 엔진 Conditional Go. 평가 배점과 보안 조건이 빠져 자기검증 후 보강 호출",
    expectedGaps: ["보안, 대외비 조건"],
  },
  {
    id: "AG-03",
    badge: "프리셋 3",
    name: "초저마진 단기 운영 대행",
    tagline: "No-Go 유도",
    budgetEok: 0.9,
    periodLabel: "2026.02 ~ 2026.04 (3개월)",
    expectation: "규칙 엔진 No-Go. 유통 실적과 상주 인력 요건이 해소 불가 갭",
    expectedGaps: [],
  },
];

export const agentPresets: Rfp[] = [
  {
    id: "AG-01",
    title: "임직원 AX 해커톤 운영 및 우수 실무 사례 발굴",
    client: "태성전자 (가상)",
    sector: "private",
    summary: "대기업 임직원 200명 규모 AX 해커톤, 예산 4.2억, 일정 3개월",
    rawText: `[가상 공고] 2026-태성-AX-11 임직원 AX 해커톤 운영 및 우수 실무 사례 발굴

1. 사업 개요
1.1 발주처: 태성전자 (가상)
1.2 사업예산: 금 4.2억 원 (부가세 제외)
1.3 사업기간: 2026.03 ~ 2026.05 (3개월)
1.4 제출마감: 2026.01.16 18:00까지
1.5 계약방법: 일반경쟁, 단독 수행

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 임직원 대상 AX 전략 수립 또는 생성형 AI 교육과 해커톤 운영 실적 1건 이상
2.2 제5조 2항: 소프트웨어사업자 신고를 필한 업체
2.3 제5조 3항: PM 경력 8년 이상 1명

3. 평가 기준
3.1 기술평가 85점, 가격평가 15점

4. 과업 범위
4.1 전사 임직원 200명 대상 AX 해커톤 기획과 운영, 우수 실무 사례집 발간
4.2 계약 후 즉시 착수하여 착수 후 3주 내 세부 운영 계획서 제출
4.3 참가자 모집과 멘토링, 현장 운영, 시상식 진행
4.4 행사장 대관과 운영 장비, 홍보물 제작은 수행사가 조달한다

5. 계약 조건
5.1 산출물 검수 후 대금을 지급한다`,
    requirements: [],
    budget: 42000,
    period: { start: "2026-03", end: "2026-05" },
    deadline: "2026-01-16",
    scoring: { tech: 85, price: 15 },
    taskTags: ["AX전략", "생성형AI"],
    industry: "제조",
    includesOperation: false,
    costPlan: plan(
      [
        { staffId: "A", months: [3, 4, 5], mm: 0.5 },
        { staffId: "C", months: [3, 4, 5], mm: 0.2 },
        { staffId: "D", months: [3, 4, 5], mm: 0.6 },
        { staffId: "G", months: [3, 4, 5], mm: 6.0 },
      ],
      [
        { label: "행사장 대관 및 운영 장비 (과업지시서 명시)", amount: 6500, kind: "fixed" },
        { label: "우수팀 시상금 및 홍보물 제작 (과업지시서 명시)", amount: 4800, kind: "fixed" },
      ],
    ),
    extractionConfidence: 1,
  },
  {
    id: "AG-02",
    title: "공공 AI 실증 챌린지 기획 및 운영",
    client: "미래행정연구원 (가상)",
    sector: "public",
    summary: "공공데이터 분야 AI 실증 챌린지, 예산 3.0억, 평가 배점과 보안 조건이 공고에 없음",
    rawText: `[가상 공고] 2026-미래행정-AI-07 공공 AI 실증 챌린지 기획 및 운영

1. 사업 개요
1.1 발주처: 미래행정연구원 (가상)
1.2 사업예산: 금 3.0억 원 (부가세 제외)
1.3 사업기간: 2026.04 ~ 2026.10 (7개월)
1.4 제출마감: 2026.02.27 18:00까지
1.5 계약방법: 제한경쟁, 공동수급 허용
1.6 예산 산출 내역: 발주처 사정으로 미공개

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 공공데이터 분야 AI 실증 또는 데이터 플랫폼 구축 실적 1건 이상, 단일 5억 이상
2.2 제5조 2항: 소프트웨어사업자 신고 및 정보보호 인증 IS-27 보유 (가점: 클라우드 보안 인증 CS-1)
2.3 제5조 3항: PM 경력 12년 이상 1명

3. 평가 기준
3.1 기술평가와 가격평가 비율은 제안서 설명회에서 별도 안내한다

4. 과업 범위
4.1 공공 AI 실증 과제 발굴과 참가팀 멘토링, 실증 운영
4.2 실증 결과 보고서와 데이터 비식별 처리 결과 제출

5. 보안 및 기타
5.1 보안 요건과 대외비 관리 기준은 계약 후 별도 협의한다
5.2 상주 인력과 투입 인력 구성은 제안서에 자율 기재한다`,
    requirements: [],
    budget: 30000,
    period: { start: "2026-04", end: "2026-10" },
    deadline: "2026-02-27",
    scoring: { tech: 80, price: 20 },
    taskTags: ["데이터플랫폼"],
    industry: "공공데이터",
    includesOperation: false,
    costPlan: plan([
      { staffId: "A", months: [4, 5, 6, 7, 9, 10], mm: 0.2 },
      { staffId: "C", months: [4, 5, 6, 7, 8, 9, 10], mm: 0.2 },
      { staffId: "D", months: [4, 5, 6, 7, 8, 9, 10], mm: 0.3 },
      { staffId: "G", months: [4, 5, 6, 7, 8, 9, 10], mm: 3.0 },
    ]),
    extractionConfidence: 0.8,
  },
  {
    id: "AG-03",
    title: "온라인몰 생성형 AI 상담 운영 대행",
    client: "미소상회 (가상)",
    sector: "private",
    summary: "예산 0.9억 단기 운영 대행, 유통 실적과 상주 2명 요건으로 No-Go",
    rawText: `[가상 공고] 2026-미소상회-AI-03 온라인몰 생성형 AI 상담 운영 대행

1. 사업 개요
1.1 발주처: 미소상회 (가상)
1.2 사업예산: 금 0.9억 원 (부가세 제외)
1.3 사업기간: 2026.02 ~ 2026.04 (3개월)
1.4 제출마감: 2026.01.19 18:00까지
1.5 계약방법: 일반경쟁, 공동수급 불가

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 유통 분야 AI 상담 운영 실적 1건 이상
2.2 제5조 2항: 소프트웨어사업자 신고를 필한 업체
2.3 제6조 1항: 상담 운영 인력 상주 2명, 3개월

3. 평가 기준
3.1 기술평가 60점, 가격평가 40점

4. 과업 범위
4.1 온라인몰 고객 상담 응대와 생성형 AI 답변 초안 검수, 운영 대행
4.2 월간 운영 결과 보고서 제출

5. 계약 조건
5.1 산출물 검수 후 대금을 지급한다`,
    requirements: [],
    budget: 9000,
    period: { start: "2026-02", end: "2026-04" },
    deadline: "2026-01-19",
    scoring: { tech: 60, price: 40 },
    taskTags: ["생성형AI"],
    industry: "유통",
    includesOperation: true,
    costPlan: plan([
      { staffId: "A", months: [2, 3, 4], mm: 0.1 },
      { staffId: "C", months: [2, 3, 4], mm: 0.1 },
      { staffId: "D", months: [3, 4], mm: 0.2 },
      { staffId: "G", months: [2, 3, 4], mm: 3.0 },
    ]),
    extractionConfidence: 1,
  },
];

export function getAgentPreset(id: string): Rfp | undefined {
  return agentPresets.find((preset) => preset.id === id);
}

export function getAgentPresetMeta(id: string): AgentPresetMeta | undefined {
  return agentPresetMeta.find((meta) => meta.id === id);
}
