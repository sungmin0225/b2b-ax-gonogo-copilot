/**
 * 이 파일이 하는 일
 * LLM 키가 없거나 LLM 호출이 실패했을 때 실행하는 demo_fallback 경로입니다.
 * LLM이 도구를 고르는 대신 정해진 순서로 실제 도구 5종을 실행하고, 자기검증에서 갭이 나오면
 * 과거 실적 검색으로 보강한 뒤 다시 자기검증하는 루프를 그대로 거칩니다. Trace와 최종 결과 형식은
 * LIVE AGENT와 같고, 화면에는 DEMO FALLBACK 배지가 붙습니다.
 * 필요한 환경변수: 없음
 */

import type { FetchDeps } from "@/lib/agent/ssrf";
import {
  createToolContext,
  executeTool,
  AUDIT_ITEMS,
  type ToolContext,
  type ToolExecution,
} from "@/lib/agent/tools";
import { assembleAgentResult, describeInput, MAX_AGENT_STEPS, type AssembleMeta } from "@/lib/agent/loop";
import { sanitizeCopy } from "@/lib/agent/redact";
import { periodMonths } from "@/lib/engine/conflicts";
import { round2 } from "@/lib/engine/cost";
import type { AgentRunInput, AgentRunResult, AgentTraceStep } from "@/lib/agent/types";

export interface DemoOptions {
  runId: string;
  redactions?: number;
  fetchDeps?: FetchDeps;
  fallbackReason?: string;
  maxSteps?: number;
}

const SECURITY_LINE = /(대외비|망분리|반출|보안\s*(요건|관리|기준|심사|검토|점검)|비식별|개인정보)/;
const CERT_LINE = /(인증|IS-27|CS-1|소프트웨어사업자)/;

function securityClause(text: string): string | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => SECURITY_LINE.test(line) && !CERT_LINE.test(line));
  if (lines.length === 0) return null;
  return lines.slice(0, 2).join(" / ").slice(0, 200);
}

type DraftItem = { summary: string; sources: string[] };

function firstDraft(ctx: ToolContext): Record<string, DraftItem> {
  const rule = ctx.state.rule!;
  const sim = ctx.state.simulation;
  const topHit = (ctx.state.mainSearch ?? ctx.state.search)?.hits[0];
  const text = ctx.state.fetched?.text ?? "";
  const clause = securityClause(text);
  const period = rule.extract.period ? `${rule.extract.period.start} ~ ${rule.extract.period.end}` : "원문에서 확인하지 못했습니다";
  const staffingReqs = rule.requirements.filter((req) => req.kind === "staff" || req.kind === "onsite");
  const fetchedSource = ctx.calledTools.has("fetch_rfp_source") ? ["fetch_rfp_source"] : [];
  const evidenceTools = [...ctx.calledTools].filter((name) => name !== "audit_evidence_gaps");

  return {
    budget: {
      summary: `규칙 엔진 추출 예산 ${rule.cost.budgetEok}억 원, 원가 기준 예상 공헌이익률 ${rule.cost.marginRate}%입니다.`,
      sources: ["fetch_rfp_source", "run_gonogo_rule_engine"].filter((name) => evidenceTools.includes(name) || fetchedSource.includes(name)),
    },
    period: {
      summary: `사업 기간 ${period}, 제출 마감 ${rule.extract.deadline ?? "원문 미확인"}입니다.`,
      sources: ["fetch_rfp_source", "run_gonogo_rule_engine"].filter((name) => evidenceTools.includes(name) || fetchedSource.includes(name)),
    },
    staffing: {
      summary: staffingReqs.length
        ? `요구 인력 요건 ${staffingReqs.map((req) => `${req.label}(${req.status})`).join(", ")}. 시뮬레이션 투입 ${sim?.teamSize ?? "-"}명, ${sim?.totalMM ?? "-"}MM, 부하 리스크 ${sim?.riskLevel ?? "-"}입니다.`
        : `명시적 인력 요건은 없고, 시뮬레이션 투입 ${sim?.teamSize ?? "-"}명, 부하 리스크 ${sim?.riskLevel ?? "-"}입니다.`,
      sources: ["run_gonogo_rule_engine", "simulate_margin_and_load"].filter((name) => evidenceTools.includes(name)),
    },
    references: {
      summary: topHit
        ? `유사 실적 ${topHit.id} ${topHit.title} (${topHit.outcome}, 공헌이익률 ${topHit.contributionMarginRate}%). 교훈: ${topHit.lessons[0] ?? ""}`
        : "과거 실적 DB에서 조건에 맞는 유사 실적을 찾지 못했습니다.",
      sources: ["search_past_projects"].filter((name) => evidenceTools.includes(name)),
    },
    risks: {
      summary: rule.risks.length
        ? `규칙 엔진 리스크 ${rule.risks.map((risk) => `${risk.name}(${risk.penalty}점)`).join(", ")}. 시뮬레이션 부하 리스크 ${sim?.riskLevel ?? "-"}, ${sim ? `투찰률 90% 시 공헌이익률 ${sim.bidScenarios.find((s) => s.rate === 90)?.marginRate ?? "-"}%` : "시뮬레이션 없음"}.`
        : `규칙 엔진 리스크 감점 없음. 시뮬레이션 부하 리스크 ${sim?.riskLevel ?? "-"}입니다.`,
      sources: ["run_gonogo_rule_engine", "simulate_margin_and_load"].filter((name) => evidenceTools.includes(name)),
    },
    security: {
      summary: clause
        ? `원문 조건: ${clause}. 세부 기준은 확정되지 않았습니다.`
        : "원문에 보안, 대외비 조건이 명시되지 않았습니다.",
      sources: ["fetch_rfp_source"].filter((name) => evidenceTools.includes(name)),
    },
  };
}

