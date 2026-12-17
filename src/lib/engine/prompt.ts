/**
 * 이 파일이 하는 일
 * 9.2 프롬프트 4종(P1~P4)을 조립합니다. 앱이 현재 판정 근거와 초안을 변수에 넣고,
 * 이메일과 전화번호를 [삭제됨]으로 바꾸며, 길이 제한(클로드 12,000자, 제미나이 8,000자)을 넘으면
 * 공고 원문 대신 요건 요약을 넣습니다. 외부 LLM API는 호출하지 않습니다.
 * 필요한 환경변수: 없음
 */

import type { AnalysisResult, Company, Rfp } from "@/lib/types";
import { FORBIDDEN_PHRASES } from "@/lib/data/dictionaries";
import { proposalToMarkdown } from "@/lib/engine/proposal";

export type PromptType = "P1" | "P2" | "P3" | "P4";
export type PromptModel = "claude" | "gemini";

export interface PromptContext {
  rfp: Rfp;
  analysis: AnalysisResult;
  company: Company;
}

export interface PromptResult {
  text: string;
  length: number;
  truncated: boolean;
}

const LIMITS: Record<PromptModel, number> = { claude: 12000, gemini: 8000 };

export function maskPersonal(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[삭제됨]")
    .replace(/(?:\+?82[-\s]?)?0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, "[삭제됨]");
}

function requirementSummary(rfp: Rfp, analysis: AnalysisResult): string {
  const rows = analysis.requirements.map(
    (r) => `- ${r.id} (${r.clauseRef}) ${r.label} / 판정 ${r.status} / 근거 ${r.evidence}`,
  );
  return [`사업명: ${rfp.title}`, `발주처: ${rfp.client}`, "요건 요약:", ...rows].join("\n");
}

function evidenceTable(analysis: AnalysisResult): string {
  const rows = analysis.scores.details.map(
    (d) => `- ${d.item}: 공고 ${d.clauseRef} / 회사 ${d.companyValue} / 차이 ${d.gap} / ${d.score}`,
  );
  return rows.join("\n");
}

function matchedReferences(rfp: Rfp, analysis: AnalysisResult): string {
  const refIds = analysis.requirements
    .filter((r) => r.kind === "reference")
    .map((r) => r.evidence)
    .join(" ");
  return refIds || `${rfp.industry} 관련 수행 실적 없음`;
}

function forbiddenLine(): string {
  return FORBIDDEN_PHRASES.join(", ");
}

function p1(ctx: PromptContext, model: PromptModel): string {
  const { rfp, analysis } = ctx;
  const rules = [
    "1. 섹션 구성은 제안 배경, AX 솔루션 아키텍처, 추진 일정, 기대 효과와 ROI 4개를 유지합니다.",
    "2. 섹션마다 600~900자로 씁니다.",
    "3. 위 정보에 없는 수치는 만들지 말고 [확인 필요]로 둡니다.",
    model === "claude"
      ? `4. 다음 표현은 쓰지 않습니다: ${forbiddenLine()}`
      : `4. 다음 표현은 쓰지 않습니다: ${forbiddenLine()}. 목록의 단어가 들어간 문장은 다시 씁니다.`,
    "5. 내부 판정 결과와 점수는 제안서 본문에 쓰지 않습니다.",
    "6. 마크다운으로, 섹션 제목은 ## 수준으로 출력합니다.",
  ];
  const parts = [
    "당신은 B2B AX 사업 제안서를 쓰는 사업개발 담당자입니다.",
    "아래 제안 뼈대를 발주처 평가위원이 읽을 제안서 문장으로 확장해 주세요.",
    "",
    "[사업 정보]",
    `사업명: ${rfp.title}`,
    `발주처: ${rfp.client}`,
    `핵심 요구사항: ${analysis.requirements.map((r) => r.label).join(" / ")}`,
    "",
    "[내부 판정과 근거]",
    `판정: ${analysis.verdict.label} (최종 ${analysis.scores.final}점)`,
    "근거:",
    evidenceTable(analysis),
    `우리 회사 유사 실적: ${matchedReferences(rfp, analysis)}`,
    "",
    "[현재 뼈대]",
    proposalToMarkdown(analysis.proposal),
    "",
    "[작성 규칙]",
    ...rules,
  ];
  if (model === "gemini") {
    parts.push("", "[출력 예시]", "## 1. 제안 배경", "첫 문단은 발주처의 목표를 한 문장으로 정리합니다.", "## 2. AX 솔루션 아키텍처");
    parts.push("", "표와 지정 형식 외 다른 서론은 쓰지 마세요.");
  } else {
    parts.push("", "출력 형식: 섹션 제목과 본문으로 된 마크다운 1개.");
  }
  return parts.join("\n");
}

