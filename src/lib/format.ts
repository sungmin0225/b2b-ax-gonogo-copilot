/**
 * 이 파일이 하는 일
 * 화면 표시용 숫자와 라벨 형식을 한 곳에 모읍니다. 금액은 만 원 단위 데이터를 억 단위 문자열로,
 * 확률과 마진율은 소수 두 자리로 표시합니다.
 * 필요한 환경변수: 없음
 */

import type { VerdictLabel } from "@/lib/types";

export function eok(manwon: number): string {
  return `${(manwon / 10000).toFixed(2)}억`;
}

export function wonOrEok(manwon: number): string {
  if (manwon >= 10000) return `${(manwon / 10000).toFixed(2)}억`;
  return `${manwon.toLocaleString()}만`;
}

export function manwon(value: number): string {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}만`;
}

export function pct(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}

export function mm(value: number): string {
  return `${value.toFixed(1)}MM`;
}

export const VERDICT_KO: Record<VerdictLabel, string> = {
  GO: "Go",
  CONDITIONAL: "Conditional Go",
  NO_GO: "No-Go",
  HOLD: "판정 보류",
};

export const VERDICT_CLASS: Record<VerdictLabel, string> = {
  GO: "badge badge-go",
  CONDITIONAL: "badge badge-conditional",
  NO_GO: "badge badge-nogo",
  HOLD: "badge badge-hold",
};

export const STATUS_KO: Record<string, string> = {
  met: "충족",
  gapResolvable: "해소 가능 갭",
  gapBlocking: "해소 불가 갭",
  unknown: "판정 보류",
};

export function monthName(month: number): string {
  return `${month}월`;
}

export function weekday(iso: string): string {
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return days[date.getUTCDay()];
}
