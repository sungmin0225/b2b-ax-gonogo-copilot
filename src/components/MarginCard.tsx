"use client";

/**
 * 이 파일이 하는 일
 * 화면 2의 마진 카드입니다. 예산, 원가, 마진, 마진율과 원가 분해(직접 인건비, 간접비, 외주와 경비)를
 * 보여주고 투찰률 100, 95, 90%를 눌러 마진이 어떻게 바뀌는지 확인하게 합니다.
 * 마진율이 40%를 넘거나 10% 아래면 경고 문구를 함께 표시합니다.
 * 필요한 환경변수: 없음
 */

import type { CostPlan } from "@/lib/types";
import { eok, manwon, pct } from "@/lib/format";

export function MarginCard({
  cost,
  bidRate,
  onBidRate,
}: {
  cost: CostPlan;
  bidRate: number;
  onBidRate: (rate: number) => void;
}) {
  const scenario = cost.bidScenarios.find((s) => s.rate === bidRate) ?? cost.bidScenarios[0];
  const warning =
    scenario.marginRate > 40
      ? "투입 계획이 과소 추정됐을 수 있습니다."
      : scenario.marginRate < 10
        ? "이 투찰률에서는 남는 게 거의 없습니다."
        : null;

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: "예산", value: eok(scenario.revenue) },
          { label: "원가", value: eok(scenario.cost) },
          { label: "마진", value: eok(scenario.margin) },
          { label: "마진율", value: pct(scenario.marginRate) },
        ].map((item) => (
          <div key={item.label} className="card-flat px-2 py-1.5">
            <p className="text-[10.5px] text-[#8fa1b8]">{item.label}</p>
            <p className="mt-0.5 text-[13.5px] font-semibold tnum text-[#e8f1ff]">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-1">
        <span className="mr-1 text-[10.5px] text-[#8fa1b8]">투찰률</span>
        {[100, 95, 90].map((rate) => (
          <button
            key={rate}
            type="button"
            onClick={() => onBidRate(rate)}
            aria-pressed={bidRate === rate}
            className={[
              "rounded-md px-2.5 py-0.5 text-[11px] font-semibold tnum transition min-h-[36px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:px-2",
              bidRate === rate
                ? "bg-[rgba(79,156,255,0.24)] text-[#c6e2ff] ring-1 ring-[rgba(79,156,255,0.55)]"
                : "bg-[rgba(29,41,60,0.6)] text-[#8fa1b8] hover:text-[#c9d8ea]",
            ].join(" ")}
          >
            {rate}%
          </button>
        ))}
        <span className="ml-auto text-[10.5px] text-[#7f8fa6]">총 {cost.totalMM.toFixed(1)}MM</span>
      </div>

      <table className="table">
        <caption className="sr-only">원가 분해</caption>
        <tbody>
          <tr>
            <td className="text-[#9db0c7]">직접 인건비</td>
            <td className="text-right tnum">{manwon(cost.laborCost)}</td>
          </tr>
          <tr>
            <td className="text-[#9db0c7]">간접비 15%</td>
            <td className="text-right tnum">{manwon(cost.overhead)}</td>
          </tr>
          <tr>
            <td className="text-[#9db0c7]">외주와 경비</td>
            <td className="text-right tnum">{manwon(cost.externalCost)}</td>
          </tr>
          <tr>
            <td className="font-semibold text-[#dbe6f4]">원가 합계</td>
            <td className="text-right font-semibold tnum text-[#eaf2ff]">{manwon(scenario.cost)}</td>
          </tr>
        </tbody>
      </table>

      {cost.externals.length > 0 ? (
        <ul className="space-y-0.5 text-[10.5px] text-[#8c9eb5]">
          {cost.externals.map((external) => (
            <li key={external.label}>
              {external.label}: {manwon(external.amount)}
              {external.kind === "revenueShare" && external.rate
                ? ` (매출의 ${Math.round(external.rate * 100)}%로 재계산)`
                : ""}
            </li>
          ))}
        </ul>
      ) : null}

      {warning ? (
        <p className="rounded-md border border-[rgba(214,158,46,0.45)] bg-[rgba(214,158,46,0.1)] px-2 py-1 text-[11px] text-[#ecc887]">
          {warning}
        </p>
      ) : null}
    </div>
  );
}
