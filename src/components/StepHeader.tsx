"use client";

/**
 * 이 파일이 하는 일
 * 상단 4단계 진행 표시입니다. 완료 단계는 체크, 현재 단계는 강조, 아직 도달하지 않은 단계는
 * 비활성으로 보여주고, 완료 단계는 눌러서 되돌아갈 수 있게 합니다.
 * 필요한 환경변수: 없음
 */

const STEPS = [
  { n: 1, label: "입력과 추출" },
  { n: 2, label: "판정과 스코어링" },
  { n: 3, label: "리스크와 질문" },
  { n: 4, label: "제안 뼈대" },
] as const;

export function StepHeader({
  step,
  onSelect,
  hasAnalysis,
}: {
  step: number;
  onSelect: (n: number) => void;
  hasAnalysis: boolean;
}) {
  return (
    <nav aria-label="진행 단계" className="flex flex-wrap items-center gap-1">
      {STEPS.map((s) => {
        const done = hasAnalysis ? s.n < step : s.n === 1;
        const current = s.n === step;
        const reachable = s.n === 1 || hasAnalysis;
        return (
          <div key={s.n} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => reachable && onSelect(s.n)}
              disabled={!reachable}
              aria-current={current ? "step" : undefined}
              className={[
                "flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 py-2 text-[12px] font-semibold transition sm:min-h-0 sm:py-1",
                current
                  ? "bg-[rgba(79,156,255,0.18)] text-[#bfe0ff] ring-1 ring-[rgba(79,156,255,0.55)]"
                  : done
                    ? "text-[#9fb4cc] hover:bg-[rgba(45,62,88,0.5)]"
                    : "text-[#5f7086]",
                !reachable ? "cursor-not-allowed opacity-60" : "",
              ].join(" ")}
            >
              <span
                className={[
                  "grid h-4 w-4 place-items-center rounded-full text-[10px]",
                  current
                    ? "bg-[#4f9cff] text-[#04121f]"
                    : done
                      ? "bg-[rgba(31,157,99,0.7)] text-[#eafff5]"
                      : "bg-[rgba(91,106,128,0.45)] text-[#c7d3e2]",
                ].join(" ")}
              >
                {done && !current ? "✓" : s.n}
              </span>
              {s.label}
            </button>
            {s.n < STEPS.length ? <span className="text-[#3f4d61]">–</span> : null}
          </div>
        );
      })}
    </nav>
  );
}
