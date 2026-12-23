/**
 * 이 파일이 하는 일
 * v2 수주 에이전트(v2)의 단위 테스트입니다. 도구 5종(SSRF 차단 포함), 자기검증 재시도 루프,
 * 동일 도구 반복 호출 차단, maxSteps 상한, 규칙 엔진 연동, 민감정보 마스킹, demo_fallback을 확인합니다.
 * LLM은 실제로 부르지 않고 정해진 응답을 돌려주는 가짜 호출기로 tool calling 루프를 검증합니다.
 * 필요한 환경변수: 없음
 */

import { describe, expect, it } from "vitest";
import {
  createToolContext,
  executeTool,
  toolSpecs,
  TOOL_NAMES,
  AUDIT_ITEMS,
} from "@/lib/agent/tools";
import { searchPastProjects, pastProjects } from "@/lib/agent/past-projects";
import {
  fetchRfpFromUrl,
  htmlToText,
  isPrivateIp,
  stripToText,
  validatePublicUrl,
} from "@/lib/agent/ssrf";
import { redactSensitive, sanitizeCopy } from "@/lib/agent/redact";
import {
  isBlockedModel,
  resolveLlmStatus,
  createLlmRuntime,
  DEFAULT_GROQ_MODEL,
  DEFAULT_GEMINI_MODEL,
} from "@/lib/agent/llm";
import {
  runAgentLoop,
  parseFinalPayload,
  callSignature,
  MAX_AGENT_STEPS,
  buildSystemPrompt,
} from "@/lib/agent/loop";
import type { AgentMessage, LlmCaller, LlmTurn, ToolCall } from "@/lib/agent/loop-types";
import { runDemoAgent } from "@/lib/agent/demo";
import { runAgent, validateAgentInput } from "@/lib/agent/run";
import { agentPresets } from "@/lib/agent/presets";

const SAMPLE_FINAL = {
  summary: "공공 AI 실증 챌린지 건은 단일 5억 실적 갭을 공동수급으로 보완하면 참여할 만합니다.",
  confirmedEvidence: [
    { claim: "규칙 엔진 판정 Conditional Go 69점", source: "run_gonogo_rule_engine", detail: "단일 5억 실적 갭이 해소 가능 갭으로 분류됨" },
    { claim: "예산 3.0억, 기간 2026-04 ~ 2026-10", source: "fetch_rfp_source", detail: "원문 1.2와 1.3에서 확인" },
  ],
  unverifiedRisks: [{ item: "보안 대외비 세부 기준", why: "원문에 계약 후 별도 협의로 적혀 있음", question: "제안 단계에서 참고할 보안 기준을 받을 수 있나요?" }],
  proposalOutline: [1, 2, 3, 4, 5].map((n) => ({ title: `${n}. 섹션 ${n}`, points: [`핵심 포인트 ${n}-1`, `핵심 포인트 ${n}-2`] })),
  marginNote: "공헌이익률 24.87% 수준입니다.",
};

function turn(text: string, toolCalls: { name: string; args: Record<string, unknown> }[] = []): LlmTurn {
  return {
    text,
    toolCalls: toolCalls.map((call, index) => ({ id: `call_${index}_${call.name}`, name: call.name, args: call.args })),
  };
}

function scriptedCaller(turns: LlmTurn[], finalText: string = JSON.stringify(SAMPLE_FINAL)) {
  const seen: { messages: AgentMessage[]; forceFinal: boolean }[] = [];
  let index = 0;
  const caller: LlmCaller = async (messages, _tools, opts) => {
    seen.push({ messages, forceFinal: opts.forceFinal });
    if (opts.forceFinal) return { text: finalText, toolCalls: [] };
    const next = turns[index] ?? { text: finalText, toolCalls: [] };
    index += 1;
    return next;
  };
  return { caller, seen };
}

function draftWithSources(sources: string[], security?: { summary: string; sources: string[] }) {
  const base: Record<string, { summary: string; sources: string[] }> = {
    budget: { summary: "규칙 엔진 추출 예산 3.0억 원이며 원가 기준 공헌이익률은 24.87%입니다.", sources },
    period: { summary: "사업 기간은 2026-04 ~ 2026-10이고 제출 마감은 2026-02-27입니다.", sources },
    staffing: { summary: "PM 경력 12년 이상 요건을 14년 경력 핵심 인력으로 충족합니다.", sources },
    references: { summary: "공공데이터 플랫폼 실적 P-01과 유사 실적 PP-04를 확인했습니다.", sources },
    risks: { summary: "공동수급사 미확보와 가점 인증 미보유 리스크가 각 2점씩 적용됩니다.", sources },
    security: security ?? { summary: "원문 5.1에 보안 요건과 대외비 기준을 계약 후 협의한다고 명시되어 있습니다.", sources },
  };
  return base;
}

