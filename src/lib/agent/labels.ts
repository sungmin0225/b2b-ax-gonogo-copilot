/**
 * 이 파일이 하는 일
 * v2 수주 에이전트 화면에서 도구 이름과 Trace 상태를 한국어 라벨로 바꾸는 작은 사전입니다.
 * 서버 전용 모듈을 import하지 않아 클라이언트 컴포넌트에서 안전하게 쓸 수 있습니다.
 * 필요한 환경변수: 없음
 */

export const TOOL_LABELS: Record<string, string> = {
  fetch_rfp_source: "원문 조회",
  search_past_projects: "과거 실적 검색",
  run_gonogo_rule_engine: "규칙 엔진 호출",
  simulate_margin_and_load: "마진과 부하 시뮬레이션",
  audit_evidence_gaps: "자기검증",
  final_answer: "최종 브리프",
  completion_gate: "완료 검증",
};

export function toolLabelOf(name: string): string {
  return TOOL_LABELS[name] ?? name;
}

export const TRACE_STATUS_LABELS: Record<string, string> = {
  ok: "성공",
  error: "확인 필요",
  duplicate_blocked: "중복 차단",
  final: "최종",
  gaps_found: "갭 발견",
  complete: "통과",
};

export const TRACE_STATUS_CLASS: Record<string, string> = {
  ok: "border-[rgba(79,156,255,0.5)] bg-[rgba(79,156,255,0.14)] text-[#a9cdf7]",
  error: "border-[rgba(214,158,46,0.55)] bg-[rgba(214,158,46,0.14)] text-[#ecc887]",
  duplicate_blocked: "border-[rgba(184,58,58,0.55)] bg-[rgba(184,58,58,0.16)] text-[#f4a1a1]",
  final: "border-[rgba(31,157,99,0.55)] bg-[rgba(31,157,99,0.16)] text-[#6ee7ae]",
  gaps_found: "border-[rgba(194,129,26,0.55)] bg-[rgba(194,129,26,0.16)] text-[#f3c273]",
  complete: "border-[rgba(31,157,99,0.55)] bg-[rgba(31,157,99,0.16)] text-[#6ee7ae]",
};

export const RUN_STATUS_LABELS: Record<string, string> = {
  completed: "완료",
  completed_with_gaps: "완료 (일부 근거 미확인)",
  max_steps_reached: "스텝 상한 도달 후 마무리",
  duplicate_halt: "중복 호출로 조기 종료",
  error: "오류",
};

export const DECISION_LABELS: Record<string, string> = {
  approve: "승인 완료 (제안 브리프 확정)",
  hold: "보류 (확인 질문 답변 대기)",
  ask: "추가 질문 정리",
};
