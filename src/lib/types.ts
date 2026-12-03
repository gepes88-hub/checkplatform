export type DiagStatus = 'setup' | 'collecting' | 'analyzing' | 'review' | 'published' | 'closed';
export type Track = 'exec' | 'leader' | 'staff';

export interface Profile { id: string; email: string | null; full_name: string | null; is_hcg: boolean }
export interface Org { id: string; name: string; industry: string | null; employee_count: number | null }
export interface Segments { unit: { name: string; headcount?: number }[]; level: string[]; role: string[]; tenure: string[]; age: string[]; gender?: string[]; job?: string[]; emp?: string[] }
export interface Diagnosis {
  id: string; org_id: string; code: string; kind: 'health' | 'module' | 'ax'; modules: string[]; title: string; status: DiagStatus;
  settings: { segments?: Segments; intro?: string; demo_off?: string[]; stats_shared?: boolean; hyp_open?: boolean; hyp_opened_at?: string; consultant?: { name: string; photo?: string } }; survey_token: string; survey_open: boolean; due_date: string | null; created_at: string;
  pay_status: PayStatus; pay_method: 'invoice' | 'card' | null; price_krw: number | null; quote: Quote | null; pay_requested_at: string | null; paid_at: string | null;
  orgs?: Org;
}
export type PayStatus = 'unpaid' | 'requested' | 'paid';
export interface Quote { employees: number; tier: string; lines: { label: string; amount: number }[]; total: number | null; debrief?: boolean; custom: boolean }
export type DocReqStatus = 'requested' | 'uploaded' | 'done' | 'revise' | 'na';
export interface DocRequest { id: string; diagnosis_id: string; template_id: string | null; category: '규정' | '데이터' | '조직' | '기타'; title: string; note: string | null; status: DocReqStatus; hcg_note: string | null; due_date: string | null; sort: number; updated_at: string }
export interface RoomMessage { id: number; diagnosis_id: string; user_id: string | null; kind: 'msg' | 'request' | 'system'; body: string; ref: { type: string; id: string; title: string } | null; resolved: boolean; created_at: string; tag?: string | null }
export type RecordStatus = 'planned' | 'sent' | 'uploaded' | 'summarizing' | 'review' | 'done' | 'failed';
export interface RecordSummary { one_line: string; key_points: { domain: string; point: string; quote?: string; tone?: string }[]; themes: string[]; masked?: { from: string; to: string }[]; missed?: string[] }
export interface InterviewRecord { id: string; diagnosis_id: string; code: string; track: Track; mode: 'visit' | 'written'; label: string | null; scheduled_at: string | null; status: RecordStatus; chars: number | null; summary: RecordSummary | null; error: string | null; created_at: string }
export interface Domain { id: string; layer: string; module: string; name: string; key_question: string | null; sort: number }
export interface Item { id: string; domain_id: string; sub: string | null; text: string; kind: 'likert' | 'choice' | 'multi' | 'text'; options: string[] | null; max_pick: number | null; reverse: boolean; is_short: boolean; source: string | null; diagnosis_id: string | null; sort: number }
export interface Module { id: string; name: string; summary: string | null; ready: boolean; sort: number }
export interface Invite { id: string; diagnosis_id: string; track: Track; label: string; token: string; status: 'invited' | 'started' | 'done'; summary: InterviewSummary | null; created_at: string; finished_at: string | null }
export interface InterviewSummary { key_points: { domain: string; point: string; quote?: string; tone?: string }[]; themes: string[]; one_line: string }
export interface Doc { id: string; diagnosis_id: string; request_id: string | null; issue_id?: string | null; name: string; path: string; mime: string | null; status: 'uploaded' | 'extracting' | 'done' | 'failed'; extracted: DocExtract | null; error: string | null; created_at: string }
export interface DocExtract { doc_type?: string; summary?: string; structure?: { item: string; value: string }[]; maturity?: { area: string; element: string; level: number; evidence: string }[]; checkpoints?: { id: string; status: 'ok' | 'gap'; note: string }[]; risks?: string[] }
export interface MaturityArea { id: string; name: string; elements: string[]; levels: Record<string, string>; sort: number; scope?: 'hr' | 'ax' }
export interface MaturityScore { diagnosis_id: string; area_id: string; element: string; level: number; evidence: string | null; source: string | null }
export interface Checkpoint { id: string; module: string; area: string; text: string; why: string | null }

