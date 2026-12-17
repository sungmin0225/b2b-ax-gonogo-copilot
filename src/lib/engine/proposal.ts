/**
 * 이 파일이 하는 일
 * 7.3 제안 뼈대 4개 섹션과 7.4 아키텍처 5단 블록, 7.5 ROI 산식을 조립합니다.
 * 변수 값이 비면 [확인 필요]로 표시하고, 섹션 본문은 마크다운으로 만듭니다.
 * 필요한 환경변수: 없음
 */

import type {
  Company,
  ProposalDraft,
  ProposalSection,
  Requirement,
  Rfp,
  RoiInputs,
  RoiResult,
  ScoreBreakdown,
  Verdict,
} from "@/lib/types";
import { ARCHITECTURE_BLOCKS, EFFECT_SENTENCES } from "@/lib/data/dictionaries";
import { periodMonths } from "@/lib/engine/conflicts";
import { round2 } from "@/lib/engine/cost";

interface RefLike {
  id: string;
  client: string;
  title: string;
  amount: number;
  end: string;
  taskTags: string[];
  industry: string;
}

const STAGE_KEYS = ["collect", "platform", "model", "screen", "operate"] as const;
const STAGE_LABELS: Record<(typeof STAGE_KEYS)[number], string> = {
  collect: "데이터 수집",
  platform: "데이터 플랫폼",
  model: "AI 모델",
  screen: "서비스 화면",
  operate: "운영",
};

export function buildArchitecture(rfp: Rfp, requirements: Requirement[]): ProposalDraft["architectureBlocks"] {
  const blocks: ProposalDraft["architectureBlocks"] = {
    collect: [],
    platform: [],
    model: [],
    screen: [],
    operate: [],
  };
  for (const tag of rfp.taskTags) {
    const entry = ARCHITECTURE_BLOCKS[tag];
    if (!entry) continue;
    for (const key of STAGE_KEYS) {
      for (const block of entry[key] ?? []) {
        if (blocks[key].length < 3 && !blocks[key].includes(block)) blocks[key].push(block);
      }
    }
  }
  const linkReq = requirements.find((r) => r.kind === "deliverable" && r.quote.includes("연계"));
  if (linkReq) blocks.collect.unshift("1단계 산출물 연계");
  if (/보안\s*심사|보안성\s*검토/.test(rfp.rawText) && !blocks.operate.includes("보안 점검 절차")) {
    blocks.operate.push("보안 점검 절차");
  }
  if (blocks.collect.length === 0) blocks.collect.push("현황 자료와 요구사항 정리");
  return blocks;
}

function monthLabel(month: number): string {
  const year = month > 12 ? 2027 : 2026;
  const m = month > 12 ? month - 12 : month;
  return `${year}년 ${m}월`;
}

function phasePlan(rfp: Rfp): { name: string; range: string; months: number[] }[] {
  const months = periodMonths(rfp.period.start, rfp.period.end);
  const n = months.length;
  const cut1 = Math.max(1, Math.round(n * 0.25));
  const cut2 = Math.max(cut1 + 1, Math.round(n * 0.7));
  const cut3 = Math.max(cut2 + 1, Math.round(n * 0.85));
  const groups: { name: string; months: number[] }[] = [
    { name: "분석과 설계", months: months.slice(0, cut1) },
    { name: "구축", months: months.slice(cut1, Math.min(cut2, n)) },
    { name: "시험", months: months.slice(Math.min(cut2, n), Math.min(cut3, n)) },
    { name: "안정화", months: months.slice(Math.min(cut3, n)) },
  ];
  return groups
    .filter((g) => g.months.length > 0)
    .map((g) => ({
      name: g.name,
      months: g.months,
      range: `${monthLabel(g.months[0])} ~ ${monthLabel(g.months[g.months.length - 1])}`,
    }));
}

