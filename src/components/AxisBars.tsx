"use client";

/**
 * 이 파일이 하는 일
 * 화면 2의 4축 점수 막대입니다. 수익성 15점, 역량과 레퍼런스 65점, 리소스 20점,
 * 리스크 감점 0~−20점을 가로 막대로 보여주고 획득 점수와 만점을 함께 적습니다.
 * 필요한 환경변수: 없음
 */

import type { AxisScores } from "@/lib/types";

const AXES = [
  { key: "profit", label: "수익성과 예상 마진", max: 15, tone: "bg-[#2f9e6a]" },
  { key: "capability", label: "역량과 레퍼런스 적합도", max: 65, tone: "bg-[#4f9cff]" },
  { key: "resource", label: "리소스 충돌", max: 20, tone: "bg-[#b98ded]" },
  { key: "risk", label: "납기와 요구사항 리스크", max: -20, tone: "bg-[#c76a4b]" },
] as const;

export function AxisBars({ axis }: { axis: AxisScores }) {
  return (
    <div className="space-y-1.5">
      {AXES.map((item) => {
        const value = axis[item.key];
        const magnitude = item.key === "risk" ? Math.abs(value) : value;
        const total = Math.abs(item.max);
        const width = Math.min(100, Math.round((magnitude / total) * 100));
        return (
          <div key={item.key} className="grid grid-cols-[150px_1fr_58px] items-center gap-2">
            <span className="truncate text-[11px] text-[#a7b7cc]">{item.label}</span>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-[rgba(45,62,88,0.6)]"
              role="img"
              aria-label={`${item.label} ${value}점, 만점 ${total}점`}
            >
              <div className={`h-full rounded-full ${item.tone}`} style={{ width: `${width}%` }} />
            </div>
            <span className="text-right text-[11px] tnum text-[#d5e1f0]">
              {item.key === "risk" ? `${value}` : value} <span className="text-[#71839a]">/ {total}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
