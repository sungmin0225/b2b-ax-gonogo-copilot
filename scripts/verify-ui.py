"""
이 스크립트가 하는 일
로컬 프로덕션 서버에 헤드리스 Chromium으로 접속해 의사결정 요약 뷰를 검증합니다.
요약 뷰 기본 진입, 판정 배너와 4대 KPI, 투찰률 토글, 실무 디테일 전환과 기존 4단계 화면 유지,
모바일 가로 넘침, 콘솔 오류를 확인하고 대표 스크린샷 세 장을 남깁니다.
필요한 환경변수: 없음
"""

import asyncio
import json
import sys

from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:3210/"
OUT = "/workspace/downloads"

results: list[tuple[str, bool, str]] = []


def check(label: str, ok: bool, note: str = "") -> None:
    results.append((label, ok, note))
    print(("PASS " if ok else "FAIL ") + label + (f"  [{note}]" if note else ""))


async def main() -> int:
    messages: list[tuple[str, str]] = []
    errors: list[str] = []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(
            viewport={"width": 1440, "height": 1000},
            permissions=["clipboard-read", "clipboard-write"],
            device_scale_factor=1,
        )
        page = await context.new_page()
        page.on("console", lambda msg: messages.append((msg.type, msg.text)))
        page.on("pageerror", lambda exc: errors.append(str(exc)))

        await page.goto(BASE, wait_until="networkidle")
        body = await page.inner_text("body")
        summary_tab = page.get_by_role("tab", name="의사결정 요약")
        detail_tab = page.get_by_role("tab", name="실무 디테일")
        check("기본 화면은 의사결정 요약 탭", await summary_tab.get_attribute("aria-selected") == "true")
        check("첫 화면에 샘플 6건 안내", "샘플 공고 6건" in body and "의사결정 요약" in body)

        # 1) 샘플 클릭 1회로 요약 판정 표시
        await page.get_by_role("button", name="R-05", exact=False).first.click()
        await page.wait_for_selector('[data-testid="summary-view"]')
        await page.wait_for_timeout(300)
        body = await page.inner_text("body")
        check("판정 배너 Conditional Go 71점", "Conditional Go" in body and "71" in body)
        check("한 줄 판정 사유", "조건부로 묶였습니다" in body)
        check("조건 시나리오 83점", "공동수급 확보" in body and "83점" in body)
        margin = await page.get_by_test_id("kpi-margin").inner_text()
        resource = await page.get_by_test_id("kpi-resource").inner_text()
        condition = await page.get_by_test_id("kpi-condition").inner_text()
        goal = await page.get_by_test_id("kpi-goal").inner_text()
        check("KPI 투찰가 5.40억 · 마진 23.00%", "투찰 5.40억" in margin and "23.00%" in margin, margin.replace("\n", " / "))
        check("KPI 리소스 충돌 없음", "충돌 없음" in resource, resource.replace("\n", " / "))
        check("KPI 실적 0.8억 갭", "실적 0.8억 갭" in condition, condition.replace("\n", " / "))
        check("KPI 목표 기여도 63.8% → 81.8%", "63.8%" in goal and "81.8%" in goal, goal.replace("\n", " / "))
        axes = await page.get_by_test_id("summary-axes").inner_text()
        check("5축 적합도 5개 축", all(label in axes for label in ["자격", "실적", "리소스", "수익성", "전략"]))
        questions = await page.get_by_test_id("summary-questions").inner_text()
        check("필수 확인 질문 TOP 3", questions.count("공동수급") >= 2, questions.replace("\n", " / ")[:120])

        # 2) 요약 화면 투찰률 토글
        await page.get_by_role("button", name="투찰률 90% 적용").click()
        await page.wait_for_timeout(250)
        margin90 = await page.get_by_test_id("kpi-margin").inner_text()
        check("투찰률 90% 재계산", "투찰 4.86억" in margin90 and "17.78%" in margin90, margin90.replace("\n", " / "))
        await page.get_by_role("button", name="투찰률 100% 적용").click()
        await page.wait_for_timeout(200)

        # 3) 질문과 제안 뼈대 복사
        await page.get_by_role("button", name="질문 3개 복사").click()
        await page.wait_for_timeout(350)
        clipboard = await page.evaluate("navigator.clipboard.readText()")
        toast = await page.inner_text('[role="status"]')
        check("질문 3개 클립보드 복사", "공동수급" in clipboard and "담당자님께" in clipboard, f"{len(clipboard)}자")
        check("복사 토스트", "복사했습니다" in toast)
        await page.get_by_role("button", name="제안 뼈대 마크다운 복사").click()
        await page.wait_for_timeout(350)
        clipboard = await page.evaluate("navigator.clipboard.readText()")
        check("제안 뼈대 마크다운 복사", "## 1. 제안 배경" in clipboard and len(clipboard) > 500, f"{len(clipboard)}자")

        # 4) 제안 뼈대 요약 보기
        await page.get_by_role("button", name="제안 뼈대 요약").click()
        await page.wait_for_timeout(250)
        proposal = await page.get_by_test_id("summary-proposal").inner_text()
        check("제안 뼈대 요약 4개 섹션", all(t in proposal for t in ["1. 제안 배경", "2. AX 솔루션 아키텍처", "3. 추진 일정", "4. 기대 효과와 ROI"]))
        await page.get_by_role("button", name="제안 요약 접기").click()
        await page.wait_for_timeout(150)

        height = await page.evaluate("document.documentElement.scrollHeight")
        box = await page.evaluate("document.querySelector('[data-testid=\"summary-view\"]').getBoundingClientRect().bottom")
        print("summary_scroll_height", height, "summary_bottom", round(box))
        check("요약 뷰는 첫 화면 안에 들어온다", box <= 1000, f"bottom={round(box)}")

        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(150)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-v2-summary.png", full_page=False)

        # 4) 실무 디테일 전환
        await page.get_by_role("button", name="실무 디테일 전체 보기").click()
        await page.wait_for_timeout(400)
        check("디테일 탭으로 전환", await detail_tab.get_attribute("aria-selected") == "true")
        body = await page.inner_text("body")
        check("디테일 판정과 4축 점수", "4축 점수" in body and "축별 근거" in body and "마진 카드" in body)
        check("디테일 단계 표시", "판정과 스코어링" in body and "리스크와 질문" in body)
        check("디테일 추출 카드", "추출 결과" in body and "신뢰도" in body)
        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(150)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-v2-detail.png", full_page=False)

        # 5) 디테일 화면 기존 기능 확인
        await page.get_by_role("button", name="90%", exact=True).click()
        await page.wait_for_timeout(250)
        body = await page.inner_text("body")
        check("디테일 마진 카드 투찰률 90%", "17.78%" in body)
        await page.get_by_role("button", name="100%", exact=True).click()
        await page.get_by_role("button", name="리스크와 질문").click()
        await page.wait_for_timeout(300)
        body = await page.inner_text("body")
        check("리스크 카드와 질문", "공동수급사 미확보" in body and "디스커버리 질문" in body)
        await page.get_by_role("button", name="제안 뼈대 만들기").click()
        await page.wait_for_timeout(300)
        body = await page.inner_text("body")
        check("제안 뼈대 4개 섹션", "1. 제안 배경" in body and "기대 효과와 ROI" in body)
        await page.get_by_role("button", name="연간 시뮬레이터").click()
        await page.wait_for_timeout(400)
        sim = await page.inner_text("#simulator-panel")
        check("시뮬레이터 값 유지", "5.72억" in sim and "63.83%" in sim)
        await page.get_by_role("button", name="닫기").click()
        await page.wait_for_timeout(200)

        # 6) 요약 탭으로 되돌아오기
        await summary_tab.click()
        await page.wait_for_timeout(300)
        check("요약 탭 복귀", await summary_tab.get_attribute("aria-selected") == "true" and (await page.get_by_test_id("summary-view").count()) == 1)

        # 7) 공고 전환 칩
        await page.get_by_role("button", name="R-04 No-Go 18점").click()
        await page.wait_for_timeout(350)
        body = await page.inner_text("body")
        condition = await page.get_by_test_id("kpi-condition").inner_text()
        check("칩으로 R-04 전환", "No-Go" in body and "18" in body)
        check("R-04 해소 불가 3건", "해소 불가 3건" in condition, condition.replace("\n", " / "))
        await page.get_by_role("button", name="R-01 Go 81점").click()
        await page.wait_for_timeout(350)
        resource = await page.get_by_test_id("kpi-resource").inner_text()
        check("R-01 리소스 충돌 없음", "충돌 없음" in resource)

        # 8) 모바일 요약 화면
        await context.close()
        mobile = await browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        mpage = await mobile.new_page()
        mpage.on("pageerror", lambda exc: errors.append(str(exc)))
        mpage.on("console", lambda msg: messages.append((msg.type, msg.text)))
        await mpage.goto(BASE, wait_until="networkidle")
        await mpage.get_by_role("button", name="R-05", exact=False).first.click()
        await mpage.wait_for_selector('[data-testid="summary-view"]')
        await mpage.wait_for_timeout(400)
        overflow = await mpage.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        check("모바일 가로 넘침 없음", overflow["sw"] <= overflow["iw"] + 1, json.dumps(overflow))
        mbody = await mpage.inner_text("body")
        check("모바일 요약 판정", "Conditional Go" in mbody and "71" in mbody and "실적 0.8억 갭" in mbody)
        await mpage.evaluate("window.scrollTo(0, 0)")
        await mpage.wait_for_timeout(150)
        await mpage.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-v2-mobile.png", full_page=False)
        await browser.close()

    error_msgs = [m for m in messages if m[0] == "error"]
    warnings = [m for m in messages if m[0] == "warning"]
    print("console_errors", json.dumps(error_msgs, ensure_ascii=False))
    print("console_warnings", json.dumps(warnings[:3], ensure_ascii=False))
    print("page_errors", json.dumps(errors, ensure_ascii=False))
    check("콘솔 오류 0건", len(error_msgs) == 0 and len(errors) == 0)

    failed = [label for label, ok, _ in results if not ok]
    print("summary", f"{len(results) - len(failed)}/{len(results)} 통과")
    if failed:
        print("failed", json.dumps(failed, ensure_ascii=False))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