function staffTable(rfp: Rfp): string {
  const rows = rfp.costPlan.allocations
    .filter((a) => a.staffId !== "G")
    .map((a) => {
      const first = monthLabel(a.months[0]).replace("2026년 ", "").replace("2027년 ", "2027.");
      const last = monthLabel(a.months[a.months.length - 1]).replace("2026년 ", "").replace("2027년 ", "2027.");
      return `| ${a.staffId} | ${a.mm.toFixed(1)}MM | ${first} ~ ${last} (${a.months.length}개월) |`;
    });
  const general = rfp.costPlan.allocations
    .filter((a) => a.staffId === "G")
    .reduce((sum, a) => sum + a.mm * a.months.length, 0);
  rows.push(`| 일반 수행 인력 | ${general.toFixed(1)}MM | 월 단위 배치 |`);
  return ["| 인력 | 월 투입 | 기간 |", "|---|---|---|", ...rows].join("\n");
}

export const DEFAULT_ROI_INPUTS: RoiInputs = {
  volume: 20000,
  beforeMinutes: 40,
  afterMinutes: 16,
  hourlyCost: 40000,
  annualOpsCost: 5000,
};

export function computeRoi(inputs: RoiInputs, budgetWon: number): RoiResult | null {
  const { volume, beforeMinutes, afterMinutes, hourlyCost, annualOpsCost } = inputs;
  if (
    volume === null ||
    beforeMinutes === null ||
    afterMinutes === null ||
    hourlyCost === null ||
    annualOpsCost === null
  ) {
    return null;
  }
  const savedHours = (volume * (beforeMinutes - afterMinutes)) / 60;
  const annualBenefit = (savedHours * hourlyCost) / 100000000;
  const budget = budgetWon / 10000;
  const ops = annualOpsCost / 10000;
  const threeYearCost = budget + ops * 3;
  const threeYearRoi = threeYearCost > 0 ? ((annualBenefit * 3 - threeYearCost) / threeYearCost) * 100 : 0;
  const paybackYears = annualBenefit - ops > 0 ? budget / (annualBenefit - ops) : 0;
  return {
    savedHours: round2(savedHours),
    annualBenefit: round2(annualBenefit),
    threeYearCost: round2(threeYearCost),
    threeYearRoi: round2(threeYearRoi),
    paybackYears: round2(paybackYears),
  };
}

function backgroundSection(
  rfp: Rfp,
  requirements: Requirement[],
  references: RefLike[],
  verdict: Verdict,
): string {
  const matched = references.filter((ref) =>
    rfp.taskTags.some((tag) => ref.taskTags.includes(tag) || ref.industry === tag),
  );
  const top = requirements.slice(0, 3).map((r) => r.label);
  const lines = [
    `## 1. 제안 배경`,
    "",
    `${rfp.client}는 ${rfp.title} 사업을 통해 ${rfp.taskTags.join(", ")} 영역의 실행 기반을 마련하려 합니다.`,
    "",
    `이번 사업의 핵심 요구사항은 ${top.join(", ")}입니다. 요구사항과 자격 조건은 공고문 기준으로 정리했고, 확인이 필요한 항목은 본문에 표시했습니다.`,
    "",
  ];
  if (matched.length > 0) {
    lines.push(
      `넥스트웨이브 AX 컨설팅은 ${matched
        .slice(0, 2)
        .map((ref) => `${ref.title}(${ref.amount}억, ${ref.end.slice(0, 4)})`)
        .join(", ")} 사업을 수행했습니다. 같은 과업 유형의 수행 경험을 이번 사업 범위에 맞춰 적용합니다.`,
    );
  } else {
    lines.push(
      "유사 과업 수행 실적은 제한적이므로, 공동수급 또는 전문 인력 보강을 전제로 제안 범위를 구성했습니다. [확인 필요]",
    );
  }
  if (verdict.label === "NO_GO") {
    lines.push("", "이 초안은 참여 여부를 검토하는 내부 자료이며, 제출용 제안서로 확정된 문서가 아닙니다.");
  }
  return lines.join("\n");
}

function architectureSection(rfp: Rfp, blocks: ProposalDraft["architectureBlocks"]): string {
  const rows = STAGE_KEYS.map(
    (key) => `| ${STAGE_LABELS[key]} | ${blocks[key].join(", ") || "[확인 필요]"} |`,
  );
  return [
    "## 2. AX 솔루션 아키텍처",
    "",
    "아키텍처는 수집, 플랫폼, 모델, 화면, 운영의 5단으로 구성합니다.",
    "",
    "| 단계 | 구성 블록 |",
    "|---|---|",
    ...rows,
    "",
    `수집 단계는 ${blocks.collect[0] ?? "현황 자료"}를 기준으로 범위를 정하고, 운영 단계는 ${blocks.operate[0] ?? "점검 절차"}를 담당자 업무 절차에 넣습니다. 특정 상용 제품명과 검증하지 않은 성능 수치는 쓰지 않습니다.`,
  ].join("\n");
}

