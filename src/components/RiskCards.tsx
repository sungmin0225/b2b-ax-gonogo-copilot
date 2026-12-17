"use client";

/**
 * 이 파일이 하는 일
 * 화면 3의 리스크 카드 목록입니다. 적용된 리스크 태그를 칩으로 보여주고, 카드마다 발생 가능성,
 * 영향도, 대응 방안, 담당, 발동 조항을 적습니다. 감점 합계도 함께 표시합니다.
 * 필요한 환경변수: 없음
 */

import type { RiskTag } from "@/lib/types";

export function RiskCards({ risks, penalty }: { risks: RiskTag[]; penalty: number }) {
  if (risks.length === 0) {
    return (
      <p className="card-flat px-2.5 py-3 text-[11.5px] text-[#9db0c7]">
        적용된 리스크 태그가 없습니다. 납기, 계약 조건, 인력 조건에서 걸리는 항목이 없습니다.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        {risks.map((risk) => (
          <span key={risk.id} className="chip">
            <span className="font-mono text-[10px] text-[#8fa1b8]">{risk.id}</span>
            {risk.name}
            <span className="text-[#e0a97a]">−{risk.penalty}</span>
          </span>
        ))}
        <span className="ml-auto text-[11px] text-[#8fa1b8]">
          감점 합계 <span className="font-semibold text-[#e7b183] tnum">−{penalty}</span>
        </span>
      </div>
      <div className="space-y-1.5">
        {risks.map((risk) => (
          <article key={risk.id} className="card-flat px-2.5 py-2">
            <header className="flex items-center justify-between gap-2">
              <h4 className="text-[12.5px] font-semibold text-[#e4edf9]">{risk.name}</h4>
              <span className="text-[10.5px] text-[#e0a97a] tnum">−{risk.penalty}</span>
            </header>
            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-[#8fa1b8]">
              <span className="chip">가능성 {risk.likelihood}</span>
              <span className="chip">영향도 {risk.impact}</span>
              <span className="chip">{risk.owner}</span>
              <span className="text-[#7f93ad]">{risk.clauseRef}</span>
            </div>
            <p className="mt-1 text-[11.5px] leading-snug text-[#c4d3e5]">{risk.response}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
