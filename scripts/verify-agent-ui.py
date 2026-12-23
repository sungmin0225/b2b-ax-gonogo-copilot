"""
이 스크립트가 하는 일
v2 수주 에이전트 화면(/agent)과 v1 화면(/)을 헤드리스 Chromium으로 검증합니다.
데스크톱 1440x900과 모바일 390x844(@2x)에서 샘플 2(AG-02, 정보 누락 많음)를 실행해
Trace 도구 호출, 판정, 확정 근거와 미확인 리스크, 제안 목차, 마진, 사람 승인 게이트, 복사와 다운로드,
v1 vs v2 비교 모달, v1 화면 유지, 가로 넘침, 콘솔 오류를 확인하고 대표 스크린샷 두 장을 남깁니다.

사용법:
  python3 scripts/verify-agent-ui.py --base http://127.0.0.1:3210 --expect demo
  python3 scripts/verify-agent-ui.py --base https://b2b-ax-gonogo-copilot.vercel.app --expect live
필요한 환경변수: 없음
"""

import argparse
import asyncio
import json
import sys

from playwright.async_api import async_playwright

OUT_DIR = "/workspace/downloads"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:3210")
    parser.add_argument("--expect", default="any", choices=["live", "demo", "any"])
    parser.add_argument("--tag", default="local")
    return parser.parse_args()


class Checks:
    def __init__(self) -> None:
        self.items: list[tuple[str, bool, str]] = []

    def check(self, label: str, ok: bool, note: str = "") -> None:
        self.items.append((label, ok, note))
        print(("PASS " if ok else "FAIL ") + label + (f"  [{note}]" if note else ""), flush=True)

    @property
    def failed(self) -> int:
        return sum(1 for _, ok, _ in self.items if not ok)


