/**
 * 이 파일이 하는 일
 * fetch_rfp_source 도구가 외부 URL을 읽을 때 쓰는 SSRF 차단 계층입니다.
 * localhost, 사설 IP 대역, 링크로컬, IPv6 로컬 주소와 그런 주소로 풀리는 도메인, 사설 주소로 향하는
 * 리다이렉트를 모두 막습니다. 5초 시간 제한, 응답 크기 상한, HTML 태그와 스크립트 제거, 길이 제한을 적용합니다.
 * 필요한 환경변수: 없음
 */

import { promises as dns } from "node:dns";
import net from "node:net";

export interface UrlCheckResult {
  ok: boolean;
  reason?: string;
  url?: URL;
  addresses?: string[];
}

export type LookupFn = (hostname: string) => Promise<string[]>;

export interface FetchDeps {
  lookup?: LookupFn;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export const FETCH_TIMEOUT_MS = 5000;
export const MAX_RESPONSE_BYTES = 250_000;
export const MAX_TEXT_LENGTH = 6000;

async function defaultLookup(hostname: string): Promise<string[]> {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = value * 256 + n;
  }
  return value;
}

function inCidr(ip: string, base: string, bits: number): boolean {
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(base);
  if (a === null || b === null) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

/** 사설, 루프백, 링크로컬, 메타데이터 등 외부로 나가면 안 되는 IP인지 판정합니다. */
export function isPrivateIp(ip: string): boolean {
  const raw = ip.trim().toLowerCase();
  if (!raw) return true;
  // IPv4-mapped IPv6 (::ffff:127.0.0.1) 는 IPv4 규칙으로 다시 검사합니다.
  const mapped = raw.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPrivateIp(mapped[1]);

  const family = net.isIP(raw);
  if (family === 4) {
    const ranges: [string, number][] = [
      ["0.0.0.0", 8],
      ["10.0.0.0", 8],
      ["100.64.0.0", 10],
      ["127.0.0.0", 8],
      ["169.254.0.0", 16],
      ["172.16.0.0", 12],
      ["192.0.0.0", 24],
      ["192.0.2.0", 24],
      ["192.168.0.0", 16],
      ["198.18.0.0", 15],
      ["198.51.100.0", 24],
      ["203.0.113.0", 24],
      ["224.0.0.0", 4],
      ["240.0.0.0", 4],
    ];
    return ranges.some(([base, bits]) => inCidr(raw, base, bits));
  }
  if (family === 6) {
    if (raw === "::" || raw === "::1") return true;
    if (raw.startsWith("fc") || raw.startsWith("fd")) return true; // fc00::/7
    if (/^fe[89ab]/.test(raw)) return true; // fe80::/10
    if (raw.startsWith("ff")) return true; // ff00::/8
    if (raw.startsWith("64:ff9b:")) return true; // NAT64
    if (raw.startsWith("2001:db8:")) return true; // 문서용
    return false;
  }
  return false;
}

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan", ".intranet", ".corp"];
const BLOCKED_HOSTS = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "instance-data",
  "169.254.169.254",
]);

/** URL 문자열을 검사합니다. 프로토콜, 자격증명, 호스트, DNS 해석 결과가 모두 공개 주소여야 통과합니다. */
export async function validatePublicUrl(raw: string, lookup: LookupFn = defaultLookup): Promise<UrlCheckResult> {
  const input = (raw ?? "").trim();
  if (!input) return { ok: false, reason: "URL이 비어 있습니다." };
  if (input.length > 2000) return { ok: false, reason: "URL이 너무 깁니다." };
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: "URL 형식이 올바르지 않습니다." };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "http 또는 https URL만 조회할 수 있습니다." };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "자격증명이 포함된 URL은 조회할 수 없습니다." };
  }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (!hostname) return { ok: false, reason: "호스트 이름이 없습니다." };
  if (BLOCKED_HOSTS.has(hostname) || BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return { ok: false, reason: "내부 주소(localhost, 사내 도메인)는 조회할 수 없습니다." };
  }

  let addresses: string[];
  if (net.isIP(hostname)) {
    addresses = [hostname];
  } else {
    try {
      addresses = await lookup(hostname);
    } catch {
      return { ok: false, reason: "도메인을 찾을 수 없습니다." };
    }
  }
  if (!addresses || addresses.length === 0) {
    return { ok: false, reason: "도메인 주소를 확인하지 못했습니다." };
  }
  if (addresses.some((address) => isPrivateIp(address))) {
    return { ok: false, reason: "사설 IP 또는 내부 네트워크로 연결되는 주소는 조회할 수 없습니다." };
  }
  return { ok: true, url, addresses };
}

function decodeEntities(text: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    middot: ", ",
    mdash: "-",
    ndash: "-",
    hellip: "...",
  };
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => named[name.toLowerCase()] ?? match);
}

