"use client";

/**
 * 이 파일이 하는 일
 * 의사결정 요약 뷰입니다. 판정 배너, 4대 KPI 카드(투찰가와 마진, 리소스 병목, 통과 조건, 연간 목표 기여도),
 * 5축 적합도 가로 막대, 필수 확인 질문 TOP 3를 데스크톱(lg 이상)에서는 스크롤 없이 한 화면에 배치하고,
 * 모바일에서는 KPI 카드를 2열로 묶습니다. 투찰률 토글과
 * 제안 뼈대 요약 보기/복사, 실무 디테일 전환 버튼을 여기에서 제공합니다.
 * 필요한 환경변수: 없음
 */

import { useState } from "react";
import type { AnalysisResult, VerdictLabel } from "@/lib/types";
import { buildDecisionSummary, type KpiTone, type SummaryGoal, type SummaryKpi } from "@/lib/engine/summary";
import { proposalToMarkdown } from "@/lib/engine/proposal";
import { VERDICT_CLASS, VERDICT_KO } from "@/lib/format";
import { SampleCards, type SampleCard } from "@/components/SampleCards";
import { PasteInput } from "@/components/PasteInput";

export interface SampleVerdictChip {
  id: string;
  label: VerdictLabel;
  final: number;
}

const TONE_BORDER: Record<KpiTone, string> = {
  go: "border-l-[#1f9d63]",
  conditional: "border-l-[#c2811a]",
  nogo: "border-l-[#b83a3a]",
  warn: "border-l-[#d69e2e]",
  neutral: "border-l-[#4f9cff]",
};

const TONE_TEXT: Record<KpiTone, string> = {
  go: "text-[#7ee2b3]",
  conditional: "text-[#f3c273]",
  nogo: "text-[#f79c9c]",
  warn: "text-[#ecc887]",
  neutral: "text-[#e8f1ff]",
};

function barTone(ratio: number): string {
  if (ratio >= 0.8) return "bg-[#2f9e6a]";
  if (ratio >= 0.6) return "bg-[#4f9cff]";
  if (ratio >= 0.4) return "bg-[#c2811a]";
  return "bg-[#b83a3a]";
}

function firstSentence(body: string): string {
  const line = body
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.length > 0 && !item.startsWith("##") && !item.startsWith("|") && !item.startsWith("---"));
  if (!line) return "";
  const clean = line.replace(/^[-*]\s*/, "").replace(/\*\*/g, "");
  return clean.length > 78 ? `${clean.slice(0, 78)}…` : clean;
}

function BidRateToggle({ bidRate, onBidRate }: { bidRate: number; onBidRate: (rate: number) => void }) {
  return (
    <div className="mt-1.5 sm:flex sm:items-center sm:gap-1">
      <span className="block text-[10px] text-[#7f8fa6] sm:mr-1 sm:inline">투찰률</span>
      <div className="mt-1 flex items-center gap-1 sm:mt-0">
        {[100, 95, 90].map((rate) => (
          <button
            key={rate}
            type="button"
            onClick={() => onBidRate(rate)}
            aria-pressed={bidRate === rate}
            aria-label={`투찰률 ${rate}% 적용`}
            className={[
              "min-h-[36px] min-w-[44px] rounded px-2.5 py-[1px] text-[10.5px] font-semibold tnum transition sm:min-h-0 sm:min-w-0 sm:px-1.5",
              bidRate === rate
                ? "bg-[rgba(79,156,255,0.24)] text-[#c6e2ff] ring-1 ring-[rgba(79,156,255,0.55)]"
                : "bg-[rgba(29,41,60,0.6)] text-[#8fa1b8] hover:text-[#c9d8ea]",
            ].join(" ")}
          >
            {rate}%
          </button>
        ))}
      </div>
    </div>
  );
}

