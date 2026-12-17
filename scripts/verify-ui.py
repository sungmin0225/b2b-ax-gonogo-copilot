"""
이 스크립트가 하는 일
로컬 프로덕션 서버에 헤드리스 Chromium으로 접속해 4단계 화면 시나리오를 실행하고,
콘솔 오류와 페이지 오류를 모아 출력한 뒤 대표 스크린샷을 남깁니다.
필요한 환경변수: 없음
"""

import asyncio
import json
import sys

from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:3210/"
OUT = "/workspace/downloads"


async def main() -> int:
    messages = []
    errors = []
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
        initial = await page.inner_text("body")
        print("initial_ok", "샘플 공고 6건" in initial, "가상 데이터" in initial)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-preview-01-input.png", full_page=False)

        # 1) 샘플 클릭 1회로 판정 표시
        await page.get_by_role("button", name="R-05", exact=False).first.click()
        await page.wait_for_timeout(600)
        body = await page.inner_text("body")
        print("verdict_visible", "Conditional Go" in body, "71" in body)
        print("margin_2300", "23.00%" in body)
        print("evidence_p01", "P-01" in body, "단일 실적 금액" in body)

        # 2) 투찰률 토글
        await page.get_by_role("button", name="90%", exact=True).click()
        await page.wait_for_timeout(300)
        body = await page.inner_text("body")
        print("bid_90_margin", "17.78%" in body)
        await page.get_by_role("button", name="100%", exact=True).click()
        await page.wait_for_timeout(200)
        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(200)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-preview-02-verdict.png", full_page=False)

        # 3) 리스크와 질문, 복사
        await page.get_by_role("button", name="리스크와 질문").click()
        await page.wait_for_timeout(400)
        body = await page.inner_text("body")
        print("risk_cards", "공동수급사 미확보" in body, "가점 인증 미보유" in body)
        print("question_count", body.count("확인"), "공동수급 시 구성원 실적 합산" in body)
        await page.get_by_role("button", name="선택한 질문 4개 복사").click()
        await page.wait_for_timeout(400)
        toast = await page.inner_text('[role="status"]')
        print("question_copy_toast", "복사했습니다" in toast)
        clipboard = await page.evaluate("navigator.clipboard.readText()")
        print("clipboard_questions", "공동수급" in clipboard, len(clipboard))
        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(200)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-preview-03-risk.png", full_page=False)

        # 4) 제안 뼈대와 프롬프트
        await page.get_by_role("button", name="제안 뼈대 만들기").click()
        await page.wait_for_timeout(500)
        body = await page.inner_text("body")
        print("proposal_sections", "1. 제안 배경" in body, "AX 솔루션 아키텍처" in body, "기대 효과와 ROI" in body)
        print("roi_numbers", "39.13" in body or "39.1" in body)
        await page.get_by_role("button", name="마크다운 전체 복사").click()
        await page.wait_for_timeout(400)
        clipboard = await page.evaluate("navigator.clipboard.readText()")
        print("clipboard_markdown", "## 1. 제안 배경" in clipboard, len(clipboard))
        await page.get_by_role("button", name="제안서 심화 작성").first.click()
        await page.wait_for_timeout(400)
        clipboard = await page.evaluate("navigator.clipboard.readText()")
        print("prompt_copy", "제안서" in clipboard and "금지" not in clipboard[:0] and len(clipboard) > 500)
        print("prompt_no_placeholder", "{{" not in clipboard)
        await page.locator('section[aria-label="제안 뼈대 초안"]').scroll_into_view_if_needed()
        await page.wait_for_timeout(200)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-preview-04-proposal.png", full_page=False)

        # 5) 시뮬레이터 패널
        await page.get_by_role("button", name="연간 시뮬레이터").click()
        await page.wait_for_timeout(500)
        body = await page.inner_text("#simulator-panel")
        print("sim_values", "5.72억" in body, "63.83%" in body, "6.2MM" in body)
        print("sim_recs", "R-01 + R-05" in body)
        # 후보 토글: R-02 제외 후 가중 파이프라인 변화
        await page.get_by_label("R-02 후보 포함").uncheck()
        await page.wait_for_timeout(400)
        body2 = await page.inner_text("#simulator-panel")
        print("sim_toggle_changed", "2.72억" in body2 or "2.7" in body2)
        await page.get_by_label("R-02 후보 포함").check()
        await page.wait_for_timeout(300)
        await page.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-preview-05-simulator.png", full_page=False)
        await page.get_by_role("button", name="닫기").click()
        await page.wait_for_timeout(300)

        # 6) 판정 승인 기록
        await page.get_by_role("button", name="승인", exact=True).click()
        await page.wait_for_timeout(200)
        await page.fill('input[aria-label="판정 사유"]', "공동수급사 확보 후 참여")
        await page.get_by_role("button", name="결정 저장").click()
        await page.wait_for_timeout(500)
        body = await page.inner_text("body")
        print("decision_saved", "공동수급사 확보 후 참여" in body)
        await page.get_by_role("button", name="연간 시뮬레이터").click()
        await page.wait_for_timeout(400)
        sim = await page.inner_text("#simulator-panel")
        confirmed = await page.inner_text("#simulator-panel .grid > div:first-child p:nth-child(2)")
        print("approved_confirmed_revenue", confirmed, "15.00억" in confirmed)
        print("weighted_after_approve", "4.64억" in sim)

        # 7) 나머지 판정과 예외 상태
        await page.get_by_role("button", name="R-01", exact=False).first.click()
        await page.wait_for_timeout(500)
        body = await page.inner_text("body")
        print("r01_go", "Go" in body and "81" in body and "규칙 3" in body)
        await page.get_by_role("button", name="R-04", exact=False).first.click()
        await page.wait_for_timeout(500)
        body = await page.inner_text("body")
        print("r04_nogo", "No-Go" in body and "18" in body and "해소할 수 없는 필수 요건 3개" in body)

        await page.get_by_role("button", name="R-01", exact=False).first.click()
        await page.wait_for_timeout(400)
        await page.get_by_label("예산 (억 원)").fill("")
        await page.wait_for_timeout(500)
        body = await page.inner_text("body")
        print("hold_state", "판정 보류" in body and "예산" in body)

        custom = (
            "[가상 공고] 2026-테스트-99 스마트 물류 AI 도입\n"
            "1.1 발주처: 테스트물류 (가상)\n"
            "1.2 사업예산: 금 2.5억 원 (부가세 제외)\n"
            "1.3 사업기간: 2026.04 ~ 2026.09\n"
            "1.4 제출마감: 2026.03.10 18:00까지\n"
            "2.1 제5조 1항: 최근 3년 이내 물류 AI 수요예측 구축 실적 1건 이상\n"
            "2.2 제5조 2항: 소프트웨어사업자 신고를 필한 업체\n"
            "2.3 제5조 3항: PM 경력 7년 이상 1명\n"
            "3.1 기술평가 80점, 가격평가 20점\n"
            "4.1 물류 데이터 통합과 AI 수요예측 서비스 기획\n"
        )
        await page.get_by_label("공고문 또는 고객 문의 텍스트").fill(custom)
        await page.get_by_role("button", name="조건 추출", exact=True).click()
        await page.wait_for_timeout(600)
        body = await page.inner_text("body")
        print("custom_notice", "샘플이 아닌 공고" in body)
        print("custom_verdict", any(label in body for label in ["Go", "Conditional Go", "No-Go"]))

        # 8) 모바일 화면 확인
        await context.close()
        mobile = await browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        mpage = await mobile.new_page()
        mpage.on("pageerror", lambda exc: errors.append(str(exc)))
        mpage.on("console", lambda msg: messages.append((msg.type, msg.text)))
        await mpage.goto(BASE, wait_until="networkidle")
        await mpage.get_by_role("button", name="R-01", exact=False).first.click()
        await mpage.wait_for_timeout(500)
        overflow = await mpage.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        print("mobile_overflow", overflow, overflow["sw"] <= overflow["iw"] + 1)
        mbody = await mpage.inner_text("body")
        print("mobile_verdict", "Go" in mbody, "81" in mbody)
        await mpage.screenshot(path=f"{OUT}/b2b-ax-gonogo-copilot-preview-06-mobile.png", full_page=False)
        await browser.close()

    error_msgs = [m for m in messages if m[0] == "error"]
    warnings = [m for m in messages if m[0] == "warning"]
    print("console_errors", json.dumps(error_msgs, ensure_ascii=False))
    print("console_warnings", json.dumps(warnings[:5], ensure_ascii=False))
    print("page_errors", json.dumps(errors, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