function reinforcedDraft(
  ctx: ToolContext,
  draft: Record<string, DraftItem>,
  audit: { missing: string[]; weak: string[] },
): Record<string, DraftItem> {
  const hit = ctx.state.search?.hits[0];
  const lesson = hit ? `${hit.id} ${hit.title} 사례에서 "${hit.lessons[0]}" 교훈을 확인했습니다.` : "과거 실적에서 보강 근거를 찾았습니다.";
  const gappedLabels = new Set([...audit.missing, ...audit.weak]);
  const next: Record<string, DraftItem> = {};
  for (const item of AUDIT_ITEMS) {
    const current = draft[item.key] ?? { summary: "", sources: [] };
    if (!gappedLabels.has(item.label)) {
      next[item.key] = current;
      continue;
    }
    if (item.key === "security") {
      next[item.key] = {
        summary: `${current.summary} ${lesson} 계약 전에 망분리, 반출 기준, 비식별 범위를 문서로 확인하는 질문을 남깁니다.`.replace(/\s+/g, " ").trim(),
        sources: [...new Set([...current.sources, "search_past_projects", ctx.calledTools.has("fetch_rfp_source") ? "fetch_rfp_source" : "run_gonogo_rule_engine"])],
      };
    } else {
      next[item.key] = {
        summary: `${current.summary} ${lesson}`.replace(/\s+/g, " ").trim(),
        sources: [...new Set([...current.sources, "search_past_projects"])],
      };
    }
  }
  return next;
}

function deriveQuery(ctx: ToolContext): string {
  const rule = ctx.state.rule!;
  const tags = rule.extract.taskTags.join(" ");
  return `${rule.title} ${tags}`.trim();
}

