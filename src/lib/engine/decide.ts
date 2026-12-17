/**
 * 이 파일이 하는 일
 * 판정 규칙 1~3을 적용 순서대로 실행합니다. 해소 불가 필수 요건이 있으면 점수와 무관하게 No-Go,
 * 해소 가능한 갭이나 리소스 초과가 있으면 최대 Conditional Go, 그 외에는 최종 점수 구간으로 판정합니다.
 * 결과는 '추천 판정'이며 사용자 결정은 화면 4에서 따로 남깁니다.
 * 필요한 환경변수: 없음
 */

import type { Requirement, ScoreBreakdown, Verdict, VerdictLabel } from "@/lib/types";

export interface DecideInput {
  requirements: Requirement[];
  scores: ScoreBreakdown;
  overloadMM: number;
}

export interface VerdictCore {
  label: VerdictLabel;
  rule: 1 | 2 | 3 | null;
  blockingCount: number;
  resolvableGaps: string[];
  overloadMM: number;
  summary: string;
}

function gapText(requirements: Requirement[], ids: string[]): string {
  const labels = requirements.filter((r) => ids.includes(r.id)).map((r) => r.label);
  return labels.length > 0 ? labels.join(", ") : "요건 갭";
}

export function buildSummary(
  label: VerdictLabel,
  final: number,
  rule: 1 | 2 | 3 | null,
  requirements: Requirement[],
  blockingCount: number,
  resolvableGaps: string[],
  overloadMM: number,
): string {
  const gapLabel = gapText(requirements, resolvableGaps);
  if (label === "HOLD") return "필수 항목이 비어 있어 판정을 보류했습니다.";
  if (rule === 1) {
    return `해소할 수 없는 필수 요건 ${blockingCount}개로 참여가 어렵습니다. 최종 ${final}점.`;
  }
  if (rule === 2) {
    const parts: string[] = [];
    if (resolvableGaps.length > 0) parts.push(`${gapLabel} 조건`);
    if (overloadMM > 0) parts.push(`핵심 인력 초과 ${overloadMM.toFixed(1)}MM`);
    const reason = parts.join(", ");
    if (final >= 70) {
      return `점수는 Go 구간이지만 ${reason} 때문에 조건부로 묶였습니다. 최종 ${final}점.`;
    }
    return `${reason}가 있어 최대 Conditional Go입니다. 최종 ${final}점.`;
  }
  if (label === "GO") {
    return `필수 요건과 리소스가 조건 안에 있어 Go입니다. 최종 ${final}점.`;
  }
  if (label === "CONDITIONAL") {
    return `최종 ${final}점으로 조건부 참여 구간입니다.`;
  }
  return `최종 ${final}점으로 참여 기준에 미달합니다.`;
}

export function decide(input: DecideInput): VerdictCore {
  const { requirements, scores, overloadMM } = input;
  const blocking = requirements.filter((r) => r.mandatory && r.status === "gapBlocking");
  const resolvable = requirements.filter((r) => r.mandatory && r.status === "gapResolvable");
  const blockingCount = blocking.length;
  const resolvableGaps = resolvable.map((r) => r.id);
  const final = scores.final;

  if (blockingCount > 0) {
    return {
      label: "NO_GO",
      rule: 1,
      blockingCount,
      resolvableGaps,
      overloadMM,
      summary: buildSummary("NO_GO", final, 1, requirements, blockingCount, resolvableGaps, overloadMM),
    };
  }

  if (resolvableGaps.length > 0 || overloadMM > 0) {
    if (final < 50) {
      return {
        label: "NO_GO",
        rule: 2,
        blockingCount,
        resolvableGaps,
        overloadMM,
        summary: buildSummary("NO_GO", final, 2, requirements, blockingCount, resolvableGaps, overloadMM),
      };
    }
    return {
      label: "CONDITIONAL",
      rule: 2,
      blockingCount,
      resolvableGaps,
      overloadMM,
      summary: buildSummary("CONDITIONAL", final, 2, requirements, blockingCount, resolvableGaps, overloadMM),
    };
  }

  const label: VerdictLabel = final >= 70 ? "GO" : final >= 50 ? "CONDITIONAL" : "NO_GO";
  return {
    label,
    rule: 3,
    blockingCount,
    resolvableGaps,
    overloadMM,
    summary: buildSummary(label, final, 3, requirements, blockingCount, resolvableGaps, overloadMM),
  };
}

export const VERDICT_LABEL_KO: Record<VerdictLabel, string> = {
  GO: "Go",
  CONDITIONAL: "Conditional Go",
  NO_GO: "No-Go",
  HOLD: "판정 보류",
};

export function emptyVerdict(summary: string): Verdict {
  return {
    label: "HOLD",
    rule: null,
    summary,
    blockingCount: 0,
    resolvableGaps: [],
    overloadMM: 0,
    conditions: [],
    userDecision: null,
  };
}
