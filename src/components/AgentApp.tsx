"use client";

/**
 * 이 파일이 하는 일
 * v2 수주 에이전트 화면의 클라이언트 컴포넌트입니다. 프리셋 3개, 자유 원문, 공개 URL 중 하나를 골라
 * POST /api/agent/run을 호출하고, 응답의 Trace 타임라인과 최종 판정 카드, 사람 승인 게이트를 그립니다.
 * 상단 배지는 서버 상태(/api/agent/status)에 따라 LIVE AGENT 또는 DEMO FALLBACK으로 정직하게 표시합니다.
 * 승인, 보류, 추가 질문을 누르면 상태만 바뀌고 외부로 아무것도 보내지 않습니다.
 * 필요한 환경변수: 없음 (서버 라우트가 LLM 키를 읽습니다)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentDecision, AgentRunResult, AgentStatusResponse } from "@/lib/agent/types";
import { agentPresetMeta } from "@/lib/agent/presets";
import { AgentTrace } from "@/components/AgentTrace";
import { AgentResultCard } from "@/components/AgentResultCard";
import { CompareV1V2 } from "@/components/CompareV1V2";

type InputMode = "preset" | "text" | "url";

const INPUT_MODES: { id: InputMode; label: string }[] = [
  { id: "preset", label: "프리셋 3개" },
  { id: "text", label: "자유 원문" },
  { id: "url", label: "공개 URL" },
];

export function AgentApp() {
  const [status, setStatus] = useState<AgentStatusResponse | null>(null);
  const [mode, setMode] = useState<InputMode>("preset");
  const [presetId, setPresetId] = useState<string>("AG-02");
  const [rawText, setRawText] = useState("");
  const [url, setUrl] = useState("");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<AgentRunResult | null>(null);
  const [decision, setDecision] = useState<AgentDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCompare, setShowCompare] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/agent/status")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: AgentStatusResponse | null) => {
        if (alive && data) setStatus(data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const canRun = useMemo(() => {
    if (running) return false;
    if (mode === "preset") return Boolean(presetId);
    if (mode === "url") return /^https?:\/\/\S+\.\S+/.test(url.trim());
    return rawText.trim().length >= 80;
  }, [mode, presetId, rawText, url, running]);

  const run = async () => {
    if (!canRun) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setDecision(null);
    const body = mode === "preset" ? { presetId } : mode === "url" ? { url: url.trim() } : { rawText: rawText.trim() };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = (await response.json()) as AgentRunResult & { message?: string };
      if (!response.ok) {
        setError(data.message ?? "에이전트 실행에 실패했습니다.");
        return;
      }
      setResult(data);
      setDecision(null);
      notify("에이전트 실행이 끝났습니다. 승인 게이트에서 결정을 기다립니다.");
    } catch (err) {
      const aborted = (err as { name?: string })?.name === "AbortError";
      setError(aborted ? "응답이 90초를 넘어 중단했습니다. 다시 시도해 주세요." : "네트워크 오류로 에이전트를 실행하지 못했습니다.");
    } finally {
      clearTimeout(timer);
      setRunning(false);
    }
  };

  const copy = useCallback(
    async (text: string, label: string) => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const area = document.createElement("textarea");
          area.value = text;
          document.body.appendChild(area);
          area.select();
          document.execCommand("copy");
          document.body.removeChild(area);
        }
        notify(`${label} 복사했습니다.`);
      } catch {
        notify(`${label} 복사에 실패했습니다.`);
      }
    },
    [notify],
  );

  const download = useCallback(
    (filename: string, content: string, mime: string) => {
      const blob = new Blob([content], { type: mime });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      notify(`${filename} 다운로드를 시작했습니다.`);
    },
    [notify],
  );

  const reset = () => {
    setResult(null);
    setDecision(null);
    setError(null);
    notify("결과를 지우고 입력 상태로 되돌렸습니다.");
  };

  const liveBadge = status?.mode === "live";
  const textTooShort = mode === "text" && rawText.trim().length > 0 && rawText.trim().length < 80;

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-2">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[18px] font-bold tracking-tight text-[#f1f6fd]">RFP 수주 에이전트 v2</h1>
            <span
              data-testid="agent-status-badge"
              className={[
                "rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide",
                liveBadge
                  ? "border-[rgba(31,157,99,0.6)] bg-[rgba(31,157,99,0.2)] text-[#6ee7ae]"
                  : "border-[rgba(194,129,26,0.6)] bg-[rgba(194,129,26,0.18)] text-[#f3c273]",
              ].join(" ")}
            >
              {status ? (liveBadge ? "LIVE AGENT" : "DEMO FALLBACK") : "상태 확인 중"}
            </span>
          </div>
          <p className="mt-1 max-w-[820px] text-[12px] leading-relaxed text-[#93a6be]">
            도구 호출형 에이전트가 원문 조회, 과거 실적 검색, 규칙 엔진 호출, 마진과 부하 시뮬레이션, 자기검증을 스스로 골라
            실행합니다. 판정과 점수는 v1 규칙 엔진이 그대로 계산합니다.
          </p>
          <p className="mt-1 text-[11.5px] leading-snug text-[#7f8fa6]">
            {status
              ? `현재 모드: ${liveBadge ? "LIVE AGENT" : "DEMO FALLBACK"} (${status.provider}, ${status.model})${status.reason ? ` / ${status.reason}` : ""}`
              : "에이전트 상태를 확인하고 있습니다."}
          </p>
        </div>
        <button
          type="button"
          className="btn shrink-0"
          data-testid="compare-open"
          aria-expanded={showCompare}
          onClick={() => {
            setShowCompare(true);
            inputPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        >
          v1 vs v2 비교
        </button>
      </header>

      <section ref={inputPanelRef} className="panel px-3 py-3" aria-label="공고 선택과 입력" data-testid="agent-input">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="tablist" aria-label="입력 방식" className="flex flex-wrap gap-1.5">
            {INPUT_MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={mode === item.id}
                data-testid={`input-mode-${item.id}`}
                className={[
                  "min-h-[36px] rounded-lg border px-3 py-1 text-[12px] font-semibold",
                  mode === item.id
                    ? "border-[rgba(79,156,255,0.6)] bg-[rgba(79,156,255,0.16)] text-[#dcecff]"
                    : "border-[rgba(120,145,180,0.2)] bg-[rgba(15,23,36,0.6)] text-[#9fb1c8]",
                ].join(" ")}
                onClick={() => setMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#7f8fa6]">최대 6라운드 / 같은 도구와 같은 인자 반복 차단 / 외부 전송 없음</p>
        </div>

        {showCompare ? (
          <CompareV1V2 open={showCompare} onClose={() => setShowCompare(false)} />
        ) : (
          <>
          {mode === "preset" ? (
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              {agentPresetMeta.map((meta) => {
                const active = presetId === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    data-testid={`preset-${meta.id}`}
                    aria-pressed={active}
                    onClick={() => setPresetId(meta.id)}
                    className={[
                      "rounded-xl border px-3 py-2.5 text-left transition-colors",
                      active
                        ? "border-[rgba(79,156,255,0.6)] bg-[rgba(79,156,255,0.1)]"
                        : "border-[rgba(120,145,180,0.2)] bg-[rgba(15,23,36,0.6)] hover:border-[rgba(140,170,210,0.42)]",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="rounded bg-[rgba(79,156,255,0.16)] px-1.5 py-0.5 text-[11px] font-bold text-[#9cc9ff]">{meta.badge}</span>
                      <span className="font-mono text-[11px] text-[#7f93ad]">{meta.id}</span>
                    </div>
                    <p className="mt-1.5 text-[13px] font-bold leading-snug text-[#e7effa]">{meta.name}</p>
                    <p className="text-[11.5px] font-semibold text-[#f0c179]">{meta.tagline}</p>
                    <p className="mt-1 text-[11.5px] leading-snug text-[#9fb1c8]">
                      예산 {meta.budgetEok}억 / {meta.periodLabel}
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-[#8ea2ba]">{meta.expectation}</p>
                    {meta.expectedGaps.length > 0 ? (
                      <p className="mt-1 text-[11px] leading-snug text-[#e3c58b]">예상 자기검증 갭: {meta.expectedGaps.join(", ")}</p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {mode === "text" ? (
            <div className="mt-2">
              <label htmlFor="agent-text-input" className="section-label mb-1 block">
                공고 원문 붙여넣기
              </label>
              <textarea
                id="agent-text-input"
                data-testid="agent-text-input"
                className="field !h-auto min-h-[132px] w-full py-2 leading-relaxed"
                placeholder="사업 개요, 참가 자격, 평가 기준, 과업 범위, 계약 조건이 들어간 공고문을 붙여넣어 주세요. 예산과 사업 기간이 있어야 판정이 계산됩니다. (최소 80자)"
                value={rawText}
                onChange={(event) => setRawText(event.target.value)}
              />
              <p className="mt-1 text-[11px] text-[#7f8fa6]">
                {rawText.trim().length.toLocaleString()}자 / 12,000자. 주민번호, 전화번호, 이메일, 계좌번호 패턴은 서버에서 [마스킹됨]으로 바꿉니다.
              </p>
              {textTooShort ? <p className="mt-0.5 text-[11.5px] text-[#f0c179]">공고 원문이 너무 짧습니다. 최소 80자 이상 입력해 주세요.</p> : null}
            </div>
          ) : null}

          {mode === "url" ? (
            <div className="mt-2">
              <label htmlFor="agent-url-input" className="section-label mb-1 block">
                공개 공고문 URL
              </label>
              <input
                id="agent-url-input"
                data-testid="agent-url-input"
                type="url"
                className="field"
                placeholder="https://example.com/rfp-notice"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
              <p className="mt-1 text-[11px] leading-snug text-[#7f8fa6]">
                http와 https 공개 주소만 조회합니다. localhost, 사설 IP, 내부 도메인은 SSRF 차단으로 거부되며 5초 시간 제한과 6,000자 본문 제한을 적용합니다.
              </p>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" data-testid="agent-run" className="btn btn-primary !h-9 min-w-[148px]" disabled={!canRun} onClick={run}>
              {running ? `에이전트 실행 중 (${elapsed}초)` : "에이전트 실행"}
            </button>
            {result && !running ? (
              <button type="button" className="btn" data-testid="agent-reset" onClick={reset}>
                결과 지우기
              </button>
            ) : null}
            <span className="text-[11.5px] text-[#8ea2ba]">승인 전에는 아무것도 확정하거나 전송하지 않습니다.</span>
          </div>
          </>
        )}
      </section>

      {error ? (
        <p role="alert" data-testid="agent-error" className="mt-3 rounded-lg border border-[rgba(184,58,58,0.55)] bg-[rgba(184,58,58,0.14)] px-3 py-2 text-[12px] text-[#f7b4b4]">
          {error}
        </p>
      ) : null}

      {running ? (
        <section className="panel mt-3 px-3 py-4" role="status" aria-live="polite" data-testid="agent-loading">
          <p className="text-[13px] font-semibold text-[#dbe8f7]">에이전트가 공고를 조사하고 있습니다...</p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[#8ea2ba]">
            원문 조회, 규칙 엔진 호출, 과거 실적 검색, 마진과 부하 시뮬레이션, 자기검증 순서로 도구를 스스로 고릅니다. 보통 5초에서 25초 걸립니다.
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded bg-[rgba(120,145,180,0.2)]">
            <div className="h-full w-1/3 animate-pulse rounded bg-[rgba(79,156,255,0.7)]" />
          </div>
        </section>
      ) : null}

      {!result && !running ? (
        <section className="panel mt-3 px-3 py-4" data-testid="agent-empty">
          <h2 className="text-[13.5px] font-bold text-[#e8f0fb]">에이전트가 스스로 고르는 도구 5종</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[#8ea2ba]">
            프리셋을 고르고 에이전트 실행을 누르면 매 스텝의 생각과 도구 호출이 타임라인에 남습니다. 정보가 누락된 공고일수록
            자기검증에서 갭이 나오고 다시 도구를 호출하는 흔적을 볼 수 있습니다.
          </p>
          <div className="mt-2 grid gap-1.5 md:grid-cols-2">
            {(status?.tools ?? [
              { name: "fetch_rfp_source", label: "원문 조회", description: "프리셋, 샘플, 공개 URL에서 RFP 원문을 안전하게 읽습니다." },
              { name: "search_past_projects", label: "과거 실적 검색", description: "익명화 과거 실적 12건에서 유사 실적과 수주 교훈, 공헌이익률을 찾습니다." },
              { name: "run_gonogo_rule_engine", label: "규칙 엔진 호출", description: "v1 결정론적 Go/No-Go 규칙 엔진을 그대로 실행합니다." },
              { name: "simulate_margin_and_load", label: "마진과 부하 시뮬레이션", description: "예상 공헌이익률과 인력 병목 리스크를 계산합니다." },
              { name: "audit_evidence_gaps", label: "자기검증", description: "여섯 항목의 근거를 점검해 누락과 약한 항목을 돌려줍니다." },
            ]).map((tool) => (
              <div key={tool.name} className="card-flat px-2.5 py-2">
                <p className="text-[12px] font-semibold text-[#dbe7f7]">
                  <span className="mr-1.5 font-mono text-[11px] text-[#9cc9ff]">{tool.name}</span>
                  {tool.label}
                </p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-[#8ea2ba]">{tool.description}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {result ? (
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="order-2 min-w-0 lg:order-1">
            <AgentTrace trace={result.trace} />
          </div>
          <div className="order-1 min-w-0 lg:order-2">
            <AgentResultCard result={result} decision={decision} onDecide={setDecision} onCopy={copy} onDownload={download} />
          </div>
        </div>
      ) : null}

      <div
        role="status"
        aria-live="polite"
        className={[
          "pointer-events-none fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-lg border border-[rgba(79,156,255,0.5)] bg-[rgba(12,20,32,0.96)] px-3 py-1.5 text-[11.5px] text-[#cfe6ff] shadow-lg transition-opacity",
          toast ? "opacity-100" : "opacity-0",
        ].join(" ")}
      >
        {toast ?? " "}
      </div>
    </main>
  );
}
