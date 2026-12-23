/**
 * 이 파일이 하는 일
 * v2 수주 에이전트의 LLM 호출 계층입니다. 우선 Groq(openai/gpt-oss-120b)를 OpenAI 호환 tool calling으로
 * 호출하고, 실패하면 Gemini(gemini-3.5-flash-lite) function calling으로 폴백합니다.
 * 중국계 모델은 호출 전 코드 수준에서 차단합니다. 두 키가 모두 없으면 호출기를 만들지 않고 demo_fallback으로 표시합니다.
 * 필요한 환경변수: GROQ_API_KEY, GROQ_MODEL(선택), GEMINI_API_KEY, GEMINI_MODEL(선택)
 */

import type { LlmCaller, AgentMessage, ToolCall, ToolSpec } from "@/lib/agent/loop-types";

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
export const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

const LLM_TIMEOUT_MS = 30_000;

/** 중국계 모델 이름 패턴입니다. 모델 이름에 하나라도 걸리면 호출하지 않습니다. */
const BLOCKED_MODEL_PATTERNS: RegExp[] = [
  /deepseek/i,
  /qwen/i,
  /\bqwq\b/i,
  /moonshot/i,
  /kimi/i,
  /zhipu/i,
  /chatglm/i,
  /\bglm[-_]?\d/i,
  /baichuan/i,
  /minimax/i,
  /abab\d/i,
  /ernie/i,
  /wenxin/i,
  /doubao/i,
  /hunyuan/i,
  /step[-_]?\d/i,
  /yi[-_](large|lightning|medium)/i,
  /01-ai/i,
  /internlm/i,
  /openbmb/i,
  /tencent/i,
  /baidu/i,
  /alibaba/i,
  /bytedance/i,
];

export function isBlockedModel(model: string): boolean {
  const name = (model ?? "").trim();
  if (!name) return true;
  return BLOCKED_MODEL_PATTERNS.some((pattern) => pattern.test(name));
}

export interface LlmEnv {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface LlmStatus {
  mode: "live" | "demo_fallback";
  provider: "groq" | "gemini" | "demo";
  model: string;
  reason?: string;
  groqModel: string;
  geminiModel: string;
  groqModelBlocked: boolean;
  geminiModelBlocked: boolean;
}

export function resolveLlmStatus(env: LlmEnv = process.env as LlmEnv): LlmStatus {
  const groqModel = env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  const geminiModel = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const groqModelBlocked = isBlockedModel(groqModel);
  const geminiModelBlocked = isBlockedModel(geminiModel);
  const groqKey = Boolean(env.GROQ_API_KEY?.trim());
  const geminiKey = Boolean(env.GEMINI_API_KEY?.trim());

  if (groqKey && !groqModelBlocked) {
    return { mode: "live", provider: "groq", model: groqModel, groqModel, geminiModel, groqModelBlocked, geminiModelBlocked };
  }
  if (geminiKey && !geminiModelBlocked) {
    return {
      mode: "live",
      provider: "gemini",
      model: geminiModel,
      reason: groqKey ? "Groq 모델이 차단 목록에 있어 Gemini를 사용합니다." : "GROQ_API_KEY가 없어 Gemini를 사용합니다.",
      groqModel,
      geminiModel,
      groqModelBlocked,
      geminiModelBlocked,
    };
  }
  return {
    mode: "demo_fallback",
    provider: "demo",
    model: "규칙 기반 데모 시뮬레이션",
    reason:
      groqKey || geminiKey
        ? "설정된 LLM 모델이 차단 목록에 있어 demo_fallback으로 실행합니다."
        : "LLM 키가 설정되지 않아 demo_fallback으로 실행합니다.",
    groqModel,
    geminiModel,
    groqModelBlocked,
    geminiModelBlocked,
  };
}

function safeParseArgs(raw: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : { _value: parsed };
  } catch {
    return { _raw: raw.slice(0, 500) };
  }
}

