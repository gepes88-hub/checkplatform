import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lightbulb, Plus, Search, Send, Trash2 } from 'lucide-react';
import { supabase, q, fn } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { Diagnosis, HypComment, Hypothesis, IssueTopic } from '../../lib/types';
import { useRoom } from '../../components/secure/SecureRoom';
import { postMessage } from '../../components/secure/Thread';
import { AiBot, AiTag, ConsultantMark } from '../../components/AiMark';
import { useHypotheses, useRecords } from '../../lib/useJourney';
import { topicModules } from '../../lib/issues';
import { useSession } from '../../state/session';
import { Button, Card, Empty, ErrorBox, Modal, inputCls, useToast } from '../../components/ui';

/** 인터뷰 종료: AI가 킥오프 내용과 인터뷰 요약으로 초기 이슈 가설을 세우고, 바로 고객에게 공개한다 */
export async function closeInterviews(diag: Diagnosis) {
  await fn('ai-report', { diagnosis_id: diag.id, mode: 'hypotheses' });
  const { error } = await supabase.from('diagnoses').update({ settings: { ...diag.settings, hyp_open: true, hyp_opened_at: new Date().toISOString() } }).eq('id', diag.id);
  if (error) throw error;
  await postMessage(diag.id, '인터뷰를 마쳤습니다. 킥오프 내용과 인터뷰를 바탕으로 세운 초기 이슈 가설을 [초기 가설] 화면에 올렸습니다. 설문과 자료로 하나씩 확인하겠습니다.', 'system', null, 'hypotheses');
}

const SRC_LABEL: Record<string, [string, string]> = { kickoff: ['킥오프', 'bg-sky-50 text-sky-700'], interview: ['인터뷰', 'bg-fuchsia-50 text-fuchsia-700'] };

