/**
 * 이 파일이 하는 일
 * 모든 화면의 공통 틀입니다. 검색엔진 수집 차단 메타데이터, 가상 데이터 배너, 상단 헤더 자리를
 * 잡고 하단 고지 문구를 넣습니다. 회사명, 기관명, 금액이 모두 가상임을 첫 화면부터 알립니다.
 * 필요한 환경변수: 없음
 */

import type { Metadata } from "next";
import "./globals.css";
import { NavTabs } from "@/components/NavTabs";

export const metadata: Metadata = {
  title: "B2B AX Go/No-Go 판단 코파일럿과 RFP 수주 에이전트 v2 | 가상 RFP 공개 데모",
  description:
    "가상 B2B 공고문을 넣으면 요건 구조화, 5축 스코어링, 원가와 마진, 리소스 충돌 검사, 제안 뼈대를 거쳐 Go, Conditional Go, No-Go 판정을 근거와 함께 보여주는 공개 데모입니다. v2 수주 에이전트는 도구를 스스로 골라 호출하고 근거를 자기검증합니다.",
  keywords: ["B2B", "AX", "Go/No-Go", "입찰", "마진", "스코어링", "Next.js"],
  authors: [{ name: "sungmin0225" }],
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="min-h-screen font-sans antialiased">
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          precedence="default"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <div className="sticky top-0 z-50 border-b border-[rgba(120,145,180,0.22)] bg-[rgba(7,10,16,0.92)] backdrop-blur">
          <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-1.5 text-[11.5px] text-[#a8b8cc]">
            <span className="shrink-0 whitespace-nowrap rounded bg-[rgba(79,156,255,0.16)] px-2 py-0.5 font-semibold text-[#8fc0ff]">
              가상 데이터 데모
            </span>
            <p className="truncate">
              가상 B2B 에이전시 및 더미 공고 데이터 기반 공개 데모입니다. 회사, 기관, 금액, 인물은 모두
              가상이며 실존 조직과 관계가 없습니다.
            </p>
          </div>
        </div>
        <NavTabs />
        {children}
        <footer className="mx-auto w-full max-w-[1440px] px-4 pb-10 pt-6">
          <div className="border-t border-[rgba(120,145,180,0.16)] pt-4 text-[11.5px] leading-relaxed text-[#7d8da3]">
            <p>
              이 저장소의 회사, 기관, 계약 금액, 인물은 모두 가상이며 실존 조직과 관계가 없습니다. v1 코파일럿의 판정과
              마진은 규칙 기반 엔진이 계산하고, v2 수주 에이전트는 규칙 엔진을 도구로 호출해 판정을 고정한 채
              탐색과 자기검증만 LLM이 수행합니다.
            </p>
            <p className="mt-1">
              기준일 2026-01-05, 실적 인정 2023-01-01 이후, 금액 단위 억 원, 공수 단위 MM. 입력한 텍스트는
              브라우저 안에서만 처리합니다.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
