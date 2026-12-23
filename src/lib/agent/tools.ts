/**
 * 이 파일이 하는 일
 * v2 수주 에이전트가 스스로 골라 호출하는 도구 5종의 스펙과 실행기입니다.
 * fetch_rfp_source(원문 조회), search_past_projects(익명화 과거 실적 검색), run_gonogo_rule_engine(v1 규칙 엔진 호출),
 * simulate_margin_and_load(마진과 인력 부하 시뮬레이션), audit_evidence_gaps(자기검증)입니다.
 * 모든 도구는 부작용이 없고 외부로 아무것도 보내지 않습니다. LLM에는 관찰 결과를 압축한 JSON 문자열을 돌려줍니다.
 * 필요한 환경변수: 없음
 */

import type { AnalysisResult, Rfp, VerdictLabel } from "@/lib/types";
import { analyzeRfp, analyzeText } from "@/lib/engine/analyze";
import { getRfp } from "@/lib/data/rfps";
import { round1, round2 } from "@/lib/engine/cost";
import { getAgentPreset } from "@/lib/agent/presets";
import { searchPastProjects, type PastProjectSearchResult } from "@/lib/agent/past-projects";
import { fetchRfpFromUrl, type FetchDeps } from "@/lib/agent/ssrf";
import { sanitizeCopy } from "@/lib/agent/redact";
import { VERDICT_KO } from "@/lib/format";
import type { AgentRunInput, AgentTraceStep } from "@/lib/agent/types";

export type ToolName =
  | "fetch_rfp_source"
  | "search_past_projects"
  | "run_gonogo_rule_engine"
  | "simulate_margin_and_load"
  | "audit_evidence_gaps";

export const AUDIT_ITEMS = [
  { key: "budget", label: "예산" },
  { key: "period", label: "기간" },
  { key: "staffing", label: "요구인력" },
  { key: "references", label: "유사실적 근거" },
  { key: "risks", label: "리스크 대응" },
  { key: "security", label: "보안, 대외비 조건" },
] as const;

export type AuditItemKey = (typeof AUDIT_ITEMS)[number]["key"];

export interface AuditItemResult {
  key: AuditItemKey;
  label: string;
  state: "covered" | "weak" | "missing";
  reason?: string;
  caveat?: string;
}

export interface AuditResult {
  verdict: "complete" | "gaps_found";
  covered: number;
  total: number;
  items: AuditItemResult[];
  missing: string[];
  weak: string[];
  retryHints: { item: string; hint: string }[];
}

export interface RuleFacts {
  sourceId: string;
  title: string;
  client: string;
  sector: "public" | "private";
  verdict: {
    label: VerdictLabel;
    labelKo: string;
    rule: 1 | 2 | 3 | null;
    final: number;
    summary: string;
    blockingCount: number;
    resolvableGaps: string[];
    overloadMM: number;
  };
  scores: { s1: number; s2: number; s3: number; s4: number; s5: number; base: number; penalty: number; final: number };
  cost: {
    budgetEok: number;
    totalCostEok: number;
    marginEok: number;
    marginRate: number;
    totalMM: number;
    laborCostEok: number;
    overheadEok: number;
    externalCostEok: number;
  };
  requirements: { id: string; kind: string; label: string; status: string; clauseRef: string; evidence: string }[];
  risks: { id: string; name: string; penalty: number; response: string }[];
  questions: { text: string; priority: string }[];
  missing: string[];
  extract: {
    budgetEok: number | null;
    period: { start: string; end: string } | null;
    deadline: string | null;
    scoring: { tech: number; price: number } | null;
    taskTags: string[];
    industry: string | null;
    confidence: number;
  };
}

export interface SimulationFacts {
  budgetEok: number;
  durationWeeks: number;
  teamSize: number;
  externalRatio: number;
  months: number;
  revenueEok: number;
  internalLaborEok: number;
  overheadEok: number;
  externalCostEok: number;
  directCostEok: number;
  contributionEok: number;
  marginRate: number;
  totalMM: number;
  requiredMM: number;
  coverage: number;
  requiredHeadcount: number;
  riskLevel: "낮음" | "보통" | "높음";
  bidScenarios: { rate: number; marginRate: number }[];
  notes: string[];
}

