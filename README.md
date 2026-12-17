# B2B AX Go/No-Go 판단 코파일럿

가상 B2B 공고문이나 고객 문의를 넣으면 **요건 구조화, 5축 스코어링, 원가와 마진, 리소스 충돌 검사, 제안 뼈대**를
거쳐 **Go / Conditional Go / No-Go** 판정을 근거와 함께 제시하는 공개 데모입니다.
판정과 계산은 규칙 기반 엔진이 하므로 같은 입력에는 항상 같은 결과가 나옵니다. LLM은 판정에 쓰지 않고,
앱이 조립한 프롬프트를 클로드나 제미나이에 붙여넣는 방식으로만 연결합니다.

- 데모 URL: 배포 후 기입 (Vercel 무료 플랜, 환경 변수 없음)
- 짝 프로젝트: [eval-copilot](https://github.com/sungmin0225/eval-copilot) (행사 규정 근거 코파일럿과 LLM 평가 대시보드)
- 스택: Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, Vitest

> 이 저장소의 회사, 기관, 계약 금액, 인물은 모두 가상이며 실존 조직과 관계가 없습니다.

## 화면 4단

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

## 로컬 실행

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm run start
```

환경 변수, 외부 DB, 유료 API 키가 필요 없습니다.

## 테스트

```bash
npm test           # Vitest 단위 테스트 45건 (기획서 13.1의 U01~U44 포함)
npm run typecheck  # tsc --noEmit
npm run build      # 타입 검사와 프로덕션 빌드
```

화면 검증 스크립트는 `scripts/verify-ui.py`에 있습니다. 로컬 서버를 띄운 뒤 실행하면 4단계 시나리오,
클립보드 복사, 시뮬레이터 토글, 모바일 화면, 콘솔 오류를 확인하고 대표 스크린샷을 남깁니다.

## 보안과 공개 데모 안전장치

- `next.config.ts`: `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `X-Content-Type-Options: nosniff`,
  `X-Robots-Tag: noindex, nofollow`, `Permissions-Policy` 최소화
- `app/robots.ts`: 모든 크롤러 `Disallow: /`, `layout.tsx` 메타데이터 `robots: { index: false, follow: false }`
- 화면 상단 고정 배너로 가상 데이터임을 알림
- 붙여넣은 텍스트는 브라우저 안에서만 처리하고 저장하지 않음
- 프롬프트 조립 전에 이메일과 전화번호를 `[삭제됨]`으로 치환

## 데이터

| 파일 | 내용 |
| --- | --- |
| `src/lib/data/company.ts` | 가상 회사 프로필, 보유 인증 5종, 기준일과 매출 목표 |
| `src/lib/data/references.ts` | 수행 실적 P-01~P-05, 확정 사업 K-01 |
| `src/lib/data/staff.ts` | 핵심 인력 A~D와 일반 인력 풀 G의 월 가용 공수, 단가 |
| `src/lib/data/rfps.ts` | 가상 RFP 6건 공고 원문, 요건 4개, 투입 계획 |
| `src/lib/data/answers.ts` | 기획서 정답 점수, 원가, 마진율 (테스트 전용) |

엔진은 `src/lib/engine/`에 있고, 모든 함수는 입력을 바꾸지 않는 순수 함수입니다. 난수, 현재 시각, 네트워크
호출을 쓰지 않아 `analyze` 결과 해시가 반복 실행에서도 같습니다.
