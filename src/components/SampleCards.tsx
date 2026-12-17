"use client";

/**
 * 이 파일이 하는 일
 * 화면 1의 샘플 공고 카드 6개입니다. 공고명, 발주처, 예산, 유형만 보여주고 예상 판정은 숨깁니다.
 * 카드를 한 번 누르면 추출과 판정이 바로 실행됩니다.
 * 필요한 환경변수: 없음
 */

import { eok } from "@/lib/format";

export interface SampleCard {
  id: string;
  title: string;
  client: string;
  sector: "public" | "private";
  budget: number;
  summary: string;
}

export function SampleCards({
  samples,
  selectedId,
  onSelect,
}: {
  samples: SampleCard[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
      {samples.map((sample) => (
        <button
          key={sample.id}
          type="button"
          onClick={() => onSelect(sample.id)}
          aria-pressed={selectedId === sample.id}
          className={[
            "group w-full rounded-lg border px-2.5 py-2 text-left transition",
            selectedId === sample.id
              ? "border-[rgba(79,156,255,0.65)] bg-[rgba(79,156,255,0.12)]"
              : "border-[rgba(120,145,180,0.18)] bg-[rgba(15,23,36,0.66)] hover:border-[rgba(79,156,255,0.45)] hover:bg-[rgba(24,35,52,0.85)]",
          ].join(" ")}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] tracking-wide text-[#7f93ad]">{sample.id}</span>
            <span className="chip">{sample.sector === "public" ? "공공" : "민간"}</span>
          </div>
          <p className="mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#e2ecf9]">
            {sample.title}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[#93a5bc]">
            {sample.client} / {eok(sample.budget)}
          </p>
        </button>
      ))}
    </div>
  );
}