function toOpenAiMessages(messages: AgentMessage[]) {
  return messages.map((message) => {
    if (message.role === "assistant") {
      const toolCalls = message.toolCalls ?? [];
      return {
        role: "assistant",
        content: message.content || null,
        ...(toolCalls.length > 0
          ? {
              tool_calls: toolCalls.map((call) => ({
                id: call.id,
                type: "function",
                function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
              })),
            }
          : {}),
      };
    }
    if (message.role === "tool") {
      return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
    }
    return { role: message.role, content: message.content };
  });
}

async function callGroq(
  env: LlmEnv,
  model: string,
  messages: AgentMessage[],
  tools: ToolSpec[],
  opts: { forceFinal: boolean; timeoutMs?: number },
): Promise<{ text: string; toolCalls: ToolCall[]; rawAssistant?: unknown }> {
  const timeoutMs = opts.timeoutMs ?? LLM_TIMEOUT_MS;
  const body: Record<string, unknown> = {
    model,
    messages: toOpenAiMessages(messages),
    temperature: 0.2,
    max_completion_tokens: opts.forceFinal ? 1400 : 900,
    ...(tools.length > 0
      ? {
          tools: tools.map((tool) => ({
            type: "function",
            function: { name: tool.name, description: tool.description, parameters: tool.parameters },
          })),
          tool_choice: opts.forceFinal ? "none" : "auto",
          ...(opts.forceFinal ? {} : { parallel_tool_calls: true }),
        }
      : {}),
  };
  if (/gpt-oss/i.test(model)) body.reasoning_effort = "low";

  let response = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let raw = await response.text();
  if (response.status === 400 && raw.includes("tool_use_failed")) {
    // 도구 호출 인자 JSON이 깨진 생성 오류는 더 낮은 온도로 한 번만 다시 시도합니다.
    await new Promise((resolve) => setTimeout(resolve, 250));
    body.temperature = 0.05;
    response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    raw = await response.text();
  }
  if (!response.ok) {
    throw new Error(`Groq ${response.status}: ${raw.slice(0, 300)}`);
  }
  let json: {
    choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  };
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("Groq 응답을 해석하지 못했습니다.");
  }
  const message = json.choices?.[0]?.message;
  const toolCalls: ToolCall[] = (message?.tool_calls ?? [])
    .filter((call) => call.function?.name)
    .map((call, index) => ({
      id: call.id ?? `groq-${index}`,
      name: call.function!.name!,
      args: safeParseArgs(call.function?.arguments ?? "{}"),
    }));
  return { text: message?.content ?? "", toolCalls };
}

function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (schema && typeof schema === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
      if (key === "additionalProperties" || key === "$schema") continue;
      out[key] = toGeminiSchema(value);
    }
    return out;
  }
  return schema;
}

function toGeminiContents(messages: AgentMessage[]) {
  const system = messages.filter((m) => m.role === "system").map((m) => (m as { content: string }).content).join("\n\n");
  const turns: { role: "user" | "model"; parts: unknown[] }[] = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    if (message.role === "user") {
      const last = turns[turns.length - 1];
      if (last && last.role === "user") last.parts.push({ text: message.content });
      else turns.push({ role: "user", parts: [{ text: message.content }] });
    } else if (message.role === "assistant") {
      const parts: unknown[] = Array.isArray(message.raw) && message.raw.length > 0 ? (message.raw as unknown[]) : [];
      if (parts.length === 0) {
        if (message.content) parts.push({ text: message.content });
        for (const call of message.toolCalls ?? []) {
          // 다른 제공자(Groq)가 만든 도구 호출 이력을 Gemini에 넘길 때는 thoughtSignature가 없으므로
          // Gemini 3가 요구하는 검증을 건너뛰는 공식 placeholder 값을 붙입니다.
          parts.push({
            functionCall: { name: call.name, args: call.args ?? {} },
            thoughtSignature: "skip_thought_signature_validator",
          });
        }
      }
      if (parts.length === 0) parts.push({ text: " " });
      turns.push({ role: "model", parts });
    } else if (message.role === "tool") {
      const part = { functionResponse: { name: message.name, response: { result: message.content } } };
      const last = turns[turns.length - 1];
      if (last && last.role === "user" && (last.parts[0] as { functionResponse?: unknown })?.functionResponse) last.parts.push(part);
      else turns.push({ role: "user", parts: [part] });
    }
  }
  return { system, turns };
}

