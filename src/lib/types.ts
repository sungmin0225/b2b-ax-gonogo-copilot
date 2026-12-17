/**
 * 이 파일이 하는 일
 * 앱 전체가 공유하는 데이터 계약(타입)을 정의합니다. 회사, 실적, 팀원, 확정 사업, RFP,
 * 요건, 원가 계획, 점수, 리스크, 질문, 제안 초안, 판정, 시뮬레이션 상태가 모두 여기에서 시작합니다.
 * 화면별 사본 타입을 두지 않고 이 스키마 하나만 참조합니다.
 */

export type Sector = "public" | "private";
export type StaffId = "A" | "B" | "C" | "D" | "G";
export type VerdictLabel = "GO" | "CONDITIONAL" | "NO_GO" | "HOLD";
export type RequirementKind =
  | "reference"
  | "cert"
  | "staff"
  | "onsite"
  | "start"
  | "contract"
  | "deliverable";
export type RequirementStatus = "met" | "gapResolvable" | "gapBlocking" | "unknown";
export type Priority = "상" | "중" | "하";
export type Level = "상" | "중" | "하";

export interface Certification {
  id: string;
  name: string;
  held: boolean;
  leadTimeDays: number;
}

export interface Company {
  id: string;
  name: string;
  foundedAt: string;
  headcount: number;
  coreBusinessTags: string[];
  revenueTarget: number;
  confirmedRevenue: number;
  baseDate: string;
  referenceStartDate: string;
  certifications: Certification[];
}

export interface Reference {
  id: string;
  client: string;
  title: string;
  sector: Sector;
  amount: number;
  start: string;
  end: string;
  taskTags: string[];
  industry: string;
}

export interface Allocation {
  staffId: StaffId;
  /** 1월~12월은 1~12, 다음 해 1~3월은 13~15 */
  months: number[];
  mm: number;
  /** 현장 상주 인력 여부 (일반 인력 풀) */
  onsite?: boolean;
}

export interface Staff {
  id: StaffId;
  role: string;
  years: number;
  skillTags: string[];
  monthlyCapacity: number[];
  unavailableMonths: number[];
  unitCost: number;
  conflictCheck: boolean;
}

export interface ConfirmedProject {
  id: string;
  client: string;
  title: string;
  amount: number;
  industry: string;
  start: string;
  end: string;
  allocations: Allocation[];
}

export interface RequirementParams {
  count?: number;
  years?: number;
  minSingle?: number;
  tags?: string[];
  certIds?: string[];
  bonusCertIds?: string[];
  role?: string;
  staffId?: StaffId;
  months?: number;
  withinDays?: number;
  penaltyRate?: number;
  jointAllowed?: boolean;
  jointShareMin?: number;
  noReplace?: boolean;
  followUpClient?: string;
}

export interface Requirement {
  id: string;
  kind: RequirementKind;
  clauseRef: string;
  quote: string;
  label: string;
  params: RequirementParams;
  mandatory: boolean;
  status: RequirementStatus;
  evidence: string;
}

export interface ExternalCost {
  label: string;
  amount: number;
  kind: "fixed" | "revenueShare";
  rate?: number;
  role?: "onsite" | "license" | "other";
  /** 외부 인력 공수 (MM). 총 MM에 합산합니다. */
  mm?: number;
}

export interface BidScenario {
  rate: number;
  revenue: number;
  cost: number;
  margin: number;
  marginRate: number;
}

export interface CostPlan {
  allocations: Allocation[];
  externals: ExternalCost[];
  laborCost: number;
  overhead: number;
  externalCost: number;
  totalCost: number;
  margin: number;
  marginRate: number;
  bidScenarios: BidScenario[];
  totalMM: number;
}

export interface Rfp {
  id: string;
  title: string;
  client: string;
  sector: Sector;
  summary: string;
  rawText: string;
  requirements: Requirement[];
  budget: number;
  period: { start: string; end: string };
  deadline: string | null;
  scoring: { tech: number; price: number };
  taskTags: string[];
  industry: string;
  includesOperation: boolean;
  costPlan: CostPlan;
  extractionConfidence: number;
}

export interface ScoreDetail {
  axis: string;
  item: string;
  clauseRef: string;
  companyValue: string;
  gap: string;
  score: string;
}

export interface ScoreBreakdown {
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  s5: number;
  base: number;
  penalty: number;
  final: number;
  details: ScoreDetail[];
}