export interface ToolContext {
  input: AgentRunInput;
  calledTools: Set<string>;
  state: {
    fetched?: { sourceId?: string; title?: string; text: string; url?: string; truncated?: boolean };
    rule?: RuleFacts;
    simulation?: SimulationFacts;
    search?: PastProjectSearchResult;
    mainSearch?: PastProjectSearchResult;
    lastAudit?: AuditResult;
  };
  fetchDeps?: FetchDeps;
}

export interface ToolExecution {
  ok: boolean;
  /** LLM에 tool 메시지로 넣는 문자열 */
  content: string;
  /** Trace 타임라인에 보여 줄 한 줄 요약 */
  summary: string;
  /** Trace에 따로 보여 줄 부가 설명 */
  detail?: string;
  audit?: { verdict: "complete" | "gaps_found"; missing: string[]; weak: string[] };
}

function clip(text: string, max: number): string {
  const clean = sanitizeCopy(text);
  return clean.length <= max ? clean : `${clean.slice(0, max)}...`;
}

const TOOL_DESCRIPTIONS: Record<ToolName, { label: string; description: string; parameters: Record<string, unknown> }> = {
  fetch_rfp_source: {
    label: "원문 조회",
    description:
      "RFP 원문을 읽습니다. sourceId에는 프리셋 ID(AG-01, AG-02, AG-03), v1 샘플 ID(R-01~R-06), 또는 이미 조회한 원문을 가리키는 'fetched'를 넣고, 외부 공고 URL은 url에 넣습니다. 공개 URL만 조회되며 내부 주소는 차단됩니다.",
    parameters: {
      type: "object",
      properties: {
        sourceId: { type: "string", description: "프리셋 또는 샘플 ID (AG-01~AG-03, R-01~R-06, fetched)" },
        url: { type: "string", description: "공개 RFP 공고문 URL (http, https만 허용)" },
      },
    },
  },
  search_past_projects: {
    label: "과거 실적 검색",
    description:
      "익명화 과거 실적 DB(12건: 교육, 해커톤, AX, 플랫폼, 공공)에서 유사 실적, 수주와 실패 교훈, 실제 공헌이익률을 검색합니다. query는 한국어 키워드입니다.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "검색 키워드 (예: 공공 실증 보안 대외비, 임직원 AX 해커톤)" },
        domain: { type: "string", description: "분야 필터: 교육, 해커톤, AX, 플랫폼, 공공" },
        minScale: { type: "number", description: "최소 사업 규모 (억 원)" },
      },
      required: ["query"],
    },
  },
  run_gonogo_rule_engine: {
    label: "규칙 엔진 호출",
    description:
      "기존 v1 결정론적 Go/No-Go 규칙 엔진을 그대로 실행합니다. 판정과 점수는 이 결과를 그대로 인용해야 합니다. criteria.sourceId에 프리셋 또는 샘플 ID, 자유 원문은 criteria.rawText에 넣습니다. 예산이나 기간을 바꿔 가정할 때는 criteria.budgetEok(억 원)을 함께 넣습니다.",
    parameters: {
      type: "object",
      properties: {
        criteria: {
          type: "object",
          description: "규칙 엔진 입력",
          properties: {
            sourceId: { type: "string", description: "AG-01~AG-03, R-01~R-06, fetched, custom" },
            rawText: { type: "string", description: "분석할 공고 원문 (자유 텍스트인 경우)" },
            budgetEok: { type: "number", description: "가정 예산 (억 원). 생략하면 원문 예산 그대로" },
            periodStart: { type: "string", description: "가정 시작 월 YYYY-MM" },
            periodEnd: { type: "string", description: "가정 종료 월 YYYY-MM" },
            deadline: { type: "string", description: "가정 제출 마감 YYYY-MM-DD" },
          },
        },
      },
      required: ["criteria"],
    },
  },
  simulate_margin_and_load: {
    label: "마진과 부하 시뮬레이션",
    description:
      "매출 대비 내부 인건비, 간접비, 외주비, 예상 공헌이익률과 인력 병목 리스크를 계산합니다. budget은 사업 예산(억 원), durationWeeks는 사업 기간(주), teamSize는 내부 투입 인원(명), externalRatio는 외주와 외부 인력 비율(0~1)입니다.",
    parameters: {
      type: "object",
      properties: {
        budget: { type: "number", description: "사업 예산 (억 원)" },
        durationWeeks: { type: "number", description: "사업 기간 (주)" },
        teamSize: { type: "number", description: "내부 투입 인원 (명)" },
        externalRatio: { type: "number", description: "외주와 외부 인력 비율 (0~1)" },
      },
      required: ["budget", "durationWeeks", "teamSize", "externalRatio"],
    },
  },
  audit_evidence_gaps: {
    label: "자기검증",
    description:
      "최종 확정 전에 판단 근거를 스스로 점검합니다. draftAssessment에 6개 항목(budget, period, staffing, references, risks, security)을 각각 {summary, sources} 형식으로 넣습니다. sources에는 이 실행에서 실제로 호출한 도구 이름만 넣습니다. 누락(missing) 또는 근거 약함(weak)이 있으면 verdict가 gaps_found로 돌아오며, retryHints에 보강 방법이 나옵니다.",
    parameters: {
      type: "object",
      properties: {
        draftAssessment: {
          type: "object",
          description: "6개 항목별 근거 초안",
          properties: {
            budget: { type: "object", properties: { summary: { type: "string" }, sources: { type: "array", items: { type: "string" } } }, required: ["summary", "sources"] },
            period: { type: "object", properties: { summary: { type: "string" }, sources: { type: "array", items: { type: "string" } } }, required: ["summary", "sources"] },
            staffing: { type: "object", properties: { summary: { type: "string" }, sources: { type: "array", items: { type: "string" } } }, required: ["summary", "sources"] },
            references: { type: "object", properties: { summary: { type: "string" }, sources: { type: "array", items: { type: "string" } } }, required: ["summary", "sources"] },
            risks: { type: "object", properties: { summary: { type: "string" }, sources: { type: "array", items: { type: "string" } } }, required: ["summary", "sources"] },
            security: { type: "object", properties: { summary: { type: "string" }, sources: { type: "array", items: { type: "string" } } }, required: ["summary", "sources"] },
          },
        },
      },
      required: ["draftAssessment"],
    },
  },
};