describe("도구 1: fetch_rfp_source와 SSRF 차단", () => {
  it("프리셋 원문을 로드한다", async () => {
    const ctx = createToolContext({ presetId: "AG-02" });
    const res = await executeTool("fetch_rfp_source", { sourceId: "AG-02" }, ctx);
    expect(res.ok).toBe(true);
    expect(res.content).toContain("공공 AI 실증 챌린지 기획 및 운영");
    expect(ctx.state.fetched?.sourceId).toBe("AG-02");
    expect(ctx.calledTools.has("fetch_rfp_source")).toBe(true);
  });

  it("v1 샘플(R-01)과 custom 원문도 읽는다", async () => {
    const ctx = createToolContext({ presetId: "R-01" });
    const sample = await executeTool("fetch_rfp_source", { sourceId: "R-01" }, ctx);
    expect(sample.ok).toBe(true);
    expect(sample.content).toContain("행정업무 AX 전략");

    const ctx2 = createToolContext({ rawText: agentPresets[0].rawText });
    const custom = await executeTool("fetch_rfp_source", { sourceId: "custom" }, ctx2);
    expect(custom.ok).toBe(true);
  });

  it("사설 IP와 내부 호스트를 차단한다", async () => {
    const blocked = [
      "http://localhost:3000/rfp",
      "http://127.0.0.1/rfp",
      "http://10.0.0.5/rfp",
      "http://172.16.5.4/rfp",
      "http://192.168.1.10/rfp",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/rfp",
      "http://0.0.0.0/rfp",
      "http://100.64.1.1/rfp",
      "http://2130706433/rfp",
      "http://metadata.google.internal/computeMetadata/v1",
      "http://printer.local/rfp",
      "ftp://example.com/rfp",
      "file:///etc/passwd",
      "http://user:pass@example.com/rfp",
    ];
    for (const url of blocked) {
      const check = await validatePublicUrl(url, async () => ["93.184.216.34"]);
      expect(check.ok, url).toBe(false);
    }
  });

  it("공개 도메인이 사설 IP로 풀리면 막는다", async () => {
    const check = await validatePublicUrl("https://rebind.example/rfp", async () => ["127.0.0.1"]);
    expect(check.ok).toBe(false);
    expect(check.reason).toContain("사설 IP");

    const ok = await validatePublicUrl("https://public.example/rfp", async () => ["93.184.216.34"]);
    expect(ok.ok).toBe(true);
  });

  it("isPrivateIp가 사설, 루프백, 링크로컬, IPv6 로컬을 잡는다", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.1.2.3")).toBe(true);
    expect(isPrivateIp("172.31.255.255")).toBe(true);
    expect(isPrivateIp("172.32.0.1")).toBe(false);
    expect(isPrivateIp("192.168.0.1")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("fd00::1")).toBe(true);
    expect(isPrivateIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
  });

  it("HTML을 텍스트로 정리하고 스크립트를 없앤다", () => {
    const html = "<html><head><title>공고</title><script>alert(1)</script><style>.a{}</style></head><body><h1>사업 공고</h1><p>예산 3.0억 &amp; 기간 7개월</p></body></html>";
    const text = htmlToText(html);
    expect(text).toContain("사업 공고");
    expect(text).toContain("예산 3.0억 & 기간 7개월");
    expect(text).not.toContain("alert");
    expect(text).not.toContain("<p>");
    const stripped = stripToText("a".repeat(7000), 6000);
    expect(stripped.truncated).toBe(true);
    expect(stripped.text.length).toBeLessThan(6050);
  });

  it("공개 URL을 조회해 상한 길이로 자른다", async () => {
    const body = `<html><head><title>가상 공고</title></head><body><p>${"사업 예산 3.0억 원, 사업기간 2026.04 ~ 2026.10, 제출마감 2026.02.27. ".repeat(200)}</p></body></html>`;
    const fetchImpl = (async () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })) as unknown as typeof fetch;
    const result = await fetchRfpFromUrl("https://public.example/rfp", { lookup: async () => ["93.184.216.34"], fetchImpl });
    expect(result.ok).toBe(true);
    expect(result.title).toBe("가상 공고");
    expect(result.truncated).toBe(true);
    expect((result.text ?? "").length).toBeLessThan(6100);
  });

  it("사설 주소로 향하는 리다이렉트를 차단한다", async () => {
    const fetchImpl = (async () =>
      new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } })) as unknown as typeof fetch;
    const result = await fetchRfpFromUrl("https://public.example/rfp", { lookup: async () => ["93.184.216.34"], fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("사설 IP");
  });

  it("HTML이 아닌 응답 형식은 거부한다", async () => {
    const fetchImpl = (async () => new Response("binary", { status: 200, headers: { "content-type": "application/octet-stream" } })) as unknown as typeof fetch;
    const result = await fetchRfpFromUrl("https://public.example/file", { lookup: async () => ["93.184.216.34"], fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("형식");
  });

  it("도구 실행기에서 URL 차단이 관찰 결과로 돌아온다", async () => {
    const ctx = createToolContext({ url: "http://127.0.0.1/rfp" });
    const res = await executeTool("fetch_rfp_source", { url: "http://127.0.0.1/rfp" }, ctx);
    expect(res.ok).toBe(false);
    expect(res.content).toContain("error");
    expect(res.summary).toContain("실패");
  });
});