export interface RiskTag {
  id: string;
  name: string;
  penalty: number;
  likelihood: Level;
  impact: Level;
  response: string;
  owner: "사업개발 PM" | "수행 PM" | "대표";
  clauseRef: string;
}

export interface RiskCatalogEntry extends RiskTag {
  condition: string;
  question: string;
  questionContact: string;
}

export interface DiscoveryQuestion {
  id: string;
  text: string;
  purpose: string;
  linkedRequirement: string | null;
  source: "missing" | "gap" | "risk" | "evaluation" | "base";
  priority: Priority;
  contact: string;
}

export interface ProposalSection {
  key: "background" | "architecture" | "schedule" | "roi";
  title: string;
  body: string;
  locked: boolean;
}

export interface RoiInputs {
  volume: number | null;
  beforeMinutes: number | null;
  afterMinutes: number | null;
  hourlyCost: number | null;
  annualOpsCost: number | null;
}

export interface RoiResult {
  savedHours: number;
  annualBenefit: number;
  threeYearCost: number;
  threeYearRoi: number;
  paybackYears: number;
}

export interface ProposalDraft {
  sections: ProposalSection[];
  architectureBlocks: Record<"collect" | "platform" | "model" | "screen" | "operate", string[]>;
  roi: { inputs: RoiInputs; result: RoiResult | null };
  notes: Note[];
}

export interface Note {
  promptType: "P1" | "P2" | "P3" | "P4";
  model: "claude" | "gemini";
  seq: number;
  body: string;
}

export interface ConditionScenario {
  label: string;
  finalScore: number;
  marginRate: number;
  verdict: VerdictLabel;
  note: string;
}

export interface UserDecision {
  action: "approve" | "hold" | "reject";
  reason: string;
}

export interface Verdict {
  label: VerdictLabel;
  rule: 1 | 2 | 3 | null;
  summary: string;
  blockingCount: number;
  resolvableGaps: string[];
  overloadMM: number;
  conditions: ConditionScenario[];
  userDecision: UserDecision | null;
}

export interface ExtractionFields {
  budget: number | null;
  budgetIncludesVat: boolean;
  period: { start: string; end: string } | null;
  deadline: string | null;
  scoring: { tech: number; price: number } | null;
  taskTags: string[];
  industry: string | null;
  onsite: { count: number; months: number } | null;
  startWithinDays: number | null;
  penaltyRate: number | null;
  jointAllowed: boolean | null;
  noReplace: boolean;
  bonusCertIds: string[];
  minSingle: number | null;
}

export interface ExtractionResult {
  fields: ExtractionFields;
  requirements: Requirement[];
  confidence: number;
  found: Record<string, boolean>;
  missing: string[];
  warnings: string[];
}

export interface AxisScores {
  profit: number;
  capability: number;
  resource: number;
  risk: number;
}

export interface AnalysisResult {
  rfpId: string;
  title: string;
  client: string;
  sector: Sector;
  confidence: number;
  fields: ExtractionFields;
  requirements: Requirement[];
  cost: CostPlan;
  scores: ScoreBreakdown;
  risks: RiskTag[];
  discovery: DiscoveryQuestion[];
  verdict: Verdict;
  axis: AxisScores;
  proposal: ProposalDraft;
  missing: string[];
  hash: string;
  custom: boolean;
}

export interface SimulationCandidate {
  rfpId: string;
  included: boolean;
  approved: boolean;
  probability: number;
  verdict: VerdictLabel;
}

export interface SimulationInput {
  candidates: SimulationCandidate[];
  probabilityDefaults: { GO: number; CONDITIONAL: number; NO_GO: number };
  decisions: Record<string, UserDecision>;
}

export interface OverloadCell {
  staffId: string;
  month: number;
  excess: number;
}

export interface ComboRecommendation {
  combo: string[];
  budget: number;
  margin: number;
  marginRate: number;
  overloadMM: number;
  overloaded: boolean;
}

export interface SimulationResult {
  confirmedRevenue: number;
  confirmedMargin: number;
  weightedPipeline: number;
  weightedMargin: number;
  achievement: { confirmed: number; weighted: number };
  remainingGap: number;
  requiredNewBudget: number;
  load: Record<string, number[]>;
  overloads: OverloadCell[];
  overloadMM: number;
  excessByStaff: Record<string, number>;
  recommendations: ComboRecommendation[];
  emptySlotNote: string;
}
