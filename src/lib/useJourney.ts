import { useQuery } from '@tanstack/react-query';
import { supabase, q } from './supabase';
import { STAGES, isPaid, weekOf, type StageKey } from './journey';
import type { Diagnosis, DiagIssue, DocRequest, Hypothesis, InterviewRecord, Invite, Kickoff, KickoffNote } from './types';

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
export function useKickoff(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['kickoff', diagId], enabled, queryFn: () => q<Kickoff | null>(supabase.from('diag_kickoff').select('*').eq('diagnosis_id', diagId).maybeSingle()) });
}
export function useKickoffNotes(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['knotes', diagId], enabled, queryFn: () => q<KickoffNote[]>(supabase.from('kickoff_notes').select('*').eq('diagnosis_id', diagId).order('created_at')) });
}
export function useInterviewQCount(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['diq-count', diagId], enabled, queryFn: async () => { const { count } = await supabase.from('diag_interview_q').select('id', { count: 'exact', head: true }).eq('diagnosis_id', diagId); return count ?? 0; } });
}
export function useDiagIssues(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['dissues', diagId], enabled, queryFn: () => q<DiagIssue[]>(supabase.from('diag_issues').select('*').eq('diagnosis_id', diagId).order('sort')) });
}
export function useHasAnalysis(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['an-exists', diagId], enabled, queryFn: async () => { const { count } = await supabase.from('analyses').select('diagnosis_id', { count: 'exact', head: true }).eq('diagnosis_id', diagId); return (count ?? 0) > 0; } });
}
export function useHypotheses(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['hyps', diagId], enabled, queryFn: () => q<Hypothesis[]>(supabase.from('hypotheses').select('*').eq('diagnosis_id', diagId).order('sort')) });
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
  const ko = useKickoff(diag.id, paid);
  const kn = useKickoffNotes(diag.id, paid);
  const iq = useInterviewQCount(diag.id, paid);
  const iss = useDiagIssues(diag.id, paid);
  const hasAn = useHasAnalysis(diag.id, paid);
  const hy = useHypotheses(diag.id, paid);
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
  const company = Object.values(ko.data?.company ?? {}).some((v) => String(v ?? '').trim());
  const notes = kn.data?.length ?? 0;
  const iqN = iq.data ?? 0;
  const issues = iss.data ?? [];
  const resolved = issues.filter((x) => x.status === 'confirmed' || x.status === 'dropped').length;
  const asking = issues.filter((x) => x.status === 'asking').length;

  const views: StageView[] = STAGES.map((s) => {
    if (!paid) {
      if (s.key === 'pay') return { ...s, state: 'now', progress: diag.pay_status === 'requested' ? 50 : 0, sub: diag.pay_status === 'requested' ? '입금 확인 대기' : '결제 후 시작' };
      if (s.key === 'report') return { ...s, state: 'sample', progress: 0, sub: '샘플 미리보기' };
      return { ...s, state: 'lock', progress: 0, sub: '결제 후 열림' };
    }
    switch (s.key) {
      case 'pay': return { ...s, state: 'done', progress: 100, sub: '결제 완료' };
      case 'kickoff': {
        const dp = d.length ? docIn / d.length : 0;
        const p = Math.round(((company ? 1 : 0) + (notes ? 1 : 0) + dp) / 3 * 100);
        const done = company && notes > 0 && d.length > 0 && docDone === d.length;
        return { ...s, state: done ? 'done' : 'now', progress: done ? 100 : p, sub: `자료 ${docIn}/${d.length} · 목적 ${notes}명` };
      }
      case 'design': {
        const done = units.length > 0 && iqN > 0;
        return { ...s, state: done ? 'done' : 'now', progress: (units.length ? 50 : 0) + (iqN ? 50 : 0), sub: `조직 ${units.length}개 · 인터뷰 ${iqN}문항` };
      }
      case 'hypotheses': {
        const n = hy.data?.length ?? 0;
        const open = Boolean(diag.settings.hyp_open);
        const st: StageState = open ? 'done' : ivTotal && ivDone === ivTotal ? 'now' : 'next';
        return { ...s, state: st, progress: open ? 100 : n ? 60 : 0, sub: open ? `가설 ${n}개` : n ? `가설 ${n}개 · 공개 전` : '인터뷰 종료 후' };
      }
      case 'stats': {
        const has = Boolean(hasAn.data);
        const st: StageState = has && !diag.survey_open ? 'done' : has || resp >= 5 ? 'now' : 'next';
        return { ...s, state: st, progress: st === 'done' ? 100 : has ? 60 : 0, sub: has ? (diag.survey_open ? '중간 집계' : '집계 완료') : '설문 후 집계' };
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
        const st: StageState = published ? 'done' : issues.length || diag.status === 'review' || week >= 4 ? 'now' : 'next';
        return { ...s, state: st, progress: published ? 100 : issues.length ? Math.round((resolved / issues.length) * 100) : 0, sub: published ? '확정 완료' : issues.length ? `확정 ${resolved}/${issues.length}${asking ? ` · 확인 ${asking}` : ''}` : 'HCG 진행' };
      }
      case 'report': return { ...s, state: published ? 'done' : 'next', progress: published ? 100 : 0, sub: published ? '발행 완료' : '보고회' };
    }
  });

  const overall = paid ? Math.round(views.slice(1).reduce((a, v) => a + v.progress, 0) / (views.length - 1)) : 0;
  return { views, week, paid, headcount, overall, docs: d, docDone, docIn, records: r, invites: iv, ivTotal, ivDone, resp, byUnit: rs.data?.by_unit ?? {}, company, notes, iqN, issues, resolved, asking };
}
