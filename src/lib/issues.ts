// 이슈 확정 흐름: 가설 → (고객 확인 요청 → 고객 답변) → 확정 / 제외
import type { DiagIssue, Diagnosis, IssueStatus, ReportIssue, ReportSections } from './types';

export const ISSUE_ST: Record<IssueStatus, { label: string; cls: string; dot: string }> = {
  draft: { label: '가설', cls: 'text-slate-600 bg-slate-100', dot: 'bg-slate-400' },
  asking: { label: '고객 확인 중', cls: 'text-amber-800 bg-amber-50 ring-1 ring-amber-200', dot: 'bg-amber-400' },
  answered: { label: '고객 답변', cls: 'text-rose-700 bg-rose-50 ring-1 ring-rose-200', dot: 'bg-rose-500' },
  confirmed: { label: '확정', cls: 'text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200', dot: 'bg-emerald-500' },
  dropped: { label: '제외', cls: 'text-slate-400 bg-slate-50', dot: 'bg-slate-300' },
};

/** 진단 종류에 맞는 이슈 체계 모듈 */
export const topicModules = (d: Diagnosis) => (d.kind === 'ax' ? ['ax'] : d.kind === 'health' ? ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9'] : d.modules);

export const toReportIssue = (x: DiagIssue): ReportIssue => ({
  id: x.code ?? x.id, key_id: x.key_id, title: x.title, domain_id: x.domain_id ?? '', finding: x.finding ?? '', evidence: x.evidence ?? [],
  certainty: x.certainty ?? '가능성 높음', severity: x.severity ?? 3, impact: x.impact ?? 3, library_id: x.library_id,
  review: x.status === 'confirmed' ? 'confirmed' : x.status === 'dropped' ? 'hold' : undefined,
  hcg_note: x.hcg_note ?? undefined, reviewed_at: x.reviewed_at ?? undefined, reviewed_by: x.reviewed_by ?? undefined, origin: x.origin,
});

/** 보고서에 들어갈 이슈 = 확정된 이슈만. 작업 중인 이슈 목록이 있으면 그것으로 보고서 초안의 세부 이슈를 바꿔 끼운다 */
export function withLiveIssues(s: ReportSections | undefined, live: DiagIssue[] | undefined): ReportSections | undefined {
  if (!s || !live?.length) return s;
  return { ...s, issues: live.filter((x) => x.status === 'confirmed').map(toReportIssue) };
}

/** 예전 형식(보고서 초안 안의 이슈 목록)을 작업 목록으로 옮길 때 */
export const fromReportIssue = (diagId: string, x: ReportIssue, i: number) => ({
  diagnosis_id: diagId, code: x.id ?? `I${i + 1}`, key_id: x.key_id ?? null, domain_id: x.domain_id || null, title: x.title, finding: x.finding,
  evidence: x.evidence ?? [], certainty: x.certainty, severity: x.severity, impact: x.impact, library_id: x.library_id ?? null, origin: x.origin ?? 'ai',
  status: x.review === 'confirmed' ? 'confirmed' : x.review === 'hold' ? 'dropped' : 'draft', hcg_note: x.hcg_note ?? null,
  reviewed_at: x.reviewed_at ?? null, reviewed_by: x.reviewed_by ?? null, sort: i + 1,
});