export default function RoomHypotheses() {
  const { diag, isHcg, refresh } = useRoom();
  const { profile } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const hyps = useHypotheses(diag.id);
  const recs = useRecords(diag.id);
  const mods = topicModules(diag);
  const topics = useQuery({ queryKey: ['itopics', mods.join(',')], queryFn: () => q<IssueTopic[]>(supabase.from('issue_topics').select('*').in('module', mods).order('module').order('sort')) });
  const comments = useQuery({ queryKey: ['hcmts', diag.id], queryFn: () => q<HypComment[]>(supabase.from('hypothesis_comments').select('*').eq('diagnosis_id', diag.id).order('created_at')) });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [adding, setAdding] = useState(false);
  const open = Boolean(diag.settings.hyp_open);
  const list = hyps.data ?? [];
  const r = recs.data ?? [];
  const done = r.filter((x) => x.status === 'done').length;
  const tname = (id: string | null) => topics.data?.find((t) => t.id === id)?.name;
  const reload = () => { qc.invalidateQueries({ queryKey: ['hyps', diag.id] }); qc.invalidateQueries({ queryKey: ['hcmts', diag.id] }); };

  const close = async () => {
    if (done < r.length && !confirm(`검수를 마친 인터뷰가 ${done} / ${r.length}건입니다. 검수한 인터뷰만으로 가설을 세웁니다. 인터뷰를 종료할까요?`)) return;
    setBusy('close'); setErr(null);
    try { await closeInterviews(diag); reload(); refresh(); qc.invalidateQueries({ queryKey: ['rmsg', diag.id] }); toast('초기 가설을 만들어 고객에게 공개했습니다'); }
    catch (e) { setErr(e); } finally { setBusy(null); }
  };
  const regen = async () => {
    if (!confirm('elizax 가설을 다시 만듭니다. elizax가 만든 가설과 거기에 단 컨설턴트 의견은 지워지고, 컨설턴트가 직접 추가한 가설은 남습니다. 계속할까요?')) return;
    setBusy('regen'); setErr(null);
    try { await fn('ai-report', { diagnosis_id: diag.id, mode: 'hypotheses' }); reload(); toast('가설을 다시 만들었습니다'); }
    catch (e) { setErr(e); } finally { setBusy(null); }
  };

  const head = (
    <div className="flex items-end justify-between gap-4 flex-wrap">
      <div>
        <div className="text-[11px] font-semibold text-amber-600 tracking-wide">STEP 4 · 초기 가설</div>
        <h1 className="text-[22px] font-bold mt-0.5">인터뷰에서 보인 이슈를 가설로 세웠습니다</h1>
        <p className="text-[12.5px] text-slate-500 mt-0.5">킥오프에서 받은 회사 정보·진단 목적과 인터뷰 내용을 바탕으로 AI(elizax)가 가설을 세우고, 컨설턴트가 의견을 덧붙입니다. 가설은 설문과 자료로 확인한 뒤 분석 단계에서 확정합니다.</p>
      </div>
      <div className="flex items-center gap-2 text-[12px]">
        <span className="inline-flex items-center gap-1.5"><AiTag label="elizax가 쓴 내용" /></span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 ring-1 ring-amber-200 pl-0.5 pr-2 py-0.5 text-[10.5px] font-semibold text-amber-900"><ConsultantMark size={16} />컨설턴트 의견</span>
      </div>
    </div>
  );

  if (!isHcg && !open) {
    return <div className="flex flex-col gap-4">{head}<Card><Empty icon={<Lightbulb size={18} />} title="인터뷰가 끝나면 초기 가설이 이곳에 올라옵니다">인터뷰를 모두 마치면 HCG가 가설을 공개하고 요청·대화로 알려 드립니다.</Empty></Card></div>;
  }

  return (
    <div className="flex flex-col gap-4">
      {head}
      <ErrorBox error={err} />
      {isHcg && (
        <div className={cx('rounded-2xl ring-1 px-4 py-3 flex items-center justify-between gap-3 flex-wrap', open ? 'bg-emerald-50/70 ring-emerald-200' : 'bg-amber-50/70 ring-amber-200')}>
          <div className="text-[12.5px]">
            {open ? <><b className="text-emerald-800">고객에게 공개 중</b><span className="text-slate-600 ml-2">{diag.settings.hyp_opened_at ? `${fmtTime(diag.settings.hyp_opened_at)} 인터뷰 종료` : ''} · 컨설턴트 의견도 바로 고객에게 보입니다</span></>
              : <><b className="text-amber-800">인터뷰 진행 중</b><span className="text-slate-600 ml-2">검수 완료 {done} / {r.length}건 · 인터뷰를 종료하면 elizax가 가설을 세우고 바로 고객에게 공개합니다</span></>}
          </div>
          <div className="flex gap-2">
            {open && <Button variant="secondary" size="sm" onClick={regen} loading={busy === 'regen'}><AiBot size={15} />elizax 가설 다시 만들기</Button>}
            {open && <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><Plus size={12} />가설 직접 추가</Button>}
            {!open && <Button size="sm" onClick={close} loading={busy === 'close'} disabled={!done}>인터뷰 종료 · 초기 가설 공개</Button>}
          </div>
        </div>
      )}
      {!list.length && <Card><Empty icon={<Lightbulb size={18} />} title={open ? '아직 가설이 없습니다' : '인터뷰를 종료하면 가설이 만들어집니다'}>{busy ? 'elizax가 가설을 세우고 있습니다 (30초~1분)' : ''}</Empty></Card>}
      <div className="grid xl:grid-cols-2 gap-3">
        {list.map((h, i) => (
          <HypCard key={h.id} h={h} no={i + 1} topic={tname(h.topic_id)} comments={(comments.data ?? []).filter((c) => c.hypothesis_id === h.id)} canEdit={isHcg} me={diag.settings.consultant?.name || profile?.full_name || profile?.email?.split('@')[0] || '컨설턴트'} meId={profile?.id ?? null} onChanged={reload} />
        ))}
      </div>
      <AddHyp open={adding} onClose={() => setAdding(false)} topics={topics.data ?? []} sort={list.length + 1} onAdded={() => { setAdding(false); reload(); }} />
    </div>
  );
}

