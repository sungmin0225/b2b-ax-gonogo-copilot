"use client";

/**
 * 이 파일이 하는 일
 * 화면 2의 조건 해소 시나리오 비교입니다. Conditional Go일 때만 나타나며 기본안과 조건안의
 * 최종 점수, 마진율, 판정을 나란히 보여줍니다.
 * 필요한 환경변수: 없음
 */

import type { ConditionScenario, Verdict } from "@/lib/types";
import { VERDICT_CLASS, VERDICT_KO, pct } from "@/lib/format";

export function ScenarioCompare({
  verdict,
  baseFinal,
  baseMarginRate,
}: {
  verdict: Verdict;
  baseFinal: number;
  baseMarginRate: number;
}) {
  if (verdict.conditions.length === 0) return null;
  const rows: (ConditionScenario & { base?: boolean })[] = [
    { label: "기본안 (현재 계획)", finalScore: baseFinal, marginRate: baseMarginRate, verdict: verdict.label, note: "지금 화면의 판정입니다.", base: true },
    ...verdict.conditions,
  ];
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="section-label">조건 해소 시나리오</span>
        <span className="text-[10.5px] text-[#7f8fa6]">조건을 해소했다고 가정한 비교입니다</span>
      </div>
      <table className="table">
        <caption className="sr-only">조건 해소 시나리오 비교</caption>
        <thead>
          <tr>
            <th scope="col">시나리오</th>
            <th scope="col" className="text-right">최종 점수</th>
            <th scope="col" className="text-right">마진율</th>
            <th scope="col">판정</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={row.base ? "bg-[rgba(45,62,88,0.25)]" : ""}>
              <td className="text-[11.5px]">
                <span className="text-[#dbe6f4]">{row.label}</span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-[#8294ab]">{row.note}</span>
              </td>
              <td className="text-right text-[12px] font-semibold tnum">{row.finalScore}</td>
              <td className="text-right text-[12px] tnum">{pct(row.marginRate)}</td>
              <td>
                <span className={`${VERDICT_CLASS[row.verdict]} !px-2 !py-0.5 !text-[10.5px]`}>
                  {VERDICT_KO[row.verdict]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
