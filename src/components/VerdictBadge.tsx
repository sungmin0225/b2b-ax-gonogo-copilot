"use client";

/**
 * 이 파일이 하는 일
 * 화면 2의 판정 배지와 한 줄 결론입니다. 판정 라벨, 최종 점수, 적용 규칙, 판정 이유를 함께 보여주고
 * 화면 낭독기를 위해 aria-label에 같은 내용을 담습니다.
 * 필요한 환경변수: 없음
 */

import type { AnalysisResult } from "@/lib/types";
import { VERDICT_CLASS, VERDICT_KO } from "@/lib/format";

const RULE_TEXT: Record<number, string> = {
  1: "규칙 1, 해소 불가 필수 요건",
  2: "규칙 2, 해소 가능 갭 또는 리소스 초과",
  3: "규칙 3, 최종 점수 구간",
};

export function VerdictBadge({ analysis }: { analysis: AnalysisResult }) {
  const { verdict, scores, rfpId } = analysis;
  const ruleText = verdict.rule ? RULE_TEXT[verdict.rule] : "점수 없음";
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={VERDICT_CLASS[verdict.label]}
          aria-label={`추천 판정 ${VERDICT_KO[verdict.label]}, 최종 ${scores.final}점, ${ruleText}`}
        >
          <span className="text-[10px] font-bold tracking-wider opacity-80">추천</span>
          {VERDICT_KO[verdict.label]}
        </span>
        <span className="text-[22px] font-bold leading-none text-[#eaf2ff] tnum">{scores.final}</span>
        <span className="text-[11px] text-[#8fa1b8]">/ 100점</span>
        <span className="chip">{ruleText}</span>
        <span className="chip font-mono">{rfpId}</span>
      </div>
      <p className="text-[13px] font-medium leading-snug text-[#dce7f5]">{verdict.summary}</p>
      <p className="text-[11px] text-[#8091a8]">
        기본 {scores.base}점 − 리스크 {scores.penalty}점. 점수 구성은 S1 {scores.s1}, S2 {scores.s2}, S3 {scores.s3}, S4{" "}
        {scores.s4}, S5 {scores.s5}입니다.
      </p>
    </div>
  );
}
