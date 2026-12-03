import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Eye, EyeOff, FileUp, Layers, ListTree, Lock, Paperclip, Plus, Send, ShieldCheck, Undo2 } from 'lucide-react';
import { supabase, q, fn } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { DiagIssue, Doc, Domain, IssueTopic, MaturityArea, MaturityScore, Report } from '../../lib/types';
import { useRoom, logAccess } from '../../components/secure/SecureRoom';
import { postMessage } from '../../components/secure/Thread';
import { NOTE_LABEL, useHcgNotes } from '../../components/secure/HcgNotes';
import { useDiagIssues, useJourney } from '../../lib/useJourney';
import { ISSUE_ST, fromReportIssue, toReportIssue, topicModules } from '../../lib/issues';
import { useSession } from '../../state/session';
import { Button, Card, Empty, ErrorBox, Modal, Tabs, inputCls, useToast } from '../../components/ui';
import { MaturityBar } from '../../components/charts';
import { useAnalysis } from './RoomAnalysis';
import { AiBot, AiTag, ConsultantMark } from '../../components/AiMark';

// 분석: 표준 이슈 체계 위에 이슈를 세우고, 이슈마다 근거를 확인하고 필요하면 고객에게 물어 보완한 뒤 확정한다.
const SRC: { key: string; label: string; ring: string; bg: string; text: string; chip: string }[] = [
  { key: 'document', label: '규정', ring: 'ring-sky-200', bg: 'bg-sky-50/50', text: 'text-sky-700', chip: 'bg-sky-500' },
  { key: 'survey', label: '설문', ring: 'ring-violet-200', bg: 'bg-violet-50/50', text: 'text-violet-700', chip: 'bg-violet-500' },
  { key: 'interview', label: '인터뷰', ring: 'ring-fuchsia-200', bg: 'bg-fuchsia-50/50', text: 'text-fuchsia-700', chip: 'bg-fuchsia-500' },
  { key: 'data', label: '데이터', ring: 'ring-emerald-200', bg: 'bg-emerald-50/50', text: 'text-emerald-700', chip: 'bg-emerald-500' },
];

const useTopics = (mods: string[]) => useQuery({ queryKey: ['itopics', mods.join(',')], queryFn: () => q<IssueTopic[]>(supabase.from('issue_topics').select('*').in('module', mods).order('module').order('sort')) });
const useIssueDocs = (diagId: string) => useQuery({ queryKey: ['idocs', diagId], queryFn: () => q<Doc[]>(supabase.from('documents').select('*').eq('diagnosis_id', diagId).not('issue_id', 'is', null).order('created_at')) });

export default function RoomReview() {
  const { diag, isHcg } = useRoom();
  const [tab, setTab] = useState<'issues' | 'maturity' | 'notes'>('issues');
  const published = diag.status === 'published' || diag.status === 'closed';
  const notes = useHcgNotes(diag.id, isHcg);

  if (!isHcg) return <ClientView published={published} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[11px] font-semibold text-violet-600 tracking-wide">STEP 7 · 분석</div>
          <h1 className="text-[22px] font-bold mt-0.5">{published ? '이슈 확정이 끝나 보고서를 공개했습니다' : '이슈를 하나씩 확인하고 확정합니다'}</h1>
        </div>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'issues', label: '이슈 확정' }, { id: 'maturity', label: diag.kind === 'ax' ? 'AX 수준' : '제도 성숙도' }, { id: 'notes', label: <>컨설턴트 메모 <span className="text-[10.5px] text-slate-400">{notes.data?.length ?? 0}</span></> }]} />
      </div>
      {tab === 'issues' && <IssueBoard />}
      {tab === 'maturity' && <MaturityPanel />}
      {tab === 'notes' && <NotesBoard />}
    </div>
  );
}

