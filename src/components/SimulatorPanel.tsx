"use client";

/**
 * 이 파일이 하는 일
 * 화면 우측의 접이식 연간 시뮬레이터 패널입니다. 확정 매출, 가중 파이프라인, 목표 대비 달성률,
 * 후보 포함 토글, 판정별 수주 확률, 팀원별 월 부하, 조합 추천을 보여줍니다.
 * 승인한 건은 가중에서 빠져 확정 매출로 이동하며, 후보 포함을 해제하면 확정 매출과 부하 계산에서도 빠집니다.
 * 열리면 불투명 패널과 반투명 백드롭을 겹치고, 바깥 클릭이나 Esc로 닫습니다.
 * 필요한 환경변수: 없음
 */

import { useEffect } from "react";
import type { SimulationCandidate, SimulationResult } from "@/lib/types";
import { LoadHeatmap } from "@/components/LoadHeatmap";
import { pct } from "@/lib/format";

export function SimulatorPanel({
  open,
  onToggle,
  result,
  candidates,
  onToggleCandidate,
  defaults,
  onDefaultsChange,
}: {
  open: boolean;
  onToggle: () => void;
  result: SimulationResult;
  candidates: SimulationCandidate[];
  onToggleCandidate: (rfpId: string) => void;
  defaults: { GO: number; CONDITIONAL: number; NO_GO: number };
  onDefaultsChange: (next: { GO: number; CONDITIONAL: number; NO_GO: number }) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onToggle();
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onToggle]);

  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-30 bg-black/50"
          aria-hidden="true"
          onClick={onToggle}
        />
      ) : null}
      <aside
        id="simulator-panel"
        role="dialog"
        aria-modal={open ? "true" : undefined}
        aria-label="연간 입찰 시뮬레이터"
        aria-hidden={!open}
        className={[
          "fixed right-0 top-[31px] z-40 h-[calc(100%-31px)] w-full overflow-y-auto overscroll-contain border-l border-[rgba(120,145,180,0.25)] bg-[#0a1018] p-3 shadow-[0_0_60px_rgba(0,0,0,0.6)] transition-transform duration-200 sm:w-[400px]",
          open ? "translate-x-0" : "translate-x-full",
        ].join(" ")}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-bold text-[#e6eefb]">연간 입찰 시뮬레이터</h2>
          <button type="button" className="btn !h-9 !px-3 !text-[11.5px] sm:!h-6 sm:!px-2 sm:!text-[10.5px]" onClick={onToggle}>
            닫기
          </button>
        </div>
        <p className="mb-1 mt-0.5 text-[10.5px] leading-relaxed text-[#7f8fa6]">
          2026년 목표 24.0억, 확정 9.6억 기준입니다. 후보 토글과 승인 상태가 바로 반영됩니다.
        </p>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          {[
            { label: "확정 매출", value: `${result.confirmedRevenue.toFixed(2)}억`, sub: `달성 ${pct(result.achievement.confirmed)}` },
            { label: "가중 파이프라인", value: `${result.weightedPipeline.toFixed(2)}억`, sub: `가중 달성 ${pct(result.achievement.weighted)}` },
            { label: "가중 마진", value: `${result.weightedMargin.toFixed(2)}억`, sub: "미승인 후보 기준" },
            { label: "잔여 갭", value: `${result.remainingGap.toFixed(2)}억`, sub: `필요 후보 ${result.requiredNewBudget.toFixed(2)}억` },
          ].map((item) => (
            <div key={item.label} className="card-flat px-2 py-1.5">
              <p className="text-[10px] text-[#8fa1b8]">{item.label}</p>
              <p className="text-[14px] font-semibold tnum text-[#eaf2ff]">{item.value}</p>
              <p className="text-[9.5px] text-[#71839a]">{item.sub}</p>
            </div>
          ))}
        </div>

        <div className="mt-2">
          <div className="flex items-center justify-between">
            <span className="section-label">수주 확률</span>
            <span className="text-[9.5px] text-[#71839a]">5%p 단위</span>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-1">
            {(
              [
                { key: "GO", label: "Go", min: 20, max: 70 },
                { key: "CONDITIONAL", label: "조건부", min: 5, max: 40 },
                { key: "NO_GO", label: "No-Go", min: 0, max: 0 },
              ] as const
            ).map((option) => (
              <label key={option.key} className="card-flat px-1.5 py-1 text-[10px] text-[#8fa1b8]">
                {option.label}
                <input
                  type="number"
                  step={5}
                  min={option.min}
                  max={option.max}
                  value={defaults[option.key]}
                  disabled={option.key === "NO_GO"}
                  onChange={(event) => {
                    const value = Math.max(option.min, Math.min(option.max, Number(event.target.value)));
                    onDefaultsChange({ ...defaults, [option.key]: value });
                  }}
                  aria-label={`${option.label} 기본 수주 확률`}
                  className="field mt-0.5 !h-9 !text-[11.5px] text-right tnum sm:!h-6 sm:!text-[11px]"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="mt-2">
          <span className="section-label">후보 6건</span>
          <ul className="mt-1 space-y-0.5">
            {candidates.map((candidate) => (
              <li key={candidate.rfpId} className="flex min-h-[36px] items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={candidate.included}
                  onChange={() => onToggleCandidate(candidate.rfpId)}
                  aria-label={`${candidate.rfpId} 후보 포함`}
                  className="h-[18px] w-[18px] shrink-0 accent-[#4f9cff] sm:h-3 sm:w-3"
                />
                <span className="font-mono text-[10px] text-[#7f93ad]">{candidate.rfpId}</span>
                <span className="text-[#a9bad0]">
                  {candidate.verdict === "GO" ? "Go" : candidate.verdict === "CONDITIONAL" ? "조건부" : "No-Go"}
                </span>
                <span className="ml-auto text-[10px] text-[#71839a] tnum">
                  {candidate.approved
                    ? candidate.included
                      ? "확정"
                      : "확정(제외)"
                    : `${candidate.probability}%`}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-2">
          <div className="flex items-center justify-between">
            <span className="section-label">팀원별 월 부하</span>
            <span className="text-[9.5px] text-[#e0a97a] tnum">초과 {result.overloadMM.toFixed(1)}MM</span>
          </div>
          <LoadHeatmap load={result.load} overloads={result.overloads} />
        </div>

        <div className="mt-2">
          <span className="section-label">조합 추천</span>
          <table className="table !text-[10.5px]">
            <caption className="sr-only">후보 조합 추천</caption>
            <thead>
              <tr>
                <th scope="col">조합</th>
                <th scope="col" className="text-right">예산</th>
                <th scope="col" className="text-right">마진율</th>
                <th scope="col" className="text-right">초과</th>
              </tr>
            </thead>
            <tbody>
              {result.recommendations.map((rec, index) => (
                <tr key={rec.combo.join("-")}>
                  <td>
                    <span className="mr-1 font-mono text-[9px] text-[#7f93ad]">{index + 1}</span>
                    {rec.combo.join(" + ")}
                  </td>
                  <td className="text-right tnum">{rec.budget.toFixed(2)}억</td>
                  <td className="text-right tnum">{pct(rec.marginRate)}</td>
                  <td className={`text-right tnum ${rec.overloaded ? "text-[#f4a1a1]" : "text-[#83d6ac]"}`}>
                    {rec.overloadMM.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[10px] leading-relaxed text-[#8294ab]">{result.emptySlotNote}</p>
        </div>
      </aside>
    </>
  );
}
