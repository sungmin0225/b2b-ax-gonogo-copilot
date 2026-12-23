/**
 * 이 파일이 하는 일
 * v2 수주 에이전트의 최종 결과 카드입니다. 판정 배지와 점수, 도구 출처가 붙은 확정 근거,
 * 미확인 리스크와 고객 확인 질문, 5개 섹션 제안 목차, 예상 공헌이익률과 리소스, 사람 승인 게이트를 보여줍니다.
 * 승인, 보류, 추가 질문 중 하나를 누르면 상태가 바뀌고 브리프 복사와 다운로드가 열립니다.
 * 필요한 환경변수: 없음
 */

import type { AgentDecision, AgentRunResult } from "@/lib/agent/types";
import { DECISION_LABELS, RUN_STATUS_LABELS, toolLabelOf } from "@/lib/agent/labels";
import { VERDICT_CLASS, VERDICT_KO, eok, pct } from "@/lib/format";

interface Props {
  result: AgentRunResult;
  decision: AgentDecision | null;
  onDecide: (decision: AgentDecision) => void;
  onCopy: (text: string, label: string) => void;
  onDownload: (filename: string, content: string, mime: string) => void;
}

export function finalBriefMarkdown(result: AgentRunResult, decision: AgentDecision | null): string {
  return result.briefMarkdown.replace("- 승인 상태: 승인 대기", `- 승인 상태: ${decision ? DECISION_LABELS[decision] : "승인 대기"}`);
}

export function finalBriefJson(result: AgentRunResult, decision: AgentDecision | null): string {
  return JSON.stringify(
    { ...result, approvalDecision: decision ?? "pending", approvalLabel: decision ? DECISION_LABELS[decision] : "승인 대기" },
    null,
    2,
  );
}