async def run_desktop(browser, base: str, expect: str, checks: Checks) -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []
    context = await browser.new_context(
        viewport={"width": 1440, "height": 900},
        permissions=["clipboard-read", "clipboard-write"],
        device_scale_factor=1,
    )
    page = await context.new_page()
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))

    # 1) v1 화면 유지 확인
    await page.goto(base + "/", wait_until="networkidle")
    body = await page.inner_text("body")
    summary_tab_selected = await page.get_by_role("tab", name="의사결정 요약").first.get_attribute("aria-selected")
    checks.check("v1 화면 기본 진입", summary_tab_selected == "true", str(summary_tab_selected))
    checks.check("v1 샘플 6건 안내", "샘플 공고 6건" in body and "의사결정 요약" in body)
    await page.get_by_role("button", name="R-05", exact=False).first.click()
    await page.wait_for_selector('[data-testid="summary-view"]')
    await page.wait_for_timeout(300)
    body = await page.inner_text("body")
    checks.check("v1 R-05 판정 재현", "Conditional Go" in body and "71" in body)
    checks.check("v1 상단 탭에 v2 진입 탭", await page.get_by_test_id("nav-v2").count() == 1)

    # 2) v2로 이동
    await page.get_by_test_id("nav-v2").click()
    await page.wait_for_selector('[data-testid="agent-status-badge"]')
    await page.wait_for_timeout(800)
    badge = (await page.get_by_test_id("agent-status-badge").inner_text()).strip()
    checks.check("v2 /agent 라우팅과 모드 배지", badge in ("LIVE AGENT", "DEMO FALLBACK"), badge)
    if expect == "live":
        checks.check("라이브 배지가 LIVE AGENT", badge == "LIVE AGENT", badge)
    if expect == "demo":
        checks.check("데모 배지가 DEMO FALLBACK", badge == "DEMO FALLBACK", badge)

    for preset in ("AG-01", "AG-02", "AG-03"):
        checks.check(f"프리셋 {preset} 카드", await page.get_by_test_id(f"preset-{preset}").count() == 1)
    checks.check("v1 vs v2 비교 버튼", await page.get_by_test_id("compare-open").count() == 1)

    # 3) 샘플 2(AG-02, 정보 누락 많음) 실행
    await page.get_by_test_id("preset-AG-02").click()
    await page.get_by_test_id("agent-run").click()
    await page.wait_for_selector('[data-testid="agent-loading"]', timeout=5000)
    checks.check("실행 중 로딩 상태 표시", True)
    await page.wait_for_selector('[data-testid="agent-result"]', timeout=90000)
    await page.wait_for_timeout(400)

    run_badge = (await page.get_by_test_id("run-mode-badge").inner_text()).strip()
    checks.check("결과 카드 모드 배지", run_badge in ("LIVE AGENT", "DEMO FALLBACK"), run_badge)
    if expect == "live":
        checks.check("실측 결과가 LIVE AGENT", run_badge == "LIVE AGENT", run_badge)
    if expect == "demo":
        checks.check("로컬 결과가 DEMO FALLBACK", run_badge == "DEMO FALLBACK", run_badge)

    trace = page.get_by_test_id("agent-trace")
    steps = await page.get_by_test_id("trace-step").count()
    tools = await page.get_by_test_id("trace-tool").all_inner_texts()
    unique_tools = sorted(set(t.strip() for t in tools))
    checks.check("Trace 타임라인 스텝 4개 이상", steps >= 4, f"{steps}스텝")
    checks.check("도구 3종 이상 자율 호출", len([t for t in unique_tools if t != "final_answer"]) >= 3, ",".join(unique_tools))
    checks.check("audit_evidence_gaps 자기검증 포함", "audit_evidence_gaps" in unique_tools)
    checks.check("규칙 엔진 도구 호출 포함", "run_gonogo_rule_engine" in unique_tools)
    trace_text = await trace.inner_text()
    checks.check("Trace에 관찰 요약과 소요 ms", "ms" in trace_text and ("자기검증" in trace_text))
    if expect == "live":
        checks.check("LIVE Trace에 자기검증 통과 또는 갭 결과", ("통과" in trace_text) or ("갭 발견" in trace_text))
        checks.check("LIVE Trace에 생각 또는 도구 입력 기록", ("생각:" in trace_text) or ("입력 " in trace_text))

    verdict_text = await page.get_by_test_id("agent-verdict").inner_text()
    checks.check("최종 판정 배지 Conditional Go 69점", "CONDITIONAL GO" in verdict_text.upper() and "69" in verdict_text, verdict_text.replace("\n", " / ")[:90])
    checks.check("판정 사유 표시", "조건" in verdict_text and "최종 69점" in verdict_text)

    evidence_text = await page.get_by_test_id("agent-evidence").inner_text()
    checks.check("확정 근거에 도구 출처 표시", "run_gonogo_rule_engine" in evidence_text and "fetch_rfp_source" in evidence_text)
    risks_text = await page.get_by_test_id("agent-risks").inner_text()
    checks.check("미확인 리스크와 확인 질문 표시", "질문:" in risks_text)
    outline_text = await page.get_by_test_id("agent-outline").inner_text()
    checks.check("제안 목차 5개 섹션", all(t in outline_text for t in ["1. ", "2. ", "3. ", "4. ", "5. "]) and outline_text.count("1. ") >= 1)
    margin_text = await page.get_by_test_id("agent-margin").inner_text()
    checks.check("예상 공헌이익률과 부하 표시", "%" in margin_text and "직접비" in margin_text and "인력 부하" in margin_text)
    body = await page.inner_text("body")
    checks.check("가드레일 기록 표시", "중복 호출 차단" in body and "자기검증" in body and "민감정보 마스킹" in body)

    # 4) 사람 승인 게이트와 복사 및 다운로드
    checks.check("승인 전 브리프 복사 잠금", await page.get_by_test_id("copy-md").is_disabled())
    await page.get_by_test_id("approve-approve").click()
    state = await page.get_by_test_id("approval-state").inner_text()
    checks.check("승인 상태 반영", "승인 완료" in state, state)
    checks.check("승인 후 복사 열림", not await page.get_by_test_id("copy-md").is_disabled())

    await page.get_by_test_id("copy-md").click()
    await page.wait_for_timeout(350)
    clipboard = await page.evaluate("navigator.clipboard.readText()")
    checks.check("마크다운 브리프 복사", "# RFP 수주 브리프" in clipboard and "승인 완료" in clipboard and "## 실행 Trace" in clipboard, f"{len(clipboard)}자")
    checks.check("브리프에 가운뎃점 없음", "·" not in clipboard)

    await page.get_by_test_id("copy-json").click()
    await page.wait_for_timeout(350)
    clipboard_json = await page.evaluate("navigator.clipboard.readText()")
    parsed = json.loads(clipboard_json)
    checks.check("JSON 브리프 복사와 결정 반영", parsed.get("approvalDecision") == "approve" and parsed.get("verdict", {}).get("final") == 69)

    async with page.expect_download() as md_download:
        await page.get_by_test_id("download-md").click()
    download = await md_download.value
    checks.check("마크다운 다운로드", download.suggested_filename.endswith(".md"), download.suggested_filename)

    # 보류와 추가 질문 버튼도 상태를 바꾸는지 확인
    await page.get_by_test_id("approve-hold").click()
    checks.check("보류 상태 반영", "보류" in await page.get_by_test_id("approval-state").inner_text())
    await page.get_by_test_id("approve-ask").click()
    checks.check("추가 질문 상태 반영", "추가 질문" in await page.get_by_test_id("approval-state").inner_text())
    await page.get_by_test_id("approve-approve").click()

    # 5) v1 vs v2 비교 탭(인라인 패널)
    await page.get_by_test_id("compare-open").click()
    await page.wait_for_selector('[data-testid="compare-panel"]')
    rows = await page.get_by_test_id("compare-row").count()
    panel_text = await page.get_by_test_id("compare-panel").inner_text()
    checks.check("비교 패널 6개 비교 항목", rows == 6, f"{rows}개")
    checks.check("비교 내용 핵심 문구", "판정 방식" in panel_text and "재시도 루프" in panel_text and "사람 승인" in panel_text and "판정은 규칙" in panel_text)

    # 데스크톱 대표 스크린샷: Trace + 판정 + 비교가 한눈에 보이는 화면
    await page.evaluate("window.scrollTo(0, 0)")
    await page.wait_for_timeout(3000)
    await page.screenshot(path=f"{OUT_DIR}/gonogo-agent-v2-desktop.png")
    checks.check("데스크톱 스크린샷 저장", True, f"{OUT_DIR}/gonogo-agent-v2-desktop.png")

    await page.keyboard.press("Escape")
    await page.wait_for_timeout(250)
    checks.check("비교 패널 Esc 닫기", await page.get_by_test_id("compare-panel").count() == 0)
    checks.check("Esc 후 입력 화면 복귀", await page.get_by_test_id("preset-AG-02").count() == 1)

    overflow = await page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    checks.check("데스크톱 가로 넘침 없음", overflow <= 0, f"overflow {overflow}")

    checks.check("데스크톱 콘솔 오류 0", len(console_errors) == 0, " | ".join(console_errors[:2])[:160])
    checks.check("데스크톱 페이지 오류 0", len(page_errors) == 0, " | ".join(page_errors[:2])[:160])
    await context.close()


