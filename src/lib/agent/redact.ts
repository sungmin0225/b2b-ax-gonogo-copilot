/**
 * 이 파일이 하는 일
 * 서버가 원문과 도구 관찰 결과를 받기 전에 주민등록번호, 계좌번호, 연락처, 이메일 패턴을
 * [마스킹됨]으로 치환합니다. LLM에 보내는 텍스트와 화면에 돌려주는 텍스트 모두 이 필터를 거칩니다.
 * 화면 카피 정리용 함수는 가운뎃점을 다른 문자로 바꿔 새 문구에 가운뎃점이 남지 않게 합니다.
 * 필요한 환경변수: 없음
 */

interface RedactionRule {
  label: string;
  pattern: RegExp;
  replace: string | ((match: string, ...groups: string[]) => string);
}

const RULES: RedactionRule[] = [
  {
    label: "이메일",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    replace: "[마스킹됨]",
  },
  {
    label: "주민등록번호",
    pattern: /\b\d{6}\s?[-‑–]\s?\d{7}\b/g,
    replace: "[마스킹됨]",
  },
  {
    label: "사업자등록번호",
    pattern: /\b\d{3}\s?[-‑–]\s?\d{2}\s?[-‑–]\s?\d{5}\b/g,
    replace: "[마스킹됨]",
  },
  {
    label: "휴대전화",
    pattern: /(?:\+?82[-.\s]?)?0?1[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g,
    replace: "[마스킹됨]",
  },
  {
    label: "지역번호 전화",
    pattern: /(?:^|[^\d])0(?:2|[3-6]\d)[-.\s]?\d{3,4}[-.\s]?\d{4}\b/g,
    replace: (match: string) => `${match.startsWith("0") ? "" : match[0]}[마스킹됨]`,
  },
  {
    label: "계좌번호",
    // 날짜(Y-m-d)와 구분하기 위해 연도 두 자리처럼 보이는 4-2-2 형태는 제외합니다.
    pattern: /\b(?!\d{4}[-‑–]\d{2}[-‑–]\d{2}\b)\d{2,6}[-‑–]\d{2,6}[-‑–]\d{2,8}(?:[-‑–]\d{1,4})?\b/g,
    replace: "[마스킹됨]",
  },
];

export interface RedactOutcome {
  text: string;
  count: number;
  labels: string[];
}

/** 민감정보 패턴을 치환하고 몇 건을 가렸는지 돌려줍니다. */
export function redactSensitive(input: string): RedactOutcome {
  let text = input ?? "";
  let count = 0;
  const labels = new Set<string>();
  for (const rule of RULES) {
    rule.pattern.lastIndex = 0;
    text = text.replace(rule.pattern, (...args: unknown[]) => {
      count += 1;
      labels.add(rule.label);
      if (typeof rule.replace === "function") {
        return rule.replace(args[0] as string, ...(args.slice(1) as string[]));
      }
      return rule.replace;
    });
  }
  return { text, count, labels: [...labels] };
}

/** 긴 문자열에서 민감정보만 바꿔 씁니다 (화면 출력 정리용) */
export function maskSensitive(input: string): string {
  return redactSensitive(input).text;
}

/** 새 사용자 노출 카피에서 가운뎃점 계열 문자를 안전한 구분자로 바꿉니다. */
export function sanitizeCopy(input: string): string {
  return (input ?? "")
    .replace(/\s*[·‧・∙⋅]\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .replace(/([.!?])\s*,\s*/g, "$1 ")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/,\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** 숫자 또는 객체를 카피용으로 정리합니다 (문자열만 가공). */
export function sanitizeDeep<T>(value: T): T {
  if (typeof value === "string") return sanitizeCopy(value) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => sanitizeDeep(item)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = sanitizeDeep(item);
    }
    return out as T;
  }
  return value;
}