export function AgentResultCard({ result, decision, onDecide, onCopy, onDownload }: Props) {
  const verdict = result.verdict;
  const margin = result.margin;
  const verdictClass = verdict ? VERDICT_CLASS[verdict.label] : "badge badge-hold";
  const verdictText = verdict ? verdict.labelKo.toUpperCase() : "판정 없음";
  const finalMarkdown = finalBriefMarkdown(result, decision);
  const finalJson = finalBriefJson(result, decision);
  const copyLocked = decision === null;

  return (
    <div className="space-y-3" data-testid="agent-result">
      <section className="panel px-3 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-testid="run-mode-badge"
            className={[
              "rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide",
              result.mode === "live"
                ? "border-[rgba(31,157,99,0.6)] bg-[rgba(31,157,99,0.2)] text-[#6ee7ae]"
                : "border-[rgba(194,129,26,0.6)] bg-[rgba(194,129,26,0.18)] text-[#f3c273]",
            ].join(" ")}
          >
            {result.mode === "live" ? "LIVE AGENT" : "DEMO FALLBACK"}
          </span>
          <span className="chip">{result.provider}</span>
          <span className="chip max-w-full truncate">{result.model}</span>
          <span className="chip">{RUN_STATUS_LABELS[result.status] ?? result.status}</span>
          <span className="chip">{(result.totalMs / 1000).toFixed(1)}초</span>
        </div>
        {result.fallbackReason ? (
          <p className="mt-1.5 rounded-md border border-[rgba(214,158,46,0.35)] bg-[rgba(214,158,46,0.08)] px-2 py-1 text-[11.5px] leading-snug text-[#e3c58b]">
            {result.fallbackReason}
          </p>
        ) : null}
        <p className="mt-1.5 text-[11.5px] leading-snug text-[#8ea2ba]">
          입력: {result.inputLabel} / 스텝 {result.guardrails.stepsUsed} / {result.guardrails.maxSteps} 라운드
        </p>
      </section>

      <section className="panel px-3 py-3" aria-label="최종 판정" data-testid="agent-verdict">
        {verdict ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className={verdictClass}>{verdictText}</span>
              <span className="font-mono text-[20px] font-bold leading-none text-[#eef4fc]">{verdict.final}</span>
              <span className="text-[12px] text-[#8ea2ba]">/ 100점</span>
              <span className="chip">규칙 {verdict.rule ?? "-"}</span>
              {verdict.penalty !== undefined ? <span className="chip">리스크 감점 {verdict.penalty}점</span> : null}
              {verdict.overloadMM > 0 ? <span className="chip">초과 공수 {verdict.overloadMM.toFixed(1)}MM</span> : null}
            </div>
            <p className="mt-2 break-words text-[12.5px] leading-relaxed text-[#d9e4f2]">{verdict.summary}</p>
            {verdict.s1 !== undefined ? (
              <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px] text-[#aabdd4]">
                <span className="chip">S1 {verdict.s1}/30</span>
                <span className="chip">S2 {verdict.s2}/25</span>
                <span className="chip">S3 {verdict.s3}/20</span>
                <span className="chip">S4 {verdict.s4}/15</span>
                <span className="chip">S5 {verdict.s5}/10</span>
              </div>
            ) : null}
            <p className="mt-2 text-[11.5px] leading-snug text-[#8ea2ba]">{result.summary}</p>
          </>
        ) : (
          <p className="text-[12.5px] text-[#d9e4f2]">규칙 엔진 판정을 확보하지 못했습니다. 원문 또는 URL을 확인해 주세요.</p>
        )}
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <section className="panel px-3 py-3" aria-label="확정 근거" data-testid="agent-evidence">
          <h3 className="section-label mb-1.5">확정 근거 (도구 출처)</h3>
          <ul className="space-y-1.5">
            {result.confirmedEvidence.map((item, index) => (
              <li key={`${item.source}-${index}`} className="card-flat px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-[rgba(79,156,255,0.16)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#9cc9ff]">{item.source}</span>
                  <span className="text-[11px] text-[#8ea2ba]">{toolLabelOf(item.source)}</span>
                </div>
                <p className="mt-1 break-words text-[12px] leading-snug text-[#dbe6f4]">{item.claim}</p>
                {item.detail ? <p className="mt-0.5 break-words text-[11.5px] leading-snug text-[#8ea2ba]">{item.detail}</p> : null}
              </li>
            ))}
            {result.confirmedEvidence.length === 0 ? <li className="text-[12px] text-[#8ea2ba]">확정된 근거가 없습니다.</li> : null}
          </ul>
        </section>

        <section className="panel px-3 py-3" aria-label="미확인 리스크" data-testid="agent-risks">
          <h3 className="section-label mb-1.5">미확인 리스크와 확인 질문</h3>
          <ol className="space-y-1.5">
            {result.unverifiedRisks.map((risk, index) => (
              <li key={`${risk.item}-${index}`} className="card-flat px-2.5 py-2">
                <p className="break-words text-[12px] font-semibold leading-snug text-[#f0d29a]">
                  <span className="mr-1 font-mono text-[11px] text-[#b9925a]">{index + 1}.</span>
                  {risk.item}
                </p>
                {risk.why ? <p className="mt-0.5 break-words text-[11.5px] leading-snug text-[#9fb0c6]">{risk.why}</p> : null}
                {risk.question ? <p className="mt-1 break-words text-[11.5px] leading-snug text-[#cfe0f5]">질문: {risk.question}</p> : null}
              </li>
            ))}
            {result.unverifiedRisks.length === 0 ? <li className="text-[12px] text-[#8ea2ba]">남아 있는 미확인 리스크가 없습니다.</li> : null}
          </ol>
        </section>
      </div>

      <section className="panel px-3 py-3" aria-label="제안 목차 초안" data-testid="agent-outline">
        <h3 className="section-label mb-1.5">제안 목차 초안 (5개 섹션)</h3>
        <div className="grid gap-2 md:grid-cols-2">
          {result.proposalOutline.map((section) => (
            <article key={section.title} className="card-flat px-2.5 py-2">
              <h4 className="text-[12.5px] font-bold leading-snug text-[#e4edf9]">{section.title}</h4>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {section.points.map((point, index) => (
                  <li key={index} className="break-words text-[11.5px] leading-snug text-[#b9c9dc]">
                    {point}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {margin ? (
        <section className="panel px-3 py-3" aria-label="예상 마진과 리소스" data-testid="agent-margin">
          <h3 className="section-label mb-1.5">예상 공헌이익률과 투입 리소스</h3>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            <div className="card-flat px-2.5 py-2">
              <p className="text-[11px] text-[#8ea2ba]">예상 공헌이익률</p>
              <p className="tnum text-[17px] font-bold text-[#eef4fc]">{pct(margin.marginRate, 2)}</p>
            </div>
            <div className="card-flat px-2.5 py-2">
              <p className="text-[11px] text-[#8ea2ba]">공헌이익</p>
              <p className="tnum text-[17px] font-bold text-[#eef4fc]">{eok(margin.marginEok * 10000)}</p>
            </div>
            <div className="card-flat px-2.5 py-2">
              <p className="text-[11px] text-[#8ea2ba]">직접비</p>
              <p className="tnum text-[17px] font-bold text-[#eef4fc]">{eok(margin.costEok * 10000)}</p>
            </div>
            <div className="card-flat px-2.5 py-2">
              <p className="text-[11px] text-[#8ea2ba]">인력 부하 리스크</p>
              <p className="text-[17px] font-bold text-[#eef4fc]">{margin.riskLevel}</p>
            </div>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-snug text-[#9fb0c6]">
            예산 {eok(margin.budgetEok * 10000)}
            {margin.totalMM !== null ? ` / 총 투입 ${margin.totalMM.toFixed(1)}MM` : ""}
            {margin.teamSize ? ` / 팀 ${margin.teamSize}명` : ""}
            {margin.durationWeeks ? ` / ${margin.durationWeeks}주` : ""}
            {verdict?.label === "CONDITIONAL" ? " / 조건 충족 전에는 수주 확정이 아닙니다" : ""}
          </p>
          <ul className="mt-1.5 space-y-1">
            {margin.notes.slice(0, 5).map((note, index) => (
              <li key={index} className="break-words text-[11.5px] leading-snug text-[#a8bbd2]">
                - {note}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="panel px-3 py-3" aria-label="사람 승인 게이트" data-testid="agent-approval">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="section-label">사람 승인 게이트 (Human-in-the-loop)</h3>
          <span
            data-testid="approval-state"
            className={[
              "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
              decision === "approve"
                ? "border-[rgba(31,157,99,0.6)] bg-[rgba(31,157,99,0.18)] text-[#6ee7ae]"
                : decision === "hold"
                  ? "border-[rgba(194,129,26,0.6)] bg-[rgba(194,129,26,0.16)] text-[#f3c273]"
                  : decision === "ask"
                    ? "border-[rgba(79,156,255,0.6)] bg-[rgba(79,156,255,0.16)] text-[#a9cdf7]"
                    : "border-[rgba(120,145,180,0.35)] bg-[rgba(29,41,60,0.6)] text-[#c8d5e6]",
            ].join(" ")}
          >
            {decision ? DECISION_LABELS[decision] : "승인 대기"}
          </span>
        </div>
        <p className="mt-1 text-[11.5px] leading-snug text-[#8ea2ba]">{result.approval.nextAction}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {result.approval.actions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-testid={`approve-${action.id}`}
              aria-pressed={decision === action.id}
              title={action.description}
              className={[
                "btn",
                action.id === "approve" ? "btn-primary" : "",
                decision === action.id ? "ring-1 ring-[rgba(79,156,255,0.65)]" : "",
              ].join(" ")}
              onClick={() => onDecide(action.id)}
            >
              {action.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[rgba(120,145,180,0.16)] pt-2">
          <button
            type="button"
            data-testid="copy-md"
            className="btn"
            disabled={copyLocked}
            onClick={() => onCopy(finalMarkdown, "마크다운 브리프")}
          >
            마크다운 복사
          </button>
          <button
            type="button"
            data-testid="copy-json"
            className="btn"
            disabled={copyLocked}
            onClick={() => onCopy(finalJson, "JSON 브리프")}
          >
            JSON 복사
          </button>
          <button
            type="button"
            data-testid="download-md"
            className="btn"
            disabled={copyLocked}
            onClick={() => onDownload(`rfp-brief-${result.runId}.md`, finalMarkdown, "text/markdown;charset=utf-8")}
          >
            MD 다운로드
          </button>
          <button
            type="button"
            data-testid="download-json"
            className="btn"
            disabled={copyLocked}
            onClick={() => onDownload(`rfp-brief-${result.runId}.json`, finalJson, "application/json;charset=utf-8")}
          >
            JSON 다운로드
          </button>
        </div>
        {copyLocked ? (
          <p className="mt-1.5 text-[11px] leading-snug text-[#8ea2ba]">
            승인, 보류, 추가 질문 중 하나를 누르면 브리프 복사와 다운로드가 열립니다. 외부 전송과 등록은 자동으로 하지 않습니다.
          </p>
        ) : null}
      </section>

      <section className="card-flat px-3 py-2.5" aria-label="가드레일 기록">
        <h3 className="section-label mb-1">가드레일 기록</h3>
        <div className="flex flex-wrap gap-1.5 text-[11px] text-[#a8bbd2]">
          <span className="chip">최대 {result.guardrails.maxSteps}라운드 중 {result.guardrails.stepsUsed}라운드</span>
          <span className="chip">중복 호출 차단 {result.guardrails.duplicateCallsBlocked}건</span>
          <span className="chip">자기검증 {result.guardrails.selfAuditRuns}회</span>
          <span className="chip">자기검증 후 재호출 {result.guardrails.retryAfterAudit ? "있음" : "없음"}</span>
          <span className="chip">민감정보 마스킹 {result.guardrails.redactions}건</span>
          <span className="max-w-full whitespace-normal break-all rounded-full border border-[rgba(126,152,188,0.3)] bg-[rgba(29,41,60,0.7)] px-2 py-0.5 text-[11px] text-[#c8d5e6]">
            사용 도구 {result.guardrails.toolsUsed.join(", ") || "-"}
          </span>
          {result.guardrails.enforcedTool ? <span className="chip">서버 완료 검증: {result.guardrails.enforcedTool}</span> : null}
        </div>
      </section>
    </div>
  );
}

export { VERDICT_KO };