function HypCard({ h, no, topic, comments, canEdit, me, meId, onChanged }: { h: Hypothesis; no: number; topic?: string; comments: HypComment[]; canEdit: boolean; me: string; meId: string | null; onChanged: () => void }) {
  const { diag } = useRoom();
  const [text, setText] = useState('');
  const add = async () => {
    const body = text.trim();
    if (!body) return;
    await supabase.from('hypothesis_comments').insert({ hypothesis_id: h.id, diagnosis_id: diag.id, author: meId, author_name: me, body });
    setText(''); onChanged();
  };
  const del = async () => { if (confirm('이 가설을 지울까요?')) { await supabase.from('hypotheses').delete().eq('id', h.id); onChanged(); } };
  const delC = async (id: string) => { await supabase.from('hypothesis_comments').delete().eq('id', id); onChanged(); };
  return (
    <div className="rounded-2xl bg-white ring-1 ring-slate-200 flex flex-col overflow-hidden">
      <div className="p-4">
        <div className="flex items-center gap-2">
          <span className="mono text-[11px] font-bold text-slate-400">H{no}</span>
          {h.origin === 'ai' ? <AiTag label="elizax 가설" /> : <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 ring-1 ring-amber-200 pl-0.5 pr-2 py-0.5 text-[10.5px] font-semibold text-amber-900"><ConsultantMark size={16} />컨설턴트 가설</span>}
          {topic && <span className="text-[11px] text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">{topic}</span>}
          {canEdit && <button onClick={del} className="ml-auto text-slate-300 hover:text-rose-600" title="가설 지우기"><Trash2 size={13} /></button>}
        </div>
        <div className="text-[15px] font-bold mt-2 leading-snug">{h.title}</div>
        {h.basis && <p className="text-[12.5px] text-slate-600 mt-1.5 leading-relaxed">{h.basis}</p>}
        {!!h.evidence?.length && (
          <ul className="mt-2.5 space-y-1">
            {h.evidence.map((e, i) => { const [l, c] = SRC_LABEL[e.source] ?? ['근거', 'bg-slate-100 text-slate-600']; return (
              <li key={i} className="flex gap-1.5 text-[11.5px] text-slate-600"><span className={cx('shrink-0 rounded px-1.5 py-px text-[10px] font-bold', c)}>{l}</span><span>{e.text}</span></li>
            ); })}
          </ul>
        )}
        {h.to_verify && <div className="mt-3 rounded-lg bg-slate-50 ring-1 ring-slate-200 px-3 py-2 text-[12px]"><span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-500"><Search size={11} />설문·자료로 확인할 것</span><div className="mt-0.5 text-slate-700">{h.to_verify}</div></div>}
      </div>
      {(comments.length > 0 || canEdit) && (
        <div className="mt-auto border-t border-slate-100 bg-amber-50/30 px-4 py-3 space-y-2.5">
          {comments.map((c) => (
            <div key={c.id} className="group flex gap-2 text-[12.5px]">
              <ConsultantMark size={22} photo={diag.settings.consultant?.photo} />
              <div className="flex-1 min-w-0">
                <div className="text-[11px] text-slate-500"><b className="text-slate-800">HCG {c.author_name ?? '컨설턴트'}</b> 컨설턴트 의견 · {fmtTime(c.created_at).slice(5)}</div>
                <div className="mt-0.5 whitespace-pre-wrap text-slate-800">{c.body}</div>
              </div>
              {canEdit && <button onClick={() => delC(c.id)} className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-rose-600 self-start"><Trash2 size={12} /></button>}
            </div>
          ))}
          {canEdit && (
            <div className="flex gap-2 items-end">
              <ConsultantMark size={22} photo={diag.settings.consultant?.photo} />
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="컨설턴트 의견 (고객에게 보입니다)"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); } }}
                className="flex-1 resize-none text-[12.5px] bg-white rounded-lg ring-1 ring-amber-200 focus:ring-amber-400 outline-none px-2.5 py-1.5 max-h-28" />
              <button onClick={add} disabled={!text.trim()} className="shrink-0 rounded-lg bg-amber-500 hover:bg-amber-600 text-white p-1.5 disabled:opacity-40"><Send size={13} /></button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AddHyp({ open, onClose, topics, sort, onAdded }: { open: boolean; onClose: () => void; topics: IssueTopic[]; sort: number; onAdded: () => void }) {
  const { diag } = useRoom();
  const [f, setF] = useState({ title: '', basis: '', to_verify: '', topic: '' });
  const [err, setErr] = useState<unknown>(null);
  const add = async () => {
    if (!f.title.trim()) return;
    const { error } = await supabase.from('hypotheses').insert({ diagnosis_id: diag.id, title: f.title.trim(), basis: f.basis.trim() || null, to_verify: f.to_verify.trim() || null, topic_id: f.topic || null, origin: 'hcg', sort });
    if (error) { setErr(error); return; }
    setF({ title: '', basis: '', to_verify: '', topic: '' }); onAdded();
  };
  return (
    <Modal open={open} onClose={onClose} title="가설 직접 추가">
      <div className="space-y-3">
        <select className={inputCls} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}><option value="">이슈 체계 항목 선택</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.module_name} · {t.name}</option>)}</select>
        <input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="가설 (무엇이 어떤 상태일 것이다)" />
        <textarea className={cx(inputCls, 'h-20')} value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value })} placeholder="왜 이렇게 보는지" />
        <textarea className={cx(inputCls, 'h-16')} value={f.to_verify} onChange={(e) => setF({ ...f, to_verify: e.target.value })} placeholder="설문·자료로 확인할 것" />
        <ErrorBox error={err} />
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>취소</Button><Button onClick={add}>추가</Button></div>
      </div>
    </Modal>
  );
}
