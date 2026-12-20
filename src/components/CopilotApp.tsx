"use client";

/**
 * 이 파일이 하는 일
 * 화면 모드(의사결정 요약 / 실무 디테일)와 4단계 화면의 상태를 들고 있는 클라이언트 컴포넌트입니다.
 * 요약 모드에서는 판정과 4대 지표만 보여주고, 디테일 모드에서는 좌측 입력과 추출, 중앙 판정 리포트,
 * 우측 리스크와 제안, 접이식 연간 시뮬레이터를 배치합니다. 필드 수정이나 후보 토글이 생기면
 * 엔진을 다시 실행해 결과를 갱신하고, 복사는 클립보드에 넣고 화면 아래에 알립니다.
 * 필요한 환경변수: 없음
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, Note, ProposalDraft, Rfp, SimulationCandidate, UserDecision } from "@/lib/types";
import { analyzeAllSamples, analyzeRfp, customRfp, type AnalyzeOverrides } from "@/lib/engine/analyze";
import { getRfp, sampleCards } from "@/lib/data/rfps";
import { staff } from "@/lib/data/staff";
import { confirmedProjects } from "@/lib/data/references";
import { PROBABILITY_DEFAULTS } from "@/lib/data/dictionaries";
import { simulate } from "@/lib/engine/simulate";
import { StepHeader } from "@/components/StepHeader";
import { SampleCards } from "@/components/SampleCards";
import { PasteInput } from "@/components/PasteInput";
import { ExtractionCards } from "@/components/ExtractionCards";
import { VerdictBadge } from "@/components/VerdictBadge";
import { AxisBars } from "@/components/AxisBars";
import { EvidenceTable } from "@/components/EvidenceTable";
import { MarginCard } from "@/components/MarginCard";
import { ScenarioCompare } from "@/components/ScenarioCompare";
import { RiskCards } from "@/components/RiskCards";
import { DiscoveryList } from "@/components/DiscoveryList";
import { ProposalEditor } from "@/components/ProposalEditor";
import { PromptButtons } from "@/components/PromptButtons";
import { SimulatorPanel } from "@/components/SimulatorPanel";
import { SummaryEmptyState, SummaryView } from "@/components/SummaryView";
import { CONFIRMED_REVENUE, REVENUE_TARGET } from "@/lib/data/company";
import {
  DEFAULT_VIEW,
  VIEW_HINT,
  VIEW_LABEL,
  goalContribution,
  nextView,
  type ViewMode,
} from "@/lib/engine/summary";
import { STATUS_KO, VERDICT_KO } from "@/lib/format";

function Panel({
  step,
  title,
  caption,
  active,
  children,
}: {
  step: string;
  title: string;
  caption: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={[
        "panel flex min-w-0 flex-col px-3 py-3",
        active ? "ring-1 ring-[rgba(79,156,255,0.35)]" : "",
      ].join(" ")}
    >
      <header className="mb-2">
        <div className="flex items-center gap-1.5">
          <span className="grid h-4 w-4 place-items-center rounded bg-[rgba(79,156,255,0.22)] text-[10px] font-bold text-[#9cc9ff]">
            {step}
          </span>
          <h2 className="text-[13px] font-bold text-[#e8f0fb]">{title}</h2>
        </div>
        <p className="mt-0.5 text-[10.5px] leading-snug text-[#7f8fa6]">{caption}</p>
      </header>
      {children}
    </section>
  );
}

export function CopilotApp() {
  const allAnalyses = useMemo(() => analyzeAllSamples(), []);
  const [step, setStep] = useState(1);
  const [rfpId, setRfpId] = useState<string | null>(null);
  const [currentRfp, setCurrentRfp] = useState<Rfp | null>(null);
  const [rawText, setRawText] = useState("");
  const [kind, setKind] = useState<"rfp" | "inquiry">("rfp");
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [overrides, setOverrides] = useState<AnalyzeOverrides>({});
  const [bidRate, setBidRate] = useState(100);
  const [proposal, setProposal] = useState<ProposalDraft | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [decisions, setDecisions] = useState<Record<string, UserDecision>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [view, setView] = useState<ViewMode>(DEFAULT_VIEW);
  const [toast, setToast] = useState<string | null>(null);
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [probabilityDefaults, setProbabilityDefaults] = useState(PROBABILITY_DEFAULTS);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  const copy = async (text: string, label: string) => {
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
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      notify(`${label} 복사했습니다.`);
    }
  };

  const selectSample = (id: string) => {
    const rfp = getRfp(id);
    if (!rfp) return;
    const result = analyzeRfp(rfp);
    setRfpId(id);
    setCurrentRfp(rfp);
    setRawText(rfp.rawText);
    setKind("rfp");
    setOverrides({});
    setAnalysis(result);
    setProposal(result.proposal);
    setNotes([]);
    setBidRate(100);
    setStep(result.verdict.label === "HOLD" ? 1 : 2);
  };

  const analyzePasted = () => {
    const rfp = customRfp(rawText, kind);
    const result = analyzeRfp(rfp);
    setRfpId(null);
    setCurrentRfp(rfp);
    setOverrides({});
    setAnalysis(result);
    setProposal(result.proposal);
    setNotes([]);
    setBidRate(100);
    setStep(result.verdict.label === "HOLD" ? 1 : 2);
  };

  const applyOverrides = (patch: AnalyzeOverrides) => {
    if (!currentRfp) return;
    const next = { ...overrides, ...patch };
    setOverrides(next);
    const result = analyzeRfp(currentRfp, { overrides: next });
    setAnalysis(result);
    setProposal(result.proposal);
  };

  const reset = () => {
    setStep(1);
    setView(DEFAULT_VIEW);
    setRfpId(null);
    setCurrentRfp(null);
    setRawText("");
    setKind("rfp");
    setAnalysis(null);
    setOverrides({});
    setProposal(null);
    setNotes([]);
    setDecisions({});
    setBidRate(100);
    setIncluded({});
    notify("데모를 초기 상태로 되돌렸습니다.");
  };

  const candidates: SimulationCandidate[] = useMemo(
    () =>
      Object.values(allAnalyses)
        .filter((item) => !item.custom)
        .sort((a, b) => a.rfpId.localeCompare(b.rfpId))
        .map((item) => ({
          rfpId: item.rfpId,
          included: included[item.rfpId] ?? true,
          approved: decisions[item.rfpId]?.action === "approve",
          probability:
            item.verdict.label === "GO"
              ? probabilityDefaults.GO
              : item.verdict.label === "CONDITIONAL"
                ? probabilityDefaults.CONDITIONAL
                : probabilityDefaults.NO_GO,
          verdict: item.verdict.label,
        })),
    [allAnalyses, included, decisions, probabilityDefaults],
  );

  const simResult = useMemo(
    () => simulate({ candidates, probabilityDefaults, decisions }, { analyses: allAnalyses, staff, confirmed: confirmedProjects }),
    [candidates, probabilityDefaults, decisions, allAnalyses],
  );

  const decision = rfpId ? decisions[rfpId] ?? null : null;
  const activeAnalysis = analysis;
  const isCustom = Boolean(activeAnalysis?.custom);
  const leftVisible = step === 1;
  const centerVisible = step === 2;
  const rightVisible = step === 3 || step === 4;
  const approvedNow = Boolean(rfpId && decisions[rfpId]?.action === "approve");

  const simIfApproved = useMemo(() => {
    if (!rfpId) return null;
    const approvedCandidates = candidates.map((candidate) =>
      candidate.rfpId === rfpId ? { ...candidate, approved: true } : candidate,
    );
    return simulate(
      { candidates: approvedCandidates, probabilityDefaults, decisions },
      { analyses: allAnalyses, staff, confirmed: confirmedProjects },
    );
  }, [rfpId, candidates, probabilityDefaults, decisions, allAnalyses]);

  const goal = useMemo(() => {
    if (!analysis) return null;
    return goalContribution({
      revenueManwon: analysis.cost.margin + analysis.cost.totalCost,
      approved: approvedNow,
      weightedBefore: approvedNow || !simIfApproved ? null : simResult.achievement.weighted,
      weightedAfter: simIfApproved ? simIfApproved.achievement.weighted : simResult.achievement.weighted,
      targetManwon: REVENUE_TARGET,
      confirmedManwon: CONFIRMED_REVENUE,
    });
  }, [analysis, approvedNow, simIfApproved, simResult]);

  const sampleChips = useMemo(
    () =>
      Object.values(allAnalyses)
        .filter((item) => !item.custom)
        .sort((a, b) => a.rfpId.localeCompare(b.rfpId))
        .map((item) => ({ id: item.rfpId, label: item.verdict.label, final: item.scores.final })),
    [allAnalyses],
  );

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-3">
      <header className="panel px-3 py-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[linear-gradient(160deg,#2f7bdc,#1b4f96)] text-[11px] font-black tracking-tight text-[#eaf3ff]">
              G/N
            </span>
            <div>
              <h1 className="text-[14px] font-bold leading-tight text-[#eef4fc]">B2B AX Go/No-Go 판단 코파일럿</h1>
              <p className="text-[10.5px] text-[#7f8fa6]">
                공고 1건을 요건, 점수, 원가, 리스크, 제안 뼈대로 30분 안에 정리합니다
              </p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="chip">가상 RFP 6건</span>
            <button
              type="button"
              className="btn !h-7 !text-[11px]"
              onClick={() => setPanelOpen(true)}
              aria-expanded={panelOpen}
              aria-controls="simulator-panel"
            >
              연간 시뮬레이터
            </button>
            <button type="button" className="btn btn-ghost !h-7 !text-[11px]" onClick={reset}>
              데모 초기화
            </button>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[rgba(120,145,180,0.16)] pt-2">
          <div
            role="tablist"
            aria-label="분석 보기 모드"
            className="flex items-center gap-1 rounded-lg bg-[rgba(9,14,22,0.8)] p-0.5 ring-1 ring-[rgba(120,145,180,0.22)]"
          >
            {(["summary", "detail"] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={view === mode}
                data-testid={`view-tab-${mode}`}
                onClick={() => setView(nextView(view, mode))}
                className={[
                  "flex min-h-[40px] items-center gap-1.5 rounded-md px-2.5 py-[5px] text-[12px] font-bold transition sm:min-h-0",
                  view === mode
                    ? "bg-[rgba(79,156,255,0.24)] text-[#d8ecff] ring-1 ring-[rgba(79,156,255,0.55)]"
                    : "text-[#8b9bb1] hover:bg-[rgba(45,62,88,0.55)] hover:text-[#d3dfee]",
                ].join(" ")}
              >
                {VIEW_LABEL[mode]}
                {mode === "summary" ? (
                  <span className="rounded bg-[rgba(79,156,255,0.16)] px-1 text-[9px] font-bold text-[#8fc0ff]">
                    기본
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <p className="hidden text-[10.5px] text-[#7f8fa6] sm:block">{VIEW_HINT[view]}</p>
          {view === "detail" ? (
            <div className="order-last w-full lg:order-none lg:ml-2 lg:w-auto">
              <StepHeader step={step} onSelect={setStep} hasAnalysis={Boolean(activeAnalysis)} />
            </div>
          ) : (
            <span className="order-last w-full text-[10.5px] text-[#71839a] lg:order-none lg:ml-auto lg:w-auto">
              {activeAnalysis
                ? `${activeAnalysis.rfpId} · ${VERDICT_KO[activeAnalysis.verdict.label]} ${activeAnalysis.scores.final}점`
                : "샘플 공고를 고르면 3초 요약이 나옵니다"}
            </span>
          )}
        </div>
      </header>

      {view === "summary" ? (
        activeAnalysis ? (
          <SummaryView
            analysis={activeAnalysis}
            bidRate={bidRate}
            onBidRate={setBidRate}
            goal={goal}
            samples={sampleChips}
            selectedId={rfpId}
            onSelectSample={selectSample}
            onCopy={copy}
            onShowDetail={() => setView("detail")}
          />
        ) : (
          <SummaryEmptyState
            samples={sampleCards}
            selectedId={rfpId}
            onSelectSample={selectSample}
            rawText={rawText}
            kind={kind}
            onText={setRawText}
            onKind={setKind}
            onAnalyze={analyzePasted}
            onShowDetail={() => setView("detail")}
          />
        )
      ) : (
      <div className="mt-3 grid gap-3 lg:grid-cols-[320px_minmax(0,1fr)_360px]">
        <div className={`min-w-0 ${leftVisible ? "block" : "hidden lg:block"}`}>
          <Panel
            step="1"
            title="입력과 핵심 조건 추출"
            caption="샘플 공고를 누르거나 공고문을 붙여넣으면 조건을 구조화합니다."
            active={step === 1}
          >
            <div className="space-y-2.5">
              <div>
                <p className="section-label mb-1">샘플 공고 6건</p>
                <SampleCards samples={sampleCards} selectedId={rfpId} onSelect={selectSample} />
              </div>
              <PasteInput
                rawText={rawText}
                kind={kind}
                onText={setRawText}
                onKind={setKind}
                onAnalyze={analyzePasted}
              />
              {activeAnalysis ? (
                <ExtractionCards analysis={activeAnalysis} overrides={overrides} onChange={applyOverrides} />
              ) : (
                <p className="card-flat px-2.5 py-3 text-[11px] leading-relaxed text-[#8294ab]">
                  샘플 공고 하나를 눌러보세요. 판정까지 바로 보여드립니다. 텍스트 입력 없이 클릭 1회로 판정 결과를 볼
                  수 있습니다.
                </p>
              )}
            </div>
          </Panel>
        </div>

        <div className={`min-w-0 ${centerVisible ? "block" : "hidden lg:block"}`}>
          <Panel
            step="2"
            title="판정과 스코어링"
            caption="추천 판정과 4축 점수, 조항과 수치 근거, 원가와 마진을 함께 봅니다."
            active={step === 2}
          >
            {activeAnalysis ? (
              <div className="space-y-3">
                {isCustom ? (
                  <p className="rounded-md border border-[rgba(79,156,255,0.35)] bg-[rgba(79,156,255,0.1)] px-2 py-1 text-[11px] text-[#a9cdf7]">
                    샘플이 아닌 공고입니다. 정답 비교 없이 규칙대로만 판정합니다.
                  </p>
                ) : null}
                {activeAnalysis.verdict.label === "HOLD" ? (
                  <p className="rounded-md border border-[rgba(214,158,46,0.5)] bg-[rgba(214,158,46,0.12)] px-2 py-1 text-[11px] text-[#ecc887]">
                    {activeAnalysis.verdict.summary} 빠진 항목: {activeAnalysis.missing.join(", ")}
                  </p>
                ) : null}
                <VerdictBadge analysis={activeAnalysis} />
                <div>
                  <p className="section-label mb-1">4축 점수</p>
                  <AxisBars axis={activeAnalysis.axis} />
                </div>
                <div>
                  <p className="section-label mb-1">축별 근거</p>
                  <EvidenceTable details={activeAnalysis.scores.details} />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <p className="section-label">마진 카드</p>
                    <span className="text-[10px] text-[#71839a]">투찰률을 눌러 시나리오를 비교하세요</span>
                  </div>
                  <MarginCard cost={activeAnalysis.cost} bidRate={bidRate} onBidRate={setBidRate} />
                </div>
                <ScenarioCompare
                  verdict={activeAnalysis.verdict}
                  baseFinal={activeAnalysis.scores.final}
                  baseMarginRate={activeAnalysis.cost.marginRate}
                />
                <div>
                  <p className="section-label mb-1">요건 판정과 근거</p>
                  <div className="overflow-x-auto">
                    <table className="table">
                      <caption className="sr-only">요건별 판정과 근거</caption>
                      <thead>
                        <tr>
                          <th scope="col">요건</th>
                          <th scope="col">조항</th>
                          <th scope="col">판정</th>
                          <th scope="col">근거</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeAnalysis.requirements.map((req) => (
                          <tr key={req.id}>
                            <td className="min-w-[120px] text-[11px]">
                              <span className="mr-1 font-mono text-[9.5px] text-[#7f93ad]">{req.id}</span>
                              {req.label}
                            </td>
                            <td className="whitespace-nowrap text-[10.5px] text-[#a9bad0]">{req.clauseRef}</td>
                            <td className="whitespace-nowrap text-[10.5px]">
                              <span
                                className={
                                  req.status === "met"
                                    ? "text-[#7ee2b3]"
                                    : req.status === "gapResolvable"
                                      ? "text-[#f0c179]"
                                      : req.status === "gapBlocking"
                                        ? "text-[#f4a1a1]"
                                        : "text-[#bcc8d8]"
                                }
                              >
                                {STATUS_KO[req.status] ?? req.status}
                              </span>
                            </td>
                            <td className="min-w-[160px] text-[10.5px] text-[#b6c6da]">{req.evidence}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <p className="text-[10.5px] leading-relaxed text-[#71839a]">
                  추천 판정입니다. 최종 결정은 화면 4에서 승인, 보류, 반려 중 하나로 남겨 주세요. 적용 리스크 감점{" "}
                  {activeAnalysis.scores.penalty}점, 리소스 초과 {activeAnalysis.verdict.overloadMM.toFixed(1)}MM.
                </p>
              </div>
            ) : (
              <div className="grid h-full min-h-[420px] place-items-center px-4 py-6">
                <div className="w-full max-w-[520px]">
                  <p className="text-center text-[13px] font-semibold text-[#cddaeb]">아직 판정할 공고가 없습니다</p>
                  <p className="mt-1 text-center text-[11.5px] leading-relaxed text-[#8294ab]">
                    왼쪽 샘플 공고 6건 중 하나를 누르면 클릭 1회로 요건 추출부터 판정까지 계산됩니다. 텍스트 입력은
                    필요 없습니다.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-1.5">
                    {[
                      { n: "1", t: "조건 추출", d: "예산, 납기, 실적, 인증, 인력 4개 요건 구조화" },
                      { n: "2", t: "판정과 스코어링", d: "5축 점수와 리스크 감점, 원가와 마진 계산" },
                      { n: "3", t: "리스크와 질문", d: "감점 태그별 대응 방안과 고객사 확인 질문" },
                      { n: "4", t: "제안 뼈대", d: "4개 섹션 초안과 클로드, 제미나이 프롬프트" },
                    ].map((item) => (
                      <div key={item.n} className="card-flat px-2.5 py-2">
                        <p className="text-[11.5px] font-semibold text-[#cfdcec]">
                          <span className="mr-1 font-mono text-[10px] text-[#7f93ad]">{item.n}</span>
                          {item.t}
                        </p>
                        <p className="mt-0.5 text-[10.5px] leading-snug text-[#8294ab]">{item.d}</p>
                      </div>
                    ))}
                  </div>
                  <div className="card-flat mt-2 px-2.5 py-2 text-[10.5px] leading-relaxed text-[#98a9c0]">
                    <p>
                      점수 구성 S1 자격 30, S2 실적 25, S3 리소스 20, S4 수익성 15, S5 전략 10, 리스크 감점 0~20.
                    </p>
                    <p className="mt-0.5">
                      판정 규칙은 순서대로 적용합니다. 해소 불가 필수 요건이 있으면 No-Go, 해소 가능 갭이나 공수
                      초과가 있으면 최대 Conditional Go, 그 외에는 70점 이상 Go, 50점 이상 Conditional Go입니다.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </Panel>
        </div>

        <div className={`min-w-0 ${rightVisible ? "block" : "hidden lg:block"}`}>
          <div className="space-y-3">
            <Panel
              step="3"
              title="수행 리스크와 디스커버리 질문"
              caption="감점 태그에서 만든 리스크 카드와 고객사에 먼저 물어볼 질문입니다."
              active={step === 3}
            >
              {activeAnalysis ? (
                <div className="space-y-2.5">
                  <RiskCards risks={activeAnalysis.risks} penalty={activeAnalysis.scores.penalty} />
                  <DiscoveryList
                    questions={activeAnalysis.discovery}
                    client={activeAnalysis.client}
                    onCopy={copy}
                  />
                  <button
                    type="button"
                    className="btn btn-primary w-full !h-8"
                    onClick={() => setStep(4)}
                  >
                    제안 뼈대 만들기
                  </button>
                </div>
              ) : (
                <p className="card-flat px-2.5 py-3 text-[11px] text-[#8294ab]">
                  공고를 선택하면 적용 리스크 태그와 질문 목록이 여기에 나옵니다.
                </p>
              )}
            </Panel>

            <Panel
              step="4"
              title="제안 뼈대 초안"
              caption="4개 섹션 초안, 마크다운 복사, 클로드와 제미나이 프롬프트 복사입니다."
              active={step === 4}
            >
              {activeAnalysis && proposal && currentRfp ? (
                <div className="space-y-2.5">
                  <PromptButtons
                    rfp={currentRfp}
                    analysis={activeAnalysis}
                    notes={notes}
                    onAddNote={(note) => setNotes((prev) => [...prev, note])}
                    onCopy={copy}
                  />
                  <ProposalEditor
                    proposal={proposal}
                    verdict={activeAnalysis.verdict}
                    decision={decision}
                    onSectionChange={(key, body) => {
                      setProposal((prev) =>
                        prev
                          ? {
                              ...prev,
                              sections: prev.sections.map((section) =>
                                section.key === key ? { ...section, body, locked: true } : section,
                              ),
                            }
                          : prev,
                      );
                      notify("섹션을 저장하고 잠갔습니다.");
                    }}
                    onToggleLock={(key) => {
                      setProposal((prev) =>
                        prev
                          ? {
                              ...prev,
                              sections: prev.sections.map((section) =>
                                section.key === key ? { ...section, locked: !section.locked } : section,
                              ),
                            }
                          : prev,
                      );
                    }}
                    onCopy={copy}
                    onDecide={(next) => {
                      setDecisions((prev) => ({ ...(rfpId ? { ...prev, [rfpId]: next } : prev) }));
                      notify(
                        next.action === "approve"
                          ? "승인으로 기록했습니다. 시뮬레이터 확정 매출에 반영됩니다."
                          : next.action === "hold"
                            ? "보류로 기록했습니다."
                            : "반려로 기록했습니다.",
                      );
                    }}
                  />
                </div>
              ) : (
                <p className="card-flat px-2.5 py-3 text-[11px] text-[#8294ab]">
                  판정이 끝나면 제안 배경, 아키텍처, 일정, ROI 초안이 여기에 채워집니다.
                </p>
              )}
            </Panel>
          </div>
        </div>
      </div>
      )}

      <SimulatorPanel
        open={panelOpen}
        onToggle={() => setPanelOpen((prev) => !prev)}
        result={simResult}
        candidates={candidates}
        onToggleCandidate={(id) => setIncluded((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }))}
        defaults={probabilityDefaults}
        onDefaultsChange={setProbabilityDefaults}
      />

      <div
        role="status"
        aria-live="polite"
        className={[
          "pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[rgba(79,156,255,0.5)] bg-[rgba(12,20,32,0.96)] px-3 py-1.5 text-[11.5px] text-[#cfe6ff] shadow-lg transition-opacity",
          toast ? "opacity-100" : "opacity-0",
        ].join(" ")}
      >
        {toast ?? " "}
      </div>
    </div>
  );
}
