import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Play, Plus, RotateCw, ShieldCheck, Sparkles } from 'lucide-react';
import { supabase, q, fn } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { Domain, MaturityArea, MaturityScore, Report, ReportIssue, ReportSections } from '../../lib/types';
import { useRoom, logAccess } from '../../components/secure/SecureRoom';
import { postMessage } from '../../components/secure/Thread';
import { useJourney } from '../../lib/useJourney';
import { useSession } from '../../state/session';
import { buildTree, sizeOf, srcCount, type KeyNode } from '../../lib/issueTree';
import { Button, Card, Empty, ErrorBox, Modal, Tabs, inputCls, useToast } from '../../components/ui';
import { MaturityBar } from '../../components/charts';
import RoomAnalysis, { useAnalysis } from './RoomAnalysis';

// 분석 · 검수: AI 교차 분석 이슈를 근거(규정·설문·인터뷰·데이터)와 함께 HCG가 확정 → 고객에게 공개
const SRC: { key: string; label: string; ring: string; bg: string; text: string; chip: string }[] = [
  { key: 'document', label: '규정', ring: 'ring-sky-200', bg: 'bg-sky-50/50', text: 'text-sky-700', chip: 'bg-sky-500' },
  { key: 'survey', label: '설문', ring: 'ring-violet-200', bg: 'bg-violet-50/50', text: 'text-violet-700', chip: 'bg-violet-500' },
  { key: 'interview', label: '인터뷰', ring: 'ring-fuchsia-200', bg: 'bg-fuchsia-50/50', text: 'text-fuchsia-700', chip: 'bg-fuchsia-500' },
  { key: 'data', label: '데이터', ring: 'ring-emerald-200', bg: 'bg-emerald-50/50', text: 'text-emerald-700', chip: 'bg-emerald-500' },
];

export default function RoomReview() {
  const { diag, isHcg } = useRoom();
  const [tab, setTab] = useState<'issues' | 'survey' | 'maturity'>('issues');
  const published = diag.status === 'published' || diag.status === 'closed';

  if (!isHcg && !published) {
    return (
      <div className="max-w-2xl mx-auto py-10">
        <div className="text-[11px] font-semibold text-violet-600 tracking-wide">STEP 5 · 교차 분석 · HCG 검수</div>
        <h1 className="text-[22px] font-bold mt-0.5">HCG가 분석하고 검수하고 있습니다</h1>
        <ClientProgress />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-semibold text-violet-600 tracking-wide">STEP 5 · 교차 분석 · HCG 검수</div>
          <h1 className="text-[22px] font-bold mt-0.5">{published ? '검수가 끝나 보고서가 공개되었습니다' : '근거가 겹치는 이슈부터 확정합니다'}</h1>
        </div>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'issues', label: '이슈 검수' }, { id: 'survey', label: '설문 통계' }, { id: 'maturity', label: diag.kind === 'ax' ? 'AX 수준' : '제도 성숙도' }]} />
      </div>
      {tab === 'issues' && (isHcg ? <IssueBoard /> : <Card><Empty icon={<ShieldCheck size={18} />} title="검수가 끝났습니다" action={<Link to="../report" relative="path"><Button>보고서 보기</Button></Link>}>확정된 이슈는 보고서에서 근거와 함께 볼 수 있습니다.</Empty></Card>)}
      {tab === 'survey' && <RoomAnalysis />}
      {tab === 'maturity' && <MaturityPanel />}
    </div>
  );
}

function ClientProgress() {
  const { diag } = useRoom();
  const j = useJourney(diag);
  const rows: [string, string, number][] = [
    ['규정 · 자료', `${j.docDone} / ${j.docs.length}건 확인`, j.docs.length ? j.docDone / j.docs.length : 0],
    ['설문', `응답 ${j.resp}명`, j.headcount ? Math.min(1, j.resp / j.headcount) : 0],
    ['인터뷰', `${j.ivDone} / ${j.ivTotal}명 검수`, j.ivTotal ? j.ivDone / j.ivTotal : 0],
  ];
  return (
    <div className="mt-5 rounded-2xl bg-white ring-1 ring-slate-200 p-5 space-y-4">
      <p className="text-[13px] text-slate-600 leading-relaxed">모은 근거를 교차해서 이슈를 찾고, <b>HCG 컨설턴트가 이슈마다 근거를 확인한 뒤 확정</b>합니다. 확정된 내용만 보고서로 공개되므로, 검수가 끝나기 전에는 이 화면에 결과가 보이지 않습니다.</p>
      {rows.map(([a, b, p]) => (
        <div key={a}><div className="flex justify-between text-[12px]"><b>{a}</b><span className="text-slate-500">{b}</span></div><div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500" style={{ width: `${p * 100}%` }} /></div></div>
      ))}
      <div className="text-[12px] text-slate-500">{diag.status === 'review' ? '검수 단계입니다. 보통 2~3일 안에 끝납니다.' : '수집이 마무리되면 분석을 시작합니다.'}</div>
    </div>
  );
}

