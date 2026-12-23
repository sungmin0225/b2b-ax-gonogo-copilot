/**
 * 이 파일이 하는 일
 * v2 수주 에이전트의 search_past_projects 도구가 검색하는 익명화 과거 실적 DB(12건)입니다.
 * 교육, 해커톤, AX, 플랫폼, 공공 다섯 분야의 수주와 실패 사례, 실제 공헌이익률, 수주 교훈을 담습니다.
 * 모든 항목은 공개 데모용 가상 사례이며 실존 회사, 기관, 계약과 관계가 없습니다.
 * 필요한 환경변수: 없음
 */

export type PastDomain = "교육" | "해커톤" | "AX" | "플랫폼" | "공공";
export type PastOutcome = "수주" | "조건부 수주" | "실패";

export interface PastProject {
  id: string;
  title: string;
  domain: PastDomain;
  clientType: "대기업" | "공공기관" | "대학" | "스타트업";
  scaleEok: number;
  periodWeeks: number;
  teamSize: number;
  outcome: PastOutcome;
  contributionMarginRate: number;
  tags: string[];
  lessons: string[];
}

export const pastProjects: PastProject[] = [
  {
    id: "PP-01",
    title: "대기업 임직원 AI 해커톤 운영",
    domain: "해커톤",
    clientType: "대기업",
    scaleEok: 3.8,
    periodWeeks: 10,
    teamSize: 6,
    outcome: "수주",
    contributionMarginRate: 27.4,
    tags: ["해커톤", "임직원교육", "생성형AI", "AX전략", "현장운영", "멘토링"],
    lessons: [
      "참가 신청과 팀 빌딩을 2주 안에 끝내려면 사전 모집 페이지와 부서 추천을 함께 돌려야 했다.",
      "멘토 인력 풀을 8명 이상 미리 확보하지 못하면 행사 3주 전에 운영 병목이 생긴다.",
      "행사장 대관과 장비 조달을 외부 비용으로 먼저 잡아야 공헌이익률이 25% 위에 남았다.",
    ],
  },
  {
    id: "PP-02",
    title: "공공 데이터 개방 플랫폼 고도화",
    domain: "플랫폼",
    clientType: "공공기관",
    scaleEok: 4.2,
    periodWeeks: 40,
    teamSize: 7,
    outcome: "수주",
    contributionMarginRate: 21.8,
    tags: ["공공데이터", "데이터플랫폼", "데이터연계", "고도화", "오픈API"],
    lessons: [
      "1단계 산출물 보유가 평가에서 가장 큰 가점이었다. 연계 요건은 기존 납품 문서로 바로 증빙했다.",
      "40주 사업은 핵심 인력 여유 공수가 0.5MM 아래로 내려가면 S3 감점이 커진다.",
    ],
  },
  {
    id: "PP-03",
    title: "금융사 생성형 AI 상담 자동화 1단계",
    domain: "AX",
    clientType: "대기업",
    scaleEok: 2.8,
    periodWeeks: 30,
    teamSize: 5,
    outcome: "수주",
    contributionMarginRate: 31.5,
    tags: ["생성형AI", "상담자동화", "RAG", "금융", "LLM", "업무자동화"],
    lessons: [
      "금융 도메인 상담 자동화는 개인정보 비식별 처리 경험이 사실상 필수 실적이었다.",
      "응답 검증 규칙과 금지 응답 점검 주기를 제안서에 넣으면 기술 평가 점수가 올라갔다.",
    ],
  },
  {
    id: "PP-04",
    title: "공공 AI 실증 챌린지 운영",
    domain: "공공",
    clientType: "공공기관",
    scaleEok: 2.6,
    periodWeeks: 26,
    teamSize: 6,
    outcome: "수주",
    contributionMarginRate: 18.2,
    tags: ["공공", "챌린지", "실증", "비식별", "보안", "대외비", "IS-27", "정보보호"],
    lessons: [
      "공공 실증은 비식별 데이터 반출 심의에 평균 3주가 더 걸렸다. 착수 첫 주에 보안 협의 일정을 잡아야 했다.",
      "보안 요건이 공고에 적히지 않은 경우 계약 전 질의로 망분리와 반출 기준을 문서로 남겨야 한다.",
      "보안 심사 대응 인력을 초기 계획에 넣지 않으면 일정이 밀리고 지체상금 위험이 커진다.",
    ],
  },
  {
    id: "PP-05",
    title: "스마트시티 AX 전략 수립",
    domain: "AX",
    clientType: "공공기관",
    scaleEok: 1.6,
    periodWeeks: 22,
    teamSize: 4,
    outcome: "수주",
    contributionMarginRate: 24.0,
    tags: ["AX전략", "도시행정", "로드맵", "현황진단"],
    lessons: [
      "부서별 업무 자료 제공이 늦어지면 현황 분석 일정이 밀린다. 착수 주에 자료 요청 목록을 고정해야 했다.",
    ],
  },
  {
    id: "PP-06",
    title: "대학 취업 연계 AI 부트캠프 운영",
    domain: "교육",
    clientType: "대학",
    scaleEok: 2.2,
    periodWeeks: 20,
    teamSize: 5,
    outcome: "실패",
    contributionMarginRate: -4.5,
    tags: ["교육", "부트캠프", "취업연계", "운영", "강사섭외"],
    lessons: [
      "참여율을 계약 조건에 넣는 바람에 미달 인원 보충 운영이 반복되며 비용이 늘었다.",
      "강사 섭외 단가가 예산의 40%를 넘으면 공헌이익률이 남지 않는다. 단가 상한을 먼저 계산해야 했다.",
    ],
  },
  {
    id: "PP-07",
    title: "중견 제조사 임직원 AX 교육",
    domain: "교육",
    clientType: "대기업",
    scaleEok: 1.4,
    periodWeeks: 12,
    teamSize: 3,
    outcome: "수주",
    contributionMarginRate: 33.0,
    tags: ["교육", "임직원교육", "AX전략", "생성형AI", "실습"],
    lessons: [
      "내부 강사를 활용하고 실습 키트만 외부로 조달하면 단기 교육에서 공헌이익률 30% 이상이 나왔다.",
      "교육 3개월 이하 단기 사업은 착수 후 2주 안에 강사와 커리큘럼을 고정해야 한다.",
    ],
  },
  {
    id: "PP-08",
    title: "유통사 AI 상담 운영 대행 (단기)",
    domain: "AX",
    clientType: "대기업",
    scaleEok: 0.9,
    periodWeeks: 14,
    teamSize: 4,
    outcome: "실패",
    contributionMarginRate: 3.2,
    tags: ["유통", "상담운영", "운영대행", "단기", "생성형AI", "상주"],
    lessons: [
      "예산 1억 미만 단기 운영 대행은 상주 2명을 넣는 순간 공헌이익률이 5% 아래로 떨어졌다.",
      "유통 도메인 실적 요건과 상주 요건이 함께 있으면 단독 수주 불가로 판단해야 한다.",
      "가격 배점이 40점이면 저예산 사업에서 가격 경쟁까지 겹쳐 수주해도 남는 것이 없다.",
    ],
  },
  {
    id: "PP-09",
    title: "공공데이터 품질 진단 용역",
    domain: "공공",
    clientType: "공공기관",
    scaleEok: 1.1,
    periodWeeks: 16,
    teamSize: 3,
    outcome: "조건부 수주",
    contributionMarginRate: 16.8,
    tags: ["데이터진단", "품질", "공공데이터", "표본조사"],
    lessons: [
      "품질 진단은 표본 추출 범위가 계약 후에 바뀌는 경우가 많아 변경 조건을 계약서에 넣어야 했다.",
    ],
  },
  {
    id: "PP-10",
    title: "금융그룹 생성형 AI 상담 자동화 2단계",
    domain: "AX",
    clientType: "대기업",
    scaleEok: 3.5,
    periodWeeks: 28,
    teamSize: 6,
    outcome: "수주",
    contributionMarginRate: 26.1,
    tags: ["생성형AI", "금융", "상담자동화", "후속사업", "LLM"],
    lessons: [
      "동일 발주처 후속 사업은 1단계 산출물과 운영 지표를 근거로 제안하면 평가 준비 시간이 절반으로 줄었다.",
    ],
  },
  {
    id: "PP-11",
    title: "전사 AI 에이전트 플랫폼 구축 및 운영",
    domain: "플랫폼",
    clientType: "대기업",
    scaleEok: 6.8,
    periodWeeks: 52,
    teamSize: 8,
    outcome: "조건부 수주",
    contributionMarginRate: 15.5,
    tags: ["플랫폼", "에이전트", "LLM", "장기운영", "라이선스", "상주"],
    lessons: [
      "12개월 이상 운영이 붙는 사업은 상주 인력 개월 수가 S3 감점과 원가를 동시에 키웠다.",
      "라이선스 비용이 예산의 25%를 넘으면 투찰률 95% 이하에서 공헌이익률이 급격히 낮아진다.",
    ],
  },
  {
    id: "PP-12",
    title: "공공 AX 전략 및 실행 로드맵",
    domain: "공공",
    clientType: "공공기관",
    scaleEok: 3.2,
    periodWeeks: 22,
    teamSize: 5,
    outcome: "수주",
    contributionMarginRate: 22.5,
    tags: ["AX전략", "로드맵", "도시행정", "생성형AI", "공공"],
    lessons: [
      "발주처 자료 협조 조항이 있으면 착수 보고 일정을 2주 이상 잡아야 리스크가 줄었다.",
    ],
  },
];

