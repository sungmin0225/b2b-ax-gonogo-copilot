/**
 * 이 파일이 하는 일
 * v2 수주 에이전트의 실제 Tool-Calling ReAct 루프입니다. LLM이 매 턴 스스로 도구를 선택해 호출하고,
 * 관찰 결과를 쌓아가다가 자기검증(audit_evidence_gaps)을 통과하면 최종 브리프 JSON을 냅니다.
 * 가드레일은 최대 스텝(6), 동일 도구+동일 인자 중복 호출 차단, 완료 조건(규칙 엔진과 자기검증 호출) 강제,
 * 사람 승인 대기 종료입니다. 외부로 무언가를 보내거나 등록하는 동작은 이 파일에 없습니다.
 * 필요한 환경변수: 없음 (LLM 키는 llm.ts가 읽습니다)
 */

import type { FetchDeps } from "@/lib/agent/ssrf";
import type { AgentMessage, LlmCaller, LlmTurn, ToolCall } from "@/lib/agent/loop-types";
import {
  executeTool,
  createToolContext,
  toolSpecs,
  TOOL_NAMES,
  type RuleFacts,
  type ToolContext,
  type ToolExecution,
} from "@/lib/agent/tools";
import { getAgentPreset, getAgentPresetMeta } from "@/lib/agent/presets";
import { getRfp } from "@/lib/data/rfps";
import { maskSensitive, sanitizeCopy, sanitizeDeep } from "@/lib/agent/redact";
import { round2 } from "@/lib/engine/cost";
import type {
  AgentEvidence,
  AgentGuardrails,
  AgentMarginSummary,
  AgentMode,
  AgentProposalSection,
  AgentProvider,
  AgentRisk,
  AgentRunInput,
  AgentRunResult,
  AgentRunStatus,
  AgentTraceStep,
  AgentVerdict,
} from "@/lib/agent/types";

export const MAX_AGENT_STEPS = 6;
export const TOTAL_BUDGET_MS = 48_000;

export const DEFAULT_OUTLINE_TITLES = [
  "1. 문제 정의와 목표",
  "2. 접근 방식과 추진 체계",
  "3. 세부 실행 계획과 일정",
  "4. 기대 효과와 성과 지표",
  "5. 리스크 대응과 수행 조직",
];

const EVIDENCE_TOOLS = new Set<string>([
  "fetch_rfp_source",
  "search_past_projects",
  "run_gonogo_rule_engine",
  "simulate_margin_and_load",
]);

const FINAL_JSON_SPEC = `{
  "summary": "판정과 근거를 아우르는 두 문장 이내 총평",
  "confirmedEvidence": [
    {"claim": "확정할 수 있는 사실 한 줄", "source": "도구 이름", "detail": "관찰 결과에서 확인한 수치나 문구"}
  ],
  "unverifiedRisks": [
    {"item": "아직 확인되지 않은 항목", "why": "왜 확인되지 않았는지", "question": "고객사에 물어볼 질문"}
  ],
  "proposalOutline": [
    {"title": "1. 문제 정의와 목표", "points": ["핵심 포인트", "핵심 포인트"]},
    {"title": "2. 접근 방식과 추진 체계", "points": ["..."]},
    {"title": "3. 세부 실행 계획과 일정", "points": ["..."]},
    {"title": "4. 기대 효과와 성과 지표", "points": ["..."]},
    {"title": "5. 리스크 대응과 수행 조직", "points": ["..."]}
  ],
  "marginNote": "예상 공헌이익률과 인력 부하에 대한 한두 문장"
}`;

