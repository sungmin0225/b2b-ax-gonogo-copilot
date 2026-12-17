"use client";

/**
 * 이 파일이 하는 일
 * 화면 4의 프롬프트 4종 복사와 결과 붙여넣기 메모입니다. 앱이 판정 근거와 초안을 넣어 프롬프트를
 * 만들고 클립보드에 넣습니다. 외부 AI가 만든 결과는 참고 메모로만 남기고 판정과 점수는 바꾸지 않습니다.
 * 필요한 환경변수: 없음
 */

import { useState } from "react";
import type { AnalysisResult, Note, Rfp } from "@/lib/types";
import { PROMPT_LABELS, buildPrompt, type PromptModel, type PromptType } from "@/lib/engine/prompt";
import { company } from "@/lib/data/company";

const TYPES: PromptType[] = ["P1", "P2", "P3", "P4"];

export function PromptButtons({
  rfp,
  analysis,
  notes,
  onAddNote,
  onCopy,
}: {
  rfp: Rfp;
  analysis: AnalysisResult;
  notes: Note[];
  onAddNote: (note: Note) => void;
  onCopy: (text: string, label: string) => void;
}) {
  const [model, setModel] = useState<PromptModel>("claude");
  const [pasteType, setPasteType] = useState<PromptType>("P1");
  const [pasteBody, setPasteBody] = useState("");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="section-label">심화 프롬프트</span>
        <div className="flex gap-1">
          {(["claude", "gemini"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setModel(option)}
              aria-pressed={model === option}
              className={[
                "rounded-md px-2 py-0.5 text-[10.5px] font-semibold capitalize",
                model === option
                  ? "bg-[rgba(79,156,255,0.24)] text-[#c6e2ff] ring-1 ring-[rgba(79,156,255,0.5)]"
                  : "bg-[rgba(29,41,60,0.6)] text-[#8fa1b8]",
              ].join(" ")}
            >
              {option}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {TYPES.map((type) => (
          <button
            key={type}
            type="button"
            className="btn !h-7 !px-2 !text-[11px]"
            onClick={() => {
              const built = buildPrompt(type, model, { rfp, analysis, company });
              onCopy(built.text, `${PROMPT_LABELS[type]} 프롬프트`);
            }}
          >
            <span className="font-mono text-[10px] text-[#8fa1b8]">{type}</span>
            {PROMPT_LABELS[type]}
          </button>
        ))}
      </div>
      <p className="text-[10.5px] leading-relaxed text-[#7f8fa6]">
        프롬프트는 이메일과 전화번호를 [삭제됨]으로 바꾸고 조립합니다. 길이는 클로드 12,000자, 제미나이 8,000자를
        넘으면 공고 원문 대신 요건 요약을 넣습니다.
      </p>

      <details className="card-flat px-2.5 py-2">
        <summary className="cursor-pointer text-[11.5px] font-semibold text-[#c3d3e6]">
          결과 붙여넣기 (참고 메모 {notes.length}건)
        </summary>
        <div className="mt-2 space-y-1.5">
          <div className="flex gap-1">
            <select
              value={pasteType}
              onChange={(event) => setPasteType(event.target.value as PromptType)}
              aria-label="프롬프트 종류"
              className="field w-24"
            >
              {TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            <span className="chip capitalize">{model}</span>
          </div>
          <textarea
            value={pasteBody}
            onChange={(event) => setPasteBody(event.target.value)}
            placeholder="외부 AI가 만든 결과를 붙여넣으세요."
            className="h-16 w-full rounded-md border border-[rgba(120,145,180,0.24)] bg-[rgba(8,13,20,0.85)] p-2 text-[11px] text-[#dbe6f4]"
            aria-label="프롬프트 결과 붙여넣기"
          />
          <button
            type="button"
            className="btn w-full !h-7 !text-[11px]"
            disabled={pasteBody.trim().length === 0}
            onClick={() => {
              onAddNote({ promptType: pasteType, model, seq: notes.length + 1, body: pasteBody.trim() });
              setPasteBody("");
            }}
          >
            참고 메모로 저장
          </button>
          <p className="text-[10.5px] text-[#8fa1b8]">
            외부 AI가 만든 참고 내용입니다. 판정과 점수에는 반영되지 않습니다.
          </p>
          {notes.length > 0 ? (
            <ul className="max-h-32 space-y-1 overflow-y-auto">
              {notes.map((note) => (
                <li key={`${note.promptType}-${note.seq}`} className="rounded bg-[rgba(9,14,22,0.7)] p-1.5 text-[10.5px] text-[#a9bacf]">
                  <span className="font-mono text-[9.5px] text-[#7f93ad]">
                    {note.promptType} / {note.model} / #{note.seq}
                  </span>
                  <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap">{note.body}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
    </div>
  );
}