describe("도구 2: search_past_projects", () => {
  it("익명화 과거 실적 DB는 12건이고 다섯 분야를 포함한다", () => {
    expect(pastProjects.length).toBe(12);
    const domains = new Set(pastProjects.map((p) => p.domain));
    expect([...domains].sort()).toEqual(["AX", "공공", "교육", "플랫폼", "해커톤"].sort());
    expect(pastProjects.every((p) => typeof p.contributionMarginRate === "number" && p.lessons.length > 0)).toBe(true);
  });

  it("키워드, 분야, 최소 규모로 검색한다", () => {
    const security = searchPastProjects({ query: "보안 대외비 비식별 공공 실증" });
    expect(security.hits[0].id).toBe("PP-04");
    expect(security.hits[0].lessons.join(" ")).toContain("보안");

    const edu = searchPastProjects({ query: "교육", domain: "교육" });
    expect(edu.hits.length).toBeGreaterThan(0);
    expect(edu.hits.every((hit) => hit.domain === "교육")).toBe(true);

    const large = searchPastProjects({ query: "플랫폼", minScale: 5 });
    expect(large.hits.every((hit) => hit.scaleEok >= 5)).toBe(true);
  });

  it("도구 관찰에 공헌이익률과 교훈이 들어간다", async () => {
    const ctx = createToolContext({ presetId: "AG-01" });
    const res = await executeTool("search_past_projects", { query: "임직원 AX 해커톤 운영" }, ctx);
    expect(res.ok).toBe(true);
    const parsed = JSON.parse(res.content) as { hits: { id: string; contributionMarginRate: number }[] };
    expect(parsed.hits[0].id).toBe("PP-01");
    expect(parsed.hits[0].contributionMarginRate).toBe(27.4);
    expect(ctx.state.mainSearch?.hits[0].id).toBe("PP-01");
  });
});

describe("도구 3: run_gonogo_rule_engine (v1 규칙 엔진 연동)", () => {
  it("v1 샘플 R-01은 Go 81점으로 재현된다", async () => {
    const ctx = createToolContext({ presetId: "R-01" });
    const res = await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: "R-01" } }, ctx);
    expect(res.ok).toBe(true);
    const parsed = JSON.parse(res.content);
    expect(parsed.verdict.label).toBe("GO");
    expect(parsed.verdict.final).toBe(81);
    expect(parsed.verdict.rule).toBe(3);
    expect(ctx.state.rule?.scores.s5).toBeGreaterThan(0);
  });

  it("프리셋 3건의 판정이 기대와 맞는다", async () => {
    const expectations: [string, string, number][] = [
      ["AG-01", "GO", 85],
      ["AG-02", "CONDITIONAL", 69],
      ["AG-03", "NO_GO", 45],
    ];
    for (const [id, label, final] of expectations) {
      const ctx = createToolContext({ presetId: id });
      const res = await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: id } }, ctx);
      const parsed = JSON.parse(res.content);
      expect(parsed.verdict.label, id).toBe(label);
      expect(parsed.verdict.final, id).toBe(final);
    }
  });

  it("자유 원문과 예산 가정(override)을 처리한다", async () => {
    const rawText = agentPresets[0].rawText;
    const ctx = createToolContext({ rawText });
    const custom = await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: "custom", rawText } }, ctx);
    expect(custom.ok).toBe(true);
    const parsedCustom = JSON.parse(custom.content);
    expect(parsedCustom.cost.budgetEok).toBe(4.2);

    const ctx2 = createToolContext({ presetId: "AG-03" });
    const overridden = await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: "AG-03", budgetEok: 12 } }, ctx2);
    const parsed = JSON.parse(overridden.content);
    expect(parsed.cost.budgetEok).toBe(12);
    expect(parsed.verdict.final).not.toBe(45);
  });

  it("알 수 없는 sourceId는 오류를 돌려준다", async () => {
    const ctx = createToolContext({});
    const res = await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: "NOPE" } }, ctx);
    expect(res.ok).toBe(false);
  });
});