export function buildSystemPrompt(): string {
  return `당신은 B2B AX 사업 수주 판단 에이전트 v2입니다. 주어진 RFP(입찰 공고)를 도구로 조사해 참여 여부 판정 근거를 확정하고, 제안 목차 초안과 마진, 미확인 리스크를 정리한 수주 브리프 초안을 만듭니다.

[절대 규칙]
1. 판정과 점수는 반드시 run_gonogo_rule_engine의 결과를 그대로 인용합니다. 직접 점수나 판정을 만들지 않습니다.
2. 원문은 fetch_rfp_source로 확인합니다. 프리셋이나 샘플은 sourceId, 외부 공고는 url을 사용합니다.
3. 유사 실적과 수주 교훈은 search_past_projects로 찾습니다.
4. 예상 마진과 인력 부하는 simulate_margin_and_load로 검증합니다. 인자는 run_gonogo_rule_engine의 결과에서 도출하세요: budget은 cost.budgetEok, durationWeeks는 사업 기간 월수 x 4.345 반올림, teamSize는 cost.totalMM을 월수로 나눈 값 반올림(최소 2), externalRatio는 cost.externalCostEok을 budget으로 나눈 값입니다.
5. 최종 답변 전에 반드시 audit_evidence_gaps를 호출합니다. 결과가 gaps_found이면 missing과 weak 항목을 retryHints대로 다른 도구로 보강한 뒤 audit_evidence_gaps를 다시 호출합니다.
6. 최대 6스텝입니다. 서로 독립적인 도구 호출은 한 턴에 함께 묶어 호출하세요. 예: 원문을 읽은 다음 턴에서 규칙 엔진, 과거 실적 검색, 마진 시뮬레이션을 한 번에 호출. 도구를 호출하는 턴에는 이번 턴에 무엇을 왜 확인하는지 짧은 한국어 한 문장을 함께 적으세요.
7. 같은 도구를 같은 인자로 반복 호출하지 않습니다. 중복 호출은 서버가 차단합니다.
8. 외부 전송, 캘린더 등록, 메일 발송 같은 부작용 동작은 절대 하지 않습니다. 브리프는 사람 승인 대기 상태로 끝냅니다.
9. 도구 관찰에 없는 사실을 지어내지 않습니다. 확인되지 않은 것은 반드시 unverifiedRisks에 고객 질문과 함께 적습니다.

[도구]
- fetch_rfp_source(sourceId | url): RFP 원문을 읽습니다.
- search_past_projects(query, domain?, minScale?): 익명화 과거 실적 12건에서 유사 실적, 수주와 실패 교훈, 공헌이익률을 검색합니다.
- run_gonogo_rule_engine(criteria): v1 결정론적 Go/No-Go 규칙 엔진을 실행합니다. criteria에 sourceId, rawText, budgetEok 같은 가정을 넣습니다.
- simulate_margin_and_load(budget, durationWeeks, teamSize, externalRatio): 매출 대비 직접비, 외주비, 공헌이익률, 인력 병목 리스크를 계산합니다.
- audit_evidence_gaps(draftAssessment): 여섯 항목(예산, 기간, 요구인력, 유사실적 근거, 리스크 대응, 보안, 대외비 조건)마다 {summary, sources}를 점검합니다. 각 항목은 {summary: "...", sources: ["fetch_rfp_source"]} 형식이고, sources에는 이 실행에서 실제로 호출한 도구 이름만 넣습니다. 원문에 보안 조건이 없거나 '별도 협의', '미공개'처럼 미정인 항목은 search_past_projects나 simulate_margin_and_load 결과를 sources에 함께 넣지 않으면 근거 약함(weak)으로 판정됩니다.

[마지막 답변]
도구 호출 없이 아래 JSON 객체 하나만 출력합니다. 코드 펜스나 설명 문장을 붙이지 않습니다.
${FINAL_JSON_SPEC}`;
}

export function describeInput(input: AgentRunInput): { inputKind: "preset" | "text" | "url"; inputLabel: string; userPrompt: string } {
  if (input.presetId) {
    const preset = getAgentPreset(input.presetId) ?? getRfp(input.presetId);
    const meta = getAgentPresetMeta(input.presetId);
    if (preset) {
      const label = meta ? `${meta.badge} ${preset.id} ${meta.name}` : `${preset.id} ${preset.title}`;
      return {
        inputKind: "preset",
        inputLabel: label,
        userPrompt: `평가할 공고: 프리셋 ${preset.id} (sourceId: "${preset.id}", ${preset.title}, 발주처 ${preset.client}).
아직 원문은 주지 않았습니다. fetch_rfp_source로 원문을 먼저 읽고 조사를 시작하세요.`,
      };
    }
  }
  if (input.url) {
    let host = input.url;
    try {
      host = new URL(input.url).host;
    } catch {
      /* 그대로 표시 */
    }
    return {
      inputKind: "url",
      inputLabel: `URL 공고 (${host})`,
      userPrompt: `평가할 공고는 아래 공개 URL에 있습니다. fetch_rfp_source(url)로 원문을 먼저 읽고 조사를 시작하세요.
URL: ${input.url}`,
    };
  }
  const text = (input.rawText ?? "").slice(0, 8000);
  return {
    inputKind: "text",
    inputLabel: `직접 입력 공고 (${(input.rawText ?? "").length.toLocaleString()}자)`,
    userPrompt: `평가할 공고 원문은 아래와 같습니다 (sourceId: "custom", 도구의 criteria.sourceId 또는 rawText로 넘길 수 있음).
--- 공고 원문 시작 ---
${text}
--- 공고 원문 끝 ---
원문을 바탕으로 조사를 시작하세요.`,
  };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function callSignature(name: string, args: Record<string, unknown>): string {
  return `${name}:${stableStringify(args ?? {})}`;
}

function clipThought(text: string): string {
  const clean = sanitizeCopy(maskSensitive(text ?? "")).replace(/\s+/g, " ").trim();
  return clean.length > 260 ? `${clean.slice(0, 260)}...` : clean;
}

export interface FinalPayload {
  summary: string;
  confirmedEvidence: AgentEvidence[];
  unverifiedRisks: AgentRisk[];
  proposalOutline: AgentProposalSection[];
  marginNote?: string;
}

/** LLM 최종 응답에서 JSON 객체를 꺼내 정리합니다. 코드 펜스가 있어도 찾아냅니다. */
export function parseFinalPayload(text: string): FinalPayload | null {
  const raw = (text ?? "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced?.[1], raw].filter((item): item is string => typeof item === "string");
  for (const candidate of candidates) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object") continue;
      return normalizeFinalPayload(parsed);
    } catch {
      continue;
    }
  }
  return null;
}

