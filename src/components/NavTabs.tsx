"use client";

/**
 * 이 파일이 하는 일
 * 상단 화면 전환 탭입니다. v1 코파일럿(규칙 기반, /)과 v2 수주 에이전트(도구 호출형, /agent)를
 * 오가게 합니다. 현재 경로를 aria-current로 표시하고 모바일에서도 한 줄에 들어가게 합니다.
 * 필요한 환경변수: 없음
 */

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "v1 코파일럿 (규칙 기반)", testId: "nav-v1" },
  { href: "/agent", label: "v2 수주 에이전트", badge: "NEW", testId: "nav-v2" },
];

export function NavTabs() {
  const pathname = usePathname() ?? "/";
  return (
    <nav aria-label="화면 전환" className="mx-auto w-full max-w-[1440px] px-4 pb-1 pt-2">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="버전 선택">
        {TABS.map((tab) => {
          const active = tab.href === "/agent" ? pathname.startsWith("/agent") : pathname === "/" || pathname === "";
          return (
            <Link
              key={tab.href}
              href={tab.href}
              role="tab"
              aria-selected={active}
              aria-current={active ? "page" : undefined}
              data-testid={tab.testId}
              className={[
                "inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                active
                  ? "border-[rgba(79,156,255,0.6)] bg-[rgba(79,156,255,0.16)] text-[#dcecff]"
                  : "border-[rgba(120,145,180,0.2)] bg-[rgba(15,23,36,0.6)] text-[#9fb1c8] hover:border-[rgba(140,170,210,0.42)] hover:text-[#dbe6f5]",
              ].join(" ")}
            >
              <span>{tab.label}</span>
              {tab.badge ? (
                <span className="rounded bg-[rgba(31,157,99,0.24)] px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-[#6ee7ae]">
                  {tab.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