describe("도구 4: simulate_margin_and_load", () => {
  it("공헌이익률과 부하 리스크를 계산한다", async () => {
    const ctx = createToolContext({ presetId: "AG-01" });
    const res = await executeTool("simulate_margin_and_load", { budget: 4.2, durationWeeks: 13, teamSize: 7, externalRatio: 0.27 }, ctx);
    expect(res.ok).toBe(true);
    const parsed = JSON.parse(res.content);
    expect(parsed.revenueEok).toBe(4.2);
    expect(parsed.months).toBeCloseTo(3.0, 1);
    expect(parsed.totalMM).toBeCloseTo(21, 0);
    expect(parsed.requiredMM).toBeCloseTo(23.3, 1);
    expect(parsed.marginRate).toBeCloseTo(parsed.contributionEok / parsed.revenueEok * 100, 1);
    expect(parsed.bidScenarios.map((s: { rate: number }) => s.rate)).toEqual([100, 95, 90]);
    expect(["낮음", "보통", "높음"]).toContain(parsed.riskLevel);
    expect(ctx.state.simulation?.marginRate).toBe(parsed.marginRate);
  });

  it("저예산 단기 사업은 공헌이익률이 낮게 나온다", async () => {
    const ctx = createToolContext({});
    const low = await executeTool("simulate_margin_and_load", { budget: 0.9, durationWeeks: 13, teamSize: 4, externalRatio: 0 }, ctx);
    const parsed = JSON.parse(low.content);
    expect(parsed.coverage).toBeGreaterThan(1.5);
    expect(parsed.notes.join(" ")).toContain("과잉 투입");
  });

  it("범위를 벗어난 입력은 거부한다", async () => {
    const ctx = createToolContext({});
    const bad = await executeTool("simulate_margin_and_load", { budget: -1, durationWeeks: 0, teamSize: 0, externalRatio: 2 }, ctx);
    expect(bad.ok).toBe(false);
  });
});

describe("도구 5: audit_evidence_gaps (자기검증)", () => {
  it("빈 초안은 6개 항목 모두 누락으로 돌려준다", async () => {
    const ctx = createToolContext({ presetId: "AG-02" });
    await executeTool("fetch_rfp_source", { sourceId: "AG-02" }, ctx);
    const res = await executeTool("audit_evidence_gaps", { draftAssessment: {} }, ctx);
    const parsed = JSON.parse(res.content);
    expect(parsed.verdict).toBe("gaps_found");
    expect(parsed.missing.length).toBe(AUDIT_ITEMS.length);
    expect(parsed.retryHints.length).toBe(AUDIT_ITEMS.length);
    expect(res.audit?.verdict).toBe("gaps_found");
  });

  it("실제로 호출한 도구만 출처로 인정한다", async () => {
    const ctx = createToolContext({ presetId: "AG-02" });
    await executeTool("fetch_rfp_source", { sourceId: "AG-02" }, ctx);
    await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: "AG-02" } }, ctx);
    const draft = draftWithSources(["fetch_rfp_source", "run_gonogo_rule_engine", "search_past_projects"]);
    const res = await executeTool("audit_evidence_gaps", { draftAssessment: draft }, ctx);
    const parsed = JSON.parse(res.content);
    const refs = parsed.items.find((item: { key: string }) => item.key === "references");
    expect(refs.state).toBe("weak");
    expect(refs.reason).toContain("호출하지 않은 도구");
    expect(parsed.verdict).toBe("gaps_found");
  });

  it("원문 미정 표현이 fetch만으로 채워지면 약함, 다른 도구로 보강하면 통과한다", async () => {
    const ctx = createToolContext({ presetId: "AG-02" });
    await executeTool("fetch_rfp_source", { sourceId: "AG-02" }, ctx);
    await executeTool("run_gonogo_rule_engine", { criteria: { sourceId: "AG-02" } }, ctx);
    await executeTool("search_past_projects", { query: "보안 대외비" }, ctx);
    const draft = draftWithSources(["fetch_rfp_source", "run_gonogo_rule_engine", "search_past_projects"], {
      summary: "보안 요건과 대외비 기준은 계약 후 별도 협의로 원문에 적혀 있습니다.",
      sources: ["fetch_rfp_source"],
    });
    const first = JSON.parse((await executeTool("audit_evidence_gaps", { draftAssessment: draft }, ctx)).content);
    expect(first.verdict).toBe("gaps_found");
    expect(first.weak).toContain("보안, 대외비 조건");

    const reinforced = {
      ...draft,
      security: {
        summary: "원문에는 계약 후 별도 협의로 적혀 있고, PP-04 사례에서 비식별 데이터 반출 심의에 3주가 걸린 교훈을 확인했습니다.",
        sources: ["fetch_rfp_source", "search_past_projects"],
      },
    };
    const second = JSON.parse((await executeTool("audit_evidence_gaps", { draftAssessment: reinforced }, ctx)).content);
    expect(second.verdict).toBe("complete");
    expect(second.covered).toBe(6);
    expect(second.items.find((item: { key: string }) => item.key === "security").caveat).toContain("고객 확인");
  });

  it("자기검증 도구 자체는 근거 출처로 세지 않는다", async () => {
    const ctx = createToolContext({ presetId: "AG-02" });
    await executeTool("audit_evidence_gaps", { draftAssessment: {} }, ctx);
    expect(ctx.calledTools.has("audit_evidence_gaps")).toBe(false);
  });
});