function normalizeFinalPayload(raw: Record<string, unknown>): FinalPayload {
  const asText = (value: unknown, max = 400): string => (typeof value === "string" ? sanitizeCopy(value).slice(0, max) : "");
  const summary = asText(raw.summary, 600);
  const evidenceRaw = Array.isArray(raw.confirmedEvidence) ? raw.confirmedEvidence : [];
  const confirmedEvidence: AgentEvidence[] = evidenceRaw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      claim: asText(item.claim ?? item.text, 240),
      source: asText(item.source ?? item.tool, 60),
      detail: asText(item.detail ?? item.evidence, 320),
    }))
    .filter((item) => item.claim.length > 0);

  const riskRaw = Array.isArray(raw.unverifiedRisks) ? raw.unverifiedRisks : [];
  const unverifiedRisks: AgentRisk[] = riskRaw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      item: asText(item.item ?? item.title, 160),
      why: asText(item.why ?? item.reason, 260),
      question: asText(item.question, 260),
    }))
    .filter((item) => item.item.length > 0);

  const outlineRaw = Array.isArray(raw.proposalOutline) ? raw.proposalOutline : [];
  const proposalOutline: AgentProposalSection[] = outlineRaw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      title: asText(item.title, 120),
      points: (Array.isArray(item.points) ? item.points : []).map((p) => asText(p, 260)).filter((p) => p.length > 0),
    }))
    .filter((section) => section.title.length > 0);

  return {
    summary,
    confirmedEvidence,
    unverifiedRisks,
    proposalOutline,
    marginNote: asText(raw.marginNote, 400) || undefined,
  };
}

function verdictFromFacts(rule: RuleFacts): AgentVerdict {
  return {
    label: rule.verdict.label,
    labelKo: rule.verdict.labelKo,
    final: rule.verdict.final,
    rule: rule.verdict.rule,
    summary: sanitizeCopy(rule.verdict.summary),
    s1: rule.scores.s1,
    s2: rule.scores.s2,
    s3: rule.scores.s3,
    s4: rule.scores.s4,
    s5: rule.scores.s5,
    penalty: rule.scores.penalty,
    blockingCount: rule.verdict.blockingCount,
    resolvableGaps: rule.verdict.resolvableGaps,
    overloadMM: rule.verdict.overloadMM,
  };
}

function marginFromFacts(ctx: ToolContext): AgentMarginSummary | null {
  if (ctx.state.simulation) {
    const sim = ctx.state.simulation;
    return {
      budgetEok: sim.budgetEok,
      revenueEok: sim.revenueEok,
      costEok: sim.directCostEok,
      marginEok: sim.contributionEok,
      marginRate: sim.marginRate,
      totalMM: sim.totalMM,
      teamSize: sim.teamSize,
      durationWeeks: sim.durationWeeks,
      loadPerHead: sim.teamSize > 0 ? round2(sim.totalMM / sim.teamSize) : null,
      riskLevel: sim.riskLevel,
      notes: [
        ...sim.notes,
        `투찰률 95% 시 공헌이익률 ${sim.bidScenarios.find((s) => s.rate === 95)?.marginRate ?? "-"}%, 90% 시 ${sim.bidScenarios.find((s) => s.rate === 90)?.marginRate ?? "-"}%`,
        ...(ctx.state.rule
          ? [`규칙 엔진 원가 계산 기준 공헌이익률은 ${ctx.state.rule.cost.marginRate}% (원가 ${ctx.state.rule.cost.totalCostEok}억)입니다.`]
          : []),
      ].map((note) => sanitizeCopy(note)),
    };
  }
  if (ctx.state.rule) {
    const cost = ctx.state.rule.cost;
    return {
      budgetEok: cost.budgetEok,
      revenueEok: cost.budgetEok,
      costEok: cost.totalCostEok,
      marginEok: cost.marginEok,
      marginRate: cost.marginRate,
      totalMM: cost.totalMM,
      teamSize: null,
      durationWeeks: null,
      loadPerHead: null,
      riskLevel: ctx.state.rule.verdict.overloadMM > 0 ? "높음" : cost.marginRate < 10 ? "높음" : "보통",
      notes: ["규칙 엔진 원가 기준 추정치입니다. simulate_margin_and_load를 호출하지 않아 부하 커버리지는 계산하지 않았습니다."],
    };
  }
  return null;
}