async def run_mobile(browser, base: str, expect: str, checks: Checks) -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []
    context = await browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        permissions=["clipboard-read", "clipboard-write"],
    )
    page = await context.new_page()
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))

    await page.goto(base + "/agent", wait_until="networkidle")
    await page.wait_for_selector('[data-testid="agent-status-badge"]')
    await page.get_by_test_id("preset-AG-02").click()
    await page.get_by_test_id("agent-run").click()
    await page.wait_for_selector('[data-testid="agent-result"]', timeout=90000)
    await page.wait_for_timeout(500)

    overflow = await page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    checks.check("모바일(390px) 가로 넘침 없음", overflow <= 0, f"scrollWidth {await page.evaluate('document.documentElement.scrollWidth')}")

    trace_tools = [t.strip() for t in await page.get_by_test_id("trace-tool").all_inner_texts()]
    checks.check("모바일 Trace 3개 이상 도구 호출", len(set(t for t in trace_tools if t != "final_answer")) >= 3, ",".join(sorted(set(trace_tools))))
    checks.check("모바일 Trace에 audit_evidence_gaps", "audit_evidence_gaps" in trace_tools)

    verdict_text = await page.get_by_test_id("agent-verdict").inner_text()
    checks.check("모바일 최종 판정 Conditional Go 69점", "CONDITIONAL GO" in verdict_text.upper() and "69" in verdict_text)
    run_badge = (await page.get_by_test_id("run-mode-badge").inner_text()).strip()
    checks.check("모바일 결과 모드 배지", run_badge in ("LIVE AGENT", "DEMO FALLBACK"), run_badge)
    if expect == "live":
        checks.check("모바일 실측 결과가 LIVE AGENT", run_badge == "LIVE AGENT", run_badge)

    # 승인 후 복사 확인
    await page.get_by_test_id("approve-approve").scroll_into_view_if_needed()
    await page.get_by_test_id("approve-approve").click()
    checks.check("모바일 승인 상태 반영", "승인 완료" in await page.get_by_test_id("approval-state").inner_text())
    await page.get_by_test_id("copy-md").click()
    await page.wait_for_timeout(350)
    clipboard = await page.evaluate("navigator.clipboard.readText()")
    checks.check("모바일 마크다운 브리프 복사", "# RFP 수주 브리프" in clipboard and "승인 완료" in clipboard, f"{len(clipboard)}자")

    # 비교 패널이 모바일에서도 열고 닫히는지
    await page.get_by_test_id("compare-open").scroll_into_view_if_needed()
    await page.get_by_test_id("compare-open").click()
    await page.wait_for_selector('[data-testid="compare-panel"]')
    await page.wait_for_timeout(300)
    panel_overflow = await page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    checks.check("모바일 비교 패널 가로 넘침 없음", panel_overflow <= 0, f"overflow {panel_overflow}")
    checks.check("모바일 비교 항목 6개", await page.get_by_test_id("compare-row").count() == 6)
    await page.get_by_test_id("compare-close").click()
    await page.wait_for_timeout(200)
    checks.check("모바일 비교 패널 닫기", await page.get_by_test_id("compare-panel").count() == 0)

    await page.evaluate("window.scrollTo(0, 0)")
    await page.wait_for_timeout(300)
    await page.screenshot(path=f"{OUT_DIR}/gonogo-agent-v2-mobile.png", full_page=True)
    checks.check("모바일 스크린샷 저장", True, f"{OUT_DIR}/gonogo-agent-v2-mobile.png")

    checks.check("모바일 콘솔 오류 0", len(console_errors) == 0, " | ".join(console_errors[:2])[:160])
    checks.check("모바일 페이지 오류 0", len(page_errors) == 0, " | ".join(page_errors[:2])[:160])
    await context.close()


async def main() -> int:
    args = parse_args()
    checks = Checks()
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        try:
            await run_desktop(browser, args.base.rstrip("/"), args.expect, checks)
            await run_mobile(browser, args.base.rstrip("/"), args.expect, checks)
        finally:
            await browser.close()
    passed = sum(1 for _, ok, _ in checks.items if ok)
    print(f"\n== {args.tag}: {passed}/{len(checks.items)} 통과, 실패 {checks.failed}건")
    return 0 if checks.failed == 0 else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
