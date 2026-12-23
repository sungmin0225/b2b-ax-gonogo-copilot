/**
 * 이 파일이 하는 일
 * 에이전트 루프와 LLM 호출 계층이 주고받는 중립 메시지 형식과 도구 스펙, 호출기 타입입니다.
 * Groq(OpenAI 형식)와 Gemini(function calling) 어댑터가 모두 이 형식을 변환해 씁니다.
 * 필요한 환경변수: 없음
 */

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export type AgentMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[]; raw?: unknown }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface LlmTurn {
  text: string;
  toolCalls: ToolCall[];
  rawAssistant?: unknown;
}

export type LlmCaller = (
  messages: AgentMessage[],
  tools: ToolSpec[],
  opts: { forceFinal: boolean; timeoutMs?: number },
) => Promise<LlmTurn>;