function p2(ctx: PromptContext, model: PromptModel): string {
  const { rfp, analysis } = ctx;
  const rows = analysis.discovery.map(
    (q) => `- ${q.id} [${q.priority}] ${q.text} (확인 목적: ${q.purpose}, 담당: ${q.contact})`,
  );
  const parts = [
    `아래 질문 목록을 ${rfp.client} ${analysis.discovery[0]?.contact ?? "사업 담당"}에게 보낼 사전 확인 메일로 다듬어 주세요.`,
    "",
    "[질문 목록]",
    ...rows,
    "",
    "[작성 규칙]",
    "1. 질문의 확인 목적은 바꾸지 말고 표현만 자연스럽게 다듬습니다.",
    "2. 우선순위 상 질문을 앞에 두고, 같은 담당자에게 묻는 질문끼리 묶습니다.",
    "3. 질문은 10개를 넘기지 않고, 겹치는 질문은 하나로 합칩니다.",
    "4. 내부 판정, 점수, 리스크 감점은 메일에 쓰지 않습니다.",
    `5. 발신자는 ${ctx.company.name} 사업개발 담당자로 둡니다.`,
    "6. 출력 형식: 메일 제목 1줄, 본문(인사 2문장, 번호 목록 질문, 마무리 2문장).",
  ];
  if (model === "gemini") {
    parts.push("", "[출력 예시]", "제목: 사전 확인 요청드립니다", "안녕하세요. 담당자님. 몇 가지 확인 부탁드립니다.");
    parts.push("", "표와 지정 형식 외 다른 서론은 쓰지 마세요.");
  }
  return parts.join("\n");
}

function p3(ctx: PromptContext, model: PromptModel): string {
  const { analysis } = ctx;
  const riskRows = analysis.risks.map(
    (r) => `- ${r.name} (감점 ${r.penalty}, 발동 ${r.clauseRef}): ${r.response}`,
  );
  const planRows = analysis.cost.allocations.map(
    (a) => `- ${a.staffId}: ${a.mm.toFixed(1)}MM × ${a.months.length}개월`,
  );
  const parts = [
    "아래 B2B AX 사업의 리스크 카드와 대응 방안을 점검해 주세요.",
    "",
    "[사업 요약]",
    `${analysis.title} / ${analysis.client} / 예산 ${(analysis.cost.totalCost / 10000).toFixed(1)}억 원가 기준`,
    `판정: ${analysis.verdict.label}, 최종 ${analysis.scores.final}점`,
    "",
    "[리스크 카드]",
    ...riskRows,
    "",
    "[투입 계획과 마진]",
    ...planRows,
    `원가 ${analysis.cost.totalCost.toFixed(1)} / 마진 ${analysis.cost.margin.toFixed(1)} / 마진율 ${analysis.cost.marginRate.toFixed(2)}%`,
    "",
    "[요청]",
    "1. 리스크별로 대응 방안을 적절, 보완 필요, 부적절 중 하나로 평가하고 이유를 1문장으로 씁니다.",
    "2. 보완 필요나 부적절이면 대체 대응 문장을 1개 제안합니다.",
    "3. 위 정보에서 근거를 찾을 수 있는 추가 리스크를 최대 3개까지 쓰고 근거 문장도 인용합니다.",
    "4. 마진 수치는 다시 계산하지 말고, 대응 방안이 원가를 늘리는 경우에만 그 사실을 표시합니다.",
    "5. 출력 형식: 마크다운 표 1개(리스크명, 평가, 이유, 보완 문장) + 추가 리스크 번호 목록.",
  ];
  if (model === "gemini") {
    parts.push("", "[출력 예시]", "| 리스크명 | 평가 | 이유 | 보완 문장 |", "|---|---|---|---|");
    parts.push("", "표와 지정 형식 외 다른 서론은 쓰지 마세요.");
  }
  return parts.join("\n");
}