export interface PastProjectSearchInput {
  query: string;
  domain?: string;
  minScale?: number;
}

export interface PastProjectHit extends PastProject {
  score: number;
  matchedOn: string[];
}

export interface PastProjectSearchResult {
  query: string;
  totalCandidates: number;
  hits: PastProjectHit[];
  domainCounts: Record<string, number>;
}

function tokenize(query: string): string[] {
  return (query ?? "")
    .toLowerCase()
    .split(/[\s,.;:/()[\]{}"'`~!?|+_-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 1);
}

/** 익명화 과거 실적 DB에서 키워드, 분야, 최소 규모로 유사 실적을 찾습니다. */
export function searchPastProjects(input: PastProjectSearchInput): PastProjectSearchResult {
  const tokens = tokenize(input.query);
  const domain = input.domain?.trim();
  const minScale = typeof input.minScale === "number" && Number.isFinite(input.minScale) ? input.minScale : undefined;

  const filtered = pastProjects.filter((project) => {
    if (domain && project.domain !== domain) return false;
    if (typeof minScale === "number" && project.scaleEok < minScale) return false;
    return true;
  });

  const hits: PastProjectHit[] = filtered.map((project) => {
    let score = 0;
    const matchedOn: string[] = [];
    const haystackTags = project.tags.join(" ").toLowerCase();
    const haystackTitle = `${project.title} ${project.domain} ${project.clientType}`.toLowerCase();
    const haystackLessons = project.lessons.join(" ").toLowerCase();
    for (const token of tokens) {
      let hit = false;
      if (haystackTags.includes(token)) {
        score += 4;
        hit = true;
      }
      if (haystackTitle.includes(token)) {
        score += 3;
        hit = true;
      }
      if (haystackLessons.includes(token)) {
        score += 1;
        hit = true;
      }
      if (hit && !matchedOn.includes(token)) matchedOn.push(token);
    }
    if (project.outcome === "수주") score += 1;
    return { ...project, score, matchedOn };
  });

  hits.sort((a, b) => b.score - a.score || b.contributionMarginRate - a.contributionMarginRate);

  const domainCounts: Record<string, number> = {};
  for (const project of pastProjects) domainCounts[project.domain] = (domainCounts[project.domain] ?? 0) + 1;

  return {
    query: input.query,
    totalCandidates: filtered.length,
    hits: hits.slice(0, 4),
    domainCounts,
  };
}