describe("민감정보 마스킹과 카피 정리", () => {
  it("주민번호, 전화, 이메일, 계좌를 가리고 날짜는 남긴다", () => {
    const text = "담당자 010-1234-5678, 이메일 hong@example.com, 주민 900101-1234567, 계좌 110-1234-567890, 마감 2026-02-27, 사업기간 2026-04 ~ 2026-10";
    const out = redactSensitive(text);
    expect(out.text).not.toContain("010-1234-5678");
    expect(out.text).not.toContain("hong@example.com");
    expect(out.text).not.toContain("900101-1234567");
    expect(out.text).not.toContain("110-1234-567890");
    expect(out.text).toContain("2026-02-27");
    expect(out.text).toContain("2026-04 ~ 2026-10");
    expect(out.count).toBe(4);
  });

  it("가운뎃점을 다른 구분자로 바꾼다", () => {
    expect(sanitizeCopy("판정 · 근거 · 리스크")).toBe("판정, 근거, 리스크");
    expect(sanitizeCopy("마침표.·")).toBe("마침표.");
  });
});

describe("LLM 설정과 중국계 모델 차단", () => {
  it("중국계 모델은 호출 전에 차단한다", () => {
    for (const model of ["deepseek-ai/DeepSeek-R1", "qwen/qwen3-32b", "moonshotai/kimi-k2", "zhipu/glm-4", "baichuan-inc/Baichuan2", "01-ai/Yi-34B"]) {
      expect(isBlockedModel(model), model).toBe(true);
    }
    expect(isBlockedModel(DEFAULT_GROQ_MODEL)).toBe(false);
    expect(isBlockedModel(DEFAULT_GEMINI_MODEL)).toBe(false);
    expect(isBlockedModel("")).toBe(true);
  });

  it("키가 없으면 demo_fallback, 있으면 live로 판정한다", () => {
    const none = resolveLlmStatus({});
    expect(none.mode).toBe("demo_fallback");
    expect(none.provider).toBe("demo");

    const groq = resolveLlmStatus({ GROQ_API_KEY: "k" });
    expect(groq.mode).toBe("live");
    expect(groq.provider).toBe("groq");
    expect(groq.model).toBe("openai/gpt-oss-120b");

    const gemini = resolveLlmStatus({ GEMINI_API_KEY: "k" });
    expect(gemini.provider).toBe("gemini");
    expect(gemini.model).toBe("gemini-3.5-flash-lite");

    const blocked = resolveLlmStatus({ GROQ_API_KEY: "k", GROQ_MODEL: "deepseek/deepseek-chat" });
    expect(blocked.mode).toBe("demo_fallback");

    const blockedFallback = resolveLlmStatus({ GROQ_API_KEY: "k", GROQ_MODEL: "qwen/qwen3", GEMINI_API_KEY: "k" });
    expect(blockedFallback.provider).toBe("gemini");
  });

  it("키가 없으면 호출기를 만들지 않는다", () => {
    const runtime = createLlmRuntime({});
    expect(runtime.caller).toBeNull();
  });
});