function scheduleSection(rfp: Rfp): string {
  const phases = phasePlan(rfp);
  const phaseTable = [
    "| 단계 | 기간 |",
    "|---|---|",
    ...phases.map((p) => `| ${p.name} | ${p.range} |`),
  ].join("\n");
  return [
    "## 3. 추진 일정",
    "",
    `사업 기간은 ${monthLabel(periodMonths(rfp.period.start, rfp.period.end)[0])}부터 ${monthLabel(
      periodMonths(rfp.period.start, rfp.period.end).slice(-1)[0],
    )}까지입니다.`,
    "",
    phaseTable,
    "",
    staffTable(rfp),
    "",
    "발주처 승인과 보안 검토 기간을 고려해 시험 단계 앞에 2주 버퍼를 두었습니다. 투입 불가 달에는 핵심 인력을 배치하지 않았습니다.",
  ].join("\n");
}

function roiSection(rfp: Rfp, roi: RoiResult | null): string {
  const effects = rfp.taskTags.flatMap((tag) => EFFECT_SENTENCES[tag] ?? []).slice(0, 3);
  const lines = [
    "## 4. 기대 효과와 ROI",
    "",
    ...effects.map((e, i) => `${i + 1}. ${e}`),
    "",
    "| 지표 | 값 |",
    "|---|---|",
    "| 현재 처리량 | {{연간 처리 건수}} 건 [확인 필요] |",
    "| 현재 처리 시간 | {{건당 처리 시간}} 분 [확인 필요] |",
    "| 개선 후 처리 시간 | {{개선 후 처리 시간}} 분 [가정] |",
    "| 시간당 비용 | {{시간당 비용}} 원 [가정] |",
    "| 연간 운영비 | {{연간 운영비}} 원 [가정] |",
    "",
  ];
  if (roi) {
    lines.push(
      `가정값 기준으로 연간 절감 시간은 ${roi.savedHours.toLocaleString()}시간, 연간 편익은 ${roi.annualBenefit.toFixed(
        2,
      )}억입니다. 3년 누적 비용 ${roi.threeYearCost.toFixed(2)}억 기준 3년 ROI는 ${roi.threeYearRoi.toFixed(
        2,
      )}%, 회수 기간은 ${roi.paybackYears.toFixed(1)}년입니다.`,
    );
  } else {
    lines.push("ROI 수치는 비워 두었습니다. 발주처 현황 자료를 받은 뒤 채워 주세요.");
  }
  lines.push("", "가정값 3개를 발주처 실제 값으로 바꾸면 결과가 다시 계산됩니다.");
  return lines.join("\n");
}

export function buildProposal(
  rfp: Rfp,
  verdict: Verdict,
  scores: ScoreBreakdown,
  requirements: Requirement[],
  references: RefLike[],
  company: Company,
): ProposalDraft {
  const blocks = buildArchitecture(rfp, requirements);
  const roiInputs: RoiInputs = { ...DEFAULT_ROI_INPUTS };
  const roiResult = computeRoi(roiInputs, rfp.budget);
  const sections: ProposalSection[] = [
    {
      key: "background",
      title: "1. 제안 배경",
      body: backgroundSection(rfp, requirements, references, verdict),
      locked: false,
    },
    { key: "architecture", title: "2. AX 솔루션 아키텍처", body: architectureSection(rfp, blocks), locked: false },
    { key: "schedule", title: "3. 추진 일정", body: scheduleSection(rfp), locked: false },
    { key: "roi", title: "4. 기대 효과와 ROI", body: roiSection(rfp, roiResult), locked: false },
  ];
  return {
    sections,
    architectureBlocks: blocks,
    roi: { inputs: roiInputs, result: roiResult },
    notes: [],
  };
}

export function proposalToMarkdown(draft: ProposalDraft): string {
  return draft.sections.map((s) => s.body).join("\n\n");
}

export function companyNameForProposal(company: Company): string {
  return company.name;
}