/** 데모 모드에서 정해진 순서로 실제 도구를 실행하고, 자기검증 루프를 포함한 Trace를 만듭니다. */
export async function runDemoAgent(input: AgentRunInput, options: DemoOptions): Promise<AgentRunResult> {
  const startedAt = Date.now();
  const ctx = createToolContext(input, options.fetchDeps);
  const trace: AgentTraceStep[] = [];
  const described = describeInput(input);
  let rounds = 0;

  const pushStep = (partial: Omit<AgentTraceStep, "step">): AgentTraceStep => {
    const entry: AgentTraceStep = { step: trace.length + 1, ...partial };
    trace.push(entry);
    return entry;
  };

  const run = async (
    name: string,
    args: Record<string, unknown>,
    thought: string,
    flags: { retriedAfterAudit?: boolean } = {},
  ): Promise<ToolExecution> => {
    const t0 = Date.now();
    let result: ToolExecution;
    try {
      result = await executeTool(name, args, ctx);
    } catch (error) {
      result = {
        ok: false,
        content: JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "도구 실행 오류" }),
        summary: `도구 실행 오류: ${name}`,
      };
    }
    const durationMs = Math.max(0, Date.now() - t0);
    const isAudit = name === "audit_evidence_gaps";
    pushStep({
      thought,
      toolName: name,
      toolArgs: args,
      observationSummary: sanitizeCopy(result.summary),
      durationMs,
      status: !result.ok
        ? "error"
        : isAudit && result.audit
          ? result.audit.verdict === "complete"
            ? "complete"
            : "gaps_found"
          : "ok",
      ...(result.detail ? { detail: sanitizeCopy(result.detail) } : {}),
      ...(flags.retriedAfterAudit ? { retriedAfterAudit: true } : {}),
      ...(result.audit ? { audit: result.audit } : {}),
    });
    return result;
  };

  // 1라운드: 원문 확인
  rounds += 1;
  const fetchArgs = input.presetId ? { sourceId: input.presetId } : input.url ? { url: input.url } : { sourceId: "custom" };
  const fetched = await run("fetch_rfp_source", fetchArgs, "먼저 공고 원문을 확인합니다.");

  if (!fetched.ok && input.url) {
    pushStep({
      thought: "원문 URL을 확보하지 못해 판정을 진행할 수 없습니다.",
      toolName: "final_answer",
      toolArgs: {},
      observationSummary: "외부 URL 원문 조회 실패로 판정 보류 브리프를 정리했습니다.",
      durationMs: 0,
      status: "final",
    });
    return assembleAgentResult(ctx, trace, null, buildMeta(options, described, "error", rounds, startedAt));
  }

  // 2라운드: 규칙 엔진 + 과거 실적 검색을 함께 실행
  rounds += 1;
  const sourceId = input.presetId ?? (input.url ? "fetched" : "custom");
  await run("run_gonogo_rule_engine", { criteria: { sourceId } }, "규칙 엔진으로 결정론적 Go/No-Go 판정과 점수를 확인합니다.");
  if (!ctx.state.rule) {
    pushStep({
      thought: "원문에서 예산과 기간을 읽지 못해 규칙 엔진 판정이 보류되었습니다.",
      toolName: "final_answer",
      toolArgs: {},
      observationSummary: "규칙 엔진 판정 보류로 브리프를 정리했습니다.",
      durationMs: 0,
      status: "final",
    });
    return assembleAgentResult(ctx, trace, null, buildMeta(options, described, "completed_with_gaps", rounds, startedAt));
  }
  const query = deriveQuery(ctx);
  await run("search_past_projects", { query }, "유사 과거 실적과 수주 교훈을 검색합니다.");
  ctx.state.mainSearch = ctx.state.search;

  // 3라운드: 마진과 부하 시뮬레이션
  rounds += 1;
  const rule = ctx.state.rule;
  const months = rule.extract.period ? Math.max(1, periodMonths(rule.extract.period.start, rule.extract.period.end).length) : 4;
  const budget = Math.max(0.1, rule.cost.budgetEok);
  const durationWeeks = Math.round(months * 4.345);
  const teamSize = Math.max(2, Math.round(rule.cost.totalMM / months));
  const externalRatio = Math.min(1, Math.max(0, round2(rule.cost.externalCostEok / budget)));
  await run(
    "simulate_margin_and_load",
    { budget, durationWeeks, teamSize, externalRatio },
    "예산과 기간, 투입 인원으로 예상 공헌이익률과 인력 부하를 시뮬레이션합니다.",
  );

  // 4라운드: 자기검증 1차
  rounds += 1;
  const draft = firstDraft(ctx);
  const audit1 = await run("audit_evidence_gaps", { draftAssessment: draft }, "자기검증으로 근거 누락과 약한 항목을 점검합니다.");
  let lastAudit = audit1.audit ?? null;

  // 5라운드: 갭이 있으면 다른 도구로 보강 후 재검증
  if (lastAudit && lastAudit.verdict === "gaps_found") {
    rounds += 1;
    const gapLabel = [...lastAudit.missing, ...lastAudit.weak].join(" ");
    await run(
      "search_past_projects",
      { query: `${gapLabel} 보안 대외비 비식별 공공 실증 계약 전 확인` },
      "자기검증에서 나온 갭을 과거 실적 교훈으로 보강합니다.",
      { retriedAfterAudit: true },
    );
    const draft2 = reinforcedDraft(ctx, draft, lastAudit);
    const audit2 = await run("audit_evidence_gaps", { draftAssessment: draft2 }, "보강한 근거로 다시 자기검증합니다.", { retriedAfterAudit: true });
    lastAudit = audit2.audit ?? lastAudit;
  }

  pushStep({
    thought: "도구 관찰을 종합해 수주 브리프 초안을 정리했습니다. 외부 전송은 하지 않고 사람 승인을 기다립니다.",
    toolName: "final_answer",
    toolArgs: {},
    observationSummary: "최종 브리프 정리 완료 (DEMO FALLBACK 시뮬레이션)",
    durationMs: 0,
    status: "final",
  });

  const status = lastAudit?.verdict === "complete" ? "completed" : "completed_with_gaps";
  return assembleAgentResult(ctx, trace, null, buildMeta(options, described, status, rounds, startedAt));
}

function buildMeta(
  options: DemoOptions,
  described: ReturnType<typeof describeInput>,
  status: AssembleMeta["status"],
  stepsUsed: number,
  _startedAt: number,
): AssembleMeta {
  return {
    runId: options.runId,
    mode: "demo_fallback",
    provider: "demo",
    model: "규칙 기반 데모 시뮬레이션",
    fallbackReason: options.fallbackReason ?? "LLM 키가 설정되지 않아 demo_fallback으로 실행했습니다.",
    inputKind: described.inputKind,
    inputLabel: described.inputLabel,
    status,
    stepsUsed: Math.min(stepsUsed, options.maxSteps ?? MAX_AGENT_STEPS),
    maxSteps: options.maxSteps ?? MAX_AGENT_STEPS,
    duplicateCallsBlocked: 0,
    redactions: options.redactions ?? 0,
    startedAt: Date.now() - Math.max(0, Date.now() - _startedAt),
  };
}
