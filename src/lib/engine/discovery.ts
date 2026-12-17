/**
 * 이 파일이 하는 일
 * 7.2 디스커버리 질문 생성입니다. 미추출 항목, 요건 갭, 리스크 태그, 평가 기준, 기본 질문에서
 * 질문을 만들고 우선순위(상 4개 이내, 중 4개 이내, 하 2개 이내)로 최대 10개를 노출합니다.
 * 필요한 환경변수: 없음
 */

import type {
  DiscoveryQuestion,
  ExtractionFields,
  Requirement,
  Rfp,
  RiskTag,
} from "@/lib/types";

type Draft = Omit<DiscoveryQuestion, "id">;

const MISSING_QUESTIONS: Record<string, Draft> = {
  예산: {
    text: "이번 사업에 배정된 예산 범위가 어느 정도인가요?",
    purpose: "수익성 계산 가능 여부",
    linkedRequirement: null,
    source: "missing",
    priority: "상",
    contact: "예산 담당",
  },
  "사업 기간": {
    text: "시작 희망 시점과 완료 필수 시점이 언제인가요?",
    purpose: "리소스 충돌 계산",
    linkedRequirement: null,
    source: "missing",
    priority: "상",
    contact: "사업 담당",
  },
  "제출 마감": {
    text: "제안서나 견적서는 언제까지 받으시나요?",
    purpose: "준비 일정 역산",
    linkedRequirement: null,
    source: "missing",
    priority: "상",
    contact: "사업 담당",
  },
  "실적 요건": {
    text: "유사 사업 경험을 어떤 기준으로 보시나요?",
    purpose: "실적 매칭",
    linkedRequirement: null,
    source: "missing",
    priority: "중",
    contact: "계약 담당",
  },
  "인증 요건": {
    text: "참여 업체에 요구하시는 인증이나 등록 요건이 있나요?",
    purpose: "자격 적합 판단",
    linkedRequirement: null,
    source: "missing",
    priority: "중",
    contact: "계약 담당",
  },
  "인력 또는 상주 요건": {
    text: "투입 인력에게 기대하시는 경력 수준이 있나요?",
    purpose: "인력 배정",
    linkedRequirement: null,
    source: "missing",
    priority: "중",
    contact: "사업 담당",
  },
};

export function buildDiscovery(
  rfp: Rfp,
  requirements: Requirement[],
  risks: RiskTag[],
  fields: ExtractionFields,
  missing: string[],
): DiscoveryQuestion[] {
  const drafts: Draft[] = [];

  for (const key of missing) {
    const draft = MISSING_QUESTIONS[key];
    if (draft) drafts.push({ ...draft });
  }

  const referenceReq = requirements.find((r) => r.kind === "reference");
  if (referenceReq && referenceReq.status !== "met") {
    if (referenceReq.params.jointAllowed) {
      drafts.push({
        text: "공동수급 시 구성원 실적 합산은 금액 요건에도 똑같이 적용되나요?",
        purpose: "실적 갭 해소 가능 여부 확정",
        linkedRequirement: referenceReq.id,
        source: "gap",
        priority: "상",
        contact: "계약 담당",
      });
      drafts.push({
        text: "공동수급 구성원 지분 하한이 있나요?",
        purpose: "지분 30% 가정 검증",
        linkedRequirement: referenceReq.id,
        source: "gap",
        priority: "상",
        contact: "계약 담당",
      });
    } else {
      drafts.push({
        text: "단독 수행 실적 기준이 공동수급 구성원에게도 그대로 적용되나요?",
        purpose: "실적 갭 해소 수단 확인",
        linkedRequirement: referenceReq.id,
        source: "gap",
        priority: "상",
        contact: "계약 담당",
      });
    }
  }

  const certReq = requirements.find((r) => r.kind === "cert" && r.status !== "met");
  if (certReq) {
    drafts.push({
      text: "필수 인증을 계약 후 일정 기간 안에 취득하는 조건으로 대체할 수 있나요?",
      purpose: "인증 갭 해소",
      linkedRequirement: certReq.id,
      source: "gap",
      priority: "상",
      contact: "계약 담당",
    });
  }

  const onsiteReq = requirements.find((r) => r.kind === "onsite" && r.status !== "met");
  if (onsiteReq) {
    drafts.push({
      text: "상주 인원 중 일부를 비상주 원격 지원으로 대체할 수 있나요?",
      purpose: "상주 부담 축소",
      linkedRequirement: onsiteReq.id,
      source: "gap",
      priority: "상",
      contact: "사업 담당",
    });
  }

  const staffReq = requirements.find((r) => r.kind === "staff" && r.status !== "met");
  if (staffReq) {
    drafts.push({
      text: "경력 요건 인력을 외부 전문가로 투입해도 되나요?",
      purpose: "경력 갭 해소",
      linkedRequirement: staffReq.id,
      source: "gap",
      priority: "상",
      contact: "사업 담당",
    });
  }

  for (const risk of risks) {
    drafts.push({
      text: riskQuestion(risk.id),
      purpose: `${risk.name} 리스크 확인`,
      linkedRequirement: null,
      source: "risk",
      priority: risk.penalty >= 2 ? "상" : "중",
      contact: riskContact(risk.id),
    });
  }

  const deliverableReq = requirements.find((r) => r.kind === "deliverable" && r.quote.includes("연계"));
  if (deliverableReq) {
    drafts.push({
      text: "1단계 산출물 중 2단계에서 반드시 재사용해야 하는 모듈이 있나요?",
      purpose: "투입 공수 조정",
      linkedRequirement: deliverableReq.id,
      source: "evaluation",
      priority: "중",
      contact: "사업 담당",
    });
  }
  if (rfp.period.end.endsWith("-12") || rfp.period.end.endsWith("-11")) {
    drafts.push({
      text: "12월 중 시스템 반영 일정이 확정되어 있나요?",
      purpose: "투입 불가 달과 일정 충돌 확인",
      linkedRequirement: null,
      source: "evaluation",
      priority: "중",
      contact: "사업 담당",
    });
  }
  if (rfp.taskTags.includes("생성형AI")) {
    drafts.push({
      text: "AI 고도화 범위에 생성형 AI 기능이 포함되나요?",
      purpose: "과업 범위와 생성형 AI 투입량 확정",
      linkedRequirement: null,
      source: "evaluation",
      priority: "중",
      contact: "사업 담당",
    });
  }
  if (/운영\s*환경|보안\s*심사/.test(rfp.rawText)) {
    drafts.push({
      text: "운영 환경 접근 승인에 걸리는 기간은 어느 정도인가요?",
      purpose: "착수 지연 리스크 확인",
      linkedRequirement: null,
      source: "evaluation",
      priority: "중",
      contact: "보안 담당",
    });
  }
  if (referenceReq && referenceReq.status === "met") {
    drafts.push({
      text: "기술 평가에서 유사 수행 경험이 별도로 반영되나요?",
      purpose: "전략 적합 근거 보강",
      linkedRequirement: referenceReq.id,
      source: "evaluation",
      priority: "중",
      contact: "평가 담당",
    });
  }
  if (typeof fields.scoring?.price === "number" && fields.scoring.price >= 20) {
    drafts.push({
      text: "기술 평가 통과 기준 점수가 별도로 있나요?",
      purpose: "가격 전략",
      linkedRequirement: null,
      source: "evaluation",
      priority: "중",
      contact: "평가 담당",
    });
  }

  drafts.push({
    text: "최종 사업자 선정 의사결정 단계는 몇 단계인가요?",
    purpose: "의사결정 구조와 일정",
    linkedRequirement: null,
    source: "base",
    priority: "하",
    contact: "사업 담당",
  });
  drafts.push({
    text: "예산은 확정 예산인가요, 추정 예산인가요?",
    purpose: "투찰률 시나리오 선택",
    linkedRequirement: null,
    source: "base",
    priority: "하",
    contact: "예산 담당",
  });

  const caps: Record<string, number> = { 상: 4, 중: 4, 하: 2 };
  const used: Record<string, number> = { 상: 0, 중: 0, 하: 0 };
  const selected: DiscoveryQuestion[] = [];
  for (const draft of drafts) {
    if (used[draft.priority] >= caps[draft.priority]) continue;
    used[draft.priority] += 1;
    selected.push({ ...draft, id: `Q-${String(selected.length + 1).padStart(2, "0")}` });
    if (selected.length >= 10) break;
  }
  return selected;
}