async function callGemini(
  env: LlmEnv,
  model: string,
  messages: AgentMessage[],
  tools: ToolSpec[],
  opts: { forceFinal: boolean; timeoutMs?: number },
): Promise<{ text: string; toolCalls: ToolCall[]; rawAssistant?: unknown }> {
  const timeoutMs = opts.timeoutMs ?? LLM_TIMEOUT_MS;
  const { system, turns } = toGeminiContents(messages);
  const body: Record<string, unknown> = {
    contents: turns,
    generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parameters: toGeminiSchema(tool.parameters),
        })),
      },
    ];
    body.toolConfig = { functionCallingConfig: { mode: opts.forceFinal ? "NONE" : "AUTO" } };
  }
  const requestInit = () => ({
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let response = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, requestInit());
  for (const waitMs of [1200, 3000]) {
    if (response.status !== 503 && response.status !== 429) break;
    // 무료 등급의 일시적 과부하(503)나 속도 제한(429)은 잠깐 쉬었다가 다시 시도합니다.
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    response = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, requestInit());
  }
  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`Gemini ${response.status}: ${raw.slice(0, 300)}`);
  }
  let json: {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean; functionCall?: { name?: string; args?: Record<string, unknown> } }[] } }[];
  };
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("Gemini 응답을 해석하지 못했습니다.");
  }
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((part) => typeof part.text === "string" && !part.functionCall)
    .map((part) => part.text as string)
    .join("\n")
    .trim();
  const toolCalls: ToolCall[] = parts
    .filter((part) => part.functionCall?.name)
    .map((part, index) => ({
      id: `gem-${index}-${part.functionCall!.name}`,
      name: part.functionCall!.name as string,
      args: (part.functionCall!.args ?? {}) as Record<string, unknown>,
    }));
  return { text, toolCalls, rawAssistant: parts };
}

export interface LlmRuntime {
  status: LlmStatus;
  caller: LlmCaller | null;
  getLastUsed: () => { provider: "groq" | "gemini"; model: string };
}

/**
 * 환경변수에 따라 LLM 호출기를 만듭니다.
 * Groq 호출이 실패하면 같은 요청을 Gemini로 한 번 더 시도합니다. 둘 다 실패하면 마지막 오류를 던집니다.
 */
export function createLlmRuntime(env: LlmEnv = process.env as LlmEnv): LlmRuntime {
  const status = resolveLlmStatus(env);
  if (status.mode !== "live") return { status, caller: null, getLastUsed: () => ({ provider: "groq", model: status.model }) };

  const groqReady = Boolean(env.GROQ_API_KEY?.trim()) && !status.groqModelBlocked;
  const geminiReady = Boolean(env.GEMINI_API_KEY?.trim()) && !status.geminiModelBlocked;

  let groqCooldownUntil = 0;
  let lastUsed: { provider: "groq" | "gemini"; model: string } = {
    provider: status.provider === "gemini" ? "gemini" : "groq",
    model: status.model,
  };
  const errors: string[] = [];
  const caller: LlmCaller = async (messages, tools, opts) => {
    // Groq 무료 등급은 분당 토큰 한도(TPM)가 낮아 429가 나면 잠시 건너뛰고 Gemini로 폴백합니다.
    if (groqReady && Date.now() >= groqCooldownUntil) {
      try {
        const turn = await callGroq(env, status.groqModel, messages, tools, opts);
        lastUsed = { provider: "groq", model: status.groqModel };
        return turn;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(message);
        if (message.includes(" 429") || message.includes(" 503")) groqCooldownUntil = Date.now() + 60_000;
      }
    }
    if (geminiReady) {
      try {
        const turn = await callGemini(env, status.geminiModel, messages, tools, opts);
        lastUsed = { provider: "gemini", model: status.geminiModel };
        return turn;
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    throw new Error(errors.join(" | ") || "LLM 호출에 실패했습니다.");
  };
  return { status, caller, getLastUsed: () => lastUsed };
}