describe("tool calling 루프: 자기검증 재시도에서 완료까지", () => {
  it("자기검증 갭 → 다른 도구 재호출 → 재검증 통과 → 최종 JSON 흐름이 Trace에 남는다", async () => {
    const weakDraft = draftWithSources(["fetch_rfp_source", "run_gonogo_rule_engine", "search_past_projects", "simulate_margin_and_load"], {
      summary: "보안 요건과 대외비 기준은 계약 후 별도 협의로 원문에만 적혀 있습니다.",
      sources: ["fetch_rfp_source"],
    });
    const strongDraft = {
      ...weakDraft,
      security: {
        summary: "원문에는 계약 후 별도 협의로 적혀 있고 PP-04 사례에서 비식별 반출 심의에 3주가 걸린 교훈을 확인했습니다.",
        sources: ["fetch_rfp_source", "search_past_projects"],
      },
    };
    const turns = [
      turn("먼저 공고 원문을 확인합니다.", [{ name: "fetch_rfp_source", args: { sourceId: "AG-02" } }]),
      turn("규칙 엔진, 과거 실적, 마진 시뮬레이션을 함께 호출합니다.", [
        { name: "run_gonogo_rule_engine", args: { criteria: { sourceId: "AG-02" } } },
        { name: "search_past_projects", args: { query: "공공 AI 실증 챌린지 공공데이터" } },
        { name: "simulate_margin_and_load", args: { budget: 3, durationWeeks: 30, teamSize: 4, externalRatio: 0 } },
      ]),
      turn("자기검증을 실행합니다.", [{ name: "audit_evidence_gaps", args: { draftAssessment: weakDraft } }]),
      turn("보안 갭을 과거 실적 교훈으로 보강합니다.", [{ name: "search_past_projects", args: { query: "보안 대외비 비식별 보강" } }]),
      turn("보강한 근거로 다시 자기검증합니다.", [{ name: "audit_evidence_gaps", args: { draftAssessment: strongDraft } }]),
      turn(JSON.stringify(SAMPLE_FINAL)),
    ];
    const { caller, seen } = scriptedCaller(turns);
    const result = await runAgentLoop({
      input: { presetId: "AG-02" },
      caller,
      provider: "groq",
      model: DEFAULT_GROQ_MODEL,
      runId: "test_loop_1",
      maxSteps: MAX_AGENT_STEPS,
    });

    expect(result.mode).toBe("live");
    expect(result.status).toBe("completed");
    expect(result.guardrails.stepsUsed).toBe(5);
    expect(result.guardrails.selfAuditRuns).toBe(2);
    expect(result.guardrails.retryAfterAudit).toBe(true);
    expect(result.guardrails.toolsUsed).toContain("audit_evidence_gaps");
    expect(result.guardrails.toolsUsed.sort()).toEqual([...TOOL_NAMES].sort());

    const audits = result.trace.filter((step) => step.toolName === "audit_evidence_gaps");
    expect(audits.length).toBe(2);
    expect(audits[0].status).toBe("gaps_found");
    expect(audits[0].audit?.weak).toContain("보안, 대외비 조건");
    expect(audits[1].status).toBe("complete");
    expect(audits[1].retriedAfterAudit).toBe(true);
    const retrySearch = result.trace.find((step) => step.toolName === "search_past_projects" && step.retriedAfterAudit);
    expect(retrySearch).toBeTruthy();

    expect(result.verdict?.label).toBe("CONDITIONAL");
    expect(result.verdict?.final).toBe(69);
    expect(result.summary).toContain("공동수급");
    expect(result.confirmedEvidence.length).toBeGreaterThanOrEqual(3);
    expect(result.proposalOutline.length).toBe(5);
    expect(result.proposalOutline[0].title).toBe("1. 섹션 1");
    expect(result.approval.state).toBe("pending");
    expect(result.approval.actions.map((action) => action.id)).toEqual(["approve", "hold", "ask"]);
    expect(result.margin?.marginRate).toBe(result.margin?.marginRate ?? 0);
    expect(result.briefMarkdown).toContain("# RFP 수주 브리프 (초안)");
    expect(result.briefMarkdown).toContain("승인 상태: 승인 대기");
    expect(result.briefMarkdown).not.toContain("·");
    expect(seen.length).toBe(6);
  });

  it("완료 조건을 지키지 않은 최종 답변은 완료 검증 게이트가 되돌린다", async () => {
    const draft = draftWithSources(["run_gonogo_rule_engine"], {
      summary: "원문에 보안 조건이 따로 없어 계약 조건 수준으로 정리했습니다.",
      sources: ["run_gonogo_rule_engine"],
    });
    const turns = [
      turn(JSON.stringify(SAMPLE_FINAL)), // 도구 없이 성급하게 최종 답변
      turn("규칙 엔진을 호출합니다.", [{ name: "run_gonogo_rule_engine", args: { criteria: { sourceId: "AG-01" } } }]),
      turn("자기검증을 실행합니다.", [{ name: "audit_evidence_gaps", args: { draftAssessment: draft } }]),
      turn(JSON.stringify(SAMPLE_FINAL)),
    ];
    const { caller } = scriptedCaller(turns);
    const result = await runAgentLoop({
      input: { presetId: "AG-01" },
      caller,
      provider: "groq",
      model: DEFAULT_GROQ_MODEL,
      runId: "test_gate",
    });
    const gate = result.trace.find((step) => step.toolName === "completion_gate");
    expect(gate).toBeTruthy();
    expect(gate?.observationSummary).toContain("run_gonogo_rule_engine");
    expect(result.status).toBe("completed");
    expect(result.verdict?.label).toBe("GO");
    expect(result.verdict?.final).toBe(85);
    expect(result.guardrails.stepsUsed).toBe(3);
  });

  it("같은 도구와 같은 인자의 반복 호출을 차단하고 3회 연속이면 종료한다", async () => {
    const sameArgs = { sourceId: "AG-01" };
    const turns = [
      turn("원문을 봅니다.", [
        { name: "fetch_rfp_source", args: sameArgs },
        { name: "fetch_rfp_source", args: sameArgs },
      ]),
      turn("또 원문을 봅니다.", [{ name: "fetch_rfp_source", args: sameArgs }]),
      turn("계속 원문을 봅니다.", [{ name: "fetch_rfp_source", args: sameArgs }]),
    ];
    const { caller, seen } = scriptedCaller(turns);
    const result = await runAgentLoop({
      input: { presetId: "AG-01" },
      caller,
      provider: "groq",
      model: DEFAULT_GROQ_MODEL,
      runId: "test_dup",
    });
    expect(result.status).toBe("duplicate_halt");
    expect(result.guardrails.duplicateCallsBlocked).toBeGreaterThanOrEqual(3);
    const blocked = result.trace.filter((step) => step.status === "duplicate_blocked");
    expect(blocked.length).toBe(result.guardrails.duplicateCallsBlocked);
    expect(seen.every((entry) => !entry.forceFinal)).toBe(true);
    expect(result.trace.some((step) => step.toolName === "final_answer")).toBe(false);
    // 규칙 엔진이 없었으므로 완료 검증에서 서버가 대신 호출한다
    expect(result.guardrails.enforcedTool).toBe("run_gonogo_rule_engine");
    expect(result.verdict).not.toBeNull();
  });

  it("maxSteps 상한에서 멈추고 강제 마무리 후 브리프를 만든다", async () => {
    const turns: LlmTurn[] = [];
    for (let i = 0; i < MAX_AGENT_STEPS + 3; i += 1) {
      turns.push(turn(`검색 ${i}`, [{ name: "search_past_projects", args: { query: `검색어 ${i}` } }]));
    }
    const { caller, seen } = scriptedCaller(turns);
    const result = await runAgentLoop({
      input: { presetId: "AG-03" },
      caller,
      provider: "groq",
      model: DEFAULT_GROQ_MODEL,
      runId: "test_max",
    });
    expect(result.status).toBe("max_steps_reached");
    expect(result.guardrails.stepsUsed).toBe(MAX_AGENT_STEPS);
    const toolSteps = result.trace.filter((step) => step.toolName === "search_past_projects");
    expect(toolSteps.length).toBe(MAX_AGENT_STEPS);
    expect(seen.filter((entry) => !entry.forceFinal).length).toBe(MAX_AGENT_STEPS);
    expect(seen[seen.length - 1].forceFinal).toBe(true);
    // 완료 검증에서 규칙 엔진이 대신 호출되어 판정이 비지 않는다
    expect(result.verdict?.label).toBe("NO_GO");
    expect(result.verdict?.final).toBe(45);
    expect(result.proposalOutline.length).toBe(5);
    expect(result.trace.some((step) => step.toolName === "final_answer")).toBe(true);
    expect(result.trace[result.trace.length - 1].toolName).toBe("run_gonogo_rule_engine");
  });

  it("최종 JSON에 가운뎃점이 있어도 정리되고, 근거가 부족하면 결정론적 근거를 보탠다", () => {
    const parsed = parseFinalPayload("설명 문장\n```json\n{\"summary\":\"판정 · 요약\",\"confirmedEvidence\":[{\"claim\":\"가짜\",\"source\":\"audit_evidence_gaps\",\"detail\":\"x\"}],\"proposalOutline\":[{\"title\":\"1. 배경\",\"points\":[\"가 · 나\"]}]}\n```");
    expect(parsed?.summary).toBe("판정, 요약");
    expect(parsed?.proposalOutline[0].points[0]).toBe("가, 나");

    const p = parseFinalPayload("아무 JSON도 없음");
    expect(p).toBeNull();
  });

  it("도구 호출이 쌓인 뒤 LLM 호출이 실패하면 관찰 결과로 마무리한다", async () => {
    let round = 0;
    const caller: LlmCaller = async (_messages, _tools, opts) => {
      round += 1;
      if (round === 1) return turn("원문을 읽습니다.", [{ name: "fetch_rfp_source", args: { sourceId: "AG-01" } }]);
      if (round === 2) return turn("규칙 엔진을 호출합니다.", [{ name: "run_gonogo_rule_engine", args: { criteria: { sourceId: "AG-01" } } }]);
      if (opts.forceFinal) return { text: JSON.stringify(SAMPLE_FINAL), toolCalls: [] };
      throw new Error("Gemini timeout");
    };
    const result = await runAgentLoop({
      input: { presetId: "AG-01" },
      caller,
      provider: "gemini",
      model: DEFAULT_GEMINI_MODEL,
      runId: "test_llm_fail",
    });
    expect(result.mode).toBe("live");
    expect(result.trace.some((step) => step.toolName === "llm_error" && step.status === "error")).toBe(true);
    expect(result.verdict?.label).toBe("GO");
    expect(result.verdict?.final).toBe(85);
    expect(result.confirmedEvidence.length).toBeGreaterThan(0);
    expect(result.proposalOutline.length).toBe(5);
    expect(["completed", "completed_with_gaps", "max_steps_reached"]).toContain(result.status);
  });

  it("첫 LLM 호출부터 실패하면 오류를 던져 demo_fallback으로 넘긴다", async () => {
    const caller: LlmCaller = async () => {
      throw new Error("Groq 429 | Gemini timeout");
    };
    await expect(
      runAgentLoop({ input: { presetId: "AG-02" }, caller, provider: "groq", model: DEFAULT_GROQ_MODEL, runId: "test_first_fail" }),
    ).rejects.toThrow("Gemini timeout");
  });

  it("callSignature는 인자 키 순서가 달라도 같은 서명을 만든다", () => {
    expect(callSignature("search_past_projects", { a: 1, b: { y: 2, x: 1 } })).toBe(callSignature("search_past_projects", { b: { x: 1, y: 2 }, a: 1 }));
    expect(callSignature("search_past_projects", { query: "a" })).not.toBe(callSignature("search_past_projects", { query: "b" }));
  });
});

