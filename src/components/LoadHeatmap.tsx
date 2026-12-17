"use client";

/**
 * 이 파일이 하는 일
 * 연간 시뮬레이터의 팀원별 월 부하 히트맵입니다. A~D의 12개월 부하를 색으로 보여주고,
 * 기본 가용 공수를 넘으면 빨강, 투입 불가 달은 빗금으로 표시합니다. 색만으로 구분하지 않도록
 * 값과 초과 표시를 글자로 함께 적습니다.
 * 필요한 환경변수: 없음
 */

import type { OverloadCell } from "@/lib/types";
import { staff } from "@/lib/data/staff";

export function LoadHeatmap({
  load,
  overloads,
}: {
  load: Record<string, number[]>;
  overloads: OverloadCell[];
}) {
  const core = staff.filter((s) => s.conflictCheck);
  const cells = new Map(overloads.map((o) => [`${o.staffId}-${o.month}`, o.excess]));

  return (
    <div className="overflow-x-auto">
      <table className="table !text-[10px]">
        <caption className="sr-only">팀원별 월 부하 히트맵</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 bg-[rgba(12,18,28,0.95)]">팀원</th>
            {Array.from({ length: 12 }, (_, i) => (
              <th key={i} scope="col" className="!px-1 text-center">
                {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {core.map((member) => {
            const row = load[member.id] ?? new Array(12).fill(0);
            return (
              <tr key={member.id}>
                <th
                  scope="row"
                  className="sticky left-0 bg-[rgba(12,18,28,0.95)] !py-1 text-left text-[10.5px] font-semibold text-[#cfdcec]"
                >
                  {member.id}
                </th>
                {row.map((value, index) => {
                  const month = index + 1;
                  const capacity = member.monthlyCapacity[index];
                  const excess = cells.get(`${member.id}-${month}`) ?? 0;
                  const blocked = capacity === 0;
                  const ratio = blocked ? 2 : value / capacity;
                  const cls = blocked
                    ? "heat-blocked"
                    : excess > 0
                      ? "heat-over"
                      : ratio <= 0.8
                        ? "heat-0"
                        : "heat-1";
                  return (
                    <td
                      key={month}
                      className={`!px-0.5 !py-1 text-center tnum ${cls}`}
                      title={`${member.id} ${month}월 부하 ${value.toFixed(1)}MM / 가용 ${capacity.toFixed(1)}MM${
                        excess > 0 ? ` (초과 ${excess.toFixed(1)}MM)` : ""
                      }`}
                    >
                      {blocked ? "×" : value === 0 ? "–" : value.toFixed(1)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
