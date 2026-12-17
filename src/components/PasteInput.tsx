"use client";

/**
 * 이 파일이 하는 일
 * 화면 1의 붙여넣기 영역과 입력 유형 선택입니다. 200자 미만이면 추출 버튼을 비활성화하고
 * 글자 수를 안내합니다. 공고문과 고객 문의를 구분해 추출 규칙을 바꿉니다.
 * 필요한 환경변수: 없음
 */

const MAX_LENGTH = 30000;

export function PasteInput({
  rawText,
  kind,
  onText,
  onKind,
  onAnalyze,
}: {
  rawText: string;
  kind: "rfp" | "inquiry";
  onText: (value: string) => void;
  onKind: (value: "rfp" | "inquiry") => void;
  onAnalyze: () => void;
}) {
  const tooShort = rawText.trim().length < 200;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="section-label">공고문 붙여넣기</span>
        <span className="text-[10.5px] text-[#7f8fa6] tnum">
          {rawText.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}자
        </span>
      </div>
      <div className="flex gap-1">
        {(
          [
            { key: "rfp", label: "공고문" },
            { key: "inquiry", label: "고객 문의" },
          ] as const
        ).map((option) => (
          <button
            key={option.key}
            type="button"
            onClick={() => onKind(option.key)}
            aria-pressed={kind === option.key}
            className={[
              "rounded-md px-2 py-1 text-[11.5px] font-semibold transition",
              kind === option.key
                ? "bg-[rgba(79,156,255,0.2)] text-[#bfe0ff] ring-1 ring-[rgba(79,156,255,0.5)]"
                : "bg-[rgba(29,41,60,0.6)] text-[#8fa1b8] hover:text-[#c9d8ea]",
            ].join(" ")}
          >
            {option.label}
          </button>
        ))}
      </div>
      <textarea
        value={rawText}
        onChange={(event) => onText(event.target.value.slice(0, MAX_LENGTH))}
        placeholder="공고문이나 고객 문의 메일을 그대로 붙여넣으면 됩니다. 표 서식은 깨져도 괜찮습니다."
        aria-label="공고문 또는 고객 문의 텍스트"
        className="h-28 w-full resize-y rounded-lg border border-[rgba(120,145,180,0.24)] bg-[rgba(8,13,20,0.85)] p-2.5 text-[12px] leading-relaxed text-[#dbe6f4] placeholder:text-[#5c6c81]"
      />
      <div className="flex items-center gap-2">
        <button type="button" className="btn btn-primary flex-1" onClick={onAnalyze} disabled={tooShort}>
          조건 추출
        </button>
      </div>
      <p className={tooShort ? "text-[11px] text-[#e0b567]" : "text-[11px] text-[#7f8fa6]"}>
        {tooShort
          ? `200자 이상 붙여넣어야 조건을 찾을 수 있습니다. 지금 ${rawText.trim().length}자입니다.`
          : "샘플 공고 하나를 눌러도 판정까지 바로 볼 수 있습니다."}
      </p>
    </div>
  );
}
