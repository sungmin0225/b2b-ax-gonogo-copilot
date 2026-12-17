/**
 * 이 파일이 하는 일
 * 결과 객체를 키 순서로 정규화해 직렬화하고, 결정론 검증용 해시(8자)를 만듭니다.
 * 같은 입력의 반복 실행 결과가 같은지 테스트에서 비교할 때 씁니다.
 * 필요한 환경변수: 없음
 */

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) out[k] = normalize(v);
    return out;
  }
  if (typeof value === "number") return Number(value.toFixed(4));
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(normalize(value));
}

export function hashOf(value: unknown): string {
  const text = stableStringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
