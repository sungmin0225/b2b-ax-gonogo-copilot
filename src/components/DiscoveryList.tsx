"use client";

/**
 * 이 파일이 하는 일
 * 화면 3의 디스커버리 질문 목록입니다. 우선순위 순 질문 10개를 보여주고, 체크한 질문만
 * 메일 본문 형태로 복사합니다. 연결 요건과 확인 목적을 함께 표시합니다.
 * 필요한 환경변수: 없음
 */

import { useState } from "react";
import type { DiscoveryQuestion } from "@/lib/types";

const PRIORITY_CLASS: Record<string, string> = {
  상: "bg-[rgba(184,58,58,0.2)] text-[#f4a1a1]",
  중: "bg-[rgba(194,129,26,0.2)] text-[#f0c179]",
  하: "bg-[rgba(91,106,128,0.3)] text-[#bcc8d8]",
};

export function DiscoveryList({
  questions,
  client,
  onCopy,
}: {
  questions: DiscoveryQuestion[];
  client: string;
  onCopy: (text: string, label: string) => void;
}) {
  const [selected, setSelected] = useState<string[]>(questions.slice(0, 4).map((q) => q.id));

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const copySelected = () => {
    const chosen = questions.filter((q) => selected.includes(q.id));
    const body = [
      `${client} 담당자님께`,
      "",
      "안녕하세요. 사업 참여를 검토하며 확인이 필요한 항목을 정리했습니다.",
      "아래 내용에 대해 알려주시면 검토에 반영하겠습니다.",
      "",
      ...chosen.map((q, index) => `${index + 1}. ${q.text}`),
      "",
      "확인 부탁드립니다. 감사합니다.",
    ].join("\n");
    onCopy(body, `질문 ${chosen.length}개를 메일 본문으로`);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="section-label">디스커버리 질문</span>
        <span className="text-[10.5px] text-[#7f8fa6]">우선순위 순 최대 10개</span>
      </div>
      <ol className="space-y-1">
        {questions.map((question, index) => (
          <li key={question.id} className="flex gap-1.5">
            <input
              type="checkbox"
              checked={selected.includes(question.id)}
              onChange={() => toggle(question.id)}
              aria-label={`${question.id} 질문 선택`}
              className="mt-1.5 h-3 w-3 shrink-0 accent-[#4f9cff]"
            />
            <div className="min-w-0">
              <p className="text-[11.5px] leading-snug text-[#d6e2f1]">
                <span className="mr-1 font-mono text-[10px] text-[#7f93ad]">{index + 1}.</span>
                {question.text}
              </p>
              <p className="flex flex-wrap items-center gap-1 text-[10px] text-[#7f93ad]">
                <span className={`rounded px-1 py-[1px] font-semibold ${PRIORITY_CLASS[question.priority]}`}>
                  {question.priority}
                </span>
                <span>{question.purpose}</span>
                {question.linkedRequirement ? <span className="font-mono">{question.linkedRequirement}</span> : null}
                <span>/ {question.contact}</span>
              </p>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" className="btn w-full" onClick={copySelected} disabled={selected.length === 0}>
        선택한 질문 {selected.length}개 복사
      </button>
    </div>
  );
}
