/**
 * 이 파일이 하는 일
 * 6.9 리소스 충돌 계산입니다. 확정 사업(K-01) 투입을 포함한 월별 부하를 합산하고,
 * 선택 후보 조합에서 기본 가용 공수를 넘는 칸을 찾아냅니다. 단건 판정의 S3 계산에 쓰는
 * 여유 공수 프로필도 여기에서 만듭니다.
 * 필요한 환경변수: 없음
 */

import type { Allocation, ConfirmedProject, CostPlan, OverloadCell, Staff } from "@/lib/types";
import { round1 } from "@/lib/engine/cost";

export interface LoadResult {
  load: Record<string, number[]>;
  overloads: OverloadCell[];
  overloadMM: number;
  excessByStaff: Record<string, number>;
}

export interface ResourceProfile {
  h: number;
  hasAllocation: boolean;
  overloadMM: number;
  unavailableCount: number;
  generalMax: number;
}

export function confirmedMonthly(confirmed: ConfirmedProject[], staff: Staff[]): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  for (const s of staff) if (s.conflictCheck) map[s.id] = new Array(12).fill(0);
  for (const project of confirmed) {
    for (const a of project.allocations) {
      const arr = map[a.staffId];
      if (!arr) continue;
      for (const m of a.months) {
        if (m >= 1 && m <= 12) arr[m - 1] = round1(arr[m - 1] + a.mm);
      }
    }
  }
  return map;
}

/** 1월~12월 부하 배열에 계획 투입을 더합니다 (다음 해 13~15월은 2026년 부하에서 제외) */
function addPlan(load: Record<string, number[]>, plan: CostPlan) {
  for (const a of plan.allocations) {
    const arr = load[a.staffId];
    if (!arr) continue;
    for (const m of a.months) {
      if (m >= 1 && m <= 12) arr[m - 1] = round1(arr[m - 1] + a.mm);
    }
  }
}

export function detectConflicts(
  plans: CostPlan[],
  staff: Staff[],
  confirmed: ConfirmedProject[],
): LoadResult {
  const load = confirmedMonthly(confirmed, staff);
  for (const plan of plans) addPlan(load, plan);

  const overloads: OverloadCell[] = [];
  const excessByStaff: Record<string, number> = {};
  let overloadMM = 0;

  for (const s of staff) {
    if (!s.conflictCheck) continue;
    const arr = load[s.id] ?? new Array(12).fill(0);
    excessByStaff[s.id] = 0;
    for (let m = 1; m <= 12; m += 1) {
      const capacity = s.monthlyCapacity[m - 1];
      const excess = round1(Math.max(0, arr[m - 1] - capacity));
      if (excess > 0) {
        overloads.push({ staffId: s.id, month: m, excess });
        excessByStaff[s.id] = round1(excessByStaff[s.id] + excess);
        overloadMM = round1(overloadMM + excess);
      }
    }
  }

  return { load, overloads, overloadMM, excessByStaff };
}

/** 월 인덱스 배열(1~15)로 기간을 표현합니다 */
export function periodMonths(start: string, end: string): number[] {
  const [sy, sm] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const months: number[] = [];
  let cursor = sm + (sy - 2026) * 12;
  const last = em + (ey - 2026) * 12;
  while (cursor <= last && months.length < 36) {
    months.push(cursor);
    cursor += 1;
  }
  return months;
}

/**
 * 단건 판정용 리소스 프로필. K-01 투입을 뺀 잔여 가용 공수에서 계획 투입을 뺀 여유의
 * 최솟값(h), 초과 MM, 투입 불가 달 건수, 일반 인력 최대 월 수요를 계산합니다.
 */
export function resourceProfile(
  allocations: Allocation[],
  staff: Staff[],
  confirmed: ConfirmedProject[],
  months: number[],
): ResourceProfile {
  const confirmedMap = confirmedMonthly(confirmed, staff);
  const core = staff.filter((s) => s.conflictCheck);
  const coreIds = new Set(core.map((s) => s.id));

  let h = Number.POSITIVE_INFINITY;
  let overloadMM = 0;
  let generalMax = 0;
  const generalByMonth = new Array(12).fill(0);
  const usedCore = new Set<string>();

  for (const a of allocations) {
    if (a.staffId === "G") {
      for (const m of a.months) {
        if (m >= 1 && m <= 12) generalByMonth[m - 1] = round1(generalByMonth[m - 1] + a.mm);
      }
      continue;
    }
    if (!coreIds.has(a.staffId)) continue;
    usedCore.add(a.staffId);
    const member = core.find((s) => s.id === a.staffId)!;
    for (const m of a.months) {
      if (m < 1 || m > 12) continue;
      const residual = round1(member.monthlyCapacity[m - 1] - (confirmedMap[a.staffId]?.[m - 1] ?? 0));
      const headroom = round1(residual - a.mm);
      h = Math.min(h, headroom);
      if (headroom < 0) overloadMM = round1(overloadMM + Math.abs(headroom));
    }
  }

  for (let m = 0; m < 12; m += 1) generalMax = Math.max(generalMax, generalByMonth[m]);

  let unavailableCount = 0;
  for (const id of usedCore) {
    const member = core.find((s) => s.id === id)!;
    if (member.unavailableMonths.some((m) => months.includes(m))) unavailableCount += 1;
  }

  return {
    h: Number.isFinite(h) ? h : 1,
    hasAllocation: usedCore.size > 0,
    overloadMM,
    unavailableCount,
    generalMax,
  };
}