/** HTML에서 스크립트, 스타일, 태그를 걷어내고 사람이 읽는 텍스트로 바꿉니다. */
export function htmlToText(html: string): string {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(p|div|br|li|tr|h[1-6]|section|article|header|footer|table)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(cleaned)
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

export function stripToText(raw: string, maxLength = MAX_TEXT_LENGTH): { text: string; truncated: boolean } {
  const looksLikeHtml = /<html|<body|<div|<p[\s>]|<script/i.test(raw);
  const plain = looksLikeHtml ? htmlToText(raw) : raw;
  const normalized = plain.replace(/\n{3,}/g, "\n\n").trim();
  if (normalized.length <= maxLength) return { text: normalized, truncated: false };
  return { text: `${normalized.slice(0, maxLength)}\n... [길이 제한으로 잘림]`, truncated: true };
}

export interface FetchTextResult {
  ok: boolean;
  url: string;
  finalUrl?: string;
  status?: number;
  title?: string;
  text?: string;
  truncated?: boolean;
  reason?: string;
  redirects?: number;
}

async function readCapped(response: Response, maxBytes: number): Promise<{ buffer: Uint8Array; truncated: boolean }> {
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) return { buffer: buffer.slice(0, maxBytes), truncated: true };
    return { buffer, truncated: false };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    if (size + value.byteLength > maxBytes) {
      chunks.push(value.slice(0, Math.max(0, maxBytes - size)));
      size = maxBytes;
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    size += value.byteLength;
  }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { buffer: merged, truncated };
}

const ALLOWED_CONTENT_TYPES = [
  "text/html",
  "text/plain",
  "text/xml",
  "application/xhtml+xml",
  "application/xml",
  "application/json",
];

/** 공개 URL을 안전하게 조회해 텍스트로 돌려줍니다. 리다이렉트는 매 단계 다시 SSRF 검사를 합니다. */
export async function fetchRfpFromUrl(raw: string, deps: FetchDeps = {}): Promise<FetchTextResult> {
  const lookup = deps.lookup ?? defaultLookup;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? FETCH_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;

  let current = raw;
  let redirects = 0;
  for (let hop = 0; hop <= 3; hop += 1) {
    const check = await validatePublicUrl(current, lookup);
    if (!check.ok || !check.url) {
      return { ok: false, url: raw, reason: check.reason ?? "허용되지 않는 URL입니다.", redirects };
    }
    const remaining = deadline - Date.now();
    if (remaining <= 50) return { ok: false, url: raw, reason: "응답 시간이 5초를 넘었습니다.", redirects };

    let response: Response;
    try {
      response = await fetchImpl(check.url.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(remaining),
        headers: { "user-agent": "gonogo-agent-v2/1.0 (+public-demo)", accept: "text/html,text/plain;q=0.9,*/*;q=0.5" },
      });
    } catch (error) {
      const name = (error as { name?: string })?.name;
      return {
        ok: false,
        url: raw,
        reason: name === "TimeoutError" || name === "AbortError" ? "응답 시간이 5초를 넘었습니다." : "URL을 조회하지 못했습니다.",
        redirects,
      };
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { ok: false, url: raw, status: response.status, reason: "리다이렉트 위치가 없습니다.", redirects };
      let next: URL;
      try {
        next = new URL(location, check.url);
      } catch {
        return { ok: false, url: raw, reason: "리다이렉트 주소가 올바르지 않습니다.", redirects };
      }
      if (hop === 3) return { ok: false, url: raw, reason: "리다이렉트가 너무 많습니다.", redirects };
      redirects += 1;
      current = next.toString();
      continue;
    }

    if (!response.ok) {
      return { ok: false, url: raw, finalUrl: check.url.toString(), status: response.status, reason: `원문 서버가 ${response.status}로 응답했습니다.`, redirects };
    }

    const contentType = (response.headers.get("content-type") ?? "text/plain").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.includes(contentType)) {
      return { ok: false, url: raw, finalUrl: check.url.toString(), status: response.status, reason: "HTML, 텍스트 형식만 조회할 수 있습니다.", redirects };
    }

    const { buffer, truncated: sizeTruncated } = await readCapped(response, MAX_RESPONSE_BYTES);
    const body = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, " ").trim()).slice(0, 120) : undefined;
    const { text, truncated: textTruncated } = stripToText(body, MAX_TEXT_LENGTH);
    if (text.length < 40) {
      return { ok: false, url: raw, finalUrl: check.url.toString(), status: response.status, reason: "원문 텍스트가 너무 짧습니다.", redirects };
    }
    return {
      ok: true,
      url: raw,
      finalUrl: check.url.toString(),
      status: response.status,
      title,
      text,
      truncated: Boolean(sizeTruncated || textTruncated),
      redirects,
    };
  }
  return { ok: false, url: raw, reason: "리다이렉트가 너무 많습니다.", redirects };
}
