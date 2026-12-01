import { useQuery } from '@tanstack/react-query';
import { supabase, q } from './supabase';
import { STAGES, isPaid, weekOf, type StageKey } from './journey';
import type { Diagnosis, DocRequest, InterviewRecord, Invite } from './types';

export type StageState = 'done' | 'now' | 'next' | 'lock' | 'sample';
export interface StageView { key: StageKey; label: string; to: string; state: StageState; progress: number; sub: string }

export function useDocRequests(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['docreq', diagId], enabled, queryFn: () => q<DocRequest[]>(supabase.from('doc_requests').select('*').eq('diagnosis_id', diagId).order('sort')) });
}
export function useRecords(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['irec', diagId], enabled, queryFn: () => q<InterviewRecord[]>(supabase.from('interview_records').select('*').eq('diagnosis_id', diagId).order('code')), refetchInterval: (qq) => ((qq.state.data as InterviewRecord[] | undefined)?.some((r) => r.status === 'summarizing') ? 4000 : false) });
}
export function useRespStats(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['rstats', diagId], enabled, queryFn: () => q<{ total: number; valid: number; by_unit: Record<string, number> }>(supabase.rpc('response_stats', { p_diag: diagId })), refetchInterval: 60000 });
}
export function useInvites(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['invites', diagId], enabled, queryFn: () => q<Invite[]>(supabase.from('interview_invites').select('*').eq('diagnosis_id', diagId).order('created_at')) });
}

/** 여정 단계별 상태·진행률 — 레일과 진단실 홈이 같이 쓴다 */
export function useJourney(diag: Diagnosis) {
  const paid = isPaid(diag);
  const docs = useDocRequests(diag.id, paid);
  const recs = useRecords(diag.id, paid);
  const inv = useInvites(diag.id, paid);
  const rs = useRespStats(diag.id, paid);
  const week = weekOf(diag);

  const units = diag.settings.segments?.unit ?? [];
  const headcount = units.reduce((s, u) => s + (u.headcount ?? 0), 0) || diag.orgs?.employee_count || 0;

  const d = docs.data ?? [];
  const docDone = d.filter((x) => x.status === 'done' || x.status === 'na').length;
  const docIn = d.filter((x) => x.status !== 'requested').length;
  const r = recs.data ?? [];
  const iv = inv.data ?? [];
  const ivTotal = r.length + iv.length;
  const ivDone = r.filter((x) => x.status === 'done').length + iv.filter((x) => x.status === 'done').length;
  const resp = rs.data?.total ?? 0;
  const published = diag.status === 'published' || diag.status === 'closed';

  const views: StageView[] = STAGES.map((s) => {
    if (!paid) {
      if (s.key === 'pay') return { ...s, state: 'now', progress: diag.pay_status === 'requested' ? 50 : 0, sub: diag.pay_status === 'requested' ? '입금 확인 대기' : '결제 후 시작' };
      if (s.key === 'report') return { ...s, state: 'sample', progress: 0, sub: '샘플 미리보기' };
      return { ...s, state: 'lock', progress: 0, sub: '결제 후 열림' };
    }
    switch (s.key) {
      case 'pay': return { ...s, state: 'done', progress: 100, sub: '결제 완료' };
      case 'design': return { ...s, state: units.length ? 'done' : 'now', progress: units.length ? 100 : 30, sub: units.length ? `조직 ${units.length}개 · 명단 확정` : '조직·명단 등록' };
      case 'documents': {
        const p = d.length ? Math.round((docIn / d.length) * 100) : 0;
        return { ...s, state: d.length && docDone === d.length ? 'done' : 'now', progress: p, sub: `${docIn} / ${d.length}건` };
      }
      case 'survey': {
        const p = headcount ? Math.min(100, Math.round((resp / headcount) * 100)) : Math.min(100, resp);
        const st: StageState = !diag.survey_open && resp >= 5 ? 'done' : diag.survey_open || week >= 2 || resp > 0 ? 'now' : 'next';
        return { ...s, state: st, progress: st === 'done' ? 100 : p, sub: headcount ? `응답 ${resp}명 · ${p}%` : `응답 ${resp}명` };
      }
      case 'interviews': {
        const st: StageState = ivTotal && ivDone === ivTotal ? 'done' : ivTotal || week >= 2 ? 'now' : 'next';
        return { ...s, state: st, progress: ivTotal ? Math.round((ivDone / ivTotal) * 100) : 0, sub: `${ivDone} / ${ivTotal}명` };
      }
      case 'analysis': {
        const st: StageState = published ? 'done' : diag.status === 'review' || week >= 4 ? 'now' : 'next';
        return { ...s, state: st, progress: published ? 100 : diag.status === 'review' ? 50 : 0, sub: published ? '검수 완료' : diag.status === 'review' ? 'HCG 검수 중' : 'HCG 진행' };
      }
      case 'report': return { ...s, state: published ? 'done' : 'next', progress: published ? 100 : 0, sub: published ? '발행 완료' : '보고회' };
    }
  });

  const overall = paid ? Math.round(views.slice(1).reduce((a, v) => a + v.progress, 0) / (views.length - 1)) : 0;
  return { views, week, paid, headcount, overall, docs: d, docDone, docIn, records: r, invites: iv, ivTotal, ivDone, resp, byUnit: rs.data?.by_unit ?? {} };
}