export interface Analysis {
  computed_at: string;
  counts: { total: number; valid: number; excluded: number; headcount: number | null; rate: number | null; by_unit: { unit: string; n: number; headcount: number | null; rate: number | null }[] };
  index: { driver: number | null; outcome: number | null };
  domains: { id: string; name: string; layer: string; module: string; mean: number | null; pos: number | null; items: number }[];
  items: { id: string; domain_id: string; sub: string | null; text: string; n: number; mean: number | null; pos: number | null; neg: number | null }[];
  hr_sub: { sub: string; mean: number; pos: number }[];
  culture_type: { type: string; mean: number | null; pos: number | null }[];
  ipa: { id: string; name: string; importance: number; performance: number; quadrant: string }[];
  types: { n: number; pct: { effective: number; frustrated: number; detached: number; ineffective: number } };
  heat: Record<string, { value: string; n: number; hidden: boolean; domains: Record<string, number | null>; outcome: number | null }[]>;
  top5: Analysis['items']; bottom5: Analysis['items'];
  choices: { id: string; domain_id: string; text: string; n: number; ranks: { label: string; count: number; pct: number }[] }[];
  texts: { id: string; text: string; count: number }[];
}

export interface ReportIssue { title: string; domain_id: string; finding: string; evidence?: { source: string; text: string }[]; certainty: string; severity: number; impact: number; library_id?: string | null; review?: 'confirmed' | 'hold'; hcg_note?: string; reviewed_at?: string; reviewed_by?: string; origin?: 'ai' | 'hcg'; id?: string; key_id?: string | null }
export interface ReportSections {
  headline?: string;
  summary?: { title: string; body: string }[];
  key_issues?: ReportIssue[];
  issues?: ReportIssue[];
  root_cause?: { core: string; chains: { cause: string; leads_to: string[] }[] };
  say_do?: { topic: string; say: string; do: string; gap: string }[];
  domain_notes?: Record<string, string>;
  directions?: { title: string; why: string; tasks: { title: string; desc: string; importance: number; urgency: number; quick_win: boolean }[] }[];
  recommended_modules?: { module_id: string; reason: string }[];
  design_questions?: string[];
  interview_digest?: { track: string; points: string[] }[];
  text_digest?: { item_id: string; themes: { theme: string; weight: string; quote: string }[] }[];
  caveats?: string[];
  ax?: { dims?: { id: string; comment: string }[]; priorities?: string[] };
}
export interface Report { diagnosis_id: string; sections: ReportSections; status: 'draft' | 'published'; generated_at: string; published_at: string | null }

export const STATUS_LABEL: Record<DiagStatus, string> = { setup: '설계', collecting: '수집 중', analyzing: '분석', review: 'HCG 검수', published: '발행 완료', closed: '종료' };
export const TRACK_LABEL: Record<Track, string> = { exec: '임원', leader: '조직장', staff: '구성원' };
export const DIM_LABEL: Record<string, string> = { unit: '조직', level: '직급', role: '직책', tenure: '근속', age: '연령', gender: '성별', job: '직군', emp: '고용 형태' };

// ---- 킥오프 · 진단 설계 · 컨설턴트 메모 · 이슈 ----
export interface CompanyProfile { industry?: string; founded?: string; revenue?: string; employees?: string; sites?: string; business?: string; structure?: string; hr_status?: string; changes?: string }
export interface Kickoff { diagnosis_id: string; company: CompanyProfile; updated_at: string }
export interface KickoffNote { id: string; diagnosis_id: string; author_name: string; author_role: string | null; purpose: string | null; background: string | null; expectation: string | null; user_id: string | null; created_at: string; updated_at: string }
export interface InterviewQ { id: string; diagnosis_id: string; track: Track; domain_id: string | null; question: string; intent: string | null; origin: 'std' | 'custom'; sort: number }
export interface Benchmark { id: string; diagnosis_id: string; metric: string; ours: string | null; peer: string | null; source: string | null; note: string | null; sort: number }
export type NoteTarget = 'document' | 'interview' | 'kickoff' | 'survey' | 'issue' | 'general';
export interface HcgNote { id: string; diagnosis_id: string; target_type: NoteTarget; target_id: string | null; target_label: string | null; body: string; author: string | null; created_at: string }
export interface IssueTopic { id: string; module: string; module_name: string; name: string; description: string | null; domain_id: string | null; sort: number }
export type IssueStatus = 'draft' | 'asking' | 'answered' | 'confirmed' | 'dropped';
export interface DiagIssue {
  id: string; diagnosis_id: string; code: string | null; topic_id: string | null; key_id: string | null; domain_id: string | null;
  title: string; finding: string | null; evidence: { source: string; text: string }[]; certainty: string | null; severity: number | null; impact: number | null; library_id: string | null;
  origin: 'ai' | 'hcg'; status: IssueStatus; shared: boolean; ask: string | null; reply: string | null; replied_at: string | null;
  hcg_note: string | null; reviewed_at: string | null; reviewed_by: string | null; sort: number; updated_at: string;
}
export interface Hypothesis { id: string; diagnosis_id: string; topic_id: string | null; title: string; basis: string | null; evidence: { source: string; text: string }[]; to_verify: string | null; origin: 'ai' | 'hcg'; sort: number; created_at: string }
export interface HypComment { id: string; hypothesis_id: string; diagnosis_id: string; author: string | null; author_name: string | null; body: string; created_at: string }