function defaultOutline(ctx: ToolContext): AgentProposalSection[] {
  const rule = ctx.state.rule;
  const sim = ctx.state.simulation;
  const topHit = (ctx.state.mainSearch ?? ctx.state.search)?.hits[0];
  const period = rule?.extract.period ? `${rule.extract.period.start} ~ ${rule.extract.period.end}` : "원문 기간";
  const title = rule?.title ?? ctx.state.fetched?.title ?? "해당 공고";
  return [
    {
      title: DEFAULT_OUTLINE_TITLES[0],
      points: [
        `${title}의 핵심 목표와 발주처 요구를 정리합니다.`,
        rule ? `규칙 엔진 판정: ${rule.verdict.labelKo} ${rule.verdict.final}점. ${sanitizeCopy(rule.verdict.summary)}` : "규칙 엔진 판정 요약을 붙입니다.",
      ],
    },
    {
      title: DEFAULT_OUTLINE_TITLES[1],
      points: [
        rule?.extract.taskTags.length ? `과업 유형: ${rule.extract.taskTags.join(", ")}` : "과업 유형과 접근 방식을 정리합니다.",
        topHit ? `유사 실적 ${topHit.id} ${topHit.title} (${topHit.outcome}, 공헌이익률 ${topHit.contributionMarginRate}%)의 수행 방식을 재사용합니다.` : "유사 실적 근거를 보강합니다.",
      ],
    },
    {
      title: DEFAULT_OUTLINE_TITLES[2],
      points: [
        `사업 기간 ${period}, 제출 마감 ${rule?.extract.deadline ?? "원문 확인"}.`,
        rule ? `필수 요건 ${rule.requirements.length}건의 충족 근거와 일정을 단계별로 배치합니다.` : "요건별 일정을 단계별로 배치합니다.",
      ],
    },
    {
      title: DEFAULT_OUTLINE_TITLES[3],
      points: [
        sim ? `예상 공헌이익률 ${sim.marginRate}% (매출 ${sim.revenueEok}억, 직접비 ${sim.directCostEok}억).` : "예상 마진과 기대 효과를 정리합니다.",
        sim ? `인력 부하 리스크 ${sim.riskLevel} (투입 ${sim.totalMM}MM, 표준 ${sim.requiredMM}MM).` : "성과 지표와 측정 방식을 정합니다.",
      ],
    },
    {
      title: DEFAULT_OUTLINE_TITLES[4],
      points: [
        rule?.risks.length ? `적용 리스크: ${rule.risks.map((risk) => `${risk.name}(${risk.penalty}점)`).join(", ")}.` : "리스크 요인과 대응 방안을 정리합니다.",
        "미확인 항목은 계약 전 고객 확인 질문으로 문서화합니다.",
      ],
    },
  ];
}

function normalizeOutline(llmOutline: AgentProposalSection[], ctx: ToolContext): AgentProposalSection[] {
  const fallback = defaultOutline(ctx);
  const merged: AgentProposalSection[] = [];
  for (let i = 0; i < 5; i += 1) {
    const candidate = llmOutline[i];
    const hasTitle = candidate && candidate.title.trim().length > 0;
    const hasPoints = candidate && candidate.points.length > 0;
    if (hasTitle && hasPoints) {
      merged.push({
        title: ensureTitleNumber(candidate.title, i + 1),
        points: candidate.points.slice(0, 4),
      });
    } else if (hasTitle) {
      merged.push({ title: ensureTitleNumber(candidate.title, i + 1), points: fallback[i].points });
    } else {
      merged.push(fallback[i]);
    }
  }
  return merged;
}

function ensureTitleNumber(title: string, n: number): string {
  const clean = title.replace(/^\d+\s*[.)]\s*/, "").trim();
  return `${n}. ${clean}`;
}