function p4(ctx: PromptContext, model: PromptModel, includeRaw: boolean): string {
  const { rfp, analysis } = ctx;
  const items = [
    "예산",
    "사업 기간",
    "제출 마감",
    "인증",
    "경력 요건",
    "실적 건수와 기간",
    "실적 금액 조건",
    "배점 비율",
    "납기와 착수 조건",
    "상주와 계약 조건",
  ];
  const extracted = {
    budget: analysis.fields.budget,
    period: analysis.fields.period,
    deadline: analysis.fields.deadline,
    scoring: analysis.fields.scoring,
    taskTags: analysis.fields.taskTags,
    industry: analysis.fields.industry,
    onsite: analysis.fields.onsite,
    startWithinDays: analysis.fields.startWithinDays,
    penaltyRate: analysis.fields.penaltyRate,
    jointAllowed: analysis.fields.jointAllowed,
    requirements: analysis.requirements.map((r) => ({
      id: r.id,
      kind: r.kind,
      clauseRef: r.clauseRef,
      label: r.label,
      params: r.params,
      status: r.status,
    })),
  };
  const parts = [
    "아래 공고 원문과 앱이 추출한 요건을 항목별로 대조해 주세요.",
    "",
    "[추출 대상 항목]",
    items.map((item, i) => `${i + 1}. ${item}`).join("\n"),
    "",
    "[앱 추출 결과]",
    JSON.stringify(extracted, null, 2),
    "",
    "[공고 원문]",
    includeRaw ? rfp.rawText : requirementSummary(rfp, analysis),
    "",
    "[규칙]",
    "1. 항목마다 원문에서 근거가 되는 문장을 그대로 인용합니다.",
    '2. 원문에 근거가 없으면 "원문 근거 없음"으로 쓰고 값을 추측하지 않습니다.',
    "3. 판정은 일치, 누락, 불일치 중 하나로 씁니다.",
    "4. 누락이나 불일치일 때만 수정 제안값을 씁니다.",
    model === "claude"
      ? "5. 출력 형식: 마크다운 표 1개(항목, 앱 추출값, 원문 근거, 판정, 수정 제안값). 표 외 설명은 3줄 이내."
      : "5. 출력 형식: 마크다운 표 1개. 머리행은 | 항목 | 앱 추출값 | 원문 근거 | 판정 | 수정 제안값 | 로 고정합니다.",
  ];
  if (model === "gemini") {
    parts.push("6. 인용 문장 앞에 조항 번호를 표시합니다.");
    parts.push("", "표와 지정 형식 외 다른 서론은 쓰지 마세요.");
  }
  return parts.join("\n");
}

export function buildPrompt(type: PromptType, model: PromptModel, ctx: PromptContext): PromptResult {
  const limit = LIMITS[model];
  const render = (includeRaw: boolean): string => {
    const raw =
      type === "P1"
        ? p1(ctx, model)
        : type === "P2"
          ? p2(ctx, model)
          : type === "P3"
            ? p3(ctx, model)
            : p4(ctx, model, includeRaw);
    return maskPersonal(raw).replace(/\{\{[^}]*\}\}/g, "[확인 필요]");
  };

  let truncated = false;
  let text = render(true);
  if (text.length > limit && type === "P4") {
    text = render(false);
    truncated = true;
  }
  if (text.length > limit) {
    text = `${text.slice(0, limit - 40)}\n\n[길이 제한으로 일부를 줄였습니다]`;
    truncated = true;
  }
  return { text, length: text.length, truncated };
}

export const PROMPT_LABELS: Record<PromptType, string> = {
  P1: "제안서 심화 작성",
  P2: "디스커버리 질문 다듬기",
  P3: "리스크 대응 점검",
  P4: "요건 재추출 검증",
};
