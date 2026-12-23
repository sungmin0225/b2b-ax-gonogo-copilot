/**
 * 이 파일이 하는 일
 * v1 규칙 기반 코파일럿과 v2 도구 호출형 수주 에이전트를 나란히 비교하는 인라인 패널입니다.
 * 입력 패널의 v1 vs v2 비교 탭을 누르면 펼쳐지고, 판정 방식, 근거 보강, 재시도 루프, 사람 승인, 투명성,
 * 적합한 상황 여섯 항목을 카드로 보여줍니다. Esc 키나 닫기 버튼으로 원래 입력 화면으로 돌아갑니다.
 * 필요한 환경변수: 없음
 */

import { useEffect, useRef } from "react";

export const COMPARE_ROWS: { topic: string; v1: string; v2: string }[] = [
  {
    topic: "판정 방식",
    v1: "규칙 엔진이 5축 스코어링과 원가, 리스크 감점을 계산해 Go, Conditional Go, No-Go를 냅니다.",
    v2: "같은 규칙 엔진을 run_gonogo_rule_engine 도구로 불러 판정과 점수를 그대로 고정합니다. 판정은 규칙, 탐색과 설명은 에이전트가 맡습니다.",
  },
  {
    topic: "근거 보강",
    v1: "공고 원문에서 정규식으로 뽑은 요건과 사내 고정 데이터 안에서만 근거를 찾습니다.",
    v2: "원문 조회, 익명화 과거 실적 검색, 마진과 부하 시뮬레이션을 스스로 골라 호출해 근거를 보강합니다.",
  },
  {
    topic: "재시도 루프",
    v1: "한 번 계산하면 끝입니다. 빠진 근거는 사람이 확인 질문으로 메웁니다.",
    v2: "audit_evidence_gaps 자기검증에서 갭이 나오면 다른 도구를 한 번 더 호출한 뒤 다시 검증합니다.",
  },
  {
    topic: "사람 승인",
    v1: "제안 편집기에서 승인, 보류, 반려를 기록합니다.",
    v2: "외부 전송과 등록은 자동으로 하지 않고 승인 게이트(승인해서 제안 브리프 확정, 보류, 추가 질문)에서 멈춥니다.",
  },
  {
    topic: "투명성",
    v1: "같은 입력에는 항상 같은 점수와 판정이 나와 재현이 쉽습니다.",
    v2: "매 스텝의 생각, 도구 이름, 입력, 관찰 결과, 소요 ms를 Trace 타임라인으로 남깁니다. 최대 6라운드와 중복 호출 차단이 걸려 있습니다.",
  },
  {
    topic: "적합한 상황",
    v1: "정해진 형식의 공고문을 빠르게 같은 기준으로 비교할 때 적합합니다.",
    v2: "공고가 불완전하거나 정보가 흩어져 있어 근거를 찾아 재검증하고 초안까지 받아야 할 때 적합합니다.",
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export function CompareV1V2({ open, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <section
      aria-label="v1과 v2 비교"
      data-testid="compare-panel"
      className="mt-2"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[13.5px] font-bold text-[#eef4fc]">v1 규칙 기반 코파일럿과 v2 수주 에이전트 비교</h3>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[#9fb1c8]">
            왜 규칙 엔진과 코파일럿 조합(v1)에서 도구 호출형 에이전트(v2)로 확장했는지 여섯 항목으로 정리했습니다.
          </p>
        </div>
        <button ref={closeRef} type="button" className="btn shrink-0" data-testid="compare-close" onClick={onClose}>
          닫기
        </button>
      </div>

      <div className="mt-2 grid gap-1.5 md:grid-cols-2 xl:grid-cols-3">
        {COMPARE_ROWS.map((row) => (
          <article key={row.topic} data-testid="compare-row" className="card-flat px-2.5 py-2">
            <h4 className="text-[12px] font-bold text-[#dbe7f7]">{row.topic}</h4>
            <p className="mt-1 break-words text-[11.5px] leading-snug text-[#a9bbd1]">
              <span className="mr-1 rounded bg-[rgba(120,145,180,0.2)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#c0cbda]">v1</span>
              {row.v1}
            </p>
            <p className="mt-1 break-words text-[11.5px] leading-snug text-[#dce8f6]">
              <span className="mr-1 rounded bg-[rgba(79,156,255,0.2)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#9cc9ff]">v2</span>
              {row.v2}
            </p>
          </article>
        ))}
      </div>

      <p className="mt-2 rounded-lg border border-[rgba(79,156,255,0.3)] bg-[rgba(79,156,255,0.08)] px-2.5 py-1.5 text-[11.5px] leading-snug text-[#bcd6f5]">
        핵심 원칙: v1의 결정론적 규칙 엔진을 그대로 보존했습니다. v2는 판정을 새로 만들지 않고 규칙 엔진을 도구로 호출하며,
        부족한 근거를 스스로 탐색하고 자기검증하는 루프만 더합니다. 외부로 무언가를 보내는 일은 사람 승인 없이는 하지 않습니다.
      </p>
    </section>
  );
}