function dedupeEvidence(items: AgentEvidence[]): AgentEvidence[] {
  const seen = new Set<string>();
  const out: AgentEvidence[] = [];
  for (const item of items) {
    const key = item.claim.replace(/\s+/g, "").slice(0, 80);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function deterministicEvidence(ctx: ToolContext): AgentEvidence[] {
  const out: AgentEvidence[] = [];
  const rule = ctx.state.rule;
  if (rule) {
    out.push({
      claim: `규칙 엔진 판정: ${rule.verdict.labelKo} ${rule.verdict.final}점 (규칙 ${rule.verdict.rule ?? "-"})`,
      source: "run_gonogo_rule_engine",
      detail: sanitizeCopy(rule.verdict.summary),
    });
    const period = rule.extract.period ? `${rule.extract.period.start} ~ ${rule.extract.period.end}` : "기간 미확인";
    out.push({
      claim: `예산 ${rule.cost.budgetEok}억, 사업 기간 ${period}, 제출 마감 ${rule.extract.deadline ?? "미확인"}`,
      source: ctx.calledTools.has("fetch_rfp_source") ? "fetch_rfp_source" : "run_gonogo_rule_engine",
      detail: `원문 추출 신뢰도 ${Math.round(rule.extract.confidence * 100)}%, 요건 ${rule.requirements.length}건 중 충족 ${rule.requirements.filter((r) => r.status === "met").length}건`,
    });
    if (rule.risks.length > 0) {
      out.push({
        claim: `규칙 엔진 리스크 감점 ${rule.scores.penalty}점: ${rule.risks.map((risk) => risk.name).join(", ")}`,
        source: "run_gonogo_rule_engine",
        detail: rule.risks.map((risk) => risk.response).join(" ").slice(0, 220),
      });
    }
  }
  if (ctx.state.simulation) {
    const sim = ctx.state.simulation;
    out.push({
      claim: `마진 시뮬레이션: 예상 공헌이익률 ${sim.marginRate}%, 직접비 ${sim.directCostEok}억, 공헌이익 ${sim.contributionEok}억`,
      source: "simulate_margin_and_load",
      detail: `투입 ${sim.totalMM}MM, 표준 필요 ${sim.requiredMM}MM, 부하 리스크 ${sim.riskLevel}`,
    });
  }
  const topHit = (ctx.state.mainSearch ?? ctx.state.search)?.hits[0];
  if (topHit) {
    out.push({
      claim: `유사 실적 ${topHit.id} ${topHit.title}: ${topHit.outcome}, 공헌이익률 ${topHit.contributionMarginRate}%`,
      source: "search_past_projects",
      detail: sanitizeCopy(topHit.lessons[0] ?? ""),
    });
  }
  return out;
}

function deterministicRisks(ctx: ToolContext, audit: ToolContext["state"]["lastAudit"]): AgentRisk[] {
  const risks: AgentRisk[] = [];
  if (audit && audit.verdict === "gaps_found") {
    for (const entry of audit.items) {
      if (entry.state === "covered") continue;
      risks.push({
        item: sanitizeCopy(entry.label),
        why: sanitizeCopy(entry.reason ?? "자기검증에서 근거가 확정되지 않았습니다."),
        question: sanitizeCopy(`${entry.label} 관련 조건을 계약 전에 문서로 확인할 수 있나요?`),
      });
    }
  }
  const rule = ctx.state.rule;
  if (rule) {
    for (const q of rule.questions.slice(0, 2)) {
      risks.push({
        item: "고객사 사전 확인 질문",
        why: "규칙 엔진이 원문에서 확인하지 못한 항목입니다.",
        question: sanitizeCopy(q.text),
      });
    }
  }
  if (risks.length === 0) {
    risks.push({
      item: "계약 전 최종 확인",
      why: "도구 관찰만으로 확정되지 않은 조건이 남아 있을 수 있습니다.",
      question: "제안서 제출 전에 요건 해석과 일정, 보안 조건을 담당자와 한 번 더 확인할 수 있나요?",
    });
  }
  return risks;
}

export function buildBriefMarkdown(result: Omit<AgentRunResult, "briefMarkdown">): string {
  const lines: string[] = [];
  const verdict = result.verdict;
  lines.push("# RFP 수주 브리프 (초안)");
  lines.push("");
  lines.push(`- 실행 ID: ${result.runId}`);
  lines.push(`- 입력: ${result.inputLabel}`);
  lines.push(`- 실행 모드: ${result.mode === "live" ? "LIVE AGENT" : "DEMO FALLBACK"} (${result.provider} / ${result.model})`);
  lines.push(`- 판정: ${verdict ? `${verdict.labelKo} ${verdict.final}점 (규칙 ${verdict.rule ?? "-"})` : "판정 없음"}`);
  lines.push(`- 요약: ${result.summary}`);
  lines.push("");
  lines.push("## 확정 근거");
  lines.push("");
  if (result.confirmedEvidence.length === 0) lines.push("- 확정된 근거가 없습니다.");
  for (const item of result.confirmedEvidence) {
    lines.push(`- [${item.source}] ${item.claim}${item.detail ? `: ${item.detail}` : ""}`);
  }
  lines.push("");
  lines.push("## 미확인 리스크와 확인 질문");
  lines.push("");
  if (result.unverifiedRisks.length === 0) lines.push("- 남은 리스크가 없습니다.");
  result.unverifiedRisks.forEach((risk, index) => {
    lines.push(`${index + 1}. ${risk.item}${risk.why ? ` (${risk.why})` : ""}`);
    if (risk.question) lines.push(`   - 질문: ${risk.question}`);
  });
  lines.push("");
  lines.push("## 제안 목차 초안");
  lines.push("");
  result.proposalOutline.forEach((section, index) => {
    lines.push(`### ${section.title}`);
    for (const point of section.points) lines.push(`- ${point}`);
    if (index === result.proposalOutline.length - 1) lines.push("");
  });
  if (result.margin) {
    const margin = result.margin;
    lines.push("## 마진과 리소스");
    lines.push("");
    lines.push(`- 예산 ${margin.budgetEok}억, 직접비 ${margin.costEok}억, 공헌이익 ${margin.marginEok}억, 공헌이익률 ${margin.marginRate}%`);
    if (margin.totalMM !== null) lines.push(`- 총 투입 ${margin.totalMM}MM${margin.teamSize ? `, 팀 ${margin.teamSize}명, 기간 ${margin.durationWeeks}주` : ""}, 부하 리스크 ${margin.riskLevel}`);
    for (const note of margin.notes.slice(0, 4)) lines.push(`- ${note}`);
    lines.push("");
  }
  lines.push("## 실행 Trace");
  lines.push("");
  for (const step of result.trace) {
    lines.push(`${step.step}. [${step.toolName}] ${step.observationSummary} (${step.durationMs}ms, ${step.status})${step.retriedAfterAudit ? " (자기검증 후 재호출)" : ""}`);
  }
  lines.push("");
  lines.push("## 사람 승인");
  lines.push("");
  lines.push("- 승인 상태: 승인 대기");
  lines.push("- 외부 전송과 캘린더 등록은 자동으로 하지 않습니다. 승인하면 이 브리프를 확정본으로 표시합니다.");
  return lines.join("\n");
}

export interface AssembleMeta {
  runId: string;
  mode: AgentMode;
  provider: AgentProvider;
  model: string;
  fallbackReason?: string;
  inputKind: "preset" | "text" | "url";
  inputLabel: string;
  status: AgentRunStatus;
  stepsUsed: number;
  maxSteps: number;
  duplicateCallsBlocked: number;
  redactions: number;
  enforcedTool?: string;
  startedAt: number;
}

/** 도구 관찰과 LLM 최종 JSON을 합쳐 화면에 돌려줄 하나의 결과로 만듭니다. 판정과 마진 수치는 관찰 결과를 우선합니다. */
export function assembleAgentResult(ctx: ToolContext, trace: AgentTraceStep[], final: FinalPayload | null, meta: AssembleMeta): AgentRunResult {
  const verdict = ctx.state.rule ? verdictFromFacts(ctx.state.rule) : null;
  const margin = marginFromFacts(ctx);

  const llmEvidence = (final?.confirmedEvidence ?? [])
    .filter((item) => EVIDENCE_TOOLS.has(item.source) && ctx.calledTools.has(item.source))
    .map((item) => ({ ...item, claim: sanitizeCopy(item.claim), detail: sanitizeCopy(item.detail) }));
  const confirmedEvidence = dedupeEvidence([...llmEvidence, ...deterministicEvidence(ctx)]).slice(0, 7);

  const llmRisks = (final?.unverifiedRisks ?? []).map((risk) => ({
    item: sanitizeCopy(risk.item),
    why: sanitizeCopy(risk.why),
    question: sanitizeCopy(risk.question),
  }));
  const unverifiedRisks = [...llmRisks, ...deterministicRisks(ctx, ctx.state.lastAudit)].slice(0, 5);

  const proposalOutline = normalizeOutline(
    (final?.proposalOutline ?? []).map((section) => ({
      title: sanitizeCopy(section.title),
      points: section.points.map((p) => sanitizeCopy(p)),
    })),
    ctx,
  );

  const fallbackSummary = verdict
    ? `${verdict.labelKo} ${verdict.final}점. ${verdict.summary}${margin ? ` 예상 공헌이익률 ${margin.marginRate}%입니다.` : ""}`
    : "원문에서 판정 근거를 확보하지 못했습니다.";
  const summary = sanitizeCopy(final?.summary || fallbackSummary).slice(0, 600);

  const toolsUsed = [...new Set(trace.map((step) => step.toolName))].filter(
    (name, index, list) => list.indexOf(name) === index && TOOL_NAMES.includes(name as never),
  );
  const auditSteps = trace.filter((step) => step.toolName === "audit_evidence_gaps");
  const selfAuditRuns = auditSteps.length;
  const retryAfterAudit = trace.some((step) => step.retriedAfterAudit);

  const guardrails: AgentGuardrails = {
    maxSteps: meta.maxSteps,
    stepsUsed: meta.stepsUsed,
    duplicateCallsBlocked: meta.duplicateCallsBlocked,
    redactions: meta.redactions,
    selfAuditRuns,
    retryAfterAudit,
    toolsUsed,
    ...(meta.enforcedTool ? { enforcedTool: meta.enforcedTool } : {}),
  };

  const base: Omit<AgentRunResult, "briefMarkdown"> = {
    runId: meta.runId,
    mode: meta.mode,
    provider: meta.provider,
    model: meta.model,
    ...(meta.fallbackReason ? { fallbackReason: meta.fallbackReason } : {}),
    inputKind: meta.inputKind,
    inputLabel: meta.inputLabel,
    status: meta.status,
    totalMs: Date.now() - meta.startedAt,
    trace,
    verdict,
    confirmedEvidence,
    unverifiedRisks,
    proposalOutline,
    margin,
    summary,
    approval: {
      state: "pending",
      actions: [
        { id: "approve", label: "승인해서 제안 브리프 확정", description: "판정과 제안 목차를 확정 상태로 표시하고 브리프를 복사, 다운로드할 수 있게 합니다." },
        { id: "hold", label: "보류", description: "고객 확인 질문의 답을 받은 뒤 다시 검토하는 상태로 표시합니다." },
        { id: "ask", label: "추가 질문", description: "고객사에 더 물어볼 질문을 정리한 상태로 표시합니다." },
      ],
      nextAction: "외부 전송과 등록은 자동으로 하지 않습니다. 승인하면 이 브리프를 확정본으로 표시합니다.",
    },
    guardrails,
  };
  const briefMarkdown = buildBriefMarkdown(base);
  return { ...base, briefMarkdown };
}

function gateMessage(ctx: ToolContext, auditCount: number): string | null {
  if (!ctx.calledTools.has("run_gonogo_rule_engine")) {
    return "완료 조건 미충족: run_gonogo_rule_engine을 아직 호출하지 않았습니다. 규칙 엔진을 호출해 판정과 점수를 확인하세요.";
  }
  if (auditCount === 0) {
    return "완료 조건 미충족: 최종 답변 전에 audit_evidence_gaps를 호출해 근거의 누락과 약한 항목을 점검하세요.";
  }
  if (ctx.state.lastAudit && ctx.state.lastAudit.verdict === "gaps_found" && auditCount < 2) {
    const items = [...ctx.state.lastAudit.missing, ...ctx.state.lastAudit.weak].join(", ");
    return `완료 조건 미충족: 자기검증에서 ${items} 항목이 부족합니다. retryHints대로 다른 도구로 보강한 뒤 audit_evidence_gaps를 다시 호출하세요.`;
  }
  return null;
}

export interface RunLoopOptions {
  input: AgentRunInput;
  caller: LlmCaller;
  provider: AgentProvider;
  model: string;
  fallbackReason?: string;
  runId: string;
  redactions?: number;
  maxSteps?: number;
  fetchDeps?: FetchDeps;
  totalBudgetMs?: number;
  now?: () => number;
}

/**
 * 실제 LLM tool calling 루프를 실행합니다. 반환 전에 규칙 엔진이 한 번도 호출되지 않았으면
 * 서버가 대신 호출해 판정이 비지 않도록 합니다 (완료 검증).
 */
export async function runAgentLoop(options: RunLoopOptions): Promise<AgentRunResult> {
  const now = options.now ?? (() => Date.now());
  const startedAt = now();
  const maxSteps = options.maxSteps ?? MAX_AGENT_STEPS;
  const budgetMs = options.totalBudgetMs ?? TOTAL_BUDGET_MS;
  const ctx = createToolContext(options.input, options.fetchDeps);
  const specs = toolSpecs();
  const described = describeInput(options.input);
  const messages: AgentMessage[] = [
    { role: "system", content: buildSystemPrompt() },
    { role: "user", content: described.userPrompt },
  ];

  const trace: AgentTraceStep[] = [];
  const seen = new Map<string, number>();
  let stepsUsed = 0;
  let duplicateCallsBlocked = 0;
  let consecutiveDuplicates = 0;
  let auditCount = 0;
  let awaitingRetry = false;
  let status: AgentRunStatus = "completed";
  let finalPayload: FinalPayload | null = null;
  let finalRawText = "";
  let enforcedTool: string | undefined;
  let halted = false;
  let llmFailed = false;
  let llmTurnsSucceeded = 0;

  const pushStep = (step: Omit<AgentTraceStep, "step">): AgentTraceStep => {
    const entry: AgentTraceStep = { step: trace.length + 1, ...step };
    trace.push(entry);
    return entry;
  };

  const recordFinal = (text: string, parsed: FinalPayload | null, thought: string) => {
    pushStep({
      thought,
      toolName: "final_answer",
      toolArgs: {},
      observationSummary: parsed
        ? `최종 브리프 JSON 정리: 확정 근거 ${parsed.confirmedEvidence.length}건, 미확인 리스크 ${parsed.unverifiedRisks.length}건, 목차 ${parsed.proposalOutline.length}개 섹션`
        : "최종 브리프를 도구 관찰 결과로 조립했습니다.",
      durationMs: 0,
      status: "final",
    });
  };

  for (let round = 0; round < maxSteps; round += 1) {
    const remaining = budgetMs - (now() - startedAt);
    if (remaining < 6000) break;

    let turn: LlmTurn;
    const llmStarted = now();
    try {
      turn = await options.caller(messages, specs, { forceFinal: false, timeoutMs: Math.min(30_000, remaining - 1500) });
      llmTurnsSucceeded += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (process.env.NODE_ENV !== "test") console.warn("[agent] LLM 호출 실패", message.slice(0, 200));
      // 첫 호출부터 실패하면 demo_fallback으로 넘기고, 이미 도구 호출이 쌓인 뒤라면 관찰 결과로 마무리합니다.
      if (llmTurnsSucceeded === 0) throw error;
      llmFailed = true;
      pushStep({
        thought: "",
        toolName: "llm_error",
        toolArgs: {},
        observationSummary: `LLM 호출이 응답 시간 초과나 일시 오류로 중단되었습니다. 지금까지 모은 도구 관찰 결과로 브리프를 마무리합니다.`,
        durationMs: Math.max(0, now() - llmStarted),
        status: "error",
        detail: sanitizeCopy(message).slice(0, 220),
      });
      break;
    }

    if (turn.toolCalls.length === 0) {
      // 최종 답변 시도: 완료 조건을 확인합니다.
      const gate = gateMessage(ctx, auditCount);
      if (gate && stepsUsed < maxSteps) {
        stepsUsed += 1;
        enforcedTool = enforcedTool ?? (ctx.calledTools.has("run_gonogo_rule_engine") ? "audit_evidence_gaps" : "run_gonogo_rule_engine");
        messages.push({ role: "assistant", content: turn.text || " " });
        messages.push({ role: "user", content: gate });
        pushStep({
          thought: clipThought(turn.text),
          toolName: "completion_gate",
          toolArgs: {},
          observationSummary: gate,
          durationMs: 0,
          status: "error",
          detail: "완료 검증 게이트가 최종 답변을 되돌리고 필요한 도구 호출을 요구했습니다.",
        });
        continue;
      }
      finalRawText = turn.text;
      finalPayload = parseFinalPayload(turn.text);
      recordFinal(turn.text, finalPayload, clipThought(turn.text));
      break;
    }

    stepsUsed += 1;
    const calls = turn.toolCalls.slice(0, 4);
    const assistantMessage: AgentMessage = {
      role: "assistant",
      content: turn.text || "",
      toolCalls: calls,
      raw: turn.rawAssistant,
    };
    messages.push(assistantMessage);

    for (const call of calls) {
      const sig = callSignature(call.name, call.args ?? {});
      const previous = seen.get(sig) ?? 0;
      if (previous > 0) {
        duplicateCallsBlocked += 1;
        consecutiveDuplicates += 1;
        const note = {
          ok: false,
          error: "duplicate_call_blocked",
          message: "같은 도구를 같은 인자로 이미 호출했습니다. 재실행을 막았습니다. 다른 도구나 다른 인자로 시도하세요.",
        };
        pushStep({
          thought: clipThought(turn.text),
          toolName: call.name,
          toolArgs: call.args ?? {},
          observationSummary: "중복 호출 차단: 같은 도구와 같은 인자를 이미 사용했습니다.",
          durationMs: 0,
          status: "duplicate_blocked",
        });
        messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: JSON.stringify(note) });
        if (consecutiveDuplicates >= 3) {
          status = "duplicate_halt";
          halted = true;
        }
        continue;
      }
      seen.set(sig, 1);
      consecutiveDuplicates = 0;

      const t0 = now();
      let result: ToolExecution;
      try {
        result = await executeTool(call.name, call.args ?? {}, ctx);
      } catch (error) {
        result = {
          ok: false,
          content: JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "도구 실행 오류" }),
          summary: `도구 실행 오류: ${call.name}`,
        };
      }
      const durationMs = Math.max(0, now() - t0);
      const isAudit = call.name === "audit_evidence_gaps";
      const stepStatus: AgentTraceStep["status"] = !result.ok
        ? "error"
        : isAudit && result.audit
          ? result.audit.verdict === "complete"
            ? "complete"
            : "gaps_found"
          : "ok";
      pushStep({
        thought: clipThought(turn.text),
        toolName: call.name,
        toolArgs: call.args ?? {},
        observationSummary: sanitizeCopy(result.summary),
        durationMs,
        status: stepStatus,
        ...(result.detail ? { detail: sanitizeCopy(result.detail) } : {}),
        ...(awaitingRetry ? { retriedAfterAudit: true } : {}),
        ...(result.audit ? { audit: result.audit } : {}),
      });
      if (isAudit && result.ok) {
        auditCount += 1;
        awaitingRetry = result.audit?.verdict === "gaps_found";
      }
      messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: result.content });
    }

    if (halted) break;
  }

  const completionSatisfied =
    ctx.calledTools.has("run_gonogo_rule_engine") &&
    auditCount >= 1 &&
    (ctx.state.lastAudit?.verdict === "complete" || auditCount >= 2);

  if (!halted && finalPayload === null && finalRawText === "") {
    // 스텝 상한 도달 또는 완료 조건 미충족 상태: 도구를 끈 강제 마무리 호출 1회
    if (status !== "duplicate_halt") status = completionSatisfied ? "completed" : "max_steps_reached";
    const forceRemaining = budgetMs - (now() - startedAt);
    if (!llmFailed && forceRemaining > 5000) {
      try {
        const forced = await options.caller(messages, specs, { forceFinal: true, timeoutMs: Math.min(30_000, forceRemaining - 1500) });
        finalRawText = forced.text;
        finalPayload = parseFinalPayload(forced.text);
        recordFinal(forced.text, finalPayload, clipThought(forced.text));
      } catch (error) {
        if (process.env.NODE_ENV !== "test") console.warn("[agent] 강제 마무리 호출 실패", error);
        recordFinal("", null, "스텝 상한에 도달해 서버가 관찰 결과로 브리프를 정리했습니다.");
      }
    } else {
      recordFinal("", null, "LLM 호출이 중단되거나 시간 제한에 가까워져 서버가 관찰 결과로 브리프를 정리했습니다.");
    }
  }

  // 완료 검증: 규칙 엔진이 한 번도 호출되지 않았으면 서버가 대신 호출합니다.
  if (!ctx.calledTools.has("run_gonogo_rule_engine")) {
    const t0 = now();
    const criteria: Record<string, unknown> = {};
    if (options.input.presetId) criteria.sourceId = options.input.presetId;
    else if (options.input.url) criteria.sourceId = ctx.state.fetched ? "fetched" : undefined;
    else criteria.sourceId = "custom";
    const execution = await executeTool("run_gonogo_rule_engine", { criteria }, ctx);
    const durationMs = Math.max(0, now() - t0);
    enforcedTool = "run_gonogo_rule_engine";
    pushStep({
      thought: "완료 검증에서 규칙 엔진 호출이 확인되지 않아 서버가 대신 실행했습니다.",
      toolName: "run_gonogo_rule_engine",
      toolArgs: { criteria },
      observationSummary: sanitizeCopy(execution.summary),
      durationMs,
      status: execution.ok ? "ok" : "error",
      ...(execution.detail ? { detail: sanitizeCopy(execution.detail) } : {}),
    });
  }
  if (auditCount === 0 && ctx.state.rule) {
    // 자기검증이 한 번도 없었다면 완료 상태를 솔직하게 기록만 하고, 거짓 통과를 만들지 않습니다.
    if (status === "completed") status = "completed_with_gaps";
  }
  if (status === "completed" && ctx.state.lastAudit?.verdict === "gaps_found") {
    status = "completed_with_gaps";
  }

  return assembleAgentResult(ctx, trace, finalPayload, {
    runId: options.runId,
    mode: "live",
    provider: options.provider,
    model: options.model,
    fallbackReason: options.fallbackReason,
    inputKind: described.inputKind,
    inputLabel: described.inputLabel,
    status,
    stepsUsed,
    maxSteps,
    duplicateCallsBlocked,
    redactions: options.redactions ?? 0,
    enforcedTool,
    startedAt,
  });
}

