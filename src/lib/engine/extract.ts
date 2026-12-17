/**
 * 이 파일이 하는 일
 * 6.1 정규식과 사전 기반 요건 추출입니다. 공고문 또는 고객 문의 텍스트에서 예산, 사업 기간,
 * 제출 마감, 배점, 인증, 실적, 인력, 상주, 계약 조건을 찾아 Requirement 배열로 구조화하고
 * 추출 신뢰도를 계산합니다. 정규식 순서와 사전 순서가 고정되어 있어 같은 입력에는 같은 결과가 납니다.
 * 필요한 환경변수: 없음
 */

import type {
  ExtractionFields,
  ExtractionResult,
  Requirement,
  RequirementParams,
} from "@/lib/types";
import { CERT_KEYWORDS, INDUSTRY_KEYWORDS, TASK_TAG_KEYWORDS, STAFF_ROLE_MAP } from "@/lib/data/dictionaries";

const CLAUSE_RE = /(제\s*\d+\s*조(?:\s*\d+\s*항)?)/;

function normalizeClause(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function parseNumber(value: string): number {
  return Number(value.replace(/,/g, ""));
}

interface BudgetParse {
  budget: number | null;
  includesVat: boolean;
}

function parseBudget(text: string): BudgetParse {
  const includesVat = /부가세\s*포함|VAT\s*포함/i.test(text);
  const eok =
    text.match(
      /(?:사업예산|사업비|추정가격|사업금액|배정예산|예산|금액)[^0-9\n]{0,12}?(?:금\s*)?([0-9][0-9,]*(?:\.[0-9]+)?)\s*억/,
    ) ?? text.match(/금\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*억/);
  if (eok) {
    const value = parseNumber(eok[1]) * 10000;
    return { budget: includesVat ? value / 1.1 : value, includesVat };
  }
  const won = text.match(/([0-9][0-9,]{3,})\s*원/);
  if (won) {
    const value = parseNumber(won[1]) / 10000;
    return { budget: includesVat ? value / 1.1 : value, includesVat };
  }
  return { budget: null, includesVat };
}

function parsePeriod(text: string): { start: string; end: string } | null {
  const range = text.match(
    /사업기간[^0-9\n]{0,14}([0-9]{4})\s*\.\s*([0-9]{1,2})\s*~\s*(?:([0-9]{4})\s*\.\s*)?([0-9]{1,2})/,
  );
  if (range) {
    const sy = Number(range[1]);
    const sm = Number(range[2]);
    const ey = range[3] ? Number(range[3]) : sy;
    const em = Number(range[4]);
    if (sm >= 1 && sm <= 12 && em >= 1 && em <= 12) {
      return { start: `${sy}-${String(sm).padStart(2, "0")}`, end: `${ey}-${String(em).padStart(2, "0")}` };
    }
  }
  return null;
}

function parseDeadline(text: string): string | null {
  const labelled = text.match(
    /제출\s*마감[^\n]{0,24}?([0-9]{4})\s*\.\s*([0-9]{1,2})\s*\.\s*([0-9]{1,2})/,
  );
  if (labelled) {
    const [, y, m, d] = labelled;
    return `${y}-${String(Number(m)).padStart(2, "0")}-${String(Number(d)).padStart(2, "0")}`;
  }
  const until = [...text.matchAll(/([0-9]{4})\s*\.\s*([0-9]{1,2})\s*\.\s*([0-9]{1,2})[^\n]{0,12}?까지/g)];
  if (until.length > 0) {
    const last = until[until.length - 1];
    const [, y, m, d] = last;
    return `${y}-${String(Number(m)).padStart(2, "0")}-${String(Number(d)).padStart(2, "0")}`;
  }
  return null;
}

function parseScoring(text: string): { tech: number; price: number } | null {
  const tech = text.match(/기술\s*(?:평가)?\s*([0-9]{1,3})\s*점/);
  const price = text.match(/가격\s*(?:평가)?\s*([0-9]{1,3})\s*점/);
  if (!tech || !price) return null;
  const result = { tech: Number(tech[1]), price: Number(price[1]) };
  if (result.tech + result.price !== 100) return null;
  return result;
}

function tagsIn(line: string): string[] {
  const tags: string[] = [];
  for (const entry of TASK_TAG_KEYWORDS) {
    if (entry.keywords.some((k) => line.includes(k))) tags.push(entry.tag);
  }
  for (const entry of INDUSTRY_KEYWORDS) {
    if (entry.keywords.some((k) => line.includes(k)) && !tags.includes(entry.tag)) tags.push(entry.tag);
  }
  return tags;
}

function taskTagsIn(text: string): string[] {
  const tags: string[] = [];
  for (const entry of TASK_TAG_KEYWORDS) {
    if (entry.keywords.some((k) => text.includes(k))) tags.push(entry.tag);
  }
  return tags;
}

function industryIn(text: string): string | null {
  for (const entry of INDUSTRY_KEYWORDS) {
    if (entry.keywords.some((k) => text.includes(k))) return entry.tag;
  }
  return null;
}

function parseJointAllowed(text: string): boolean {
  if (/공동수급\s*허용|컨소시엄\s*허용/.test(text)) return true;
  return false;
}

function roleFromLine(line: string): string {
  const match = line.match(/([가-힣A-Za-z]+(?:\s[가-힣A-Za-z]+)?)\s*경력\s*[0-9]+\s*년/);
  if (match) return match[1].replace(/^(제\s*\d+\s*조(?:\s*\d+\s*항)?:?\s*)/, "").trim();
  return "PM";
}

function certsFromLine(line: string): { certIds: string[]; bonusCertIds: string[] } {
  const certIds: string[] = [];
  const bonusCertIds: string[] = [];
  const segments = line.split(/[(),]/);
  for (const segment of segments) {
    const bonus = segment.includes("가점");
    for (const entry of CERT_KEYWORDS) {
      if (entry.keywords.some((k) => segment.includes(k))) {
        if (bonus) {
          if (!bonusCertIds.includes(entry.id)) bonusCertIds.push(entry.id);
        } else if (!certIds.includes(entry.id)) {
          certIds.push(entry.id);
        }
      }
    }
  }
  return { certIds, bonusCertIds };
}

function certNames(ids: string[]): string {
  const names: string[] = [];
  for (const id of ids) {
    const entry = CERT_KEYWORDS.find((c) => c.id === id);
    if (entry) names.push(entry.keywords[0]);
  }
  return names.join(", ");
}

function clauseOf(line: string, fallback: string): string {
  const match = line.match(CLAUSE_RE);
  return match ? normalizeClause(match[1]) : fallback;
}

function quoteOf(line: string): string {
  const cleaned = line
    .replace(/^[0-9.]+\s*/, "")
    .replace(CLAUSE_RE, "")
    .replace(/^[:：]\s*/, "")
    .trim();
  return cleaned.slice(0, 120);
}

export function extractRequirements(
  rawText: string,
  kind: "rfp" | "inquiry" = "rfp",
  rfpId = "custom",
): ExtractionResult {
  const text = rawText ?? "";
  const lines = splitLines(text);
  const warnings: string[] = [];

  const budgetParse = parseBudget(text);
  const budget = budgetParse.budget === null ? null : Math.round(budgetParse.budget * 100) / 100;
  const period = parsePeriod(text);
  const deadline = kind === "rfp" ? parseDeadline(text) : null;
  const scoring = kind === "rfp" ? parseScoring(text) : { tech: 80, price: 20 };
  if (kind === "inquiry") warnings.push("고객 문의는 기본 배점(기술 80 / 가격 20)을 적용했습니다.");
  if (budgetParse.includesVat) warnings.push("부가세 포함 금액으로 보여 공급가로 환산했습니다.");

  const taskTags = taskTagsIn(text);
  const industry = industryIn(text);
  const jointAllowed = parseJointAllowed(text);

  const requirements: Requirement[] = [];

  const globalMinSingle = text.match(/단일\s*([0-9.]+)\s*억\s*이상/);

  // Q1 실적 요건
  const refLine = lines.find(
    (line) =>
      /[0-9]+\s*건\s*이상/.test(line) &&
      /(실적|사업|수행)/.test(line) &&
      !/상주/.test(line) &&
      !/경력/.test(line),
  );
  let minSingle: number | null = null;
  if (refLine) {
    const countMatch = refLine.match(/([0-9]+)\s*건\s*이상/);
    const yearsMatch = refLine.match(/최근\s*([0-9]+)\s*년/);
    const singleMatch = refLine.match(/단일\s*([0-9.]+)\s*억\s*이상/) ?? globalMinSingle;
    minSingle = singleMatch ? Number(singleMatch[1]) : null;
    const params: RequirementParams = {
      count: countMatch ? Number(countMatch[1]) : 1,
      years: yearsMatch ? Number(yearsMatch[1]) : 3,
      tags: tagsIn(refLine),
      jointAllowed,
    };
    if (minSingle !== null) params.minSingle = minSingle;
    requirements.push({
      id: `${rfpId}-Q1`,
      kind: "reference",
      clauseRef: clauseOf(refLine, "제5조"),
      quote: quoteOf(refLine),
      label: `유사 실적 ${params.count}건 이상${minSingle !== null ? `, 단일 ${minSingle}억 이상` : ""}`,
      params,
      mandatory: true,
      status: "unknown",
      evidence: "",
    });
  }

  // Q2 인증 요건
  const certLine = lines.find((line) => CERT_KEYWORDS.some((c) => c.keywords.some((k) => line.includes(k))));
  let bonusCertIds: string[] = [];
  if (certLine) {
    const parsed = certsFromLine(certLine);
    bonusCertIds = parsed.bonusCertIds;
    const certIds = parsed.certIds.length > 0 ? parsed.certIds : parsed.bonusCertIds;
    const params: RequirementParams = { certIds };
    if (parsed.bonusCertIds.length > 0 && parsed.certIds.length > 0) params.bonusCertIds = parsed.bonusCertIds;
    requirements.push({
      id: `${rfpId}-Q2`,
      kind: "cert",
      clauseRef: clauseOf(certLine, "제5조"),
      quote: quoteOf(certLine),
      label: `${certNames(certIds)}${params.bonusCertIds ? " (가점 인증 별도)" : ""}`,
      params,
      mandatory: true,
      status: "unknown",
      evidence: "",
    });
  }

  // Q3 인력 또는 상주 요건
  const staffLine = lines.find((line) => /경력\s*[0-9]+\s*년\s*이상/.test(line));
  const onsiteLine = lines.find((line) => /상주\s*[0-9]+\s*명/.test(line));
  if (staffLine) {
    const yearsMatch = staffLine.match(/경력\s*([0-9]+)\s*년\s*이상/);
    const role = roleFromLine(staffLine);
    requirements.push({
      id: `${rfpId}-Q3`,
      kind: "staff",
      clauseRef: clauseOf(staffLine, "제5조"),
      quote: quoteOf(staffLine),
      label: `${role} 경력 ${yearsMatch ? yearsMatch[1] : "?"}년 이상`,
      params: { role, years: yearsMatch ? Number(yearsMatch[1]) : 1 },
      mandatory: true,
      status: "unknown",
      evidence: "",
    });
  } else if (onsiteLine) {
    const countMatch = onsiteLine.match(/상주\s*([0-9]+)\s*명/);
    const monthsMatch = onsiteLine.match(/([0-9]+)\s*개월/);
    requirements.push({
      id: `${rfpId}-Q3`,
      kind: "onsite",
      clauseRef: clauseOf(onsiteLine, "제6조"),
      quote: quoteOf(onsiteLine),
      label: `상주 ${countMatch ? countMatch[1] : "?"}명, ${monthsMatch ? monthsMatch[1] : "?"}개월`,
      params: {
        count: countMatch ? Number(countMatch[1]) : 1,
        months: monthsMatch ? Number(monthsMatch[1]) : 1,
      },
      mandatory: true,
      status: "unknown",
      evidence: "",
    });
  }

  // Q4 기타 조건 (계약 조건 또는 산출물)
  const contractLine = lines.find(
    (line) =>
      /교체\s*불가/.test(line) ||
      /계약\s*후\s*[0-9]+\s*(?:주|일)\s*이내\s*착수/.test(line) ||
      (/지체상금/.test(line) && Number(line.match(/지체상금[^\n]{0,12}?([0-9.]+)\s*%/)?.[1] ?? 0) >= 0.3) ||
      /공동수급[^\n]{0,20}지분/.test(line),
  );
  const deliverableLine = lines.find(
    (line) =>
      /(보고|제출|연계|비식별)/.test(line) &&
      !/제출\s*마감/.test(line) &&
      line !== certLine &&
      line !== refLine,
  );
  if (contractLine) {
    const params: RequirementParams = {};
    if (/교체\s*불가/.test(contractLine)) params.noReplace = true;
    if (/지체상금/.test(contractLine)) {
      const penalty = contractLine.match(/지체상금[^\n]{0,12}?([0-9.]+)\s*%/);
      if (penalty) params.penaltyRate = Number(penalty[1]);
    }
    const start = contractLine.match(/계약\s*후\s*([0-9]+)\s*(주|일)\s*이내\s*착수/);
    if (start) params.withinDays = start[2] === "주" ? Number(start[1]) * 7 : Number(start[1]);
    const share = contractLine.match(/지분\s*([0-9]+)\s*%\s*이상/);
    if (share) params.jointShareMin = Number(share[1]);
    const labelParts: string[] = [];
    if (params.noReplace) labelParts.push("제안 인력 교체 불가");
    if (typeof params.withinDays === "number") labelParts.push(`${params.withinDays}일 내 착수`);
    if (typeof params.penaltyRate === "number") labelParts.push(`지체상금 ${params.penaltyRate}%`);
    if (typeof params.jointShareMin === "number") labelParts.push(`대표사 지분 ${params.jointShareMin}% 이상`);
    requirements.push({
      id: `${rfpId}-Q4`,
      kind: "contract",
      clauseRef: clauseOf(contractLine, "계약 조건"),
      quote: quoteOf(contractLine),
      label: labelParts.join(", ") || "계약 조건",
      params,
      mandatory: !/검토하는\s*경우|경우에도/.test(contractLine),
      status: "unknown",
      evidence: "",
    });
  } else if (deliverableLine) {
    const params: RequirementParams = {};
    requirements.push({
      id: `${rfpId}-Q4`,
      kind: "deliverable",
      clauseRef: clauseOf(deliverableLine, "과업 범위"),
      quote: quoteOf(deliverableLine),
      label: quoteOf(deliverableLine).slice(0, 40),
      params,
      mandatory: true,
      status: "unknown",
      evidence: "",
    });
  }

  const fields: ExtractionFields = {
    budget,
    budgetIncludesVat: budgetParse.includesVat,
    period,
    deadline,
    scoring,
    taskTags,
    industry,
    onsite: onsiteLine
      ? {
          count: Number(onsiteLine.match(/상주\s*([0-9]+)\s*명/)?.[1] ?? 1),
          months: Number(onsiteLine.match(/([0-9]+)\s*개월/)?.[1] ?? 1),
        }
      : null,
    startWithinDays: (() => {
      const start = text.match(/계약\s*후\s*([0-9]+)\s*주\s*이내\s*착수/);
      if (start) return Number(start[1]) * 7;
      const startDay = text.match(/계약\s*후\s*([0-9]+)\s*일\s*이내\s*착수/);
      return startDay ? Number(startDay[1]) : null;
    })(),
    penaltyRate: (() => {
      const penalty = text.match(/지체상금[^\n]{0,12}?([0-9.]+)\s*%/);
      return penalty ? Number(penalty[1]) : null;
    })(),
    jointAllowed,
    noReplace: /교체\s*불가/.test(text),
    bonusCertIds,
    minSingle: globalMinSingle ? Number(globalMinSingle[1]) : null,
  };

  const found: Record<string, boolean> = {
    budget: budget !== null,
    period: period !== null,
    deadline: deadline !== null,
    certs: requirements.some((r) => r.kind === "cert"),
    staff: requirements.some((r) => r.kind === "staff" || r.kind === "onsite"),
    reference: requirements.some((r) => r.kind === "reference"),
    minSingle: fields.minSingle !== null,
    scoring: parseScoring(text) !== null,
    contract: requirements.some((r) => r.kind === "contract" || r.kind === "deliverable"),
    onsite: fields.onsite !== null,
  };

  const requirementSet =
    found.reference && found.certs && (found.staff || found.contract);
  const core: boolean[] =
    kind === "rfp"
      ? [found.budget, found.period, found.deadline, found.scoring, requirementSet]
      : [found.budget, found.period, requirementSet];
  const confidence = core.filter(Boolean).length / core.length;

  const missing: string[] = [];
  if (!found.budget) missing.push("예산");
  if (!found.period) missing.push("사업 기간");
  if (kind === "rfp" && !found.deadline) missing.push("제출 마감");
  if (!found.reference) missing.push("실적 요건");
  if (!found.certs) missing.push("인증 요건");
  if (!found.staff) missing.push("인력 또는 상주 요건");

  // 요건 ID 순 정렬
  requirements.sort((a, b) => a.id.localeCompare(b.id));

  return { fields, requirements, confidence, found, missing, warnings };
}

/** 역할 키워드에 맞는 핵심 인력 ID (요건 판정용) */
export function staffIdForRole(role: string): "A" | "B" | "C" | "D" | null {
  for (const entry of STAFF_ROLE_MAP) {
    if (entry.keywords.some((k) => role.includes(k))) return entry.staffId;
  }
  return null;
}