function IssueBoard() {
  const { diag, refresh } = useRoom();
  const { profile } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const an = useAnalysis(diag.id);
  const rep = useQuery({ queryKey: ['report', diag.id], queryFn: () => q<Report | null>(supabase.from('reports').select('*').eq('diagnosis_id', diag.id).maybeSingle()) });
  const domains = useQuery({ queryKey: ['domains'], queryFn: () => q<Domain[]>(supabase.from('domains').select('*').order('sort')) });
  const domName = (id: string) => domains.data?.find((d) => d.id === id)?.name ?? id;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [sel, setSel] = useState(0);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [nw, setNw] = useState({ title: '', finding: '', key: '' });

  const sections = rep.data?.sections;
  const tree = useMemo(() => buildTree(sections), [sections]);
  const issues = tree.all;
  const newFormat = (sections?.issues ?? []).some((x) => x.key_id);
  const [keyFocus, setKeyFocus] = useState<string | null>(null);
  const cur = keyFocus ? undefined : issues[sel];
  const curKey = keyFocus ? tree.keys.find((k) => k.id === keyFocus) : undefined;
  useEffect(() => { setNote(cur?.hcg_note ?? ''); }, [cur?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  const reviewed = issues.filter((x) => x.review).length;
  const isPub = rep.data?.status === 'published';

  const run = async (name: 'analyze' | 'ai-report') => {
    setBusy(name); setErr(null);
    try {
      await fn(name, { diagnosis_id: diag.id });
      await qc.invalidateQueries({ queryKey: name === 'analyze' ? ['analysis', diag.id] : ['report', diag.id] });
      refresh(); setSel(0); toast(name === 'analyze' ? '설문 분석을 마쳤습니다' : 'AI 교차 분석 초안을 만들었습니다');
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };

  const save = async (patch: (x: ReportIssue) => ReportIssue, match: (x: ReportIssue) => boolean, extra?: ReportIssue) => {
    if (!sections) return;
    const upd = (xs?: ReportIssue[]) => xs?.map((x) => (match(x) ? patch(x) : x));
    const next: ReportSections = { ...sections, issues: [...(upd(sections.issues) ?? []), ...(extra ? [extra] : [])], key_issues: upd(sections.key_issues) };
    const { error } = await supabase.from('reports').update({ sections: next }).eq('diagnosis_id', diag.id);
    if (error) setErr(error);
    await qc.invalidateQueries({ queryKey: ['report', diag.id] });
  };
  const reviewer = profile?.full_name || profile?.email?.split('@')[0] || 'HCG';
  const moveTo = async (keyId: string) => { if (cur) await save((x) => ({ ...x, key_id: keyId || null }), (x) => x.title === cur.title); };
  const pick = (i: number) => { setKeyFocus(null); setSel(i); };
  const decide = async (review: 'confirmed' | 'hold') => {
    if (!cur) return;
    await save((x) => ({ ...x, review, hcg_note: note.trim() || undefined, reviewed_at: new Date().toISOString(), reviewed_by: reviewer }), (x) => x.title === cur.title);
    const nextIdx = issues.findIndex((x, i) => i > sel && !x.review);
    if (nextIdx >= 0) pick(nextIdx);
  };
  const addIssue = async () => {
    if (!nw.title.trim()) return;
    await save((x) => x, () => false, { title: nw.title.trim(), domain_id: '', finding: nw.finding.trim(), evidence: [], certainty: '확실', severity: 3, impact: 3, review: 'confirmed', hcg_note: undefined, origin: 'hcg', reviewed_at: new Date().toISOString(), reviewed_by: reviewer, key_id: newFormat ? nw.key || null : undefined });
    setAdding(false); setNw({ title: '', finding: '', key: '' });
  };
  const publish = async () => {
    setBusy('pub'); setErr(null);
    try {
      const { data: u } = await supabase.auth.getUser();
      const r1 = await supabase.from('reports').update({ status: 'published', published_at: new Date().toISOString(), published_by: u.user?.id }).eq('diagnosis_id', diag.id);
      if (r1.error) throw r1.error;
      await supabase.from('diagnoses').update({ status: 'published', survey_open: false }).eq('id', diag.id);
      await logAccess(diag.id, 'publish');
      await postMessage(diag.id, `HCG 검수가 끝났습니다. 핵심 이슈 ${tree.keys.filter((k) => k.children.some((x) => x.review === 'confirmed')).length}개 · 세부 이슈 ${issues.filter((x) => x.review === 'confirmed').length}개를 담은 진단 보고서를 공개했습니다.`, 'system');
      await qc.invalidateQueries({ queryKey: ['report', diag.id] }); refresh(); toast('검수를 마치고 고객에게 공개했습니다');
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };

  if (rep.isLoading || an.isLoading) return null;
  if (!an.data || !rep.data) {
    return (
      <Card>
        <ErrorBox error={err} />
        <Empty icon={<Sparkles size={18} />} title={!an.data ? '먼저 설문 분석을 실행합니다' : 'AI 교차 분석을 실행합니다'}
          action={!an.data ? <Button onClick={() => run('analyze')} loading={busy === 'analyze'}><Play size={14} />설문 분석 실행</Button> : <Button onClick={() => run('ai-report')} loading={busy === 'ai-report'}><Sparkles size={14} />AI 교차 분석 실행</Button>}>
          {!an.data ? '설문 응답이 5건 이상이면 통계(긍정률·IPA·유형)를 계산합니다. 숫자는 AI가 만들지 않습니다.' : '설문 통계 · 검수된 인터뷰 요약 · 자료 점검 결과 · 성숙도를 교차해 이슈와 근거를 뽑습니다 (1~2분).'}
        </Empty>
      </Card>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap text-[12px]">
        <div className="text-slate-500">AI 초안 {fmtTime(rep.data.generated_at)} · 이슈 {issues.length}개 · 근거 출처가 많은 순 · <b className="text-slate-900">검수 {reviewed} / {issues.length}</b></div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => run('analyze')} loading={busy === 'analyze'}><Play size={12} />설문 재분석</Button>
          {!isPub && <Button variant="secondary" size="sm" onClick={() => { if (confirm('AI 교차 분석을 다시 실행하면 지금까지의 검수 표시가 사라집니다. 계속할까요?')) void run('ai-report'); }} loading={busy === 'ai-report'}><RotateCw size={12} />AI 교차 분석 다시</Button>}
          {!isPub && <button onClick={publish} disabled={reviewed < issues.length || busy === 'pub'} className="text-[12px] font-semibold text-white grad-btn rounded-lg px-3 py-1.5 inline-flex items-center gap-1 disabled:opacity-40" title={reviewed < issues.length ? '모든 이슈를 확정·보류해야 공개할 수 있습니다' : ''}><BadgeCheck size={13} />검수 완료 · 고객에게 공개</button>}
        </div>
      </div>
      <ErrorBox error={err} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3">
        <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 text-[11px] font-semibold text-slate-400 border-b border-slate-100 grid grid-cols-[minmax(0,1fr)_100px_52px] gap-2"><span>핵심 이슈 → 세부 이슈 → 현상</span><span>근거 일치</span><span>검수</span></div>
          {tree.keys.map((k, ki) => {
            const done = k.children.filter((x) => x.review).length;
            return (
              <div key={k.id} className="border-b border-slate-100">
                <button onClick={() => setKeyFocus(k.id)} className={cx('w-full text-left px-4 pt-3 pb-2 flex items-start gap-2.5', keyFocus === k.id ? 'bg-violet-50/70' : 'hover:bg-slate-50')}>
                  <span className="mt-0.5 shrink-0 text-[10px] font-bold text-white bg-slate-900 rounded px-1.5 py-0.5 mono">KEY {ki + 1}</span>
                  <span className="flex-1 min-w-0"><span className="block text-[13px] font-bold leading-snug">{k.title}</span>
                    <span className="mt-1 flex items-center gap-2 text-[10.5px] text-slate-500"><SizeBar v={sizeOf(k)} />영향 크기 · 세부 이슈 {k.children.length}개 · 검수 {done}/{k.children.length}</span></span>
                </button>
                <div className="pb-2">
                  {k.children.map((x, ci) => <IssueRow key={x.title} x={x} idx={issues.indexOf(x)} last={ci === k.children.length - 1} active={!keyFocus && issues[sel] === x} onPick={pick} />)}
                </div>
              </div>
            );
          })}
          {tree.others.length > 0 && (
            <div className="border-b border-slate-100">
              <div className="px-4 pt-3 pb-1.5 text-[11.5px] font-bold text-slate-500">기타 이슈 <span className="font-normal text-slate-400">— 핵심 이슈에 묶이지 않은 개별 이슈 (보고서 부록)</span></div>
              <div className="pb-2">{tree.others.map((x, ci) => <IssueRow key={x.title} x={x} idx={issues.indexOf(x)} last={ci === tree.others.length - 1} active={!keyFocus && issues[sel] === x} onPick={pick} />)}</div>
            </div>
          )}
          <div className="mt-auto p-4 border-t border-slate-100 text-[11px] text-slate-500 space-y-2">
            <div className="flex items-center gap-3 flex-wrap"><span className="font-semibold text-slate-600">근거</span>{SRC.map((s) => <span key={s.key} className="flex items-center gap-1"><i className={cx('w-2.5 h-2.5 rounded-sm', s.chip)} />{s.label}</span>)}</div>
            <div>근거 출처가 하나뿐인 이슈는 가설에 가깝습니다. 확정한 이슈만 보고서에 들어가고, 보류한 이슈는 빠집니다.</div>
            {!isPub && <button onClick={() => setAdding(true)} className="w-full text-[12px] font-semibold border border-dashed border-slate-300 rounded-lg py-2 text-slate-600 inline-flex items-center justify-center gap-1"><Plus size={13} />컨설턴트가 직접 이슈 추가</button>}
          </div>
        </div>

        {curKey && <KeyPanel k={curKey} no={tree.keys.indexOf(curKey) + 1} onPick={(x) => pick(issues.indexOf(x))} />}
        {cur && (
          <div className="rounded-2xl bg-white ring-1 ring-violet-200 shadow-[0_20px_40px_-24px_rgba(124,58,237,.35)] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              {/* 출처 표시 — 컨설턴트 전용 화면에서만 (고객 보고서에는 나오지 않음) */}
              <div className="flex items-center justify-between gap-2 mb-2 text-[10.5px]">
                {cur.origin === 'hcg'
                  ? <span className="inline-flex items-center gap-1 font-semibold text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded-full px-2 py-0.5">컨설턴트 직접 추가</span>
                  : <span className="inline-flex items-center gap-1 font-semibold text-violet-700 ring-1 ring-violet-200 rounded-full px-2 py-0.5"><Sparkles size={11} />AI 초안 · 이슈·근거·심각도</span>}
                <ReviewStamp x={cur} />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={cx('text-[10px] font-bold rounded px-1.5 py-0.5', (cur.severity ?? 0) >= 4 ? 'text-rose-600 bg-rose-50' : 'text-amber-700 bg-amber-50')}>심각도 {cur.severity}/5</span>
                <span className="text-[10px] font-bold text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">근거 {srcCount(cur)}/4 일치</span>
                <span className="text-[10px] font-bold text-slate-600 bg-slate-100 rounded px-1.5 py-0.5">확실성 {cur.certainty}</span>
                {cur.domain_id && <span className="text-[10px] text-slate-500">{domName(cur.domain_id)}</span>}
              </div>
              <div className="text-[15px] font-bold mt-1">{cur.title}</div>
              {newFormat && !isPub && (
                <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500">소속 핵심 이슈
                  <select value={cur.key_id ?? ''} onChange={(e) => moveTo(e.target.value)} className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 max-w-[16rem]">
                    {tree.keys.map((k, i) => <option key={k.id} value={k.id}>KEY {i + 1} · {k.title}</option>)}<option value="">기타 이슈</option>
                  </select></label>
              )}
              <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">{cur.finding}</p>
            </div>
            <div className="p-4 grid sm:grid-cols-2 gap-2.5 text-[12px] content-start">
              <div className="sm:col-span-2 -mb-1 text-[10.5px] text-slate-400 inline-flex items-center gap-1"><Sparkles size={11} className="text-violet-400" />AI가 수집 자료에서 찾은 근거 — 원문과 맞는지 확인해 주세요</div>
              {SRC.map((s) => {
                const ev = (cur.evidence ?? []).filter((e) => e.source === s.key);
                return (
                  <div key={s.key} className={cx('rounded-xl ring-1 p-3', ev.length ? `${s.ring} ${s.bg}` : 'ring-slate-100 bg-slate-50/50')}>
                    <div className={cx('text-[10.5px] font-bold', ev.length ? s.text : 'text-slate-400')}>{s.label}</div>
                    {ev.length ? ev.map((e, i) => <div key={i} className="mt-1">{e.text}</div>) : <div className="mt-1 text-slate-400">이 출처의 근거 없음</div>}
                  </div>
                );
              })}
              <div className="sm:col-span-2 rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3">
                <div className="text-[10.5px] font-bold text-slate-600">HCG 의견 · 컨설턴트 작성 <span className="font-normal text-slate-400">(보고서에 그대로 들어갑니다)</span></div>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} disabled={isPub} rows={3} placeholder="근거를 확인한 판단과 제안을 적어 주세요 (선택)" className="mt-1 w-full bg-transparent outline-none resize-none text-slate-700" />
              </div>
            </div>
            {!isPub && (
              <div className="mt-auto p-3 border-t border-slate-100 flex gap-2">
                <Button variant="secondary" onClick={() => decide('hold')}>보류 (보고서에서 뺌)</Button>
                <Button className="ml-auto !bg-slate-900 hover:!bg-slate-800" onClick={() => decide('confirmed')}>이슈 확정</Button>
              </div>
            )}
          </div>
        )}
      </div>
      <Modal open={adding} onClose={() => setAdding(false)} title="이슈 직접 추가">
        <div className="space-y-3">
          <input className={inputCls} value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} placeholder="이슈 제목" />
          <textarea className={cx(inputCls, 'h-24')} value={nw.finding} onChange={(e) => setNw({ ...nw, finding: e.target.value })} placeholder="무엇이 문제인지 2~3문장" />
          {newFormat && <select className={inputCls} value={nw.key} onChange={(e) => setNw({ ...nw, key: e.target.value })}>{tree.keys.map((k, i) => <option key={k.id} value={k.id}>KEY {i + 1} · {k.title}</option>)}<option value="">기타 이슈</option></select>}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setAdding(false)}>취소</Button><Button onClick={addIssue}>추가 (확정)</Button></div>
        </div>
      </Modal>
    </>
  );
}

const LV_LABEL: Record<number, string> = { 1: '대응적', 2: '체계적', 3: '전략적', 4: '기민한' };
const AX_LV: Record<number, string> = { 1: '탐색', 2: '시도', 3: '정착', 4: '확산', 5: '내재화' };

function MaturityPanel() {
  const { diag, isHcg } = useRoom();
  const qc = useQueryClient();
  const areasAll = useQuery({ queryKey: ['mat-areas'], queryFn: () => q<MaturityArea[]>(supabase.from('maturity_areas').select('*').order('sort')) });
  const ax = diag.kind === 'ax';
  const top = ax ? 5 : 4;
  const areas = { data: (areasAll.data ?? []).filter((a) => (a.scope ?? 'hr') === (ax ? 'ax' : 'hr')) };
  const scores = useQuery({ queryKey: ['mat', diag.id], queryFn: () => q<MaturityScore[]>(supabase.from('maturity_scores').select('*').eq('diagnosis_id', diag.id)) });
  const scoreOf = (a: string, e: string) => (scores.data ?? []).find((s) => s.area_id === a && s.element === e);
  const setLevel = async (area: string, element: string, level: number) => {
    await supabase.from('maturity_scores').upsert({ diagnosis_id: diag.id, area_id: area, element, level, evidence: 'HCG 확인', source: 'manual' });
    qc.invalidateQueries({ queryKey: ['mat', diag.id] });
  };
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4"><div className="font-semibold">{ax ? 'AX 수준 (Maturity)' : 'HR Maturity Level'}</div><span className="text-xs text-slate-500">자료 점검에서 AI가 판정 · {isHcg ? 'HCG가 조정' : 'HCG 확인'}</span></div>
      <div className={cx('grid gap-1 text-[10px] text-slate-500 mb-4 max-w-lg', ax ? 'grid-cols-5' : 'grid-cols-4')}>{Array.from({ length: top }, (_, i) => i + 1).map((l) => <div key={l}>Lv{l} {(ax ? AX_LV : LV_LABEL)[l]}</div>)}</div>
      <div className="grid lg:grid-cols-2 gap-x-8 gap-y-5">
        {(areas.data ?? []).map((a) => {
          const ls = a.elements.map((e) => scoreOf(a.id, e)?.level).filter((x): x is number => x != null);
          const avg = ls.length ? Math.round((ls.reduce((x, y) => x + Number(y), 0) / ls.length) * 10) / 10 : null;
          return (
            <div key={a.id}>
              <div className="flex items-center gap-3 mb-1.5"><span className="font-semibold text-sm w-20">{a.name}</span><div className="flex-1"><MaturityBar level={avg} max={top} /></div></div>
              <ul className="pl-2 space-y-1">{a.elements.map((e) => { const s = scoreOf(a.id, e); return (
                <li key={e} className="grid grid-cols-[1fr_5rem] gap-2 items-center text-xs">
                  <span className={cx('truncate', s ? 'text-slate-700' : 'text-slate-400')} title={s?.evidence ?? '근거 없음'}>{e}</span>
                  {isHcg ? <select className="text-xs border border-slate-200 rounded px-1 py-0.5" value={s?.level ?? ''} onChange={(ev) => ev.target.value && setLevel(a.id, e, Number(ev.target.value))}>
                    <option value="">-</option>{(ax ? [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5] : [1, 1.5, 2, 2.5, 3, 3.5, 4]).map((l) => <option key={l} value={l}>Lv {l.toFixed(1)}</option>)}</select>
                    : <span className="text-right num">{s ? `Lv ${Number(s.level).toFixed(1)}` : '-'}</span>}
                </li>); })}</ul>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** 검수 도장: 누가 언제 확정·보류했는지 */
function ReviewStamp({ x }: { x: ReportIssue }) {
  const when = x.reviewed_at ? `${new Date(x.reviewed_at).getMonth() + 1}.${new Date(x.reviewed_at).getDate()}` : '';
  const who = [when, x.reviewed_by].filter(Boolean).join(' · ');
  if (x.review === 'confirmed') return <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200 rounded-full px-2 py-0.5"><BadgeCheck size={11} />HCG 확정{who && ` · ${who}`}</span>;
  if (x.review === 'hold') return <span className="inline-flex items-center gap-1 font-semibold text-slate-600 bg-slate-100 rounded-full px-2 py-0.5">HCG 보류{who && ` · ${who}`}</span>;
  return <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 ring-1 ring-amber-200 rounded-full px-2 py-0.5">HCG 검수 대기</span>;
}

function SizeBar({ v }: { v: number }) {
  return <span className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={cx('w-2 h-2 rounded-sm', i <= Math.round(v) ? (v >= 4 ? 'bg-rose-500' : 'bg-amber-400') : 'bg-slate-200')} />)}</span>;
}

/** 트리의 세부 이슈 줄. 선택하면 3단계(관찰된 현상 = 근거)가 펼쳐진다 */
function IssueRow({ x, idx, last, active, onPick }: { x: ReportIssue; idx: number; last: boolean; active: boolean; onPick: (i: number) => void }) {
  const srcs = new Set((x.evidence ?? []).map((e) => e.source));
  return (
    <div>
      <button onClick={() => onPick(idx)} className={cx('w-full grid grid-cols-[minmax(0,1fr)_100px_52px] gap-2 items-center pl-6 pr-4 py-2 text-left text-[12.5px]', active ? 'bg-violet-50/80 ring-1 ring-inset ring-violet-300' : 'hover:bg-slate-50')}>
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-slate-300 mono text-[12px] shrink-0">{last ? '└' : '├'}</span>
          <span className={cx('w-1.5 h-5 rounded-full shrink-0', (x.severity ?? 0) >= 4 ? 'bg-rose-500' : (x.severity ?? 0) >= 3 ? 'bg-amber-400' : 'bg-slate-300')} />
          <span className={cx('font-semibold truncate', x.review === 'hold' && 'line-through text-slate-400')}>{x.title}</span>
          {x.origin === 'hcg' && <span className="text-[9.5px] font-bold text-amber-700 bg-amber-50 rounded px-1 shrink-0">직접</span>}
        </span>
        <span className="flex gap-1">{SRC.map((s) => <span key={s.key} className={cx('w-5 h-5 rounded-md text-[9px] font-bold text-white flex items-center justify-center', srcs.has(s.key) ? s.chip : 'bg-slate-100')}>{srcs.has(s.key) ? s.label[0] : ''}</span>)}</span>
        <span className={cx('text-[10.5px] font-semibold', x.review === 'confirmed' ? 'text-emerald-600' : x.review === 'hold' ? 'text-slate-400' : 'text-violet-600')}>{x.review === 'confirmed' ? '확정' : x.review === 'hold' ? '보류' : '대기'}</span>
      </button>
      {active && !!x.evidence?.length && (
        <ul className="pl-14 pr-4 pb-2 pt-0.5 space-y-1">
          {x.evidence.slice(0, 4).map((e, i) => { const s = SRC.find((z) => z.key === e.source); return (
            <li key={i} className="flex gap-1.5 text-[11px] text-slate-600"><span className="text-slate-300 mono">·</span><span className={cx('shrink-0 font-bold', s?.text)}>{s?.label}</span><span className="truncate">{e.text}</span></li>
          ); })}
        </ul>
      )}
    </div>
  );
}

/** 핵심 이슈를 눌렀을 때: 왜 핵심인지 + 세부 이슈 요약 */
function KeyPanel({ k, no, onPick }: { k: KeyNode; no: number; onPick: (x: ReportIssue) => void }) {
  const ev = new Set(k.children.flatMap((x) => (x.evidence ?? []).map((e) => e.source)));
  return (
    <div className="rounded-2xl bg-white ring-1 ring-slate-300 flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2 mb-2 text-[10.5px]">
          <span className="inline-flex items-center gap-1 font-semibold text-violet-700 ring-1 ring-violet-200 rounded-full px-2 py-0.5"><Sparkles size={11} />AI 초안 · 핵심 이슈 묶음</span>
          <span className="text-slate-500">세부 이슈를 검수하면 핵심 이슈가 보고서에 들어갑니다</span>
        </div>
        <div className="flex items-center gap-2"><span className="text-[10px] font-bold text-white bg-slate-900 rounded px-1.5 py-0.5 mono">KEY {no}</span><SizeBar v={sizeOf(k)} /><span className="text-[10.5px] text-slate-500">심각도 {k.severity}/5 · 파급 {k.impact}/5</span></div>
        <div className="text-[16px] font-bold mt-1.5">{k.title}</div>
        <p className="text-[12.5px] text-slate-600 mt-1 leading-relaxed">{k.finding}</p>
        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">근거 출처 {SRC.map((s) => <span key={s.key} className={cx('w-5 h-5 rounded-md text-[9px] font-bold text-white flex items-center justify-center', ev.has(s.key) ? s.chip : 'bg-slate-100')}>{ev.has(s.key) ? s.label[0] : ''}</span>)}</div>
      </div>
      <div className="p-4 space-y-2">
        <div className="text-[11px] font-semibold text-slate-500">세부 이슈 {k.children.length}</div>
        {k.children.map((x) => (
          <button key={x.title} onClick={() => onPick(x)} className="w-full text-left rounded-xl ring-1 ring-slate-200 hover:ring-violet-300 p-3">
            <div className="flex items-center gap-2"><b className="text-[12.5px] flex-1">{x.title}</b><span className={cx('text-[10.5px] font-semibold', x.review === 'confirmed' ? 'text-emerald-600' : x.review === 'hold' ? 'text-slate-400' : 'text-violet-600')}>{x.review === 'confirmed' ? '확정' : x.review === 'hold' ? '보류' : '검수 대기'}</span></div>
            <div className="text-[11.5px] text-slate-500 mt-0.5 line-clamp-2">{x.finding}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
