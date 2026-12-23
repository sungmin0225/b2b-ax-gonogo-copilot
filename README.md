# B2B AX Go/No-Go 판단 코파일럿과 RFP 수주 에이전트 v2

가상 B2B 공고문이나 고객 문의를 넣으면 **요건 구조화, 5축 스코어링, 원가와 마진, 리소스 충돌 검사, 제안 뼈대**를
거쳐 **Go / Conditional Go / No-Go** 판정을 근거와 함께 제시하는 공개 데모입니다.

같은 저장소에 두 세대의 화면이 있습니다.

| 화면 | 경로 | 역할 |
| --- | --- | --- |
| v1 코파일럿 (규칙 기반) | `/` | 규칙 엔진이 판정과 계산을 모두 수행합니다. 같은 입력에는 항상 같은 결과가 나옵니다. |
| v2 수주 에이전트 (도구 호출형, NEW) | `/agent` | 실제 LLM이 도구 5종을 스스로 골라 호출하고, 자기검증 루프를 거쳐 수주 브리프 초안을 만듭니다. 판정은 v1 규칙 엔진을 도구로 불러 그대로 고정합니다. |

- 데모 URL: https://b2b-ax-gonogo-copilot.vercel.app (Vercel 무료 플랜)
- v1 화면: https://b2b-ax-gonogo-copilot.vercel.app/ , v2 화면: https://b2b-ax-gonogo-copilot.vercel.app/agent
- 짝 프로젝트: [eval-copilot](https://github.com/sungmin0225/eval-copilot) (행사 규정 근거 코파일럿과 LLM 평가 대시보드)
- 스택: Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, Vitest

> 이 저장소의 회사, 기관, 계약 금액, 인물은 모두 가상이며 실존 조직과 관계가 없습니다.

## v2 RFP 수주 에이전트 (도구 호출형)

`POST /api/agent/run`이 진짜 Tool-Calling ReAct 루프를 돕니다. LLM은 매 턴 스스로 다음 도구를 고르고,
관찰 결과를 보고 다시 판단합니다. 최대 `maxSteps = 6` 라운드입니다.

### 에이전트가 스스로 고르는 도구 5종 (`src/lib/agent/tools.ts`)

| 도구 | 하는 일 | 비고 |
| --- | --- | --- |
| `fetch_rfp_source(url \| sourceId)` | 프리셋, v1 샘플, 공개 URL에서 RFP 원문을 읽습니다. | SSRF 차단(localhost, 사설 IP, 내부 도메인, 사설로 향하는 리다이렉트), 5초 시간 제한, 응답 250KB와 본문 6,000자 상한, HTML 태그와 스크립트 제거 |
| `search_past_projects(query, domain?, minScale?)` | 익명화 과거 실적 DB 12건(교육, 해커톤, AX, 플랫폼, 공공)에서 유사 실적, 수주와 실패 교훈, 실제 공헌이익률을 검색합니다. | 모두 가상 사례 |
| `run_gonogo_rule_engine(criteria)` | 기존 v1 결정론적 Go/No-Go 규칙 엔진을 그대로 실행합니다. | 판정과 점수는 이 결과를 그대로 인용합니다. 예산, 기간 가정(override) 지원 |
| `simulate_margin_and_load(budget, durationWeeks, teamSize, externalRatio)` | 매출 대비 내부 인건비, 간접비, 외주비, 예상 공헌이익률, 인력 병목 리스크를 계산합니다. | 투찰률 100/95/90% 시나리오 포함 |
| `audit_evidence_gaps(draftAssessment)` | 자기검증 도구입니다. 예산, 기간, 요구인력, 유사실적 근거, 리스크 대응, 보안과 대외비 조건 6개 항목의 근거를 점검합니다. | 근거가 약하거나 실행에서 호출하지 않은 도구를 출처로 적으면 `gaps_found`로 돌려주고 보강 방법(`retryHints`)을 알려줍니다. |

### 자기검증(Self-Audit) 재시도 루프

1. 에이전트가 초안 근거를 `audit_evidence_gaps`로 제출합니다.
2. 결과가 `gaps_found`이면 예를 들어 원문에 `계약 후 별도 협의`만 적힌 보안 조건이 `weak`로 나옵니다.
3. 에이전트는 `retryHints`를 보고 `search_past_projects` 같은 다른 도구를 한 번 더 호출한 뒤, 보강한 근거로 `audit_evidence_gaps`를 다시 호출합니다.
4. `complete`가 되면 도구 호출 없이 최종 브리프 JSON을 출력합니다.

### 가드레일

- `maxSteps = 6` 라운드 상한. 상한에 닿으면 도구를 끈 강제 마무리 호출 1회로 끝냅니다.
- 같은 도구와 같은 인자를 반복 호출하면 서버가 차단하고(`duplicate_blocked`), 3회 연속이면 루프를 조기 종료합니다.
- 완료 검증 게이트: 규칙 엔진 호출과 자기검증 통과 없이 최종 답변을 내려 하면 루프가 되돌려 보냅니다. 그래도 규칙 엔진이 없으면 서버가 대신 호출해 판정이 비지 않게 합니다.
- 서버 측 민감정보 필터: 주민등록번호, 사업자등록번호, 전화번호, 이메일, 계좌번호 패턴을 `[마스킹됨]`으로 치환합니다. 날짜(2026-02-27)는 가리지 않습니다.
- 외부 전송, 캘린더 등록, 메일 발송 같은 부작용 동작은 코드에 없습니다. 결과는 항상 **사람 승인 대기(Approval Gate)** 상태로 끝나고, 화면에서 승인, 보류, 추가 질문 중 하나를 눌러야 브리프 복사와 다운로드가 열립니다.
- IP별 분당 8회 요청 제한(`POST /api/agent/run`), 중국계 모델 이름은 호출 전 코드 수준에서 차단합니다.

### LLM 연결과 demo_fallback

- 우선 무료 **Groq `openai/gpt-oss-120b`**(OpenAI 호환 tool calling, `reasoning_effort: low`)를 호출하고, 실패하면 무료 **Gemini `gemini-3.5-flash-lite`**(function calling)로 폴백합니다.
- 환경변수: `GROQ_API_KEY`, `GROQ_MODEL`(선택, 기본 `openai/gpt-oss-120b`), `GEMINI_API_KEY`(선택), `GEMINI_MODEL`(선택, 기본 `gemini-3.5-flash-lite`).
- 두 키가 모두 없으면 `demo_fallback` 모드로 정해진 순서의 실제 도구 실행과 자기검증 루프를 그대로 거칩니다. 화면에는 **DEMO FALLBACK** 배지를 정직하게 표시하고, 키가 있는 배포 환경에서는 **LIVE AGENT** 배지로 표시합니다.
- Groq 무료 등급은 분당 토큰 한도(TPM)가 낮아(8,000 TPM) 429가 나면 잠시 Groq를 건너뛰고 Gemini로 이어서 실행합니다. 이때 화면의 실행 모드에 폴백 사유가 표시됩니다.

### 프리셋 3건 (가상)

| ID | 이름 | 특징 | 규칙 엔진 결과 |
| --- | --- | --- | --- |
| AG-01 | 대기업 임직원 AX 해커톤 | 예산 4.2억, 예산 충분, 일정 촉박(3개월) | Go 85점, 마진 27.1% |
| AG-02 | 공공 AI 실증 챌린지 | 예산 3.0억, 보안 요건 높음, 평가 배점과 보안 조건 누락 | Conditional Go 69점, 단일 5억 실적 갭으로 규칙 2 |
| AG-03 | 초저마진 단기 운영 대행 | 예산 0.9억, 유통 실적과 상주 2명 요건 | No-Go 45점, 해소 불가 필수 요건 2개 |

프리셋 외에 자유 원문 붙여넣기와 공개 URL 입력도 지원합니다.

### `/agent` 화면 구성

- 입력: 프리셋 3개 카드, 자유 원문, 공개 URL, 그 옆의 `v1 vs v2 비교` 탭
- **Agent Trace 타임라인**: 스텝 번호, 도구 이름, 생각, 입력 인자, 관찰 결과 요약, 소요 ms, 상태 배지, 자기검증 후 재호출 표시
- **최종 판정 카드**: 판정 배지(Go, Conditional Go, No-Go)와 점수, 규칙 번호, S1~S5, 한 줄 사유
- **확정 근거**: 도구 출처 칩과 함께 표시
- **미확인 리스크와 확인 질문**
- **제안 목차 초안**: 5개 섹션
- **예상 공헌이익률과 투입 리소스**: 공헌이익률, 공헌이익, 직접비, 부하 리스크
- **사람 승인 게이트**: 승인해서 제안 브리프 확정, 보류, 추가 질문, 마크다운과 JSON 복사 및 다운로드
- 가드레일 기록: 라운드 수, 중복 호출 차단, 자기검증 횟수, 재호출 여부, 마스킹 건수, 사용 도구

## 아키텍처

```
브라우저 (/agent)
  └─ POST /api/agent/run ───────────────────────────────────────────────────────┐
       1. 입력 검증(프리셋, 원문 80~12,000자, 공개 URL SSRF 사전 검사)             │
       2. 민감정보 마스킹(redactSensitive)                                       │
       3. runAgent: LLM 키 확인                                                  │
            ├─ live: runAgentLoop (ReAct, maxSteps = 6)                           │
            │     └─ LLM(Groq gpt-oss-120b 우선, 실패와 TPM 도달 시 Gemini 폴백)  │
            │           ├─ tool call ─> executeTool                               │
            │           │     ├─ fetch_rfp_source ──> presets | rfps | ssrf.fetch │
            │           │     ├─ search_past_projects ──> past-projects DB        │
            │           │     ├─ run_gonogo_rule_engine ──> v1 engine (analyze)   │
            │           │     ├─ simulate_margin_and_load                         │
            │           │     └─ audit_evidence_gaps ──> gaps_found 면 재시도     │
            │           ├─ 중복 호출 차단 / 완료 검증 게이트                            │
            │           └─ 최종 브리프 JSON ──> assembleAgentResult (사람 승인 대기) │
            └─ demo_fallback: runDemoAgent (같은 도구 5종을 정해진 순서로 실행)     │
  └─ 응답: trace, verdict, confirmedEvidence, unverifiedRisks, proposalOutline, ┤
           margin, approval(pending), guardrails, briefMarkdown                 │
```

엔진(`src/lib/engine/`)은 v1과 v2가 같은 코드를 씁니다. v2는 판정을 새로 만들지 않습니다.

## v1 vs v2 비교

| 구분 | v1 규칙 기반 코파일럿 (`/`) | v2 도구 호출형 수주 에이전트 (`/agent`) |
| --- | --- | --- |
| 판정 방식 | 규칙 엔진이 5축 스코어링, 원가, 리스크 감점을 계산해 Go, Conditional Go, No-Go를 냅니다. | 같은 규칙 엔진을 `run_gonogo_rule_engine` 도구로 불러 판정과 점수를 그대로 고정합니다. 판정은 규칙, 탐색과 설명은 에이전트가 맡습니다. |
| 근거 보강 | 공고 원문에서 정규식으로 뽑은 요건과 고정 데이터 안에서만 근거를 찾습니다. | 원문 조회, 익명화 과거 실적 검색, 마진과 부하 시뮬레이션을 스스로 골라 호출해 근거를 보강합니다. |
| 재시도 루프 | 한 번 계산하면 끝입니다. 빠진 근거는 사람이 확인 질문으로 메웁니다. | `audit_evidence_gaps` 자기검증에서 갭이 나오면 다른 도구를 한 번 더 호출한 뒤 다시 검증합니다. |
| 사람 승인 | 제안 편집기에서 승인, 보류, 반려를 기록합니다. | 외부 전송과 등록은 자동으로 하지 않고 승인 게이트(승인해서 제안 브리프 확정, 보류, 추가 질문)에서 멈춥니다. |
| 투명성 | 같은 입력에는 항상 같은 점수와 판정이 나와 재현이 쉽습니다. | 매 스텝의 생각, 도구 이름, 입력, 관찰 결과, 소요 ms를 Trace 타임라인으로 남깁니다. 최대 6라운드와 중복 호출 차단이 걸려 있습니다. |
| 적합한 상황 | 정해진 형식의 공고문을 빠르게 같은 기준으로 비교할 때 적합합니다. | 공고가 불완전하거나 정보가 흩어져 있어 근거를 찾아 재검증하고 초안까지 받아야 할 때 적합합니다. |

## 실제 호출 예시

### API 요청

```bash
curl -s https://b2b-ax-gonogo-copilot.vercel.app/api/agent/run \
  -H 'content-type: application/json' \
  -d '{"presetId":"AG-02"}'
```

공개 URL로 실행할 때는 `{"url":"https://example.com/rfp-notice"}`, 자유 원문은 `{"rawText":"..."}`를 보냅니다.

### LIVE AGENT 실행 Trace 예시 (AG-02, 공공 AI 실증 챌린지, 실측)

`run_mxzx3oau_mlcgtj` 실행: mode `live`, provider `gemini` (Groq 무료 등급 분당 토큰 한도 도달로 이후 스텝 폴백), status `completed`, 32.1초, 6라운드.

```text
 1. fetch_rfp_source          ok          AG-02 원문 595자 로드 (예산 3.0억, 2026-04 ~ 2026-10)
 2. run_gonogo_rule_engine    ok          규칙 엔진: Conditional Go 69점 (규칙 2, 해소 가능 갭 1, 차단 0, 마진 24.87%)
 3. audit_evidence_gaps       gaps_found  자기검증 갭 발견: 누락 0건, 근거 약함 1건 (보안, 대외비 조건)
 4. search_past_projects      ok          [재호출] 유사 실적 3건: PP-04 공공 AI 실증 챌린지 운영, PP-12 공공 AX 전략, PP-09 공공데이터 품질 진단
 5. simulate_margin_and_load  ok          [재호출] 예상 공헌이익률 19.33% (매출 3억, 직접비 2.42억), 부하 리스크 낮음 (투입 27.6MM / 표준 16.7MM)
 6. audit_evidence_gaps       complete    [재호출] 자기검증 통과: 6/6 항목 근거 확보
 7. final_answer              final       규칙 엔진 판정과 도구 관찰 결과로 최종 브리프 조립
```

- 3번에서 `보안, 대외비 조건`이 `weak`로 나오자 에이전트가 스스로 4, 5번 도구를 다시 호출해 근거를 보강하고 6번에서 재검증을 통과했습니다.
- 같은 실행의 확정 근거에는 규칙 엔진 판정(Conditional Go 69점, 규칙 2), 예산 3.0억과 기간 2026-04 ~ 2026-10, 공동수급사 미확보와 가점 인증 미보유 감점 4점, 마진 시뮬레이션 19.33%, 유사 실적 PP-04가 도구 출처와 함께 붙습니다.
- 미리 최종 답변을 내려 하면 완료 검증 게이트(`completion_gate`)가 규칙 엔진과 자기검증 호출을 요구하며 한 번 되돌려 보냅니다. 실제 실행에서도 이 게이트가 두 번째 스텝 뒤에 동작한 흔적이 Trace에 남았습니다.
- DEMO FALLBACK(키 미설정 환경)에서는 5번에서 `gaps_found`가 나온 뒤 6번 `search_past_projects` 보강, 7번 `audit_evidence_gaps` 재검증 `complete`, 8번 `final_answer`로 이어집니다.

## v1 화면 모드 두 가지

같은 분석 결과를 **의사결정 요약**(기본)과 **실무 디테일** 두 모드로 봅니다. 상단 세그먼트 토글로 바꿉니다.

| 모드 | 무엇을 보여주나 | 언제 쓰나 |
| --- | --- | --- |
| 의사결정 요약 (기본) | 최종 판정 배지와 한 줄 사유, 4대 KPI(투찰가와 마진율, 리소스 병목, 통과 조건, 연간 목표 기여도), 5축 적합도 막대, 필수 확인 질문 TOP 3, 제안 뼈대 요약과 복사, 실무 디테일 버튼 | 참여 여부를 3초 안에 판단할 때 |
| 실무 디테일 | 추출 카드 5종, 축별 근거표, 원가와 인건비 분해, 리스크 태그 전체, 질문 8~10개, 조건 시나리오, 제안 편집기, 우측 시뮬레이터 | 근거를 확인하고 제안서를 쓸 때 |

요약 뷰의 4대 KPI는 카드 안에서 바로 투찰률 100/95/90%를 바꿔 마진을 비교할 수 있고,
연간 목표 기여도는 시뮬레이터의 가중 달성률이 이 건을 수주로 확정했을 때 얼마나 오르는지 보여줍니다.

## v1 화면 4단

| 단계 | 화면 | 산출물 |
| --- | --- | --- |
| 1 | 입력과 핵심 조건 추출 | 예산, 납기, 핵심 요구사항, 평가 기준, 필수 자격 카드와 추출 신뢰도 |
| 2 | 판정과 스코어링 | 추천 판정, 최종 점수, 4축 막대, 조항과 수치 근거표, 원가 분해와 투찰률 100/95/90% |
| 3 | 수행 리스크와 디스커버리 질문 | 감점 태그 카드, 대응 방안, 고객사 사전 확인 질문 최대 10개 |
| 4 | 제안 뼈대 초안 | 4개 섹션 마크다운, 판정 승인/보류/반려 기록, P1~P4 프롬프트 복사 |

우측 상단의 **연간 시뮬레이터**는 확정 매출 9.6억과 가중 파이프라인, 목표 24.0억 대비 달성률, 팀원별 월 부하
히트맵, 후보 조합 추천을 보여주는 접이식 패널입니다.

## 판정 규칙

| 순서 | 규칙 | 결과 |
| --- | --- | --- |
| 1 | 해소 불가 필수 요건 미충족이 1개 이상 | No-Go (점수와 무관) |
| 2 | 해소 가능한 필수 갭 또는 리소스 초과가 1개 이상 | 최대 Conditional Go (최종 50점 미만이면 No-Go) |
| 3 | 그 외 | 70점 이상 Go, 50~69점 Conditional Go, 50점 미만 No-Go |

최종 점수 = 기본 점수(S1 자격 30 + S2 실적 25 + S3 리소스 20 + S4 수익성 15 + S5 전략 10) − 리스크 감점(0~20)

가상 RFP 6건의 정답 판정은 Go 2건(R-01 81점, R-02 80점), Conditional Go 2건(R-03 56점, R-05 71점),
No-Go 2건(R-04 18점, R-06 19점)이고 단위 테스트가 이 값을 고정합니다.
v2 프리셋 3건의 판정은 AG-01 Go 85점, AG-02 Conditional Go 69점, AG-03 No-Go 45점입니다.

## 로컬 실행

```bash
npm install
npm run dev        # http://localhost:3000  (/agent 도 v2 화면)
npm run build && npm run start
```

v1 화면은 환경 변수가 전혀 필요 없습니다. v2 화면은 키가 없어도 `demo_fallback`으로 동작하고,
실제 LLM과 연결하려면 `.env.local` 또는 Vercel 환경변수에 `GROQ_API_KEY`, `GEMINI_API_KEY`를 넣습니다.
외부 DB와 유료 API 키는 필요 없습니다(무료 등급만 사용).

## 테스트

```bash
npm test           # Vitest 단위 테스트 104건 (v1 61건 + v2 에이전트 43건)
npm run typecheck  # tsc --noEmit
npm run build      # 타입 검사와 프로덕션 빌드
```

- `tests/unit/engine.test.ts`: v1 기획서 U01~U44와 정답표 (46건)
- `tests/unit/summary.test.ts`: 의사결정 요약 뷰 V01~V15 (15건)
- `tests/unit/agent.test.ts`: 도구 5종(SSRF 차단 포함), 자기검증 재시도 루프, 완료 검증 게이트, 동일 도구 반복 호출 차단, `maxSteps` 상한, 규칙 엔진 연동, 민감정보 마스킹, 중국계 모델 차단, 중간 LLM 실패 시 관찰 결과 마무리, demo_fallback (43건)

화면 검증 스크립트는 두 개입니다.

- `scripts/verify-ui.py`: v1 화면 검증
- `scripts/verify-agent-ui.py`: 데스크톱 1440x900과 모바일 390x844(2배율)에서 v1 유지, v2 `/agent`의 AG-02 실행, Trace 도구 호출, 판정, 확정 근거, 미확인 리스크, 제안 목차, 마진, 승인 게이트, 복사와 다운로드, v1 vs v2 비교 탭, 가로 넘침, 콘솔 오류를 55개 항목으로 확인하고 `downloads/gonogo-agent-v2-desktop.png`, `downloads/gonogo-agent-v2-mobile.png`를 남깁니다.

```bash
python3 scripts/verify-agent-ui.py --base http://127.0.0.1:3210 --expect demo
python3 scripts/verify-agent-ui.py --base https://b2b-ax-gonogo-copilot.vercel.app --expect live --tag live
```

## 보안과 공개 데모 안전장치

- `next.config.ts`: `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `X-Content-Type-Options: nosniff`,
  `X-Robots-Tag: noindex, nofollow`, `Permissions-Policy` 최소화
- `app/robots.ts`: 모든 크롤러 `Disallow: /`, `layout.tsx` 메타데이터 `robots: { index: false, follow: false }`
- 화면 상단 고정 배너로 가상 데이터임을 알림
- v1: 붙여넣은 텍스트는 브라우저 안에서만 처리하고 저장하지 않음. 프롬프트 조립 전에 이메일과 전화번호를 `[삭제됨]`으로 치환
- v2: 원문과 도구 관찰 결과를 서버에서 민감정보 패턴으로 마스킹. 외부 URL은 SSRF 검사를 통과한 공개 주소만 조회
- v2: LLM 응답은 판정과 마진 수치를 직접 믿지 않고 도구 관찰 결과를 우선해 조립. 화면 카피에서 가운뎃점 계열 문자를 정리
- v2: 외부 전송과 등록 없음. 승인 게이트는 화면 상태만 바꾸고 저장하지 않음(브라우저 메모리)

## 데이터

| 파일 | 내용 |
| --- | --- |
| `src/lib/data/company.ts` | 가상 회사 프로필, 보유 인증 5종, 기준일과 매출 목표 |
| `src/lib/data/references.ts` | 수행 실적 P-01~P-05, 확정 사업 K-01 |
| `src/lib/data/staff.ts` | 핵심 인력 A~D와 일반 인력 풀 G의 월 가용 공수, 단가 |
| `src/lib/data/rfps.ts` | 가상 RFP 6건 공고 원문, 요건 4개, 투입 계획 |
| `src/lib/data/answers.ts` | 기획서 정답 점수, 원가, 마진율 (테스트 전용) |
| `src/lib/agent/presets.ts` | v2 프리셋 3건(AG-01~AG-03) 공고 원문과 투입 계획 |
| `src/lib/agent/past-projects.ts` | v2 과거 실적 검색용 익명화 사례 12건(PP-01~PP-12), 모두 가상 |
| `src/lib/agent/tools.ts` | 도구 5종 스펙과 실행기 |
| `src/lib/agent/llm.ts` | Groq와 Gemini tool calling 어댑터, 중국계 모델 차단 |
| `src/lib/agent/loop.ts` | ReAct 루프, 가드레일, 결과 조립, 브리프 마크다운 |
| `src/lib/agent/demo.ts` | LLM 키가 없을 때의 demo_fallback 실행 |
| `src/lib/agent/ssrf.ts` | 공개 URL 검증과 안전한 원문 조회 |
| `src/lib/agent/redact.ts` | 민감정보 마스킹과 카피 정리 |

엔진은 `src/lib/engine/`에 있고, 모든 함수는 입력을 바꾸지 않는 순수 함수입니다. 난수, 현재 시각, 네트워크
호출을 쓰지 않아 `analyze` 결과 해시가 반복 실행에서도 같습니다.
