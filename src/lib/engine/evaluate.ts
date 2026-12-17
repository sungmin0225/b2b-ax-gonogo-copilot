/**
 * 이 파일이 하는 일
 * 추출된 요건을 회사 데이터(실적, 인증, 인력, 일정)와 대조해 충족, 해소 가능 갭, 해소 불가 갭으로
 * 분류하고 근거 문장을 채웁니다. 해소 가능 여부는 6.8의 분류표를 따릅니다.
 * 필요한 환경변수: 없음
 */

import type {
  Company,
  ConfirmedProject,
  CostPlan,
  Requirement,
  Staff,
} from "@/lib/types";
import { BASE_DATE } from "@/lib/data/company";
import { staffIdForRole } from "@/lib/engine/extract";

export interface EvalContext {
  company: Company;
  references: { id: string; client: string; amount: number; end: string; taskTags: string[]; industry: string }[];
  confirmed: ConfirmedProject[];
  staff: Staff[];
  plan: CostPlan;
  period: { start: string; end: string };
  deadline: string | null;
  resolution: string[];
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86400000);
}

function recognitionStart(baseDate: string, years: number): string {
  const year = Number(baseDate.slice(0, 4)) - years;
  return `${year}-01-01`;
}

function headroomOf(ctx: EvalContext, staffId: string): { residual: number; invest: number; headroom: number } {
  const member = ctx.staff.find((s) => s.id === staffId);
  if (!member) return { residual: 0, invest: 0, headroom: 0 };
  let min = 1;
  let invest = 0;
  let residual = 0;
  for (const a of ctx.plan.allocations) {
    if (a.staffId !== staffId) continue;
    for (const m of a.months) {
      if (m < 1 || m > 12) continue;
      const confirmed = ctx.confirmed.reduce((sum, p) => {
        const alloc = p.allocations.find((x) => x.staffId === staffId && x.months.includes(m));
        return sum + (alloc ? alloc.mm : 0);
      }, 0);
      const r = member.monthlyCapacity[m - 1] - confirmed;
      const h = r - a.mm;
      if (h < min) {
        min = h;
        invest = a.mm;
        residual = r;
      }
    }
  }
  return { residual, invest, headroom: min };
}

function evalReference(req: Requirement, ctx: EvalContext): Requirement {
  const params = req.params;
  const tags = params.tags ?? [];
  if (tags.length === 0) {
    return {
      ...req,
      status: "unknown",
      evidence: "유사 실적 태그를 확인하지 못했습니다. 요건을 직접 확인해 주세요.",
    };
  }
  const startDate = recognitionStart(ctx.company.baseDate, params.years ?? 3);
  const matched = ctx.references.filter(
    (ref) =>
      ref.end >= startDate &&
      tags.some((tag) => ref.taskTags.includes(tag) || ref.industry === tag),
  );
  const count = params.count ?? 1;
  const maxAmount = matched.reduce((max, ref) => Math.max(max, ref.amount), 0);
  const countOk = matched.length >= count;
  const amountShort = typeof params.minSingle === "number" && maxAmount < params.minSingle;
  const evidenceBase =
    matched.length === 0
      ? "최근 3년 인정 실적 없음"
      : matched.map((ref) => `${ref.id} ${ref.amount}억 (${ref.end.slice(0, 4)})`).join(", ");

  if (ctx.resolution.includes(req.id)) {
    return {
      ...req,
      status: "met",
      evidence: `${evidenceBase} + 조건 해소 가정 (공동수급 구성원 실적 ${params.minSingle ?? maxAmount}억)`,
    };
  }

  if (countOk && !amountShort) {
    return {
      ...req,
      status: "met",
      evidence: `${evidenceBase} / 요구 ${count}건${typeof params.minSingle === "number" ? `, 단일 ${params.minSingle}억` : ""}`,
    };
  }

  const gapText: string[] = [];
  if (!countOk) gapText.push(`${count}건 중 ${matched.length}건`);
  if (amountShort) gapText.push(`단일 ${params.minSingle}억 대비 ${(params.minSingle! - maxAmount).toFixed(1)}억 부족`);
  const resolvable = params.jointAllowed === true;

  return {
    ...req,
    status: resolvable ? "gapResolvable" : "gapBlocking",
    evidence: `${evidenceBase} / ${gapText.join(", ")}${resolvable ? " (공동수급 허용, 해소 가능)" : " (해소 불가)"}`,
  };
}

function evalCert(req: Requirement, ctx: EvalContext): Requirement {
  const ids = req.params.certIds ?? [];
  if (ids.length === 0) return { ...req, status: "unknown", evidence: "인증 요건을 읽지 못했습니다." };
  const held = ids.map((id) => ctx.company.certifications.find((c) => c.id === id) ?? null);
  const heldIds = held.filter((c) => c?.held).map((c) => c!.id);
  const unheld = held.filter((c) => c && !c.held);
  if (unheld.length === 0) {
    return { ...req, status: "met", evidence: `${heldIds.join(", ")} 보유` };
  }
  if (ctx.resolution.includes(req.id)) {
    return { ...req, status: "met", evidence: `${unheld.map((c) => c!.id).join(", ")} 취득 가정` };
  }
  const remaining = ctx.deadline ? daysBetween(ctx.company.baseDate, ctx.deadline) : null;
  const maxLead = Math.max(...unheld.map((c) => c!.leadTimeDays));
  const resolvable = remaining !== null && remaining >= maxLead;
  return {
    ...req,
    status: resolvable ? "gapResolvable" : "gapBlocking",
    evidence: `${unheld.map((c) => `${c!.id} 미보유 (취득 ${c!.leadTimeDays}일)`).join(", ")}${
      remaining !== null ? ` / 마감까지 ${remaining}일` : ""
    }`,
  };
}

