/**
 * 이 파일이 하는 일
 * v2 수주 에이전트의 실행 흔적을 세로 타임라인으로 그립니다. 각 스텝의 도구 이름, 입력 인자,
 * 관찰 결과 요약, 소요 ms, 상태 배지와 자기검증 결과를 보여주고 자기검증 후 재호출된 스텝을 강조합니다.
 * 필요한 환경변수: 없음
 */

import type { AgentTraceStep } from "@/lib/agent/types";
import { TRACE_STATUS_CLASS, TRACE_STATUS_LABELS, toolLabelOf } from "@/lib/agent/labels";

function compactArgs(args: Record<string, unknown>): string {
  if (!args || Object.keys(args).length === 0) return "";
  try {
    const text = JSON.stringify(args);
    return text.length > 190 ? `${text.slice(0, 190)}...` : text;
  } catch {
    return "";
  }
}

export function AgentTrace({ trace }: { trace: AgentTraceStep[] }) {
  return (
    <section
      aria-label="에이전트 실행 흔적"
      data-testid="agent-trace"
      className="panel px-3 py-3"
    >
      <header className="mb-2.5 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[13.5px] font-bold text-[#e8f0fb]">Agent Trace</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-[#7f8fa6]">
            에이전트가 스스로 고른 도구 호출과 관찰 결과입니다. 자기검증에서 갭이 나오면 다시 도구를 호출합니다.
          </p>
        </div>
        <span className="chip shrink-0">도구 호출 {trace.filter((step) => step.toolName !== "final_answer").length}회</span>
      </header>

      <ol className="space-y-0">
        {trace.map((step, index) => {
          const isLast = index === trace.length - 1;
          const statusLabel = TRACE_STATUS_LABELS[step.status] ?? step.status;
          const statusClass = TRACE_STATUS_CLASS[step.status] ?? "border-[rgba(120,145,180,0.3)] bg-[rgba(29,41,60,0.6)] text-[#c8d5e6]";
          const argsText = compactArgs(step.toolArgs);
          return (
            <li key={step.step} data-testid="trace-step" className="relative flex gap-2.5 pb-3">
              {!isLast ? (
                <span aria-hidden="true" className="absolute left-[13px] top-7 h-[calc(100%-1.4rem)] w-px bg-[rgba(120,145,180,0.25)]" />
              ) : null}
              <span
                className={[
                  "z-[1] grid h-[27px] w-[27px] shrink-0 place-items-center rounded-full border text-[11.5px] font-bold",
                  step.retriedAfterAudit
                    ? "border-[rgba(194,129,26,0.65)] bg-[rgba(194,129,26,0.2)] text-[#f3c273]"
                    : "border-[rgba(79,156,255,0.45)] bg-[rgba(79,156,255,0.16)] text-[#a9cdf7]",
                ].join(" ")}
              >
                {step.step}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11.5px] font-semibold text-[#dbe7f7]" data-testid="trace-tool">{step.toolName}</span>
                  <span className="text-[11px] text-[#8fa2ba]">{toolLabelOf(step.toolName)}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${statusClass}`}>{statusLabel}</span>
                  {step.retriedAfterAudit ? (
                    <span className="rounded-full border border-[rgba(194,129,26,0.55)] bg-[rgba(194,129,26,0.16)] px-2 py-0.5 text-[10.5px] font-semibold text-[#f3c273]">
                      자기검증 후 재호출
                    </span>
                  ) : null}
                  <span className="ml-auto shrink-0 font-mono text-[11px] text-[#7f8fa6]">{step.durationMs.toLocaleString()}ms</span>
                </div>
                {step.thought ? (
                  <p className="mt-1 break-words text-[11.5px] leading-snug text-[#9fb3cb]">생각: {step.thought}</p>
                ) : null}
                {argsText ? (
                  <p className="mt-1 break-all rounded bg-[rgba(7,10,16,0.55)] px-2 py-1 font-mono text-[11px] leading-snug text-[#8fa6c0]">
                    입력 {argsText}
                  </p>
                ) : null}
                <p className="mt-1 break-words text-[12px] leading-relaxed text-[#d3dfee]">{step.observationSummary}</p>
                {step.detail ? (
                  <p className="mt-1 break-words text-[11.5px] leading-relaxed text-[#8ea2ba]">{step.detail}</p>
                ) : null}
                {step.audit ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    <span className="chip">누락 {step.audit.missing.length}건</span>
                    <span className="chip">근거 약함 {step.audit.weak.length}건</span>
                    {[...step.audit.missing, ...step.audit.weak].map((item) => (
                      <span key={item} className="rounded-full border border-[rgba(194,129,26,0.5)] bg-[rgba(194,129,26,0.14)] px-2 py-0.5 text-[10.5px] text-[#f3c273]">
                        {item}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
