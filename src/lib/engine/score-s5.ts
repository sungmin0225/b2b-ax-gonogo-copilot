/**
 * 이 파일이 하는 일
 * 6.7 S5 전략 적합 10점입니다. 주력 사업 태그 일치(0/3/6)와 고객 연속성(0~4)을 더합니다.
 * 연속성은 동일 발주처 후속, 동일 발주처, 동일 업종 2건 이상, 동일 업종 1건, 없음 순으로
 * 가장 높은 값 하나만 적용합니다.
 * 필요한 환경변수: 없음
 */

import type { Company, ConfirmedProject, Rfp, ScoreDetail } from "@/lib/types";

export interface S5Result {
  score: number;
  mainPoint: number;
  continuityPoint: number;
  continuityLabel: string;
  details: ScoreDetail[];
}

interface RefLike {
  id: string;
  client: string;
  amount: number;
  end: string;
  industry: string;
}

const ADJACENT_TAGS = ["데이터진단"];

export function scoreS5(
  rfp: Rfp,
  company: Company,
  references: RefLike[],
  confirmed: ConfirmedProject[],
): S5Result {
  const mainMatch = rfp.taskTags.some((tag) => company.coreBusinessTags.includes(tag));
  const adjacentMatch = rfp.taskTags.some((tag) => ADJACENT_TAGS.includes(tag));
  const mainPoint = mainMatch ? 6 : adjacentMatch ? 3 : 0;

  const sameClientRefs = references.filter((ref) => ref.client === rfp.client);
  const sameClientConfirmed = confirmed.filter((p) => p.client === rfp.client);
  const industryRefs = references.filter((ref) => ref.industry === rfp.industry);
  const industryConfirmed = confirmed.filter((p) => p.industry === rfp.industry);
  const industryCount = industryRefs.length + industryConfirmed.length;

  let continuityPoint = 0;
  let continuityLabel = "없음";
  let evidence = "동일 발주처, 동일 업종 실적 없음";

  if (sameClientRefs.length > 0) {
    const followUp = sameClientRefs.some((ref) => ref.end < rfp.period.start);
    continuityPoint = followUp ? 4 : 3;
    continuityLabel = followUp ? "동일 발주처 후속 사업" : "동일 발주처";
    evidence = `${sameClientRefs.map((ref) => `${ref.id} ${ref.amount}억`).join(", ")} 수행`;
  } else if (sameClientConfirmed.length > 0) {
    continuityPoint = 3;
    continuityLabel = "동일 발주처";
    evidence = `${sameClientConfirmed.map((p) => p.id).join(", ")} 진행 예정`;
  } else if (industryCount >= 2) {
    continuityPoint = 3;
    continuityLabel = "동일 업종 2건 이상";
    evidence = `${[...industryRefs.map((r) => r.id), ...industryConfirmed.map((p) => p.id)].join(", ")} (${rfp.industry})`;
  } else if (industryCount === 1) {
    continuityPoint = 1;
    continuityLabel = "동일 업종 1건";
    evidence = `${[...industryRefs.map((r) => r.id), ...industryConfirmed.map((p) => p.id)].join(", ")} (${rfp.industry})`;
  }

  const details: ScoreDetail[] = [
    {
      axis: "역량과 레퍼런스",
      item: "주력 사업 일치",
      clauseRef: "과업 범위",
      companyValue: rfp.taskTags.join(", "),
      gap: mainPoint === 6 ? "주력 사업 일치" : adjacentMatch ? "인접 태그만 일치" : "일치 없음",
      score: `S5 ${mainPoint}`,
    },
    {
      axis: "역량과 레퍼런스",
      item: "고객 연속성",
      clauseRef: "과업 범위",
      companyValue: evidence,
      gap: continuityLabel,
      score: `S5 ${continuityPoint}`,
    },
  ];

  return { score: mainPoint + continuityPoint, mainPoint, continuityPoint, continuityLabel, details };
}