function evalStaff(req: Requirement, ctx: EvalContext): Requirement {
  const role = req.params.role ?? "";
  const years = req.params.years ?? 0;
  const staffId = staffIdForRole(role);
  const member = staffId ? ctx.staff.find((s) => s.id === staffId) : undefined;
  if (!member) {
    return { ...req, status: "unknown", evidence: "요구 역할에 맞는 인력을 찾지 못했습니다." };
  }
  if (member.years >= years) {
    return { ...req, status: "met", evidence: `${member.id} ${member.years}년 경력` };
  }
  return {
    ...req,
    status: "gapResolvable",
    evidence: `${member.id} ${member.years}년으로 ${years - member.years}년 부족 (외부 인력 투입 가능)`,
  };
}

function evalOnsite(req: Requirement, ctx: EvalContext): Requirement {
  const count = req.params.count ?? 0;
  const months = req.params.months ?? 0;
  const ownOnsite = ctx.plan.allocations
    .filter((a) => a.staffId === "G" && a.onsite)
    .reduce((sum, a) => sum + a.mm, 0);
  const endYear = Number(ctx.period.end.slice(0, 4));
  const externalOnsite = ctx.plan.externals.some((e) => e.role === "onsite");
  if (ownOnsite >= count && endYear <= 2026) {
    return { ...req, status: "met", evidence: `자사 상주 ${ownOnsite}명, ${months}개월` };
  }
  const reasons: string[] = [];
  if (ownOnsite < count) reasons.push(`자사 상주 ${ownOnsite}명 < 요구 ${count}명`);
  if (endYear > 2026) reasons.push(`상주 기간이 ${endYear}년까지 이어짐`);
  return {
    ...req,
    status: "gapBlocking",
    evidence: `${reasons.join(", ")}${externalOnsite ? " (외부 상주 인력 의존)" : ""}`,
  };
}

function evalDeliverable(req: Requirement, ctx: EvalContext): Requirement {
  if (req.quote.includes("연계")) {
    return { ...req, status: "met", evidence: "P-01 직접 수행 (1단계 산출물 보유)" };
  }
  if (req.quote.includes("비식별")) {
    return { ...req, status: "met", evidence: "P-02 수행 시 개인정보 비식별 처리 경험" };
  }
  return { ...req, status: "met", evidence: "일정상 대응 가능" };
}

function evalContract(req: Requirement, ctx: EvalContext, referenceStatus: string): Requirement {
  const params = req.params;
  if (params.noReplace) {
    const tight = ctx.plan.allocations
      .filter((a) => a.staffId !== "G")
      .map((a) => ({ id: a.staffId, ...headroomOf(ctx, a.staffId) }))
      .find((x) => x.headroom <= 0);
    if (tight) {
      return {
        ...req,
        status: "gapResolvable",
        evidence: `${tight.id} 투입 구간 잔여 ${tight.residual.toFixed(1)} 대비 투입 ${tight.invest.toFixed(1)} (교체 불가 조항과 충돌)`,
      };
    }
    return { ...req, status: "met", evidence: "투입 계획상 교체 없이 수행 가능" };
  }
  if (typeof params.jointShareMin === "number") {
    if (referenceStatus === "gapBlocking") {
      return {
        ...req,
        status: "gapBlocking",
        evidence: "대표사 단독으로 실적 기준을 충족할 수 없음",
      };
    }
    return { ...req, status: "gapResolvable", evidence: `대표사 지분 ${params.jointShareMin}% 이상 필요` };
  }
  if (typeof params.withinDays === "number") {
    return {
      ...req,
      status: "gapResolvable",
      evidence: `계약 후 ${params.withinDays}일 내 착수${typeof params.penaltyRate === "number" ? `, 지체상금 일 ${params.penaltyRate}%` : ""}`,
    };
  }
  return { ...req, status: "met", evidence: "계약 조건 수용" };
}

/**
 * 요건 배열의 판정 상태와 근거를 채운 새 배열을 돌려줍니다.
 * contract 요건의 공동수급 지분 판정은 실적 요건 판정 뒤에 이뤄집니다.
 */
export function evaluateRequirements(requirements: Requirement[], ctx: EvalContext): Requirement[] {
  const firstPass = requirements.map((req) => {
    switch (req.kind) {
      case "reference":
        return evalReference(req, ctx);
      case "cert":
        return evalCert(req, ctx);
      case "staff":
        return evalStaff(req, ctx);
      case "onsite":
        return evalOnsite(req, ctx);
      case "deliverable":
        return evalDeliverable(req, ctx);
      default:
        return { ...req };
    }
  });
  const referenceStatus = firstPass.find((r) => r.kind === "reference")?.status ?? "unknown";
  return firstPass.map((req) =>
    req.kind === "contract" ? evalContract(req, ctx, referenceStatus) : req,
  );
}

export function baseDateOf(company: Company): string {
  return company.baseDate || BASE_DATE;
}
