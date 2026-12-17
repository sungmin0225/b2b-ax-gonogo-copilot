/**
 * 이 파일이 하는 일
 * 요건 추출과 제안 뼈대에 쓰는 사전입니다. 과업 유형, 업종, 역할 키워드, 아키텍처 블록,
 * 기대 효과 문장, 금지 표현, 인증 소요 일수를 한 곳에 모읍니다.
 * 필요한 환경변수: 없음
 */

export const TASK_TAG_KEYWORDS: { tag: string; keywords: string[] }[] = [
  { tag: "AX전략", keywords: ["AX 전략", "AX전략", "전략 수립", "로드맵", "ISP"] },
  { tag: "AI서비스기획", keywords: ["서비스 기획", "AI 서비스 기획", "화면 설계"] },
  {
    tag: "데이터플랫폼",
    keywords: ["데이터 플랫폼", "데이터 개방 플랫폼", "플랫폼 구축", "데이터 연계", "데이터 통합", "통합 플랫폼"],
  },
  { tag: "생성형AI", keywords: ["생성형 AI", "생성형", "LLM", "상담 자동화", "에이전트", "RAG"] },
  { tag: "데이터진단", keywords: ["데이터 진단", "품질 진단", "데이터 품질 진단"] },
];

export const INDUSTRY_KEYWORDS: { tag: string; keywords: string[] }[] = [
  { tag: "도시행정", keywords: ["한결시", "시청", "도시행정"] },
  { tag: "금융", keywords: ["카드", "금융", "은행"] },
  { tag: "농업", keywords: ["농업", "농기", "농촌"] },
  { tag: "중앙행정", keywords: ["범정부", "중앙디지털", "중앙행정"] },
  { tag: "공공데이터", keywords: ["공공데이터", "데이터 개방"] },
  { tag: "유통", keywords: ["유통", "리테일"] },
  { tag: "물류", keywords: ["물류"] },
];

/** 역할 키워드에서 핵심 인력을 찾는 표 (요건 판정과 S1 인력점에 사용) */
export const STAFF_ROLE_MAP: { keywords: string[]; staffId: "A" | "B" | "C" | "D" }[] = [
  { keywords: ["PM", "사업관리", "전략"], staffId: "A" },
  { keywords: ["데이터 진단", "데이터 아키텍트", "아키텍트", "데이터"], staffId: "B" },
  { keywords: ["LLM", "AI 개발", "생성형"], staffId: "C" },
  { keywords: ["UX", "서비스 기획", "화면"], staffId: "D" },
];

/** 인증 이름과 키워드 사전 (가상 인증) */
export const CERT_KEYWORDS: { id: string; keywords: string[] }[] = [
  { id: "C-01", keywords: ["소프트웨어사업자"] },
  { id: "C-02", keywords: ["IS-27"] },
  { id: "C-03", keywords: ["벤처기업"] },
  { id: "C-04", keywords: ["DQ-2"] },
  { id: "C-05", keywords: ["CS-1"] },
];

export const ARCHITECTURE_BLOCKS: Record<string, Record<string, string[]>> = {
  AX전략: {
    collect: ["현황 진단 인터뷰", "업무 프로세스 목록"],
    platform: ["AI 적용 후보 업무 우선순위 매트릭스"],
    model: ["적용 시나리오와 기술 대안 비교"],
    screen: ["실행 로드맵 대시보드"],
    operate: ["단계별 과제 관리 체계", "성과 지표"],
  },
  AI서비스기획: {
    collect: ["이용자 리서치", "업무 흐름 관찰"],
    platform: ["서비스 데이터 구조 정의"],
    model: ["기능별 AI 적용 방식 설계"],
    screen: ["화면 설계서", "프로토타입"],
    operate: ["서비스 운영 정책", "개선 요청 절차"],
  },
  데이터플랫폼: {
    collect: ["원천 시스템 연계", "수집 파이프라인"],
    platform: ["데이터 저장소", "메타정보 관리"],
    model: ["데이터 품질 규칙", "분석용 데이터셋"],
    screen: ["데이터 조회와 개방 화면"],
    operate: ["파이프라인 모니터링", "장애 대응 절차"],
  },
  생성형AI: {
    collect: ["업무 문서와 상담 이력 정제"],
    platform: ["검색 색인", "프롬프트 관리 저장소"],
    model: ["검색 결합 생성", "응답 검증 규칙"],
    screen: ["상담 보조 화면", "근거 표시"],
    operate: ["응답 품질 평가", "금지 응답 점검 주기"],
  },
  데이터진단: {
    collect: ["데이터 목록 조사", "표본 추출"],
    platform: ["진단 결과 저장 구조"],
    model: ["품질 진단 기준과 점수 산식"],
    screen: ["진단 결과 보고 화면"],
    operate: ["개선 과제 이행 점검"],
  },
};

export const EFFECT_SENTENCES: Record<string, string[]> = {
  AX전략: [
    "담당자는 업무별 AI 적용 우선순위를 같은 기준으로 비교할 수 있게 됩니다.",
    "전략 과제가 실행 단계로 넘어갈 때 책임과 시점이 문서로 남습니다.",
    "연간 계획을 세울 때 근거 자료를 다시 만들 필요가 줄어듭니다.",
  ],
  AI서비스기획: [
    "이용자는 원하는 기능을 찾는 단계가 줄어듭니다.",
    "담당자는 화면 설계 전에 업무 흐름을 먼저 합의할 수 있습니다.",
    "개발 착수 전에 기능 범위를 확정해 재작업이 줄어듭니다.",
  ],
  데이터플랫폼: [
    "이용자는 원하는 데이터를 찾는 단계가 줄고, 추천 근거를 함께 보면서 데이터를 고를 수 있습니다.",
    "담당자는 데이터 활용 문의 응대 시간을 줄이고, 품질 점검 결과를 정해진 주기로 받습니다.",
    "데이터 변경 이력이 남아 장애 원인을 빠르게 찾을 수 있습니다.",
  ],
  생성형AI: [
    "상담 담당자는 답변 초안을 받아 확인하는 방식으로 업무 시간을 줄입니다.",
    "답변마다 근거 문서가 함께 표시되어 검토 부담이 줄어듭니다.",
    "금지 응답 점검 결과를 정해진 주기로 확인할 수 있습니다.",
  ],
  데이터진단: [
    "담당자는 어떤 데이터셋을 먼저 정비해야 하는지 순서를 알 수 있습니다.",
    "품질 기준이 문서로 남아 다음 사업에서 같은 기준을 재사용할 수 있습니다.",
    "개선 과제 이행 상황을 한 화면에서 확인할 수 있습니다.",
  ],
};

export const FORBIDDEN_PHRASES = [
  "혁신적",
  "획기적",
  "최고의",
  "국내 유일",
  "완벽한",
  "압도적",
  "독보적",
];

export const PHASE_LABELS = ["분석과 설계", "구축", "시험", "안정화"];

export const BID_RATES = [100, 95, 90];

/** 기본 수주 확률 (데모 가정) */
export const PROBABILITY_DEFAULTS = { GO: 40, CONDITIONAL: 20, NO_GO: 0 };