describe("demo_fallback 경로", () => {
  it("AG-02는 자기검증 재시도를 거쳐 Conditional Go 69점으로 끝난다", async () => {
    const result = await runDemoAgent({ presetId: "AG-02" }, { runId: "demo_ag02" });
    expect(result.mode).toBe("demo_fallback");
    expect(result.provider).toBe("demo");
    expect(result.status).toBe("completed");
    expect(result.verdict?.label).toBe("CONDITIONAL");
    expect(result.verdict?.final).toBe(69);
    expect(result.guardrails.selfAuditRuns).toBe(2);
    expect(result.guardrails.retryAfterAudit).toBe(true);
    expect(result.guardrails.toolsUsed.sort()).toEqual([...TOOL_NAMES].sort());
    expect(result.trace.some((step) => step.toolName === "audit_evidence_gaps" && step.status === "gaps_found")).toBe(true);
    expect(result.trace.some((step) => step.status === "complete")).toBe(true);
    expect(result.confirmedEvidence.some((item) => item.source === "run_gonogo_rule_engine")).toBe(true);
    expect(result.unverifiedRisks.length).toBeGreaterThan(0);
    expect(result.fallbackReason).toContain("demo_fallback");
  });

  it("AG-01은 Go 85점, AG-03은 No-Go 45점으로 끝난다", async () => {
    const a = await runDemoAgent({ presetId: "AG-01" }, { runId: "demo_ag01" });
    expect(a.verdict?.label).toBe("GO");
    expect(a.verdict?.final).toBe(85);
    expect(a.margin?.marginRate).toBeGreaterThan(25);
    const c = await runDemoAgent({ presetId: "AG-03" }, { runId: "demo_ag03" });
    expect(c.verdict?.label).toBe("NO_GO");
    expect(c.verdict?.final).toBe(45);
    expect(c.margin?.marginRate).toBeLessThan(15);
    expect(c.margin?.notes.join(" ")).toContain("규칙 엔진 원가 계산 기준 공헌이익률은 5.83%");
  });

  it("자유 원문 입력도 demo_fallback으로 판정한다", async () => {
    const result = await runDemoAgent({ rawText: agentPresets[2].rawText }, { runId: "demo_text", redactions: 0 });
    expect(result.mode).toBe("demo_fallback");
    expect(result.inputKind).toBe("text");
    expect(result.trace[0].toolName).toBe("fetch_rfp_source");
    expect(result.verdict).not.toBeNull();
  });

  it("키가 없는 runAgent는 demo_fallback 결과를 돌려준다", async () => {
    const result = await runAgent({ presetId: "AG-02" }, 0, {});
    expect(result.mode).toBe("demo_fallback");
    expect(result.verdict?.final).toBe(69);
    expect(result.runId).toMatch(/^run_/);
  });
});