function riskQuestion(id: string): string {
  const map: Record<string, string> = {
    T01: "착수 후 2주 안에 받아야 할 내부 자료의 승인 절차와 소요 기간은 어떻게 되나요?",
    T02: "지정 솔루션사와의 연동 범위와 비용 부담 주체가 정해져 있나요?",
    T03: "핵심 인력 투입 시작 시점을 1개월 늦추는 것이 가능한가요?",
    T04: "보안 심사는 착수 전과 오픈 전 중 언제 진행되고 평균 기간은 얼마인가요?",
    T05: "투입률 조정이나 공동 투입 인력 추가는 교체로 보나요?",
    T06: "과업 중 반드시 이번 사업에서 끝내야 하는 범위는 어디까지인가요?",
    T07: "필수 인증을 계약 후 일정 기간 안에 취득하는 조건으로 대체할 수 있나요?",
    T08: "상주 인원 중 일부를 비상주 원격 지원으로 대체할 수 있나요?",
    T09: "중간 검수와 기성 지급이 가능한 구조인가요?",
    T10: "기술 평가 통과 기준 점수가 별도로 있나요?",
    T11: "발주처 사유로 인한 지연은 지체상금에서 제외되나요?",
    T12: "착수 기한을 계약 후 4주로 조정할 여지가 있나요?",
    T13: "운영 기간을 별도 계약으로 분리할 수 있나요?",
    T14: "공동수급 시 구성원 실적 합산 범위와 지분 하한은 어떻게 되나요?",
    T15: "DQ-2 가점을 다른 데이터 품질 활동 실적으로 대체할 수 있나요?",
  };
  return map[id] ?? "이 조건의 실제 적용 기준을 확인할 수 있을까요?";
}

function riskContact(id: string): string {
  const map: Record<string, string> = {
    T01: "사업 담당",
    T02: "계약 담당",
    T03: "사업 담당",
    T04: "보안 담당",
    T05: "계약 담당",
    T06: "사업 담당",
    T07: "계약 담당",
    T08: "사업 담당",
    T09: "계약 담당",
    T10: "평가 담당",
    T11: "계약 담당",
    T12: "계약 담당",
    T13: "계약 담당",
    T14: "계약 담당",
    T15: "평가 담당",
  };
  return map[id] ?? "사업 담당";
}
