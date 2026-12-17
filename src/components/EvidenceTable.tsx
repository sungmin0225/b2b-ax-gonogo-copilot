"use client";

/**
 * 이 파일이 하는 일
 * 화면 2의 축별 근거 표입니다. 축, 세부 항목, 공고 조항, 회사 데이터 수치, 차이, 점수를
 * 한 줄씩 보여줘 판정 근거를 문서 단위로 확인할 수 있게 합니다.
 * 필요한 환경변수: 없음
 */

import type { ScoreDetail } from "@/lib/types";

export function EvidenceTable({ details }: { details: ScoreDetail[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <caption className="sr-only">축별 판정 근거</caption>
        <thead>
          <tr>
            <th scope="col">축</th>
            <th scope="col">세부 항목</th>
            <th scope="col">공고 조항</th>
            <th scope="col">회사 데이터</th>
            <th scope="col">차이</th>
            <th scope="col" className="text-right">
              점수
            </th>
          </tr>
        </thead>
        <tbody>
          {details.map((row, index) => (
            <tr key={`${row.item}-${index}`}>
              <td className="hidden whitespace-nowrap text-[11px] text-[#93a5bc] sm:table-cell">{row.axis}</td>
              <td className="min-w-[110px] text-[11.5px]">{row.item}</td>
              <td className="hidden min-w-[96px] text-[11px] text-[#a9bad0] sm:table-cell">{row.clauseRef}</td>
              <td className="min-w-[130px] text-[11px] text-[#c7d5e6]">{row.companyValue}</td>
              <td className="hidden min-w-[86px] text-[11px] text-[#d9b47a] sm:table-cell">{row.gap}</td>
              <td className="whitespace-nowrap text-right text-[11px] font-semibold tnum">{row.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