export const TOOL_NAMES: ToolName[] = [
  "fetch_rfp_source",
  "search_past_projects",
  "run_gonogo_rule_engine",
  "simulate_margin_and_load",
  "audit_evidence_gaps",
];

export function toolSpecs() {
  return TOOL_NAMES.map((name) => ({
    name,
    description: TOOL_DESCRIPTIONS[name].description,
    parameters: TOOL_DESCRIPTIONS[name].parameters,
  }));
}

export function toolLabel(name: string): string {
  return TOOL_DESCRIPTIONS[name as ToolName]?.label ?? name;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function toRuleFacts(analysis: AnalysisResult, sourceId: string): RuleFacts {
  const budgetEok = round2((analysis.fields.budget ?? 0) / 10000);
  return {
    sourceId,
    title: analysis.custom ? "붙여넣은 공고 (새 공고)" : analysis.title,
    client: analysis.client,
    sector: analysis.sector,
    verdict: {
      label: analysis.verdict.label,
      labelKo: VERDICT_KO[analysis.verdict.label],
      rule: analysis.verdict.rule,
      final: analysis.scores.final,
      summary: analysis.verdict.summary,
      blockingCount: analysis.verdict.blockingCount,
      resolvableGaps: analysis.verdict.resolvableGaps,
      overloadMM: analysis.verdict.overloadMM,
    },
    scores: {
      s1: analysis.scores.s1,
      s2: analysis.scores.s2,
      s3: analysis.scores.s3,
      s4: analysis.scores.s4,
      s5: analysis.scores.s5,
      base: analysis.scores.base,
      penalty: analysis.scores.penalty,
      final: analysis.scores.final,
    },
    cost: {
      budgetEok,
      totalCostEok: round2(analysis.cost.totalCost / 10000),
      marginEok: round2(analysis.cost.margin / 10000),
      marginRate: analysis.cost.marginRate,
      totalMM: analysis.cost.totalMM,
      laborCostEok: round2(analysis.cost.laborCost / 10000),
      overheadEok: round2(analysis.cost.overhead / 10000),
      externalCostEok: round2(analysis.cost.externalCost / 10000),
    },
    requirements: analysis.requirements.map((req) => ({
      id: req.id,
      kind: req.kind,
      label: req.label,
      status: req.status,
      clauseRef: req.clauseRef,
      evidence: clip(req.evidence, 160),
    })),
    risks: analysis.risks.map((risk) => ({
      id: risk.id,
      name: risk.name,
      penalty: risk.penalty,
      response: clip(risk.response, 160),
    })),
    questions: analysis.discovery.slice(0, 4).map((q) => ({ text: clip(q.text, 160), priority: q.priority })),
    missing: analysis.missing,
    extract: {
      budgetEok: analysis.fields.budget ? round2(analysis.fields.budget / 10000) : null,
      period: analysis.fields.period,
      deadline: analysis.fields.deadline,
      scoring: analysis.fields.scoring,
      taskTags: analysis.fields.taskTags,
      industry: analysis.fields.industry,
      confidence: analysis.confidence,
    },
  };
}

async function execFetch(ctx: ToolContext, args: Record<string, unknown>): Promise<ToolExecution> {
  const sourceId = asString(args.sourceId)?.trim();
  const url = asString(args.url)?.trim();

  if (url && (!sourceId || sourceId === "url")) {
    const result = await fetchRfpFromUrl(url, ctx.fetchDeps);
    if (!result.ok || !result.text) {
      return {
        ok: false,
        content: JSON.stringify({ ok: false, url, error: result.reason ?? "URL을 조회하지 못했습니다." }),
        summary: `URL 조회 차단 또는 실패: ${result.reason ?? "알 수 없는 오류"}`,
      };
    }
    const text = result.text.slice(0, 6000);
    ctx.state.fetched = { sourceId: "fetched", title: result.title ?? url, text, url: result.finalUrl ?? url, truncated: result.truncated };
    return {
      ok: true,
      content: JSON.stringify({
        ok: true,
        sourceId: "fetched",
        url: result.finalUrl ?? url,
        title: result.title ?? null,
        textLength: text.length,
        truncated: Boolean(result.truncated),
        rawText: text,
      }),
      summary: `외부 URL 원문 ${text.length}자 조회 완료${result.title ? ` (${clip(result.title, 40)})` : ""}`,
      detail: result.truncated ? "응답 길이 제한 또는 본문 길이 제한으로 일부가 잘렸습니다." : undefined,
    };
  }

  if (sourceId === "fetched") {
    if (!ctx.state.fetched) {
      return { ok: false, content: JSON.stringify({ ok: false, error: "아직 조회한 외부 원문이 없습니다. url로 먼저 조회하세요." }), summary: "조회된 외부 원문 없음" };
    }
    return {
      ok: true,
      content: JSON.stringify({ ok: true, sourceId: "fetched", url: ctx.state.fetched.url ?? null, title: ctx.state.fetched.title ?? null, rawText: ctx.state.fetched.text }),
      summary: `외부 원문 다시 읽기: ${ctx.state.fetched.text.length}자`,
    };
  }

  const preset = sourceId ? getAgentPreset(sourceId) : undefined;
  const sample = sourceId ? getRfp(sourceId) : undefined;
  const rfp: Rfp | undefined = preset ?? sample;
  if (rfp) {
    const text = rfp.rawText.slice(0, 6000);
    ctx.state.fetched = { sourceId, title: rfp.title, text, truncated: rfp.rawText.length > 6000 };
    return {
      ok: true,
      content: JSON.stringify({
        ok: true,
        sourceId,
        title: rfp.title,
        client: rfp.client,
        sector: rfp.sector,
        budgetEok: round2(rfp.budget / 10000),
        period: rfp.period,
        deadline: rfp.deadline,
        scoring: rfp.scoring,
        taskTags: rfp.taskTags,
        industry: rfp.industry,
        rawText: text,
      }),
      summary: `${sourceId} 원문 ${text.length}자 로드: ${clip(rfp.title, 40)} (예산 ${round2(rfp.budget / 10000)}억, ${rfp.period.start} ~ ${rfp.period.end})`,
    };
  }

  if (sourceId === "custom" && ctx.input.rawText) {
    const text = ctx.input.rawText.slice(0, 6000);
    ctx.state.fetched = { sourceId: "custom", text, truncated: ctx.input.rawText.length > 6000 };
    return {
      ok: true,
      content: JSON.stringify({ ok: true, sourceId: "custom", title: "사용자 입력 공고", textLength: text.length, rawText: text }),
      summary: `입력 원문 ${text.length}자 확인`,
    };
  }

  if (!sourceId && !url && ctx.input.presetId) {
    return execFetch(ctx, { sourceId: ctx.input.presetId });
  }

  return {
    ok: false,
    content: JSON.stringify({ ok: false, error: "sourceId 또는 url이 필요합니다. 사용 가능: AG-01, AG-02, AG-03, R-01~R-06, fetched, custom, 또는 공개 URL" }),
    summary: "원문 조회 인자 누락",
  };
}

function execSearch(ctx: ToolContext, args: Record<string, unknown>): ToolExecution {
  const query = asString(args.query) ?? "";
  const domain = asString(args.domain);
  const minScale = asNumber(args.minScale) ?? undefined;
  const result = searchPastProjects({ query, domain, minScale });
  ctx.state.search = result;
  if (!ctx.state.mainSearch) ctx.state.mainSearch = result;
  const compact = result.hits.map((hit) => ({
    id: hit.id,
    title: hit.title,
    domain: hit.domain,
    clientType: hit.clientType,
    scaleEok: hit.scaleEok,
    periodWeeks: hit.periodWeeks,
    teamSize: hit.teamSize,
    outcome: hit.outcome,
    contributionMarginRate: hit.contributionMarginRate,
    tags: hit.tags,
    lessons: hit.lessons,
    matchedOn: hit.matchedOn,
  }));
  return {
    ok: true,
    content: JSON.stringify({ query, totalCandidates: result.totalCandidates, domainCounts: result.domainCounts, hits: compact }),
    summary:
      result.hits.length > 0
        ? `유사 실적 ${result.hits.length}건: ${result.hits
            .slice(0, 3)
            .map((hit) => `${hit.id} ${clip(hit.title, 22)} (${hit.outcome}, 공헌이익률 ${hit.contributionMarginRate}%)`)
            .join(" / ")}`
        : `유사 실적 없음 (필터: ${domain ?? "전체"}${minScale ? `, ${minScale}억 이상` : ""})`,
  };
}

function execRuleEngine(ctx: ToolContext, args: Record<string, unknown>): ToolExecution {
  const criteria = (args.criteria && typeof args.criteria === "object" ? args.criteria : {}) as Record<string, unknown>;
  const sourceId = asString(criteria.sourceId)?.trim();
  const rawTextArg = asString(criteria.rawText)?.trim();
  const budgetEok = asNumber(criteria.budgetEok);
  const periodStart = asString(criteria.periodStart);
  const periodEnd = asString(criteria.periodEnd);
  const deadline = asString(criteria.deadline);

  const overrides: { budget?: number; period?: { start: string; end: string } | null; deadline?: string | null } = {};
  if (budgetEok !== null) overrides.budget = Math.round(budgetEok * 10000);
  if (periodStart && periodEnd) overrides.period = { start: periodStart, end: periodEnd };
  if (deadline) overrides.deadline = deadline;

  let analysis: AnalysisResult | null = null;
  let usedSource = sourceId ?? "";

  if (sourceId && sourceId !== "custom" && sourceId !== "fetched") {
    const preset = getAgentPreset(sourceId);
    const sample = getRfp(sourceId);
    const rfp = preset ?? sample;
    if (!rfp) {
      return { ok: false, content: JSON.stringify({ ok: false, error: `알 수 없는 sourceId: ${sourceId}` }), summary: `알 수 없는 sourceId: ${sourceId}` };
    }
    analysis = analyzeRfp(rfp, Object.keys(overrides).length > 0 ? { overrides } : {});
  } else if (sourceId === "custom" || rawTextArg) {
    const text = rawTextArg ?? ctx.input.rawText ?? "";
    if (text.trim().length < 40) {
      return { ok: false, content: JSON.stringify({ ok: false, error: "분석할 원문이 너무 짧습니다. criteria.rawText에 공고 원문을 넣어 주세요." }), summary: "규칙 엔진 입력 원문 부족" };
    }
    analysis = analyzeText(text, "rfp", Object.keys(overrides).length > 0 ? { overrides } : {});
    usedSource = sourceId ?? "custom";
  } else if (sourceId === "fetched" || ctx.state.fetched?.text) {
    const text = ctx.state.fetched?.text ?? "";
    if (text.trim().length < 40) {
      return { ok: false, content: JSON.stringify({ ok: false, error: "먼저 fetch_rfp_source로 원문을 조회해야 합니다." }), summary: "조회된 원문 없음" };
    }
    analysis = analyzeText(text, "rfp", Object.keys(overrides).length > 0 ? { overrides } : {});
    usedSource = "fetched";
  } else if (ctx.input.presetId) {
    const preset = getAgentPreset(ctx.input.presetId);
    if (preset) {
      analysis = analyzeRfp(preset, Object.keys(overrides).length > 0 ? { overrides } : {});
      usedSource = ctx.input.presetId;
    }
  }

  if (!analysis) {
    return {
      ok: false,
      content: JSON.stringify({ ok: false, error: "criteria.sourceId 또는 criteria.rawText가 필요합니다." }),
      summary: "규칙 엔진 입력 없음",
    };
  }

  const facts = toRuleFacts(analysis, usedSource);
  ctx.state.rule = facts;
  const compact = {
    sourceId: usedSource,
    title: facts.title,
    verdict: facts.verdict,
    scores: facts.scores,
    cost: facts.cost,
    extract: facts.extract,
    requirements: facts.requirements,
    risks: facts.risks,
    topQuestions: facts.questions,
    missing: facts.missing,
  };
  const gapCount = facts.verdict.resolvableGaps.length;
  return {
    ok: true,
    content: JSON.stringify(compact),
    summary: `규칙 엔진: ${facts.verdict.labelKo} ${facts.verdict.final}점 (규칙 ${facts.verdict.rule ?? "-"}, 해소 가능 갭 ${gapCount}, 차단 ${facts.verdict.blockingCount}, 마진 ${facts.cost.marginRate}%)`,
    detail: facts.verdict.summary,
  };
}

function execSimulate(ctx: ToolContext, args: Record<string, unknown>): ToolExecution {
  const budget = asNumber(args.budget);
  const durationWeeks = asNumber(args.durationWeeks);
  const teamSize = asNumber(args.teamSize);
  const externalRatio = asNumber(args.externalRatio);

  if (
    budget === null ||
    durationWeeks === null ||
    teamSize === null ||
    externalRatio === null ||
    budget <= 0 ||
    budget > 1000 ||
    durationWeeks <= 0 ||
    durationWeeks > 260 ||
    teamSize <= 0 ||
    teamSize > 200 ||
    externalRatio < 0 ||
    externalRatio > 1
  ) {
    return {
      ok: false,
      content: JSON.stringify({
        ok: false,
        error: "budget(0~1000억), durationWeeks(1~260주), teamSize(1~200명), externalRatio(0~1) 범위의 숫자를 넣어 주세요.",
      }),
      summary: "시뮬레이션 입력 범위 오류",
    };
  }

  const MONTHLY_COST_PER_HEAD = 0.076; // 핵심 인력과 일반 수행 인력 블렌디드 월 단가 (억 원/MM)
  const OVERHEAD_RATE = 0.15;
  const TARGET_COST_RATIO = 0.18; // 1억 매출당 표준 투입 공수(MM) 기준

  const months = round1(durationWeeks / 4.345);
  const revenueEok = budget;
  const internalLaborEok = round2(teamSize * months * MONTHLY_COST_PER_HEAD);
  const overheadEok = round2(internalLaborEok * OVERHEAD_RATE);
  const externalCostEok = round2(revenueEok * externalRatio);
  const directCostEok = round2(internalLaborEok + overheadEok + externalCostEok);
  const contributionEok = round2(revenueEok - directCostEok);
  const marginRate = round2((contributionEok / revenueEok) * 100);
  const totalMM = round1(teamSize * months);
  const requiredMM = round1(revenueEok / TARGET_COST_RATIO);
  const coverage = round2(totalMM / requiredMM);
  const requiredHeadcount = Math.max(1, Math.ceil(requiredMM / Math.max(0.5, months)));
  const riskLevel: SimulationFacts["riskLevel"] = coverage < 1 ? "높음" : coverage < 1.25 ? "보통" : "낮음";

  const bidScenarios = [100, 95, 90].map((rate) => {
    const revenue = round2(revenueEok * (rate / 100));
    const contribution = round2(revenue - directCostEok);
    return { rate, marginRate: round2((contribution / revenue) * 100) };
  });

  const notes: string[] = [
    "매출은 예산 전액(투찰률 100%)을 가정했습니다.",
    `내부 인건비는 1인당 월 ${MONTHLY_COST_PER_HEAD}억(핵심 인력과 일반 수행 인력 블렌디드 단가)으로 계산하고 간접비 15%를 더했습니다.`,
    `외주와 외부 인력 비용은 매출의 ${Math.round(externalRatio * 100)}%로 가정했습니다.`,
  ];
  if (riskLevel === "높음") {
    notes.push(`투입 공수 ${totalMM}MM이 표준 필요 공수 ${requiredMM}MM보다 적어 인력 병목 위험이 높습니다. 약 ${requiredHeadcount}명이 필요합니다.`);
  } else if (riskLevel === "보통") {
    notes.push(`투입 공수 ${totalMM}MM이 표준 필요 공수 ${requiredMM}MM에 가깝습니다. 핵심 인력 휴가 월과 겹치면 병목이 생길 수 있습니다.`);
  }
  if (coverage > 1.5) {
    notes.push(`투입 공수 ${totalMM}MM이 표준 필요 공수 ${requiredMM}MM보다 많아 과잉 투입입니다. 인력을 줄이면 공헌이익률이 개선됩니다.`);
  }
  if (marginRate < 10) notes.push("예상 공헌이익률이 10% 미만입니다. 투찰률을 낮추면 적자로 전환됩니다.");
  if (durationWeeks <= 14) notes.push("사업 기간이 14주 이하로 짧아 준비 기간의 인력 집중이 큽니다.");

  const facts: SimulationFacts = {
    budgetEok: budget,
    durationWeeks,
    teamSize,
    externalRatio,
    months,
    revenueEok,
    internalLaborEok,
    overheadEok,
    externalCostEok,
    directCostEok,
    contributionEok,
    marginRate,
    totalMM,
    requiredMM,
    coverage,
    requiredHeadcount,
    riskLevel,
    bidScenarios,
    notes,
  };
  ctx.state.simulation = facts;
  return {
    ok: true,
    content: JSON.stringify(facts),
    summary: `예상 공헌이익률 ${marginRate}% (매출 ${budget}억, 직접비 ${directCostEok}억, 공헌이익 ${contributionEok}억), 부하 리스크 ${riskLevel} (투입 ${totalMM}MM / 표준 ${requiredMM}MM, 커버리지 ${coverage})`,
    detail: notes.join(" "),
  };
}

function auditHint(key: AuditItemKey): string {
  switch (key) {
    case "budget":
    case "period":
      return "fetch_rfp_source 원문과 run_gonogo_rule_engine의 예산, 기간 값을 인용하세요.";
    case "staffing":
      return "run_gonogo_rule_engine의 요건 근거와 simulate_margin_and_load의 투입 인원, 부하 결과를 함께 쓰세요.";
    case "references":
      return "search_past_projects로 유사 실적과 공헌이익률, 수주 교훈을 검색해 인용하세요.";
    case "risks":
      return "simulate_margin_and_load의 병목 결과나 search_past_projects의 실패 교훈으로 리스크 대응을 보강하세요.";
    case "security":
      return "search_past_projects로 보안, 대외비 교훈을 검색해 보강하거나, 확인되지 않으면 고객 확인 질문으로 남기를 unverifiedRisks에 적으세요.";
  }
}

const WEAK_PATTERN = /(미정|미확인|별도\s*협의|확인\s*필요|확인되지|누락|불명|미공개|명시되지\s*않|자료\s*없|TBD|추후\s*안내|별도\s*안내)/;

function execAudit(ctx: ToolContext, args: Record<string, unknown>): ToolExecution {
  const draft = (args.draftAssessment && typeof args.draftAssessment === "object" ? args.draftAssessment : null) as
    | Record<string, unknown>
    | null;
  const called = ctx.calledTools;

  const items: AuditItemResult[] = AUDIT_ITEMS.map((item) => {
    const raw = draft ? draft[item.key] : undefined;
    let summaryText = "";
    let sources: string[] = [];
    if (typeof raw === "string") {
      summaryText = raw;
    } else if (raw && typeof raw === "object") {
      const record = raw as Record<string, unknown>;
      summaryText = asString(record.summary) ?? "";
      if (Array.isArray(record.sources)) {
        sources = record.sources.filter((s): s is string => typeof s === "string").map((s) => s.replace(/\(.*\)/, "").trim());
      }
    }
    const text = summaryText.trim();
    if (!draft || !text) {
      return { key: item.key, label: item.label, state: "missing", reason: "항목이 비어 있습니다." };
    }
    if (text.length < 10) {
      return { key: item.key, label: item.label, state: "weak", reason: "근거 설명이 10자 미만으로 너무 짧습니다." };
    }
    const realSources = sources.filter((source) => called.has(source));
    const bogusSources = sources.filter((source) => !called.has(source));
    if (bogusSources.length > 0) {
      return {
        key: item.key,
        label: item.label,
        state: "weak",
        reason: `이 실행에서 호출하지 않은 도구를 출처로 적었습니다: ${bogusSources.join(", ")}`,
      };
    }
    if (realSources.length === 0) {
      return {
        key: item.key,
        label: item.label,
        state: "weak",
        reason: "이 실행에서 실제로 호출한 도구 출처가 없습니다.",
      };
    }
    const hasWeakWord = WEAK_PATTERN.test(text);
    const hasReinforcement = realSources.some(
      (source) => source === "search_past_projects" || source === "simulate_margin_and_load",
    );
    if (hasWeakWord && !hasReinforcement) {
      return {
        key: item.key,
        label: item.label,
        state: "weak",
        reason: "원문에 조건이 명시되지 않았는데 다른 도구(과거 실적 검색, 마진과 부하 시뮬레이션)로 보강한 근거가 없습니다.",
      };
    }
    return { key: item.key, label: item.label, state: "covered", ...(hasWeakWord ? { caveat: "원문에 확정되지 않아 고객 확인 질문이 필요합니다." } : {}) };
  });

  const missing = items.filter((item) => item.state === "missing").map((item) => item.label);
  const weak = items.filter((item) => item.state === "weak").map((item) => item.label);
  const covered = items.filter((item) => item.state === "covered").length;
  const verdict: AuditResult["verdict"] = missing.length === 0 && weak.length === 0 ? "complete" : "gaps_found";
  const retryHints = items
    .filter((item) => item.state !== "covered")
    .map((item) => ({ item: item.label, hint: auditHint(item.key) }));
  const result: AuditResult = { verdict, covered, total: AUDIT_ITEMS.length, items, missing, weak, retryHints };
  ctx.state.lastAudit = result;

  const labelList = [...missing, ...weak];
  return {
    ok: true,
    content: JSON.stringify(result),
    summary:
      verdict === "complete"
        ? `자기검증 통과: ${covered}/${AUDIT_ITEMS.length} 항목 근거 확보`
        : `자기검증 갭 발견: 누락 ${missing.length}건, 근거 약함 ${weak.length}건 (${labelList.join(", ") || "-"})`,
    detail: verdict === "gaps_found" ? retryHints.map((h) => `${h.item}: ${h.hint}`).join(" ") : undefined,
    audit: { verdict, missing, weak },
  };
}

/** 도구 이름과 인자를 받아 실제로 실행하고 LLM용 관찰 결과와 Trace 요약을 돌려줍니다. */
export async function executeTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolExecution> {
  // 자기검증 도구는 근거 출처로 셀 수 없으므로 calledTools에 넣지 않습니다.
  if (name !== "audit_evidence_gaps") ctx.calledTools.add(name);
  switch (name) {
    case "fetch_rfp_source":
      return execFetch(ctx, args ?? {});
    case "search_past_projects":
      return execSearch(ctx, args ?? {});
    case "run_gonogo_rule_engine":
      return execRuleEngine(ctx, args ?? {});
    case "simulate_margin_and_load":
      return execSimulate(ctx, args ?? {});
    case "audit_evidence_gaps":
      return execAudit(ctx, args ?? {});
    default:
      return {
        ok: false,
        content: JSON.stringify({ ok: false, error: `알 수 없는 도구입니다: ${name}. 사용 가능한 도구: ${TOOL_NAMES.join(", ")}` }),
        summary: `알 수 없는 도구: ${name}`,
      };
  }
}

/** 테스트와 기본값에서 쓰는 새 도구 컨텍스트 */
export function createToolContext(input: AgentRunInput, fetchDeps?: FetchDeps): ToolContext {
  return { input, calledTools: new Set(), state: {}, fetchDeps };
}

export const AGENT_TOOL_CATALOG = TOOL_NAMES.map((name) => ({
  name,
  label: TOOL_DESCRIPTIONS[name].label,
  description: TOOL_DESCRIPTIONS[name].description,
}));

