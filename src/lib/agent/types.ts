/**
 * 이 파일이 하는 일
 * v2 수주 에이전트가 화면과 API 사이에 주고받는 계약(타입)을 정의합니다.
 * 스텝별 Trace, 판정, 확정 근거, 미확인 리스크, 제안 목차, 마진 요약, 사람 승인 게이트가
 * 모두 여기에서 시작합니다. 클라이언트에서도 안전하게 import할 수 있도록 서버 전용 모듈은 두지 않습니다.
 * 필요한 환경변수: 없음
 */

import type { VerdictLabel } from "@/lib/types";

export type AgentMode = "live" | "demo_fallback";
export type AgentProvider = "groq" | "gemini" | "demo";

export type TraceStatus = "ok" | "error" | "duplicate_blocked" | "final" | "gaps_found" | "complete";

export interface AgentTraceStep {
  step: number;
  thought: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  observationSummary: string;
  durationMs: number;
  status: TraceStatus;
  /** 자기검증(audit_evidence_gaps) 결과나 오류 설명처럼 타임라인에 따로 보여 줄 부가 정보 */
  detail?: string;
  /** audit_evidence_gaps 호출 직후 누락 보강을 위해 다시 호출된 스텝인지 */
  retriedAfterAudit?: boolean;
  /** audit_evidence_gaps 관찰 요약 */
  audit?: { verdict: "complete" | "gaps_found"; missing: string[]; weak: string[] };
}

export interface AgentEvidence {
  claim: string;
  /** 이 근거가 나온 도구 이름 */
  source: string;
  detail: string;
}

export interface AgentRisk {
  item: string;
  why: string;
  question: string;
}

export interface AgentProposalSection {
  title: string;
  points: string[];
}

export interface AgentVerdict {
  label: VerdictLabel;
  labelKo: string;
  final: number;
  rule: number | null;
  summary: string;
  s1?: number;
  s2?: number;
  s3?: number;
  s4?: number;
  s5?: number;
  penalty?: number;
  blockingCount: number;
  resolvableGaps: string[];
  overloadMM: number;
}

export interface AgentMarginSummary {
  budgetEok: number;
  revenueEok: number;
  costEok: number;
  marginEok: number;
  marginRate: number;
  totalMM: number | null;
  teamSize: number | null;
  durationWeeks: number | null;
  loadPerHead: number | null;
  riskLevel: "낮음" | "보통" | "높음";
  notes: string[];
}

export interface AgentApprovalAction {
  id: "approve" | "hold" | "ask";
  label: string;
  description: string;
}

export interface AgentGuardrails {
  maxSteps: number;
  stepsUsed: number;
  duplicateCallsBlocked: number;
  redactions: number;
  selfAuditRuns: number;
  retryAfterAudit: boolean;
  toolsUsed: string[];
  enforcedTool?: string;
}

export type AgentRunStatus =
  | "completed"
  | "completed_with_gaps"
  | "max_steps_reached"
  | "duplicate_halt"
  | "error";

export interface AgentRunResult {
  runId: string;
  mode: AgentMode;
  provider: AgentProvider;
  model: string;
  fallbackReason?: string;
  inputKind: "preset" | "text" | "url";
  inputLabel: string;
  status: AgentRunStatus;
  totalMs: number;
  trace: AgentTraceStep[];
  verdict: AgentVerdict | null;
  confirmedEvidence: AgentEvidence[];
  unverifiedRisks: AgentRisk[];
  proposalOutline: AgentProposalSection[];
  margin: AgentMarginSummary | null;
  summary: string;
  approval: {
    state: "pending";
    actions: AgentApprovalAction[];
    nextAction: string;
  };
  guardrails: AgentGuardrails;
  briefMarkdown: string;
}

export interface AgentRunInput {
  presetId?: string;
  rawText?: string;
  url?: string;
}

export interface AgentStatusResponse {
  mode: AgentMode;
  provider: AgentProvider;
  model: string;
  maxSteps: number;
  tools: { name: string; label: string; description: string }[];
  reason?: string;
}

export type AgentDecision = "approve" | "hold" | "ask";