function KpiCard({
  kpi,
  bidRate,
  onBidRate,
}: {
  kpi: SummaryKpi;
  bidRate: number;
  onBidRate: (rate: number) => void;
}) {
  return (
    <div
      data-testid={`kpi-${kpi.key}`}
      className={`card-flat flex min-w-0 flex-col border-l-2 px-2.5 py-2.5 sm:px-3 ${TONE_BORDER[kpi.tone]}`}
    >
      <p className="text-[10.5px] font-semibold tracking-wide text-[#8fa1b8]">{kpi.label}</p>
      <p className={`mt-1 text-[18px] font-bold leading-tight tnum ${TONE_TEXT[kpi.tone]}`}>{kpi.value}</p>
      <p className="mt-1 text-[10.5px] leading-snug text-[#8294ab]">{kpi.sub}</p>
      {kpi.key === "margin" ? <BidRateToggle bidRate={bidRate} onBidRate={onBidRate} /> : null}
    </div>
  );
}

export function SummaryView({
  analysis,
  bidRate,
  onBidRate,
  goal,
  samples,
  selectedId,
  onSelectSample,
  onCopy,
  onShowDetail,
}: {
  analysis: AnalysisResult;
  bidRate: number;
  onBidRate: (rate: number) => void;
  goal: SummaryGoal | null;
  samples: SampleVerdictChip[];
  selectedId: string | null;
  onSelectSample: (id: string) => void;
  onCopy: (text: string, label: string) => void;
  onShowDetail: () => void;
}) {
  const summary = buildDecisionSummary(analysis, { bidRate, goal });
  const [showProposal, setShowProposal] = useState(false);
  const markdown = proposalToMarkdown(analysis.proposal);

  const copyQuestions = () => {
    const body = [
      `${analysis.client} 담당자님께`,
      "",
      "안녕하세요. 사업 참여를 검토하며 확인이 필요한 항목을 정리했습니다.",
      "아래 내용에 대해 알려주시면 검토에 반영하겠습니다.",
      "",
      ...summary.topQuestions.map((question, index) => `${index + 1}. ${question.text}`),
      "",
      "확인 부탁드립니다. 감사합니다.",
    ].join("\n");
    onCopy(body, "확인 질문 TOP 3를 메일 본문으로");
  };

  return (
    <div className="mt-3 space-y-2.5" data-testid="summary-view" aria-label="의사결정 요약">
      <div className="panel flex flex-wrap items-center gap-1.5 px-3 py-2">
        <span className="section-label mr-1">공고 전환</span>
        {samples.map((sample) => {
          const selected = selectedId === sample.id;
          return (
            <button
              key={sample.id}
              type="button"
              onClick={() => onSelectSample(sample.id)}
              aria-pressed={selected}
              aria-label={`${sample.id} ${VERDICT_KO[sample.label]} ${sample.final}점`}
              className={[
                "flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-[3px] text-[11px] transition sm:min-h-0 sm:px-2",
                selected
                  ? "bg-[rgba(79,156,255,0.16)] ring-1 ring-[rgba(79,156,255,0.55)]"
                  : "bg-[rgba(15,23,36,0.7)] ring-1 ring-[rgba(120,145,180,0.18)] hover:ring-[rgba(79,156,255,0.45)]",
              ].join(" ")}
            >
              <span className="font-mono text-[10px] text-[#7f93ad]">{sample.id}</span>
              <span className={`${VERDICT_CLASS[sample.label]} !px-1.5 !py-0 !text-[10px]`}>
                {VERDICT_KO[sample.label]}
              </span>
              <span className="tnum text-[#cfdcec]">{sample.final}</span>
            </button>
          );
        })}
        <span className="ml-auto text-[10.5px] text-[#7f8fa6]">
          {summary.meta.rfpId} · 마감 {summary.meta.deadline ?? "-"} · {summary.meta.period}
        </span>
      </div>

      <section aria-label="최종 판정" data-testid="summary-verdict" className="panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className={`${VERDICT_CLASS[summary.verdict.label]} !px-3 !py-1 !text-[15px]`}>
            {summary.verdict.labelKo}
          </span>
          <span className="text-[34px] font-black leading-none tnum text-[#eaf2ff]">{summary.verdict.final}</span>
          <span className="text-[12px] text-[#8fa1b8]">/ 100점</span>
          <span className="chip">{summary.verdict.ruleText}</span>
          <span className="chip tnum">리스크 감점 −{summary.riskPenalty}점</span>
          <span className="chip tnum">총 {summary.meta.totalMM.toFixed(1)}MM</span>
        </div>
        <p className="mt-2 text-[13.5px] font-medium leading-snug text-[#dce7f5]">{summary.verdict.reason}</p>
        <p className="mt-1 flex items-start gap-1.5 text-[12px] leading-snug text-[#a9cdf7]">
          <span aria-hidden className="mt-[1px] text-[#4f9cff]">
            →
          </span>
          <span>{summary.verdict.action}</span>
        </p>
        {summary.verdict.condition ? (
          <p className="mt-1 text-[11.5px] text-[#ecc887]">
            조건 시나리오: <span className="font-semibold">{summary.verdict.condition}</span>
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        {summary.kpis.map((kpi) => (
          <KpiCard key={kpi.key} kpi={kpi} bidRate={bidRate} onBidRate={onBidRate} />
        ))}
      </div>

      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-2.5">
          <section aria-label="5축 적합도" data-testid="summary-axes" className="panel px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="section-label">5축 적합도</span>
              <span className="text-[10.5px] text-[#7f8fa6]">만점 100점 · 리스크 감점은 따로 뺍니다</span>
            </div>
            <ul className="mt-1.5 space-y-1.5">
              {summary.axes.map((axis) => {
                const ratio = axis.max > 0 ? axis.score / axis.max : 0;
                return (
                  <li key={axis.key} className="grid grid-cols-[56px_1fr_70px] items-center gap-2">
                    <span className="text-[11.5px] font-semibold text-[#c3cede]">{axis.label}</span>
                    <div
                      className="h-2.5 w-full overflow-hidden rounded-full bg-[rgba(45,62,88,0.6)]"
                      role="img"
                      aria-label={`${axis.label} ${axis.score}점, 만점 ${axis.max}점`}
                    >
                      <div
                        className={`h-full rounded-full ${barTone(ratio)}`}
                        style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }}
                      />
                    </div>
                    <span className="text-right text-[11.5px] tnum text-[#d5e1f0]">
                      {axis.score} <span className="text-[#71839a]">/ {axis.max}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="필수 확인 질문 TOP 3" data-testid="summary-questions" className="panel px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="section-label">필수 확인 질문 TOP 3</span>
              <button type="button" className="btn !h-6 !px-2 !text-[10.5px]" onClick={copyQuestions}>
                메일 본문으로 복사
              </button>
            </div>
            <ol className="mt-1.5 space-y-1.5">
              {summary.topQuestions.map((question, index) => (
                <li key={question.id} className="flex gap-2">
                  <span className="mt-[1px] grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[rgba(79,156,255,0.22)] text-[9.5px] font-bold text-[#9cc9ff]">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] leading-snug text-[#d6e2f1]">{question.text}</p>
                    <p className="text-[10px] text-[#7f93ad]">
                      {question.purpose} · {question.contact}
                    </p>
                  </div>
                </li>
              ))}
              {summary.topQuestions.length === 0 ? (
                <li className="text-[11.5px] text-[#8294ab]">확인이 필요한 질문이 없습니다.</li>
              ) : null}
            </ol>
          </section>
        </div>

        <div className="space-y-2.5">
          <section aria-label="다음 할 일" data-testid="summary-action" className="panel px-3 py-2.5">
            <span className="section-label">다음 할 일</span>
            <p className="mt-1 text-[12.5px] font-semibold leading-snug text-[#e8f1ff]">{summary.verdict.action}</p>
            <div className="mt-2 space-y-1.5">
              <button type="button" className="btn btn-primary w-full" onClick={onShowDetail}>
                실무 디테일 전체 보기 →
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" className="btn !px-2 !text-[11.5px]" onClick={copyQuestions}>
                  질문 3개 복사
                </button>
                <button
                  type="button"
                  className="btn !px-2 !text-[11.5px]"
                  aria-expanded={showProposal}
                  onClick={() => setShowProposal((prev) => !prev)}
                >
                  {showProposal ? "제안 요약 접기" : "제안 뼈대 요약"}
                </button>
              </div>
              <button
                type="button"
                className="btn w-full !text-[11.5px]"
                onClick={() => onCopy(markdown, "제안 뼈대 마크다운")}
              >
                제안 뼈대 마크다운 복사
              </button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-[#71839a]">
              판정 승인·보류 기록, 축별 근거표, 원가 분해, 질문 전체, 제안 편집기는 실무 디테일에 있습니다.
            </p>
          </section>

          {showProposal ? (
            <section aria-label="제안 뼈대 요약" data-testid="summary-proposal" className="panel px-3 py-2.5">
              <span className="section-label">제안 뼈대 요약</span>
              <ul className="mt-1.5 space-y-1.5">
                {analysis.proposal.sections.map((section) => (
                  <li key={section.key} className="card-flat px-2 py-1.5">
                    <p className="text-[11.5px] font-semibold text-[#dbe6f4]">{section.title}</p>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-[#8294ab]">{firstSentence(section.body)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function SummaryEmptyState({
  samples,
  selectedId,
  onSelectSample,
  rawText,
  kind,
  onText,
  onKind,
  onAnalyze,
  onShowDetail,
}: {
  samples: SampleCard[];
  selectedId: string | null;
  onSelectSample: (id: string) => void;
  rawText: string;
  kind: "rfp" | "inquiry";
  onText: (value: string) => void;
  onKind: (value: "rfp" | "inquiry") => void;
  onAnalyze: () => void;
  onShowDetail: () => void;
}) {
  return (
    <div className="mt-3 grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_420px]" data-testid="summary-empty">
      <section aria-label="샘플 공고 선택" className="panel px-3 py-3">
        <span className="section-label">샘플 공고 6건</span>
        <p className="mt-1 text-[12px] leading-relaxed text-[#a9bad0]">
          공고를 한 번 누르면 판정, 4대 지표, 5축 점수, 질문 TOP 3가 요약 화면에 바로 나옵니다.
        </p>
        <div className="mt-2">
          <SampleCards samples={samples} selectedId={selectedId} onSelect={onSelectSample} />
        </div>
      </section>
      <section aria-label="공고문 붙여넣기" className="panel px-3 py-3">
        <PasteInput rawText={rawText} kind={kind} onText={onText} onKind={onKind} onAnalyze={onAnalyze} />
        <div className="card-flat mt-2 px-2.5 py-2 text-[10.5px] leading-relaxed text-[#98a9c0]">
          <p>점수 구성 S1 자격 30, S2 실적 25, S3 리소스 20, S4 수익성 15, S5 전략 10, 리스크 감점 0~20.</p>
          <p className="mt-0.5">
            판정 규칙은 순서대로 적용합니다. 해소 불가 필수 요건이 있으면 No-Go, 해소 가능 갭이나 공수 초과가 있으면
            최대 Conditional Go, 그 외에는 70점 이상 Go, 50점 이상 Conditional Go입니다.
          </p>
        </div>
        <button type="button" className="btn btn-ghost mt-1.5 !h-7 w-full !text-[11px] !justify-start !px-0" onClick={onShowDetail}>
          추출 카드와 원가 근거까지 보려면 실무 디테일로 →
        </button>
      </section>
    </div>
  );
}
