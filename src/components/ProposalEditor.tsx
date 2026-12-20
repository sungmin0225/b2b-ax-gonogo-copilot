"use client";

/**
 * 이 파일이 하는 일
 * 화면 4의 제안 뼈대 편집기입니다. 4개 섹션을 보여주고 직접 고치면 잠금 처리해 재판정에도
 * 덮어쓰지 않습니다. 마크다운 전체 복사와 섹션 복사, 판정 확정(승인, 보류, 반려)과 사유 기록도
 * 여기에서 합니다.
 * 필요한 환경변수: 없음
 */

import { useState } from "react";
import type { ProposalDraft, UserDecision, Verdict } from "@/lib/types";
import { VERDICT_CLASS, VERDICT_KO } from "@/lib/format";

export function ProposalEditor({
  proposal,
  verdict,
  decision,
  onSectionChange,
  onToggleLock,
  onCopy,
  onDecide,
  children,
}: {
  proposal: ProposalDraft;
  verdict: Verdict;
  decision: UserDecision | null;
  onSectionChange: (key: string, body: string) => void;
  onToggleLock: (key: string) => void;
  onCopy: (text: string, label: string) => void;
  onDecide: (decision: UserDecision) => void;
  children?: React.ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const markdown = proposal.sections.map((section) => section.body).join("\n\n");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="section-label">제안 뼈대 초안</span>
        <button
          type="button"
          className="btn !h-6 !px-2 !text-[10.5px]"
          onClick={() => onCopy(markdown, "제안 뼈대 마크다운")}
        >
          마크다운 전체 복사
        </button>
      </div>
      <p className="text-[10.5px] leading-relaxed text-[#8294ab]">
        판정 근거와 추출 요건으로 채웠습니다. 문장은 초안이니 다듬어서 쓰세요. 직접 고친 섹션은 잠가 두어 필드를
        바꿔도 그대로 남습니다.
      </p>
      <div className="space-y-1.5">
        {proposal.sections.map((section) => (
          <article key={section.key} className="card-flat px-2.5 py-2">
            <header className="flex items-center justify-between gap-2">
              <h4 className="text-[12px] font-semibold text-[#e4edf9]">{section.title}</h4>
              <div className="flex items-center gap-1">
                {section.locked ? <span className="chip !text-[9.5px]">잠금</span> : null}
                <button
                  type="button"
                  className="btn !h-6 !px-1.5 !text-[10px]"
                  onClick={() => {
                    if (editing === section.key) {
                      onSectionChange(section.key, drafts[section.key] ?? section.body);
                      setEditing(null);
                    } else {
                      setDrafts((prev) => ({ ...prev, [section.key]: section.body }));
                      setEditing(section.key);
                    }
                  }}
                >
                  {editing === section.key ? "저장" : "편집"}
                </button>
                <button
                  type="button"
                  className="btn !h-6 !px-1.5 !text-[10px]"
                  onClick={() => onToggleLock(section.key)}
                  aria-pressed={section.locked}
                >
                  {section.locked ? "잠금 해제" : "잠금"}
                </button>
                <button
                  type="button"
                  className="btn !h-6 !px-1.5 !text-[10px]"
                  onClick={() => onCopy(section.body, `${section.title} 섹션`)}
                >
                  복사
                </button>
              </div>
            </header>
            {editing === section.key ? (
              <textarea
                value={drafts[section.key] ?? section.body}
                onChange={(event) => setDrafts((prev) => ({ ...prev, [section.key]: event.target.value }))}
                className="mt-1.5 h-40 w-full resize-y rounded-md border border-[rgba(120,145,180,0.3)] bg-[rgba(8,13,20,0.9)] p-2 font-mono text-[11px] leading-relaxed text-[#d6e3f2]"
                aria-label={`${section.title} 편집`}
              />
            ) : (
              <pre className="prose-doc mt-1 max-h-48 overflow-y-auto">
                {section.body.replace(/^##[^\n]*\n+/, "")}
              </pre>
            )}
          </article>
        ))}
      </div>
      {children}
      <DecisionPanel verdict={verdict} decision={decision} onDecide={onDecide} />
    </div>
  );
}

function DecisionPanel({
  verdict,
  decision,
  onDecide,
}: {
  verdict: Verdict;
  decision: UserDecision | null;
  onDecide: (decision: UserDecision) => void;
}) {
  const [action, setAction] = useState<UserDecision["action"]>(decision?.action ?? "approve");
  const [reason, setReason] = useState(decision?.reason ?? "");
  const saved = decision;

  return (
    <div className="card-flat px-2.5 py-2">
      <div className="flex items-center justify-between">
        <span className="section-label">판정 확정</span>
        <span className={VERDICT_CLASS[verdict.label]} aria-label={`현재 추천 판정 ${VERDICT_KO[verdict.label]}`}>
          추천 {VERDICT_KO[verdict.label]}
        </span>
      </div>
      <p className="mt-1 text-[10.5px] leading-relaxed text-[#8fa1b8]">
        엔진 결과는 추천입니다. 승인하면 연간 시뮬레이터에서 후보가 아닌 확정 건으로 들어갑니다.
      </p>
      <div className="mt-1.5 flex gap-1">
        {(
          [
            { key: "approve", label: "승인" },
            { key: "hold", label: "보류" },
            { key: "reject", label: "반려" },
          ] as const
        ).map((option) => (
          <button
            key={option.key}
            type="button"
            onClick={() => setAction(option.key)}
            aria-pressed={action === option.key}
            className={[
              "flex-1 rounded-md px-2 py-1 text-[11px] font-semibold transition min-h-[40px] sm:min-h-0",
              action === option.key
                ? "bg-[rgba(79,156,255,0.22)] text-[#c6e2ff] ring-1 ring-[rgba(79,156,255,0.55)]"
                : "bg-[rgba(29,41,60,0.6)] text-[#8fa1b8]",
            ].join(" ")}
          >
            {option.label}
          </button>
        ))}
      </div>
      <input
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="사유를 한 줄 남겨주세요."
        aria-label="판정 사유"
        className="field mt-1.5"
      />
      <button
        type="button"
        className="btn btn-primary mt-1.5 w-full !h-7 !text-[11px]"
        disabled={reason.trim().length === 0}
        onClick={() => onDecide({ action, reason: reason.trim() })}
      >
        결정 저장
      </button>
      {saved ? (
        <p className="mt-1 text-[10.5px] text-[#83d6ac]">
          {saved.action === "approve" ? "승인" : saved.action === "hold" ? "보류" : "반려"}로 기록했습니다. 사유:{" "}
          {saved.reason}
        </p>
      ) : null}
    </div>
  );
}
