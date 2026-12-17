"use client";

/**
 * 이 파일이 하는 일
 * 화면 1의 추출 결과 카드 5종입니다. 예산, 납기, 핵심 요구사항, 평가와 결정 기준, 필수 자격을
 * 보여주고 값을 직접 고칠 수 있게 합니다. 값이 바뀌면 상위에서 재판정이 실행됩니다.
 * 추출 신뢰도 막대와 미추출 항목 안내도 여기에서 그립니다.
 * 필요한 환경변수: 없음
 */

import type { AnalysisResult } from "@/lib/types";
import type { AnalyzeOverrides } from "@/lib/engine/analyze";
import { STATUS_KO, eok, pct } from "@/lib/format";

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card-flat px-2.5 py-2">
      <p className="section-label">{title}</p>
      <div className="mt-1 space-y-1">{children}</div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 whitespace-nowrap text-[11px] text-[#8fa1b8]">{label}</span>
      <div className="flex min-w-0 justify-end text-right text-[12px] text-[#dbe6f4]">{children}</div>
    </div>
  );
}

export function ExtractionCards({
  analysis,
  overrides,
  onChange,
}: {
  analysis: AnalysisResult;
  overrides: AnalyzeOverrides;
  onChange: (patch: AnalyzeOverrides) => void;
}) {
  const fields = analysis.fields;
  const budget = overrides.budget === undefined ? (fields.budget ?? 0) : (overrides.budget ?? 0);
  const period = overrides.period ?? fields.period ?? { start: "", end: "" };
  const deadline = overrides.deadline ?? fields.deadline ?? "";
  const scoring = overrides.scoring ?? fields.scoring ?? { tech: 80, price: 20 };
  const confidence = analysis.confidence;
  const missing = analysis.missing;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="section-label">추출 결과</span>
        <span className="text-[10.5px] text-[#8fa1b8] tnum">신뢰도 {pct(confidence * 100, 0)}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(45,62,88,0.7)]">
        <div
          className={[
            "h-full rounded-full transition-all",
            confidence >= 0.8 ? "bg-[#2f9e6a]" : confidence >= 0.5 ? "bg-[#c2811a]" : "bg-[#b83a3a]",
          ].join(" ")}
          style={{ width: `${Math.round(confidence * 100)}%` }}
          role="progressbar"
          aria-valuenow={Math.round(confidence * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="추출 신뢰도"
        />
      </div>
      {missing.length > 0 ? (
        <p className="rounded-md border border-[rgba(214,158,46,0.4)] bg-[rgba(214,158,46,0.1)] px-2 py-1 text-[11px] text-[#e6c789]">
          {missing.length}개 항목을 확인하지 못했습니다. 노란 칸을 채우면 판정할 수 있습니다: {missing.join(", ")}
        </p>
      ) : null}

      <Card title="예산">
        <Row label="금액">
          <div className="flex items-center gap-1">
            <input
              type="number"
              step="0.1"
              value={budget > 0 ? (budget / 10000).toFixed(2) : ""}
              onChange={(event) => {
                const raw = event.target.value.trim();
                if (raw === "") {
                  onChange({ budget: null });
                  return;
                }
                const value = Number(raw);
                onChange({ budget: Number.isFinite(value) ? Math.round(value * 10000) : null });
              }}
              aria-label="예산 (억 원)"
              className={`field w-20 text-right tnum ${fields.budget === null ? "field-warn" : ""}`}
            />
            <span className="text-[11px] text-[#8fa1b8]">억</span>
          </div>
        </Row>
        <Row label="부가세">
          <span className="text-[11.5px]">{fields.budgetIncludesVat ? "포함 (공급가 환산)" : "별도 (공급가)"}</span>
        </Row>
      </Card>

      <Card title="납기">
        <Row label="사업 기간">
          <div className="flex items-center gap-1">
            <input
              type="text"
              inputMode="numeric"
              placeholder="YYYY-MM"
              value={period.start}
              onChange={(event) => onChange({ period: { ...period, start: event.target.value } })}
              aria-label="사업 시작월"
              className={`field w-[84px] text-right tnum ${fields.period === null ? "field-warn" : ""}`}
            />
            <span className="text-[#6d7f95]">~</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="YYYY-MM"
              value={period.end}
              onChange={(event) => onChange({ period: { ...period, end: event.target.value } })}
              aria-label="사업 종료월"
              className={`field w-[84px] text-right tnum ${fields.period === null ? "field-warn" : ""}`}
            />
          </div>
        </Row>
        <Row label="제출 마감">
          <input
            type="text"
            inputMode="numeric"
            placeholder="YYYY-MM-DD"
            value={deadline}
            onChange={(event) => onChange({ deadline: event.target.value })}
            aria-label="제출 마감일"
            className={`field w-[112px] text-right tnum ${fields.deadline === null ? "field-warn" : ""}`}
          />
        </Row>
        <Row label="착수 기한">
          <span className="text-[11.5px]">
            {fields.startWithinDays ? `계약 후 ${fields.startWithinDays}일 내` : "별도 조건 없음"}
          </span>
        </Row>
      </Card>

      <Card title="핵심 요구사항">
        <div className="flex flex-wrap gap-1">
          {(fields.taskTags.length > 0 ? fields.taskTags : ["태그 없음"]).map((tag) => (
            <span key={tag} className="chip">
              {tag}
            </span>
          ))}
        </div>
        <Row label="상주">
          <span className="text-[11.5px]">
            {fields.onsite ? `${fields.onsite.count}명 / ${fields.onsite.months}개월` : "없음"}
          </span>
        </Row>
        <Row label="공동수급">
          <span className="text-[11.5px]">{fields.jointAllowed ? "허용" : "불가"}</span>
        </Row>
      </Card>

      <Card title="평가와 결정 기준">
        <Row label="기술 / 가격">
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={scoring.tech}
              onChange={(event) => onChange({ scoring: { ...scoring, tech: Number(event.target.value) } })}
              aria-label="기술 배점"
              className="field w-14 text-right tnum"
            />
            <span className="text-[#6d7f95]">/</span>
            <input
              type="number"
              value={scoring.price}
              onChange={(event) => onChange({ scoring: { ...scoring, price: Number(event.target.value) } })}
              aria-label="가격 배점"
              className="field w-14 text-right tnum"
            />
          </div>
        </Row>
        <Row label="가점 인증">
          <span className="text-[11.5px]">
            {fields.bonusCertIds.length > 0 ? fields.bonusCertIds.join(", ") : "없음"}
          </span>
        </Row>
      </Card>

      <Card title="필수 자격">
        <ul className="space-y-1">
          {analysis.requirements.map((req) => (
            <li key={req.id} className="text-[11.5px] leading-snug">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[#cfdcec]">
                  <span className="mr-1 font-mono text-[10px] text-[#7f93ad]">{req.id}</span>
                  {req.label}
                </span>
                <span
                  className={[
                    "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                    req.status === "met"
                      ? "bg-[rgba(31,157,99,0.18)] text-[#7ee2b3]"
                      : req.status === "gapResolvable"
                        ? "bg-[rgba(194,129,26,0.2)] text-[#f0c179]"
                        : req.status === "gapBlocking"
                          ? "bg-[rgba(184,58,58,0.22)] text-[#f4a1a1]"
                          : "bg-[rgba(91,106,128,0.3)] text-[#bcc8d8]",
                  ].join(" ")}
                >
                  {STATUS_KO[req.status] ?? req.status}
                </span>
              </div>
            </li>
          ))}
          {analysis.requirements.length === 0 ? (
            <li className="text-[11px] text-[#e0b567]">요건을 찾지 못했습니다. 원문을 보면서 직접 채워주세요.</li>
          ) : null}
        </ul>
      </Card>

      <p className="text-[10.5px] leading-relaxed text-[#6f8098]">
        예산 {eok(budget)} 기준, 판정은 추천이며 최종 결정은 화면 4에서 남깁니다. 필드를 고치면 중앙 판정이 바로
        다시 계산됩니다.
      </p>
    </div>
  );
}
