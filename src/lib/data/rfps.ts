/**
 * 이 파일이 하는 일
 * 가상 RFP 6건의 공고 원문, 추출 대상 요건 4개, 투입 계획(원가 계획)을 정의합니다.
 * 금액은 만 원 단위이고, 투입 계획의 months는 1~12월(다음 해는 13~15)입니다.
 * 모든 회사명, 기관명, 금액은 가상이며 실존 조직과 관계가 없습니다.
 * 필요한 환경변수: 없음
 */

import type { CostPlan, Requirement, Rfp } from "@/lib/types";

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

function req(
  id: string,
  kind: Requirement["kind"],
  clauseRef: string,
  quote: string,
  label: string,
  params: Requirement["params"],
  mandatory = true,
): Requirement {
  return {
    id,
    kind,
    clauseRef,
    quote,
    label,
    params,
    mandatory,
    status: "unknown",
    evidence: "",
  };
}

export const rfps: Rfp[] = [
  {
    id: "R-01",
    title: "행정업무 AX 전략 수립 및 실행 로드맵",
    client: "한결시",
    sector: "public",
    summary: "지자체 행정업무 전수 조사와 AX 실행 로드맵, 기술 배점 90",
    rawText: `[가상 공고] 2026-한결-AX-01 행정업무 AX 전략 수립 및 실행 로드맵 용역

1. 사업 개요
1.1 발주처: 한결시 (가상)
1.2 사업예산: 금 3.2억 원 (부가세 제외)
1.3 사업기간: 2026.03 ~ 2026.07 (5개월)
1.4 제출마감: 2026.02.13 18:00까지
1.5 계약방법: 제한경쟁, 단독 수행

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 AX 전략 수립 또는 AI 서비스 기획 유사 사업 1건 이상 수행 실적
2.2 제5조 2항: 소프트웨어사업자 신고를 필한 업체
2.3 제5조 3항: PM 경력 10년 이상 1명
2.4 공동수급 불가

3. 평가 기준
3.1 기술평가 90점, 가격평가 10점

4. 과업 범위
4.1 행정업무 전수 조사와 부서별 AX 적용 후보 우선순위 정리, 실행 로드맵 작성
4.2 착수 후 2주 내 현황 분석 보고서 제출
4.3 발주처는 부서별 업무 자료 제공과 담당자 협조 의무를 진다

5. 계약 조건
5.1 산출물 검수 후 대금을 지급한다`,
    requirements: [
      req(
        "R-01-Q1",
        "reference",
        "제5조 1항",
        "최근 3년 이내 AX 전략 수립 또는 AI 서비스 기획 유사 사업 1건 이상 수행 실적",
        "유사 사업 1건 이상",
        { count: 1, years: 3, tags: ["AX전략", "AI서비스기획"], jointAllowed: false },
      ),
      req("R-01-Q2", "cert", "제5조 2항", "소프트웨어사업자 신고를 필한 업체", "소프트웨어사업자 신고", {
        certIds: ["C-01"],
      }),
      req("R-01-Q3", "staff", "제5조 3항", "PM 경력 10년 이상 1명", "PM 경력 10년 이상 1명", {
        role: "PM",
        years: 10,
      }),
      req(
        "R-01-Q4",
        "deliverable",
        "과업 범위",
        "착수 후 2주 내 현황 분석 보고서 제출",
        "착수 2주 내 현황 분석 보고",
        {},
      ),
    ],
    budget: 32000,
    period: { start: "2026-03", end: "2026-07" },
    deadline: "2026-02-13",
    scoring: { tech: 90, price: 10 },
    taskTags: ["AX전략"],
    industry: "도시행정",
    includesOperation: false,
    costPlan: plan(
      [
        { staffId: "A", months: [3, 4, 5, 6, 7], mm: 0.6 },
        { staffId: "C", months: [3, 4, 5, 6, 7], mm: 0.2 },
        { staffId: "D", months: [3, 4, 5, 6, 7], mm: 0.5 },
        { staffId: "G", months: [3, 4, 5, 6, 7], mm: 4.0 },
      ],
      [{ label: "시민 및 직원 설문조사 경비 (과업지시서 명시)", amount: 800, kind: "fixed" }],
    ),
    extractionConfidence: 1,
  },
  {
    id: "R-02",
    title: "생성형 AI 상담 어시스턴트 구축",
    client: "온새미카드",
    sector: "private",
    summary: "카드사 상담 자동화, 금융 연속 실적과 LLM 인력 보유",
    rawText: `[가상 공고] 2026-온새미카드-AI-02 생성형 AI 상담 어시스턴트 구축

1. 사업 개요
1.1 발주처: 온새미카드 (가상)
1.2 사업예산: 금 7.5억 원 (부가세 제외)
1.3 사업기간: 2026.05 ~ 2026.10 (6개월)
1.4 제출마감: 2026.03.20 17:00까지
1.5 계약방법: 일반경쟁, 공동수급 불가

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 금융권 생성형 AI 구축 실적 1건 이상
2.2 제5조 2항: 정보보호 인증 IS-27 보유
2.3 제5조 3항: LLM 개발 경력 3년 이상 1명
2.4 제6조: 개인정보 비식별 처리 방안 제출 필수

3. 평가 기준
3.1 기술평가 80점, 가격평가 20점

4. 과업 범위
4.1 상담 업무 생성형 AI 어시스턴트 구축 (LLM, RAG)
4.2 발주처 지정 상담 솔루션사와 연동 개발이 협력 필수 조건임
4.3 클라우드 GPU 및 LLM API 사용료는 수행사가 부담한다
4.4 보안 심사는 착수 전 1회, 오픈 전 1회 진행

5. 계약 조건
5.1 지체상금은 계약금액의 1일 0.1%로 한다`,
    requirements: [
      req(
        "R-02-Q1",
        "reference",
        "제5조 1항",
        "최근 3년 이내 금융권 생성형 AI 구축 실적 1건 이상",
        "금융권 생성형 AI 구축 1건 이상",
        { count: 1, years: 3, tags: ["생성형AI", "금융"], jointAllowed: false },
      ),
      req("R-02-Q2", "cert", "제5조 2항", "정보보호 인증 IS-27 보유", "정보보호 인증 IS-27", {
        certIds: ["C-02"],
      }),
      req("R-02-Q3", "staff", "제5조 3항", "LLM 개발 경력 3년 이상 1명", "LLM 개발 경력 3년 이상", {
        role: "LLM 개발",
        years: 3,
      }),
      req(
        "R-02-Q4",
        "deliverable",
        "제6조",
        "개인정보 비식별 처리 방안 제출 필수",
        "개인정보 비식별 처리 방안 제출",
        {},
      ),
    ],
    budget: 75000,
    period: { start: "2026-05", end: "2026-10" },
    deadline: "2026-03-20",
    scoring: { tech: 80, price: 20 },
    taskTags: ["생성형AI"],
    industry: "금융",
    includesOperation: false,
    costPlan: plan(
      [
        { staffId: "C", months: [5, 6, 7, 8, 9, 10], mm: 1.0 },
        { staffId: "B", months: [5, 6, 7, 8, 9, 10], mm: 0.2 },
        { staffId: "D", months: [5, 6, 7], mm: 0.3 },
        { staffId: "G", months: [5, 6, 7, 8, 9, 10], mm: 5.3 },
      ],
      [
        { label: "클라우드 GPU 및 LLM API 사용료 (수행사 부담 명시)", amount: 6000, kind: "fixed" },
        { label: "발주처 지정 상담 솔루션사 연동 개발 (협력 필수 명시)", amount: 12000, kind: "fixed" },
      ],
    ),
    extractionConfidence: 1,
  },
  {
    id: "R-03",
    title: "AI 서비스 기획 및 데이터 진단",
    client: "푸른들농업기술원",
    sector: "public",
    summary: "저예산 3개월 과업, 데이터 아키텍트 일정이 확정 사업과 겹침",
    rawText: `[가상 공고] 2026-푸른들-03 AI 서비스 기획 및 데이터 진단

1. 사업 개요
1.1 발주처: 푸른들농업기술원 (가상)
1.2 사업예산: 금 1.8억 원 (부가세 제외)
1.3 사업기간: 2026.06 ~ 2026.08 (3개월)
1.4 제출마감: 2026.04.24 18:00까지
1.5 계약방법: 제한경쟁, 단독 수행

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 AI 서비스 기획 유사 사업 1건 이상
2.2 제5조 2항: 소프트웨어사업자 신고를 필한 업체
2.3 제5조 3항: 데이터 진단 경력 5년 이상 1명
2.4 제6조: 제안 인력은 수행 기간 중 교체 불가

3. 평가 기준
3.1 기술평가 80점, 가격평가 20점

4. 과업 범위
4.1 농업 데이터 현황 진단과 AI 서비스 기획, 데이터 품질 진단 기준 정리
4.2 데이터 진단 범위는 핵심 데이터셋 3종으로 한정한다`,
    requirements: [
      req(
        "R-03-Q1",
        "reference",
        "제5조 1항",
        "최근 3년 이내 AI 서비스 기획 유사 사업 1건 이상",
        "AI 서비스 기획 1건 이상",
        { count: 1, years: 3, tags: ["AI서비스기획"], jointAllowed: false },
      ),
      req("R-03-Q2", "cert", "제5조 2항", "소프트웨어사업자 신고를 필한 업체", "소프트웨어사업자 신고", {
        certIds: ["C-01"],
      }),
      req(
        "R-03-Q3",
        "staff",
        "제5조 3항",
        "데이터 진단 경력 5년 이상 1명",
        "데이터 진단 경력 5년 이상",
        { role: "데이터 진단", years: 5 },
      ),
      req("R-03-Q4", "contract", "제6조", "제안 인력은 수행 기간 중 교체 불가", "제안 인력 교체 불가", {
        noReplace: true,
      }),
    ],
    budget: 18000,
    period: { start: "2026-06", end: "2026-08" },
    deadline: "2026-04-24",
    scoring: { tech: 80, price: 20 },
    taskTags: ["AI서비스기획", "데이터진단"],
    industry: "농업",
    includesOperation: false,
    costPlan: plan([
      { staffId: "B", months: [6, 7, 8], mm: 0.5 },
      { staffId: "D", months: [6, 7, 8], mm: 0.6 },
      { staffId: "G", months: [6, 7, 8], mm: 4.5 },
    ]),
    extractionConfidence: 1,
  },
  {
    id: "R-04",
    title: "범정부 데이터 통합 플랫폼 구축",
    client: "중앙디지털혁신원",
    sector: "public",
    summary: "12억 규모, 인증 2종과 10억 실적, 상주 8명 요건",
    rawText: `[가상 공고] 2026-중앙디지털혁신원-04 범정부 데이터 통합 플랫폼 구축

1. 사업 개요
1.1 발주처: 중앙디지털혁신원 (가상)
1.2 사업예산: 금 12억 원 (부가세 제외)
1.3 사업기간: 2026.03 ~ 2026.12 (10개월)
1.4 제출마감: 2026.02.06 18:00까지
1.5 계약방법: 제한경쟁, 단독 수행 원칙

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 데이터 통합 플랫폼 또는 생성형 AI 분석 사업 3건 이상, 그중 단일 10억 이상 1건
2.2 제5조 2항: 데이터 품질 인증 DQ-2와 클라우드 보안 인증 CS-1을 모두 보유
2.3 제6조 1항: 상주 8명 이상 (10개월)
2.4 제7조: 공동수급을 검토하는 경우에도 대표사 지분 51% 이상과 대표사 실적 기준 충족이 필요

3. 평가 기준
3.1 기술평가 80점, 가격평가 20점

4. 과업 범위
4.1 범정부 데이터 통합 플랫폼 구축과 데이터 연계
4.2 인프라 및 SW 라이선스 조달은 수행사가 담당
4.3 망 연계와 이관 검토는 착수 후 4주 내 완료`,
    requirements: [
      req(
        "R-04-Q1",
        "reference",
        "제5조 1항",
        "최근 3년 이내 데이터 통합 플랫폼 또는 생성형 AI 분석 사업 3건 이상, 그중 단일 10억 이상 1건",
        "유사 3건 이상, 단일 10억 이상 1건",
        {
          count: 3,
          years: 3,
          tags: ["데이터플랫폼", "생성형AI"],
          minSingle: 10,
          jointAllowed: false,
        },
      ),
      req(
        "R-04-Q2",
        "cert",
        "제5조 2항",
        "데이터 품질 인증 DQ-2와 클라우드 보안 인증 CS-1을 모두 보유",
        "DQ-2와 CS-1 모두 보유",
        { certIds: ["C-04", "C-05"] },
      ),
      req("R-04-Q3", "onsite", "제6조 1항", "상주 8명 이상 (10개월)", "상주 8명, 10개월", {
        count: 8,
        months: 10,
      }),
      req(
        "R-04-Q4",
        "contract",
        "제7조",
        "공동수급을 검토하는 경우에도 대표사 지분 51% 이상과 대표사 실적 기준 충족이 필요",
        "공동수급 시 대표사 지분 51% 이상",
        { jointShareMin: 51 },
        false,
      ),
    ],
    budget: 120000,
    period: { start: "2026-03", end: "2026-12" },
    deadline: "2026-02-06",
    scoring: { tech: 80, price: 20 },
    taskTags: ["데이터플랫폼"],
    industry: "중앙행정",
    includesOperation: false,
    costPlan: plan(
      [
        { staffId: "B", months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], mm: 0.3 },
        { staffId: "G", months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], mm: 7.0, onsite: true },
      ],
      [
        {
          label: "외부 상주 PM 10.0MM (월 1,500, 상주 8명 요건 충족용)",
          amount: 15000,
          kind: "fixed",
          role: "onsite",
          mm: 10,
        },
        { label: "인프라 및 SW 라이선스 조달 (수행사 조달 명시)", amount: 24000, kind: "fixed" },
      ],
    ),
    extractionConfidence: 1,
  },
  {
    id: "R-05",
    title: "데이터 개방 플랫폼 2단계 AI 고도화",
    client: "한빛공공데이터원",
    sector: "public",
    summary: "1단계 수행사, 단일 5억 실적 갭을 공동수급으로 보완",
    rawText: `[가상 공고] 2026-한빛-05 데이터 개방 플랫폼 2단계 AI 고도화

1. 사업 개요
1.1 발주처: 한빛공공데이터원 (가상)
1.2 사업예산: 금 5.4억 원 (부가세 제외)
1.3 사업기간: 2026.06 ~ 2026.12 (7개월)
1.4 제출마감: 2026.04.10 18:00까지
1.5 계약방법: 제한경쟁, 공동수급 허용 (구성원 실적 합산 인정)

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 데이터 플랫폼 또는 생성형 AI 유사 사업 2건 이상, 그중 단일 5억 이상 1건
2.2 제5조 2항: 소프트웨어사업자 신고를 필한 업체 (데이터 품질 인증 DQ-2는 가점)
2.3 제5조 3항: 데이터 아키텍트 경력 8년 이상 1명
2.4 제6조: 1단계 산출물과 연계한 설계 필수

3. 평가 기준
3.1 기술평가 80점, 가격평가 20점

4. 과업 범위
4.1 1단계 데이터 개방 플랫폼의 AI 기반 데이터 추천과 생성형 AI 질의 응답 기능 고도화
4.2 12월 중 시스템 반영 일정이 고정되어 있음
4.3 운영 환경 접근 승인에 2주가 소요됨`,
    requirements: [
      req(
        "R-05-Q1",
        "reference",
        "제5조 1항",
        "최근 3년 이내 데이터 플랫폼 또는 생성형 AI 유사 사업 2건 이상, 그중 단일 5억 이상 1건",
        "유사 2건 이상, 단일 5억 이상 1건",
        {
          count: 2,
          years: 3,
          tags: ["데이터플랫폼", "생성형AI"],
          minSingle: 5,
          jointAllowed: true,
        },
      ),
      req(
        "R-05-Q2",
        "cert",
        "제5조 2항",
        "소프트웨어사업자 신고를 필한 업체 (데이터 품질 인증 DQ-2는 가점)",
        "소프트웨어사업자 신고 (DQ-2는 가점)",
        { certIds: ["C-01"], bonusCertIds: ["C-04"] },
      ),
      req(
        "R-05-Q3",
        "staff",
        "제5조 3항",
        "데이터 아키텍트 경력 8년 이상 1명",
        "데이터 아키텍트 경력 8년 이상",
        { role: "데이터 아키텍트", years: 8 },
      ),
      req(
        "R-05-Q4",
        "deliverable",
        "제6조",
        "1단계 산출물과 연계한 설계 필수",
        "1단계 산출물 연계 설계",
        {},
      ),
    ],
    budget: 54000,
    period: { start: "2026-06", end: "2026-12" },
    deadline: "2026-04-10",
    scoring: { tech: 80, price: 20 },
    taskTags: ["데이터플랫폼", "생성형AI"],
    industry: "공공데이터",
    includesOperation: false,
    costPlan: plan(
      [
        { staffId: "C", months: [6, 7, 8, 9, 10, 11], mm: 0.6 },
        { staffId: "B", months: [10, 11, 12], mm: 0.3 },
        { staffId: "D", months: [6, 7, 8], mm: 0.3 },
        { staffId: "A", months: [9, 10, 11, 12], mm: 0.2 },
        { staffId: "G", months: [6, 7, 8, 9, 10, 11, 12], mm: 3.1 },
      ],
      [
        {
          label: "공동수급사 지분 30% (공동수급 조건, 단일 5억 실적 보완)",
          amount: 16200,
          kind: "revenueShare",
          rate: 0.3,
        },
      ],
    ),
    extractionConfidence: 1,
  },
  {
    id: "R-06",
    title: "전사 AI 에이전트 플랫폼 구축 및 운영",
    client: "가온유통그룹",
    sector: "private",
    summary: "12개월 운영 포함, 유통 실적과 상주 3명 요건",
    rawText: `[가상 공고] 2026-가온유통-06 전사 AI 에이전트 플랫폼 구축 및 운영

1. 사업 개요
1.1 발주처: 가온유통그룹 (가상)
1.2 사업예산: 금 9억 원 (부가세 제외)
1.3 사업기간: 2026.04 ~ 2027.03 (12개월)
1.4 제출마감: 2026.03.06 18:00까지
1.5 계약방법: 일반경쟁, 단독 수행 (공동수급 불가)

2. 참가 자격
2.1 제5조 1항: 최근 3년 이내 유통 도메인 AI 구축 실적 1건 이상 (단독 수행 실적만 인정)
2.2 제5조 2항: 정보보호 인증 IS-27 보유
2.3 제6조 1항: 운영 인력 상주 3명, 12개월
2.4 제7조: 계약 후 2주 이내 착수, 지체상금은 계약금액의 1일 0.3%

3. 평가 기준
3.1 기술평가 60점, 가격평가 40점

4. 과업 범위
4.1 전사 AI 에이전트 플랫폼 구축과 12개월 운영
4.2 플랫폼 라이선스 및 인프라 조달은 수행사가 담당`,
    requirements: [
      req(
        "R-06-Q1",
        "reference",
        "제5조 1항",
        "최근 3년 이내 유통 도메인 AI 구축 실적 1건 이상 (단독 수행 실적만 인정)",
        "유통 도메인 AI 구축 1건 이상",
        { count: 1, years: 3, tags: ["유통"], jointAllowed: false },
      ),
      req("R-06-Q2", "cert", "제5조 2항", "정보보호 인증 IS-27 보유", "정보보호 인증 IS-27", {
        certIds: ["C-02"],
      }),
      req("R-06-Q3", "onsite", "제6조 1항", "운영 인력 상주 3명, 12개월", "운영 인력 상주 3명, 12개월", {
        count: 3,
        months: 12,
      }),
      req(
        "R-06-Q4",
        "contract",
        "제7조",
        "계약 후 2주 이내 착수, 지체상금은 계약금액의 1일 0.3%",
        "2주 내 착수, 지체상금 일 0.3%",
        { withinDays: 14, penaltyRate: 0.3 },
      ),
    ],
    budget: 90000,
    period: { start: "2026-04", end: "2027-03" },
    deadline: "2026-03-06",
    scoring: { tech: 60, price: 40 },
    taskTags: ["생성형AI"],
    industry: "유통",
    includesOperation: true,
    costPlan: plan(
      [
        { staffId: "C", months: [4, 5, 6, 7, 8, 9, 10, 11], mm: 0.3 },
        { staffId: "G", months: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], mm: 3.0, onsite: true },
        { staffId: "G", months: [4, 5, 6, 7, 8, 9], mm: 4.0 },
      ],
      [
        {
          label: "플랫폼 라이선스 및 인프라, 운영 12개월 포함 (수행사 조달 명시)",
          amount: 25000,
          kind: "fixed",
        },
      ],
    ),
    extractionConfidence: 1,
  },
];

export function getRfp(id: string): Rfp | undefined {
  return rfps.find((r) => r.id === id);
}

export const sampleCards = rfps.map((r) => ({
  id: r.id,
  title: r.title,
  client: r.client,
  sector: r.sector,
  budget: r.budget,
  summary: r.summary,
}));