// =========================================================================== HCG: 이슈 보드
function IssueBoard() {
  const { diag, refresh } = useRoom();
  const { profile } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const an = useAnalysis(diag.id);
  const rep = useQuery({ queryKey: ['report', diag.id], queryFn: () => q<Report | null>(supabase.from('reports').select('*').eq('diagnosis_id', diag.id).maybeSingle()) });
  const issuesQ = useDiagIssues(diag.id);
  const mods = topicModules(diag);
  const topics = useTopics(mods);
  const domains = useQuery({ queryKey: ['domains'], queryFn: () => q<Domain[]>(supabase.from('domains').select('*').order('sort')) });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [sel, setSel] = useState<{ issue?: string; topic?: string }>({});
  const [view, setView] = useState<'topic' | 'key'>('topic');
  const [adding, setAdding] = useState<string | null | false>(false);   // 추가할 이슈의 주제 id (null = 분류 전)
  const [showEmpty, setShowEmpty] = useState(false);

  const issues = issuesQ.data ?? [];
  const keys = rep.data?.sections?.key_issues ?? [];
  const isPub = rep.data?.status === 'published';
  const resolved = issues.filter((x) => x.status === 'confirmed' || x.status === 'dropped').length;
  const count = (s: DiagIssue['status']) => issues.filter((x) => x.status === s).length;
  const cur = issues.find((x) => x.id === sel.issue);
  const curTopic = !cur && sel.topic ? (topics.data ?? []).find((t) => t.id === sel.topic) : undefined;
  const invalidate = () => { qc.invalidateQueries({ queryKey: ['dissues', diag.id] }); };
  useEffect(() => { if (!sel.issue && !sel.topic && issues.length) setSel({ issue: issues.find((x) => x.status === 'answered')?.id ?? issues[0].id }); }, [issues.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const runAi = async () => {
    setBusy('ai'); setErr(null);
    try {
      await fn('ai-report', { diagnosis_id: diag.id });
      await qc.invalidateQueries({ queryKey: ['report', diag.id] }); invalidate(); refresh();
      toast('elizax가 이슈 가설을 새로 만들었습니다. 확정·확인 중인 이슈는 그대로 둡니다');
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };
  const importOld = async () => {
    const xs = rep.data?.sections?.issues ?? [];
    const { error } = await supabase.from('diag_issues').insert(xs.map((x, i) => fromReportIssue(diag.id, x, i)));
    if (error) setErr(error); invalidate();
  };
  const publish = async () => {
    if (!rep.data) return;
    setBusy('pub'); setErr(null);
    try {
      const { data: u } = await supabase.auth.getUser();
      const confirmed = issues.filter((x) => x.status === 'confirmed').map(toReportIssue);
      const r1 = await supabase.from('reports').update({ sections: { ...rep.data.sections, issues: confirmed }, status: 'published', published_at: new Date().toISOString(), published_by: u.user?.id }).eq('diagnosis_id', diag.id);
      if (r1.error) throw r1.error;
      await supabase.from('diagnoses').update({ status: 'published', survey_open: false }).eq('id', diag.id);
      await logAccess(diag.id, 'publish');
      await postMessage(diag.id, `이슈 확정이 끝났습니다. 확정한 이슈 ${confirmed.length}개를 담은 진단 보고서를 공개했습니다.`, 'system', null, 'report');
      await qc.invalidateQueries({ queryKey: ['report', diag.id] }); refresh(); toast('보고서를 공개했습니다');
    } catch (e) { setErr(e); } finally { setBusy(null); }
  };

  if (rep.isLoading || an.isLoading || issuesQ.isLoading) return null;
  if (!issues.length) {
    const old = rep.data?.sections?.issues?.length ?? 0;
    return (
      <Card>
        <ErrorBox error={err} />
        {!an.data ? <Empty icon={<AiBot size={22} />} title="먼저 설문을 집계해 주세요" action={<Link to="../stats" relative="path"><Button>설문 통계로 가기</Button></Link>}>설문 통계가 있어야 AI가 근거를 교차해 이슈 가설을 만들 수 있습니다.</Empty>
          : old ? <Empty icon={<Layers size={18} />} title={`보고서 초안에 이슈 ${old}개가 있습니다`} action={<Button onClick={importOld}>이슈 목록으로 가져오기</Button>}>예전 방식으로 만든 초안입니다. 가져오면 이슈마다 고객 확인과 확정을 진행할 수 있습니다.</Empty>
          : <Empty icon={<AiBot size={22} />} title="elizax로 이슈 가설을 만듭니다" action={<Button onClick={runAi} loading={busy === 'ai'}><AiBot size={16} />이슈 가설 만들기</Button>}>설문 통계, 검수된 인터뷰, 자료 점검, 성숙도, 킥오프 내용과 컨설턴트 메모를 교차해 표준 이슈 체계에 맞춰 가설을 세웁니다 (1~2분).</Empty>}
      </Card>
    );
  }

  const tlist = topics.data ?? [];
  const known = new Set(tlist.map((t) => t.id));
  const unclassified = issues.filter((x) => !x.topic_id || !known.has(x.topic_id));
  const byTopic = (id: string) => issues.filter((x) => x.topic_id === id);
  const modGroups = mods.map((m) => ({ m, name: tlist.find((t) => t.module === m)?.module_name ?? m, ts: tlist.filter((t) => t.module === m) })).filter((g) => g.ts.length);

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap text-[12px]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['draft', 'asking', 'answered', 'confirmed', 'dropped'] as const).map((s) => <span key={s} className={cx('rounded-full px-2 py-0.5 font-semibold', ISSUE_ST[s].cls)}>{ISSUE_ST[s].label} {count(s)}</span>)}
          <span className="text-slate-400 ml-1">· 확정 {resolved} / {issues.length}</span>
        </div>
        <div className="flex gap-2">
          {!isPub && <Button variant="secondary" size="sm" onClick={() => { if (confirm('elizax가 이슈 가설을 다시 만듭니다. 가설 상태인 이슈만 바뀌고, 고객 확인 중이거나 확정한 이슈는 그대로 둡니다. 계속할까요?')) void runAi(); }} loading={busy === 'ai'}><AiBot size={15} />elizax 가설 다시 만들기</Button>}
          {!isPub && <button onClick={publish} disabled={resolved < issues.length || !count('confirmed') || busy === 'pub'} className="text-[12px] font-semibold text-white grad-btn rounded-lg px-3 py-1.5 inline-flex items-center gap-1 disabled:opacity-40" title={resolved < issues.length ? '모든 이슈를 확정하거나 제외해야 공개할 수 있습니다' : ''}><BadgeCheck size={13} />보고서 공개</button>}
        </div>
      </div>
      <ErrorBox error={err} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3 items-start">
        <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden flex flex-col">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
            <div className="flex gap-1 text-[11.5px]">
              <button onClick={() => setView('topic')} className={cx('rounded-md px-2 py-1 inline-flex items-center gap-1', view === 'topic' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100')}><ListTree size={12} />이슈 체계</button>
              <button onClick={() => setView('key')} className={cx('rounded-md px-2 py-1 inline-flex items-center gap-1', view === 'key' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100')}><Layers size={12} />핵심 이슈별</button>
            </div>
            <span className="text-[10.5px] text-slate-400">근거 출처 · 고객 공개</span>
          </div>
          {view === 'topic' ? (
            <div>
              {unclassified.length > 0 && <TopicBlock label="분류 전" desc="이슈 체계의 어느 항목인지 정해 주세요" items={unclassified} sel={sel.issue} onPick={(id) => setSel({ issue: id })} />}
              {modGroups.map((g) => {
                const withIssues = g.ts.filter((t) => byTopic(t.id).length);
                const empty = g.ts.filter((t) => !byTopic(t.id).length);
                return (
                  <div key={g.m} className="border-b border-slate-100">
                    {modGroups.length > 1 && <div className="px-4 pt-3 text-[11px] font-bold text-slate-400 tracking-wide">{g.name}</div>}
                    {withIssues.map((t) => <TopicBlock key={t.id} label={t.name} desc={t.description ?? ''} items={byTopic(t.id)} sel={sel.issue} active={sel.topic === t.id && !cur} onTopic={() => setSel({ topic: t.id })} onPick={(id) => setSel({ issue: id })} />)}
                    {empty.length > 0 && (
                      <div className="px-4 py-2.5">
                        <button onClick={() => setShowEmpty(!showEmpty)} className="text-[11px] text-slate-400 hover:text-slate-700">이슈가 없는 항목 {empty.length}개 {showEmpty ? '접기' : '보기'}</button>
                        {showEmpty && <div className="mt-1.5 flex flex-wrap gap-1">{empty.map((t) => <button key={t.id} onClick={() => setSel({ topic: t.id })} className={cx('text-[11px] rounded-md px-2 py-0.5 ring-1', sel.topic === t.id && !cur ? 'ring-violet-300 bg-violet-50 text-violet-700' : 'ring-slate-200 text-slate-500 hover:bg-slate-50')}>{t.name}</button>)}</div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div>
              {[...keys.map((k, i) => ({ id: k.id ?? `K${i + 1}`, label: `KEY ${i + 1} · ${k.title}` })), { id: '', label: '핵심 이슈에 묶이지 않은 이슈' }].map((k) => {
                const xs = issues.filter((x) => (x.key_id ?? '') === k.id || (!k.id && x.key_id && !keys.some((kk, i) => (kk.id ?? `K${i + 1}`) === x.key_id)));
                return xs.length ? <TopicBlock key={k.id || 'none'} label={k.label} desc="" items={xs} sel={sel.issue} onPick={(id) => setSel({ issue: id })} /> : null;
              })}
            </div>
          )}
          {!isPub && <div className="p-3 border-t border-slate-100"><button onClick={() => setAdding(null)} className="w-full text-[12px] font-semibold border border-dashed border-slate-300 rounded-lg py-2 text-slate-600 inline-flex items-center justify-center gap-1"><Plus size={13} />컨설턴트가 직접 이슈 추가</button></div>}
        </div>

        {cur && <IssueDetail key={cur.id} x={cur} topics={tlist} keys={keys.map((k, i) => ({ id: k.id ?? `K${i + 1}`, title: k.title }))} domains={domains.data ?? []} locked={Boolean(isPub)} reviewer={profile?.full_name || profile?.email?.split('@')[0] || 'HCG'} onChanged={invalidate} />}
        {curTopic && (
          <div className="rounded-2xl bg-white ring-1 ring-slate-200 p-5">
            <div className="text-[11px] font-semibold text-slate-400">{curTopic.module_name} · 이슈 체계 항목</div>
            <div className="text-[17px] font-bold mt-0.5">{curTopic.name}</div>
            <p className="text-[12.5px] text-slate-600 mt-1">{curTopic.description}</p>
            <div className="mt-4 text-[12px] text-slate-500">이 항목의 이슈 {byTopic(curTopic.id).length}개</div>
            {!isPub && <Button className="mt-3" variant="secondary" onClick={() => setAdding(curTopic.id)}><Plus size={14} />이 항목에 이슈 추가</Button>}
          </div>
        )}
      </div>
      <AddIssue open={adding !== false} topicId={adding || null} topics={tlist} keys={keys.map((k, i) => ({ id: k.id ?? `K${i + 1}`, title: k.title }))} onClose={() => setAdding(false)}
        onAdded={(id) => { setAdding(false); invalidate(); setSel({ issue: id }); }} sort={issues.length + 1} />
    </>
  );
}

function TopicBlock({ label, desc, items, sel, active, onTopic, onPick }: { label: string; desc: string; items: DiagIssue[]; sel?: string; active?: boolean; onTopic?: () => void; onPick: (id: string) => void }) {
  const done = items.filter((x) => x.status === 'confirmed' || x.status === 'dropped').length;
  return (
    <div className="pb-1.5">
      <button onClick={onTopic} disabled={!onTopic} className={cx('w-full text-left px-4 pt-2.5 pb-1 flex items-baseline gap-2', active && 'bg-violet-50/70')} title={desc}>
        <span className="text-[12.5px] font-bold">{label}</span><span className="text-[10.5px] text-slate-400">{done}/{items.length} 확정</span>
      </button>
      {items.map((x, i) => {
        const srcs = new Set((x.evidence ?? []).map((e) => e.source));
        const st = ISSUE_ST[x.status];
        return (
          <button key={x.id} onClick={() => onPick(x.id)} className={cx('w-full grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center pl-5 pr-4 py-1.5 text-left text-[12.5px]', sel === x.id ? 'bg-violet-50/80 ring-1 ring-inset ring-violet-300' : 'hover:bg-slate-50')}>
            <span className="flex items-center gap-2 min-w-0">
              <span className="text-slate-300 mono text-[12px] shrink-0">{i === items.length - 1 ? '└' : '├'}</span>
              <span className={cx('w-1.5 h-5 rounded-full shrink-0', (x.severity ?? 0) >= 4 ? 'bg-rose-500' : (x.severity ?? 0) >= 3 ? 'bg-amber-400' : 'bg-slate-300')} />
              <span className={cx('font-medium truncate', x.status === 'dropped' && 'line-through text-slate-400')}>{x.title}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="flex gap-0.5">{SRC.map((s) => <i key={s.key} className={cx('w-2 h-2 rounded-sm', srcs.has(s.key) ? s.chip : 'bg-slate-100')} />)}</span>
              {x.shared ? <Eye size={12} className="text-indigo-500" /> : <EyeOff size={12} className="text-slate-300" />}
              <span className={cx('text-[10px] font-semibold rounded-full px-1.5 py-0.5 whitespace-nowrap', st.cls)}>{st.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function IssueDetail({ x, topics, keys, domains, locked, reviewer, onChanged }: { x: DiagIssue; topics: IssueTopic[]; keys: { id: string; title: string }[]; domains: Domain[]; locked: boolean; reviewer: string; onChanged: () => void }) {
  const { diag } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const docs = useIssueDocs(diag.id);
  const [title, setTitle] = useState(x.title);
  const [finding, setFinding] = useState(x.finding ?? '');
  const [ask, setAsk] = useState(x.ask ?? '');
  const [note, setNote] = useState(x.hcg_note ?? '');
  const save = async (patch: Partial<DiagIssue>) => {
    await supabase.from('diag_issues').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', x.id);
    onChanged();
  };
  const askClient = async () => {
    if (!ask.trim()) return;
    await save({ ask: ask.trim(), shared: true, status: 'asking' });
    await postMessage(diag.id, ask.trim(), 'request', { type: 'issue', id: x.id, title }, 'analysis');
    qc.invalidateQueries({ queryKey: ['rmsg', diag.id] }); toast('고객에게 확인을 요청했습니다');
  };
  const decide = (status: 'confirmed' | 'dropped') => save({ status, hcg_note: note.trim() || null, title, finding, reviewed_at: new Date().toISOString(), reviewed_by: reviewer });
  const attached = (docs.data ?? []).filter((d) => d.issue_id === x.id);
  const dname = (id: string | null) => domains.find((d) => d.id === id)?.name ?? '';
  const st = ISSUE_ST[x.status];

  return (
    <div className="rounded-2xl bg-white ring-1 ring-violet-200 shadow-[0_20px_40px_-24px_rgba(124,58,237,.35)] flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 space-y-2">
        <div className="flex items-center justify-between gap-2 text-[10.5px]">
          {x.origin === 'hcg' ? <span className="inline-flex items-center gap-1 font-semibold text-amber-900 bg-amber-50 ring-1 ring-amber-200 rounded-full pl-0.5 pr-2 py-0.5"><ConsultantMark size={16} photo={diag.settings.consultant?.photo} />컨설턴트 직접 추가</span>
            : <AiTag label="elizax 가설" />}
          <span className={cx('font-semibold rounded-full px-2 py-0.5', st.cls)}>{st.label}{x.reviewed_by && (x.status === 'confirmed' || x.status === 'dropped') ? ` · ${x.reviewed_by}` : ''}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
          <select disabled={locked} value={x.topic_id ?? ''} onChange={(e) => save({ topic_id: e.target.value || null })} className="border border-slate-200 rounded px-1.5 py-0.5 max-w-[13rem]">
            <option value="">이슈 체계: 분류 전</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.module_name} · {t.name}</option>)}
          </select>
          <select disabled={locked} value={x.key_id ?? ''} onChange={(e) => save({ key_id: e.target.value || null })} className="border border-slate-200 rounded px-1.5 py-0.5 max-w-[15rem]">
            <option value="">핵심 이슈: 없음</option>{keys.map((k, i) => <option key={k.id} value={k.id}>KEY {i + 1} · {k.title}</option>)}
          </select>
          <span className={cx('font-bold rounded px-1.5 py-0.5', (x.severity ?? 0) >= 4 ? 'text-rose-600 bg-rose-50' : 'text-amber-700 bg-amber-50')}>심각도 {x.severity ?? '-'}/5</span>
          {x.certainty && <span className="font-bold text-slate-600 bg-slate-100 rounded px-1.5 py-0.5">{x.certainty}</span>}
          {x.domain_id && <span className="text-slate-400">{dname(x.domain_id)}</span>}
        </div>
        <input disabled={locked} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== x.title && save({ title })} className="w-full text-[15px] font-bold rounded px-1 -mx-1 hover:bg-slate-50 focus:bg-white focus:ring-1 focus:ring-violet-300 outline-none" />
        <textarea disabled={locked} value={finding} onChange={(e) => setFinding(e.target.value)} onBlur={() => finding !== (x.finding ?? '') && save({ finding })} rows={Math.min(9, Math.max(3, Math.ceil(finding.length / 58)))} className="w-full text-[12.5px] text-slate-600 leading-relaxed rounded px-1 -mx-1 resize-none hover:bg-slate-50 focus:bg-white focus:ring-1 focus:ring-violet-300 outline-none" />
      </div>

      <div className="p-4 grid sm:grid-cols-2 gap-2.5 text-[12px] content-start">
        {x.origin === 'ai' && <div className="sm:col-span-2 -mb-1 flex items-center gap-1.5 text-[10.5px] text-slate-500"><AiBot size={15} />elizax가 수집 자료에서 찾은 근거입니다. 원문과 맞는지 확인해 주세요</div>}
        {SRC.map((s) => {
          const ev = (x.evidence ?? []).filter((e) => e.source === s.key);
          return (
            <div key={s.key} className={cx('rounded-xl ring-1 p-3', ev.length ? `${s.ring} ${s.bg}` : 'ring-slate-100 bg-slate-50/50')}>
              <div className={cx('text-[10.5px] font-bold', ev.length ? s.text : 'text-slate-400')}>{s.label}</div>
              {ev.length ? ev.map((e, i) => <div key={i} className="mt-1">{e.text}</div>) : <div className="mt-1 text-slate-400">이 출처의 근거 없음</div>}
            </div>
          );
        })}

        {/* 고객 확인 */}
        <div className="sm:col-span-2 rounded-xl ring-1 ring-indigo-200 bg-indigo-50/40 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-indigo-800">고객 확인</div>
            <button disabled={locked} onClick={() => save({ shared: !x.shared })} className={cx('text-[11px] font-semibold rounded-full px-2 py-0.5 inline-flex items-center gap-1', x.shared ? 'bg-indigo-600 text-white' : 'ring-1 ring-slate-300 text-slate-500')}>
              {x.shared ? <><Eye size={11} />고객에게 보임</> : <><EyeOff size={11} />고객에게 숨김</>}
            </button>
          </div>
          <textarea disabled={locked} value={ask} onChange={(e) => setAsk(e.target.value)} rows={2} placeholder="고객에게 물어볼 내용이나 요청할 자료 (예: 2024년 성과급 개인별 지급률 자료를 보내 주실 수 있을까요?)" className="w-full text-[12px] bg-white rounded-lg ring-1 ring-indigo-100 focus:ring-indigo-300 outline-none px-2.5 py-1.5 resize-none" />
          {!locked && <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={askClient} disabled={!ask.trim()}><Send size={12} />{x.status === 'asking' ? '다시 요청' : '확인 요청 보내기'}</Button></div>}
          {x.reply && (
            <div className="rounded-lg bg-white ring-1 ring-rose-200 p-2.5">
              <div className="text-[10.5px] font-bold text-rose-700">고객 답변 · {x.replied_at ? fmtTime(x.replied_at) : ''}</div>
              <div className="mt-1 whitespace-pre-wrap">{x.reply}</div>
            </div>
          )}
          {attached.length > 0 && <div className="flex flex-wrap gap-1.5">{attached.map((d) => <span key={d.id} className="text-[11px] rounded-md bg-white ring-1 ring-slate-200 px-2 py-0.5"><Paperclip size={10} className="inline mr-1" />{d.name}</span>)}</div>}
          {!x.shared && <div className="text-[10.5px] text-slate-500">숨김 상태에서는 고객이 이 이슈를 볼 수 없습니다. 확인 요청을 보내면 자동으로 보이게 됩니다.</div>}
        </div>

        <div className="sm:col-span-2 rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3">
          <div className="text-[10.5px] font-bold text-slate-600">HCG 의견 <span className="font-normal text-slate-400">(확정하면 보고서에 들어갑니다)</span></div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (x.hcg_note ?? '') && save({ hcg_note: note || null })} disabled={locked} rows={3} placeholder="근거와 고객 답변을 확인한 판단, 제안을 적어 주세요" className="mt-1 w-full bg-transparent outline-none resize-none text-slate-700" />
        </div>
      </div>
      {!locked && (
        <div className="mt-auto p-3 border-t border-slate-100 flex gap-2">
          {x.status === 'confirmed' || x.status === 'dropped'
            ? <Button variant="secondary" onClick={() => save({ status: x.reply ? 'answered' : 'draft', reviewed_at: null, reviewed_by: null })}><Undo2 size={13} />다시 검토</Button>
            : <Button variant="secondary" onClick={() => decide('dropped')}>제외 (보고서에서 뺌)</Button>}
          {x.status !== 'confirmed' && <Button className="ml-auto !bg-slate-900 hover:!bg-slate-800" onClick={() => decide('confirmed')}>이슈 확정</Button>}
        </div>
      )}
    </div>
  );
}

function AddIssue({ open, topicId, topics, keys, onClose, onAdded, sort }: { open: boolean; topicId: string | null; topics: IssueTopic[]; keys: { id: string; title: string }[]; onClose: () => void; onAdded: (id: string) => void; sort: number }) {
  const { diag } = useRoom();
  const [f, setF] = useState({ title: '', finding: '', topic: '', key: '' });
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => { if (open) setF({ title: '', finding: '', topic: topicId ?? '', key: '' }); }, [open, topicId]);
  const add = async () => {
    if (!f.title.trim()) return;
    const t = topics.find((x) => x.id === f.topic);
    const { data, error } = await supabase.from('diag_issues').insert({ diagnosis_id: diag.id, code: `H${sort}`, title: f.title.trim(), finding: f.finding.trim(), topic_id: f.topic || null, domain_id: t?.domain_id ?? null, key_id: f.key || null, origin: 'hcg', certainty: '가능성 높음', severity: 3, impact: 3, sort }).select().single();
    if (error) { setErr(error); return; }
    onAdded(data.id);
  };
  return (
    <Modal open={open} onClose={onClose} title="이슈 직접 추가">
      <div className="space-y-3">
        <select className={inputCls} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option value="">이슈 체계 항목 선택</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.module_name} · {t.name}</option>)}</select>
        <input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="이슈 제목 (무엇이 어떤 상태인지 한 문장)" />
        <textarea className={cx(inputCls, 'h-24')} value={f.finding} onChange={(e) => setF({ ...f, finding: e.target.value })} placeholder="무엇이 문제인지 2~3문장" />
        {keys.length > 0 && <select className={inputCls} value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })}><option value="">핵심 이슈: 없음</option>{keys.map((k, i) => <option key={k.id} value={k.id}>KEY {i + 1} · {k.title}</option>)}</select>}
        <ErrorBox error={err} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>취소</Button><Button onClick={add}>추가 (가설)</Button></div>
      </div>
    </Modal>
  );
}

// =========================================================================== HCG: 컨설턴트 메모 모아 보기
function NotesBoard() {
  const { diag } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const notes = useHcgNotes(diag.id);
  const issues = useDiagIssues(diag.id);
  const [type, setType] = useState<string>('all');
  const [pickFor, setPickFor] = useState<string | null>(null);
  const list = (notes.data ?? []).filter((n) => type === 'all' || n.target_type === type).slice().reverse();
  const types = Array.from(new Set((notes.data ?? []).map((n) => n.target_type)));
  const attach = async (noteId: string, issueId: string) => {
    const n = notes.data?.find((x) => x.id === noteId); const x = issues.data?.find((y) => y.id === issueId);
    if (!n || !x) return;
    const source = n.target_type === 'document' ? 'document' : n.target_type === 'interview' ? 'interview' : n.target_type === 'survey' ? 'survey' : 'data';
    await supabase.from('diag_issues').update({ evidence: [...(x.evidence ?? []), { source, text: `${n.body} (컨설턴트 메모 · ${n.target_label ?? NOTE_LABEL[n.target_type]})` }] }).eq('id', issueId);
    qc.invalidateQueries({ queryKey: ['dissues', diag.id] }); setPickFor(null); toast('이슈 근거로 붙였습니다');
  };
  return (
    <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
        <div className="text-[13px] font-bold inline-flex items-center gap-1.5"><Lock size={13} className="text-amber-600" />컨설턴트 메모 <span className="font-normal text-[11.5px] text-slate-500">자료 점검·인터뷰 요약 등에 남긴 의견을 모았습니다. 고객에게는 보이지 않습니다.</span></div>
        <div className="flex gap-1 text-[11px]">
          {['all', ...types].map((t) => <button key={t} onClick={() => setType(t)} className={cx('rounded-full px-2 py-0.5', type === t ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100')}>{t === 'all' ? '전체' : NOTE_LABEL[t as keyof typeof NOTE_LABEL]}</button>)}
        </div>
      </div>
      {!list.length && <div className="p-10 text-center text-[12.5px] text-slate-400">아직 메모가 없습니다. 킥오프 자료나 인터뷰 요약 옆의 ‘컨설턴트 의견’ 칸에 남기면 여기에 모입니다.</div>}
      <ul className="divide-y divide-slate-100">
        {list.map((n) => (
          <li key={n.id} className="px-4 py-3 text-[12.5px] flex gap-3">
            <span className="shrink-0 w-14 text-[10.5px] font-bold text-amber-700 pt-0.5">{NOTE_LABEL[n.target_type]}</span>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] text-slate-400">{n.target_label} · {fmtTime(n.created_at)}</div>
              <div className="mt-0.5 whitespace-pre-wrap">{n.body}</div>
              {pickFor === n.id && (
                <select autoFocus className="mt-2 text-[12px] border border-slate-200 rounded px-2 py-1 max-w-full" defaultValue="" onChange={(e) => e.target.value && attach(n.id, e.target.value)} onBlur={() => setPickFor(null)}>
                  <option value="">근거로 붙일 이슈 선택</option>{(issues.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                </select>
              )}
            </div>
            {pickFor !== n.id && (issues.data?.length ?? 0) > 0 && <button onClick={() => setPickFor(n.id)} className="shrink-0 self-start text-[11px] text-indigo-600 hover:underline">이슈 근거로 붙이기</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// =========================================================================== 고객 화면
function ClientView({ published }: { published: boolean }) {
  const { diag } = useRoom();
  const issues = useDiagIssues(diag.id);
  const shared = issues.data ?? [];
  const asks = shared.filter((x) => x.status === 'asking').length;
  return (
    <div className="max-w-3xl mx-auto py-4 flex flex-col gap-4">
      <div>
        <div className="text-[11px] font-semibold text-violet-600 tracking-wide">STEP 7 · 분석</div>
        <h1 className="text-[22px] font-bold mt-0.5">{published ? '분석이 끝나 보고서가 공개되었습니다' : asks ? `HCG가 확인을 요청한 이슈가 ${asks}건 있습니다` : 'HCG가 근거를 교차해 이슈를 확인하고 있습니다'}</h1>
        <p className="text-[12.5px] text-slate-500 mt-1">HCG는 모은 근거로 이슈를 하나씩 세우고, 회사의 설명이나 자료가 더 필요하면 이 화면에서 묻습니다. 답변과 자료를 보내 주시면 반영해 이슈를 확정합니다.</p>
      </div>
      {published && <Card><Empty icon={<ShieldCheck size={18} />} title="확정된 이슈는 보고서에서 볼 수 있습니다" action={<Link to="../report" relative="path"><Button>보고서 보기</Button></Link>} /></Card>}
      {shared.map((x) => <ClientIssue key={x.id} x={x} />)}
      {!shared.length && !published && <ClientProgress />}
    </div>
  );
}

function ClientIssue({ x }: { x: DiagIssue }) {
  const { diag } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const docs = useIssueDocs(diag.id);
  const [reply, setReply] = useState(x.reply ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const inp = useRef<HTMLInputElement>(null);
  const attached = (docs.data ?? []).filter((d) => d.issue_id === x.id);
  const st = ISSUE_ST[x.status];
  const send = async () => {
    if (!reply.trim()) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('issue_reply', { p_issue: x.id, p_reply: reply.trim() });
    setBusy(false);
    if (error) { setErr(error); return; }
    qc.invalidateQueries({ queryKey: ['dissues', diag.id] }); qc.invalidateQueries({ queryKey: ['rmsg', diag.id] }); toast('답변을 보냈습니다');
  };
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setErr(null);
    try {
      for (const f of Array.from(files)) {
        if (f.size > 20 * 1024 * 1024) throw new Error(`${f.name}: 20MB 이하만 올릴 수 있습니다`);
        const path = `${diag.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.가-힣-]/g, '_')}`;
        const up = await supabase.storage.from('diag-docs').upload(path, f, { contentType: f.type || undefined });
        if (up.error) throw up.error;
        const { error } = await supabase.from('documents').insert({ diagnosis_id: diag.id, issue_id: x.id, name: f.name, path, mime: f.type });
        if (error) throw error;
      }
      qc.invalidateQueries({ queryKey: ['idocs', diag.id] }); toast('자료를 올렸습니다');
    } catch (e) { setErr(e); } finally { setBusy(false); if (inp.current) inp.current.value = ''; }
  };
  const done = x.status === 'confirmed' || x.status === 'dropped';
  return (
    <div className={cx('rounded-2xl bg-white ring-1 p-4', x.status === 'asking' ? 'ring-amber-300' : 'ring-slate-200')}>
      <div className="flex items-center gap-2"><span className={cx('text-[10.5px] font-semibold rounded-full px-2 py-0.5', st.cls)}>{x.status === 'asking' ? '답변 요청' : x.status === 'answered' ? 'HCG 확인 중' : st.label}</span><span className="text-[11px] text-slate-400">{fmtTime(x.updated_at)}</span></div>
      <div className="text-[15px] font-bold mt-1.5">{x.title}</div>
      {x.finding && <p className="text-[12.5px] text-slate-600 mt-1 leading-relaxed">{x.finding}</p>}
      {x.ask && <div className="mt-3 rounded-xl bg-amber-50/70 ring-1 ring-amber-200 p-3 text-[12.5px]"><div className="text-[10.5px] font-bold text-amber-800">HCG 질문</div><div className="mt-0.5 whitespace-pre-wrap">{x.ask}</div></div>}
      {!done && (
        <div className="mt-3 space-y-2">
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} placeholder="답변을 적어 주세요. 사실과 다른 부분이 있으면 알려 주셔도 됩니다." className={cx(inputCls, 'text-[12.5px]')} />
          <ErrorBox error={err} />
          <div className="flex items-center gap-2">
            <input ref={inp} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
            <Button variant="secondary" size="sm" onClick={() => inp.current?.click()} loading={busy}><FileUp size={13} />자료 첨부</Button>
            <div className="flex-1 flex flex-wrap gap-1">{attached.map((d) => <span key={d.id} className="text-[11px] rounded-md bg-slate-50 ring-1 ring-slate-200 px-2 py-0.5"><Paperclip size={10} className="inline mr-1" />{d.name}</span>)}</div>
            <Button size="sm" onClick={send} disabled={!reply.trim() || busy}><Send size={12} />{x.reply ? '답변 고쳐 보내기' : '답변 보내기'}</Button>
          </div>
        </div>
      )}
      {done && x.reply && <div className="mt-3 text-[12px] text-slate-500">보내 주신 답변: {x.reply}</div>}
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
    <div className="rounded-2xl bg-white ring-1 ring-slate-200 p-5 space-y-4">
      {rows.map(([a, b, p]) => (
        <div key={a}><div className="flex justify-between text-[12px]"><b>{a}</b><span className="text-slate-500">{b}</span></div><div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500" style={{ width: `${p * 100}%` }} /></div></div>
      ))}
      <div className="text-[12px] text-slate-500">확인이 필요한 이슈가 생기면 이 화면과 요청·대화로 알려 드립니다.</div>
    </div>
  );
}

// =========================================================================== 성숙도
const LV_LABEL: Record<number, string> = { 1: '대응적', 2: '체계적', 3: '전략적', 4: '기민한' };
const AX_LV: Record<number, string> = { 1: '탐색', 2: '시도', 3: '정착', 4: '확산', 5: '내재화' };

function MaturityPanel() {
  const { diag, isHcg } = useRoom();
  const qc = useQueryClient();
  const areasAll = useQuery({ queryKey: ['mat-areas'], queryFn: () => q<MaturityArea[]>(supabase.from('maturity_areas').select('*').order('sort')) });
  const ax = diag.kind === 'ax';
  const top = ax ? 5 : 4;
  const areas = useMemo(() => (areasAll.data ?? []).filter((a) => (a.scope ?? 'hr') === (ax ? 'ax' : 'hr')), [areasAll.data, ax]);
  const scores = useQuery({ queryKey: ['mat', diag.id], queryFn: () => q<MaturityScore[]>(supabase.from('maturity_scores').select('*').eq('diagnosis_id', diag.id)) });
  const scoreOf = (a: string, e: string) => (scores.data ?? []).find((s) => s.area_id === a && s.element === e);
  const setLevel = async (area: string, element: string, level: number) => {
    await supabase.from('maturity_scores').upsert({ diagnosis_id: diag.id, area_id: area, element, level, evidence: 'HCG 확인', source: 'manual' });
    qc.invalidateQueries({ queryKey: ['mat', diag.id] });
  };
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4"><div className="font-semibold">{ax ? 'AX 수준 (Maturity)' : 'HR Maturity Level'}</div><span className="text-xs text-slate-500 inline-flex items-center gap-1.5">{isHcg && <AiBot size={15} />}자료 점검에서 elizax가 판정 · {isHcg ? 'HCG가 조정' : 'HCG 확인'}</span></div>
      <div className={cx('grid gap-1 text-[10px] text-slate-500 mb-4 max-w-lg', ax ? 'grid-cols-5' : 'grid-cols-4')}>{Array.from({ length: top }, (_, i) => i + 1).map((l) => <div key={l}>Lv{l} {(ax ? AX_LV : LV_LABEL)[l]}</div>)}</div>
      <div className="grid lg:grid-cols-2 gap-x-8 gap-y-5">
        {areas.map((a) => {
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