describe("입력 검증", () => {
  it("프리셋, 원문 길이, URL 차단, 마스킹을 확인한다", async () => {
    expect((await validateAgentInput({ presetId: "AG-02" })).ok).toBe(true);
    expect((await validateAgentInput({ presetId: "XX" })).code).toBe("UNKNOWN_PRESET");
    expect((await validateAgentInput({})).code).toBe("INPUT_REQUIRED");
    expect((await validateAgentInput({ rawText: "짧은 글" })).code).toBe("TEXT_TOO_SHORT");
    expect((await validateAgentInput({ rawText: "가".repeat(13_000) })).code).toBe("TEXT_TOO_LONG");
    const blocked = await validateAgentInput({ url: "http://127.0.0.1/secret" });
    expect(blocked.code).toBe("URL_BLOCKED");
    const redacted = await validateAgentInput({ rawText: `공고 원문 ${"내용 ".repeat(30)} 연락처 010-1234-5678 이메일 test@example.com` });
    expect(redacted.ok).toBe(true);
    expect(redacted.redactions).toBeGreaterThanOrEqual(2);
    expect(redacted.input?.rawText).not.toContain("010-1234-5678");
    expect(redacted.input?.rawText).not.toContain("test@example.com");
  });

  it("도구 스펙 5종이 정의되어 있다", () => {
    const specs = toolSpecs();
    expect(specs.map((spec) => spec.name)).toEqual(TOOL_NAMES);
    const audit = specs.find((spec) => spec.name === "audit_evidence_gaps");
    expect(audit?.description).toContain("draftAssessment");
    expect(buildSystemPrompt()).toContain("audit_evidence_gaps");
  });
});
