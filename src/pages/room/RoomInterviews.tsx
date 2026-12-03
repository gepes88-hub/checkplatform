import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronDown, Copy, FileText, Lightbulb, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { AiBot, AiTag } from '../../components/AiMark';
import { supabase, q, fn } from '../../lib/supabase';
import { cx, fmtDate, fmtTime } from '../../lib/format';
import { TRACK_LABEL, type Domain, type InterviewRecord, type RecordStatus, type RecordSummary, type Track } from '../../lib/types';
import { TRACK_CODE } from '../../lib/journey';
import { useRecords, useInvites } from '../../lib/useJourney';
import { useRoom } from '../../components/secure/SecureRoom';
import { HcgNotes } from '../../components/secure/HcgNotes';
import { Button, ErrorBox, Modal, Pill, inputCls, useToast } from '../../components/ui';

const ST: Record<RecordStatus, [string, string]> = {
  planned: ['예정', 'bg-slate-100 text-slate-500'], sent: ['회수 대기', 'bg-amber-50 text-amber-700'], uploaded: ['요약 대기', 'bg-indigo-50 text-indigo-700'],
  summarizing: ['요약 중', 'bg-indigo-50 text-indigo-700'], review: ['검수 대기', 'bg-violet-50 text-violet-700'], done: ['반영 완료', 'bg-emerald-50 text-emerald-700'], failed: ['요약 실패', 'bg-rose-50 text-rose-700'],
};
const TRACKS: [Track, string][] = [['exec', '임원'], ['leader', '팀장'], ['staff', '직원 (FGI)']];
const TONE: Record<string, string> = { negative: 'text-rose-500', positive: 'text-emerald-600', mixed: 'text-amber-500' };
const SIGN: Record<string, string> = { negative: '−', positive: '+', mixed: '±' };

async function fileText(f: File) {
  const n = f.name.toLowerCase();
  if (n.endsWith('.docx')) { const m = await import('mammoth'); return (await m.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value; }
  if (n.endsWith('.txt') || n.endsWith('.md') || n.endsWith('.csv')) return await f.text();
  throw new Error('텍스트(txt)나 Word(docx) 파일만 읽을 수 있습니다. 한글(hwp)은 내용을 복사해 붙여 넣어 주세요.');
}

export default function RoomInterviews() {
  const { diag, isHcg } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const recs = useRecords(diag.id);
  const list = recs.data ?? [];
  const [sel, setSel] = useState<string | null>(null);
  const cur = list.find((r) => r.id === sel) ?? list.find((r) => (isHcg ? ['review', 'uploaded'] : ['sent']).includes(r.status)) ?? list[0];
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ track: 'exec' as Track, mode: 'visit' as 'visit' | 'written', label: '', when: '' });
  const [err, setErr] = useState<unknown>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['irec', diag.id] });

  const add = async () => {
    const n = list.filter((r) => r.track === form.track).length + 1;
    const code = `${TRACK_CODE[form.track]}-${String(n).padStart(2, '0')}`;
    const { data, error } = await supabase.from('interview_records').insert({
      diagnosis_id: diag.id, code, track: form.track, mode: form.mode, label: form.label.trim() || null,
      scheduled_at: form.when ? new Date(form.when).toISOString() : null,
    }).select().single();
    if (error) { setErr(error); return; }
    setAdding(false); setForm({ ...form, label: '', when: '' }); setSel(data.id); refresh();
  };

  const questionnaire = async (track: Track) => {
    // 진단 설계에서 고친 문항을 쓴다 (없으면 표준 템플릿)
    let g = await q<{ question: string }[]>(supabase.from('diag_interview_q').select('question').eq('diagnosis_id', diag.id).eq('track', track).order('sort'));
    if (!g.length) g = await q<{ question: string }[]>(supabase.from('interview_guides').select('question').eq('track', track).in('module', ['core', ...diag.modules]).order('sort'));
    const body = [`[${diag.orgs?.name ?? ''}] 조직·인사 진단 서면 인터뷰 질문지 (${TRACK_LABEL[track]})`, '',
      '· 답변은 익명으로 종합되어 진단에만 쓰이며, 개별 답변 원문은 회사에 전달되지 않습니다.',
      '· 이름은 적지 않으셔도 됩니다. 떠오르는 대로 편하게, 구체적인 예를 들어 주시면 큰 도움이 됩니다.', '',
      ...g.flatMap((x, i) => [`${i + 1}. ${x.question}`, '', '   답변:', '', '']),
      '그 밖에 하고 싶은 말씀:', '', ''].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/plain;charset=utf-8' }));
    a.download = `서면인터뷰_질문지_${TRACK_LABEL[track]}.txt`; a.click();
  };

  const byTrack = (t: Track) => ({ done: list.filter((r) => r.track === t && r.status === 'done').length, all: list.filter((r) => r.track === t) });

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_390px] gap-4">
      <div className="min-w-0 flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="text-[11px] font-semibold text-fuchsia-600 tracking-wide">STEP 3 · 인터뷰</div>
            <h1 className="text-[22px] font-bold mt-0.5">인터뷰 {list.length}명 · 완료 {list.filter((r) => r.status === 'done').length}명</h1>
            <p className="text-[12.5px] text-slate-500 mt-0.5">방문 인터뷰는 HCG가 녹취록을, 서면 인터뷰는 회사가 회수한 답변서를 올립니다. 둘 다 텍스트로 올리면 같은 방식으로 요약·검수됩니다.</p>
          </div>
          <div className="flex gap-2">
            {isHcg && !diag.settings.hyp_open && <Link to="../hypotheses" relative="path" className="text-[12px] font-semibold text-amber-800 bg-amber-50 ring-1 ring-amber-200 hover:bg-amber-100 rounded-lg px-3 py-2 inline-flex items-center gap-1"><Lightbulb size={13} />인터뷰 종료 · 초기 가설</Link>}
            <QuestionnaireMenu onPick={questionnaire} />
            <button onClick={() => setAdding(true)} className="text-[12px] font-semibold text-white grad-btn rounded-lg px-3 py-2 inline-flex items-center gap-1"><Plus size={13} />인터뷰 대상 추가</button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {TRACKS.map(([t, n]) => { const b = byTrack(t); return (
            <div key={t} className="rounded-xl bg-white ring-1 ring-slate-200 p-3"><div className="text-[11px] font-semibold text-slate-500">{n}</div><div className="text-[18px] font-bold num">{b.done} <span className="text-[12px] text-slate-400">/ {b.all.length}</span></div>
              <div className="text-[11px] text-slate-500 truncate">방문 {b.all.filter((r) => r.mode === 'visit').length} · 서면 {b.all.filter((r) => r.mode === 'written').length}</div></div>
          ); })}
        </div>
        <ErrorBox error={err} />
        <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden">
          <div className="hidden md:grid grid-cols-[70px_minmax(0,1fr)_64px_64px_minmax(0,1fr)_92px] gap-3 px-4 py-2.5 text-[11px] font-semibold text-slate-400 border-b border-slate-100"><span>코드</span><span>대상 (실명 대신 역할)</span><span>구분</span><span>방식</span><span>기록</span><span>상태</span></div>
          {!list.length && <div className="p-8 text-center text-[12.5px] text-slate-500">아직 인터뷰 대상이 없습니다. 권장: 임원 2~3명 · 팀장 3~4명 · 직원 FGI 2~3그룹</div>}
          {list.map((r) => (
            <button key={r.id} onClick={() => setSel(r.id)} className={cx('w-full text-left grid grid-cols-[70px_minmax(0,1fr)_64px_64px_minmax(0,1fr)_92px] gap-3 items-center px-4 py-2.5 border-b border-slate-50 text-[12.5px]', cur?.id === r.id ? 'bg-fuchsia-50/50 ring-1 ring-inset ring-fuchsia-200' : 'hover:bg-slate-50')}>
              <span className="font-semibold mono text-[12px]">{r.code}</span>
              <span className="truncate text-slate-700">{r.label ?? '-'}</span>
              <span className="text-slate-600">{TRACK_LABEL[r.track]}</span>
              <span><span className={cx('text-[10.5px] font-semibold rounded px-1.5 py-0.5', r.mode === 'visit' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700')}>{r.mode === 'visit' ? '방문' : '서면'}</span></span>
              <span className="text-slate-600 truncate">{r.chars ? `${r.mode === 'visit' ? '녹취록' : '답변서'} ${r.chars.toLocaleString()}자` : r.scheduled_at ? fmtTime(r.scheduled_at) : r.status === 'sent' ? '질문지 발송' : '-'}</span>
              <span><span className={cx('text-[10.5px] font-semibold rounded-full px-2 py-0.5', ST[r.status][1])}>{r.status === 'review' && !isHcg ? 'HCG 검수 중' : ST[r.status][0]}</span></span>
            </button>
          ))}
        </div>
        <AiInvites />
      </div>

      {cur ? <RecordPanel key={cur.id} r={cur} onChange={refresh} toast={toast} /> : <div />}

      <Modal open={adding} onClose={() => setAdding(false)} title="인터뷰 대상 추가">
        <div className="space-y-3">
          <div className="flex gap-1.5">{TRACKS.map(([t, n]) => <button key={t} onClick={() => setForm({ ...form, track: t })} className={cx('flex-1 text-sm rounded-lg py-1.5 border', form.track === t ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold' : 'border-slate-200')}>{n}</button>)}</div>
          <div className="flex gap-1.5">{([['visit', '방문 인터뷰 (HCG 진행)'], ['written', '서면 인터뷰 (질문지)']] as const).map(([m, n]) => <button key={m} onClick={() => setForm({ ...form, mode: m })} className={cx('flex-1 text-sm rounded-lg py-1.5 border', form.mode === m ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold' : 'border-slate-200')}>{n}</button>)}</div>
          <input className={inputCls} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="역할로 적어 주세요 (예: 영업본부장, 생산팀 FGI 5명) — 실명 불필요" />
          {form.mode === 'visit' && <input type="datetime-local" className={inputCls} value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} />}
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setAdding(false)}>취소</Button><Button onClick={add}>추가</Button></div>
        </div>
      </Modal>
    </div>
  );
}

function QuestionnaireMenu({ onPick }: { onPick: (t: Track) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="text-[12px] font-semibold ring-1 ring-slate-300 bg-white rounded-lg px-3 py-2 inline-flex items-center gap-1"><FileText size={13} />서면 질문지 받기<ChevronDown size={12} /></button>
      {open && (
        <div className="absolute right-0 mt-1 z-20 w-44 rounded-xl bg-white ring-1 ring-slate-200 shadow-lg py-1 text-[12.5px]">
          {TRACKS.map(([t, n]) => <button key={t} onClick={() => { onPick(t); setOpen(false); }} className="w-full text-left px-3 py-2 hover:bg-slate-50">{n}용 질문지 (.txt)</button>)}
        </div>
      )}
    </div>
  );
}

function RecordPanel({ r, onChange, toast }: { r: InterviewRecord; onChange: () => void; toast: (m: string) => void }) {
  const { diag, isHcg } = useRoom();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const tr = useQuery({
    queryKey: ['itr', r.id, r.status], enabled: isHcg,
    queryFn: () => q<{ id: number; body: string; summary_draft: RecordSummary | null; created_at: string } | null>(supabase.from('interview_transcripts').select('id, body, summary_draft, created_at').eq('record_id', r.id).order('id', { ascending: false }).limit(1).maybeSingle()),
  });
  const [draft, setDraft] = useState<RecordSummary | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [reup, setReup] = useState(false);
  useEffect(() => { setDraft(tr.data?.summary_draft ?? null); }, [tr.data?.id, tr.data?.summary_draft]);

  const summarize = async () => {
    setBusy('sum'); setErr(null);
    try { await fn('interview', { action: 'record_summary', record_id: r.id }); toast('AI 요약 초안을 만들었습니다'); }
    catch (e) { setErr(e); } finally { setBusy(null); onChange(); }
  };
  const upload = async (body: string, source: string) => {
    if (body.trim().length < 30) { setErr('기록이 너무 짧습니다 (30자 이상)'); return; }
    setBusy('up'); setErr(null);
    try {
      const { data: u } = await supabase.auth.getUser();
      const ins = await supabase.from('interview_transcripts').insert({ record_id: r.id, diagnosis_id: diag.id, body: body.trim(), source, uploaded_by: u.user?.id });
      if (ins.error) throw ins.error;
      const up = await supabase.from('interview_records').update({ status: 'uploaded', chars: body.trim().length }).eq('id', r.id);
      if (up.error) throw up.error;
      setText(''); onChange();
      void summarize();
    } catch (e) { setErr(e); setBusy(null); }
  };
  const pickFile = async (f: File | undefined) => { if (!f) return; try { await upload(await fileText(f), `file:${f.name}`); } catch (e) { setErr(e); } };
  const approve = async () => {
    if (!draft) return;
    setBusy('ok');
    const { error } = await supabase.from('interview_records').update({ summary: draft, status: 'done' }).eq('id', r.id);
    if (error) setErr(error); else { await supabase.from('interview_transcripts').update({ summary_draft: draft }).eq('id', tr.data!.id); toast('검수 완료 — 분석에 반영됩니다'); }
    setBusy(null); onChange();
  };
  const remove = async () => { if (!confirm(`${r.code} 인터뷰를 지울까요? 올린 기록도 함께 지워집니다.`)) return; await supabase.from('interview_records').delete().eq('id', r.id); onChange(); };

  const canUpload = isHcg || r.mode === 'written';
  const s = r.status === 'done' ? r.summary : draft;

  return (
    <aside className="rounded-2xl bg-white ring-1 ring-slate-200 flex flex-col overflow-hidden self-start">
      <div className="px-4 py-3 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-400 truncate">{r.code} · {TRACK_LABEL[r.track]} · {r.mode === 'visit' ? '방문 인터뷰' : '서면 인터뷰'}{r.scheduled_at ? ` · ${fmtDate(r.scheduled_at, true)}` : ''}</div>
          <div className="flex items-center gap-2"><span className="text-[10px] font-semibold text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">원문은 HCG만</span>{r.status !== 'done' && <button onClick={remove} className="text-slate-300 hover:text-rose-600" title="삭제"><Trash2 size={13} /></button>}</div>
        </div>
        <div className="text-[13.5px] font-bold mt-0.5">{r.label ?? r.code}</div>
      </div>
      <div className="p-4 space-y-3 text-[12px]">
        <ErrorBox error={err} />
        {r.mode === 'written' && r.status === 'planned' && (
          <div className="rounded-xl bg-amber-50/60 ring-1 ring-amber-200 p-3"><b className="text-amber-800">서면 인터뷰</b><div className="text-slate-600 mt-0.5">[서면 질문지 받기]로 질문지를 내려받아 대상자에게 보내고, 보냈으면 표시해 주세요.</div>
            <button onClick={async () => { await supabase.from('interview_records').update({ status: 'sent' }).eq('id', r.id); onChange(); }} className="mt-2 text-[11.5px] font-semibold ring-1 ring-amber-300 bg-white rounded-lg px-2.5 py-1">질문지 보냄</button></div>
        )}

        {(['planned', 'sent', 'failed', 'uploaded'].includes(r.status) || (isHcg && r.status === 'review' && reup)) && canUpload && (
          <div>
            <div className="text-[11px] font-semibold text-slate-500 mb-1.5">{r.status === 'review' ? '기록 다시 올리기' : r.mode === 'visit' ? '녹취록 · 메모 올리기' : '회수한 답변서 올리기'}</div>
            <textarea value={text} onChange={(e) => setText(e.target.value)} className={cx(inputCls, 'h-28 text-[12px]')} placeholder="텍스트를 붙여 넣거나, 아래에서 파일(txt·docx)을 고르세요" />
            <div className="flex gap-2 mt-2">
              <input ref={fileRef} type="file" accept=".txt,.md,.docx" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}><Upload size={12} />파일</Button>
              <Button size="sm" className="flex-1" loading={busy === 'up'} disabled={!text.trim()} onClick={() => upload(text, 'text')}>{isHcg ? '올리고 AI 요약' : '올리기'}</Button>
            </div>
            {r.status === 'failed' && <div className="text-[11px] text-rose-600 mt-1.5">{r.error} <button onClick={summarize} className="underline ml-1">다시 요약</button></div>}
            {r.status === 'uploaded' && <button onClick={summarize} className="mt-2 text-[11.5px] text-indigo-600 inline-flex items-center gap-1"><AiBot size={15} />elizax 요약 실행</button>}
          </div>
        )}
        {!canUpload && ['planned', 'sent'].includes(r.status) && <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 text-slate-600">HCG 컨설턴트가 방문 인터뷰를 진행한 뒤 녹취록을 올립니다.</div>}
        {(r.status === 'summarizing' || busy === 'sum') && <div className="rounded-xl bg-indigo-50 p-3 text-indigo-800 inline-flex items-center gap-2 w-full"><Loader2 size={14} className="animate-spin" />{isHcg ? 'AI가 요약하고 있습니다 (30초~1분)' : '기록을 정리하고 있습니다'}</div>}
        {!isHcg && r.status === 'review' && <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 text-slate-600"><b className="text-slate-800">HCG가 요약을 검수하고 있습니다.</b> 검수가 끝나면 익명 요약이 이곳에 보입니다.</div>}

        {s && (isHcg || r.status === 'done') && (
          <SummaryView s={s} edit={isHcg && r.status === 'review'} onEdit={setDraft} ai={isHcg ? (r.status === 'review' ? 'elizax 요약 초안 · 검수 전' : 'elizax 요약 · 검수 완료') : undefined} />
        )}
        {isHcg && s && <HcgNotes diagId={r.diagnosis_id} target="interview" targetId={r.id} label={`${r.code} ${r.label ?? ''}`.trim()} />}
        {isHcg && tr.data && (
          <div><button onClick={() => setShowRaw(!showRaw)} className="text-[11.5px] text-slate-500 underline">{showRaw ? '원문 닫기' : `원문 보기 · ${tr.data.body.length.toLocaleString()}자 · ${fmtTime(tr.data.created_at)}`}</button>
            {r.status === 'review' && !reup && <button onClick={() => setReup(true)} className="ml-3 text-[11.5px] text-slate-500 underline">기록 다시 올리기</button>}
            {showRaw && <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-[11.5px] bg-slate-50 rounded-lg p-3 font-sans">{tr.data.body}</pre>}</div>
        )}
      </div>
      {isHcg && r.status === 'review' && (
        <div className="p-3 border-t border-slate-100 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={summarize} loading={busy === 'sum'}>요약 다시 만들기</Button>
          <Button className="flex-[1.4] !bg-slate-900 hover:!bg-slate-800" onClick={approve} loading={busy === 'ok'}>검수 완료 · 분석에 반영</Button>
        </div>
      )}
    </aside>
  );
}

function SummaryView({ s, edit, onEdit, ai }: { s: RecordSummary; edit: boolean; onEdit: (s: RecordSummary) => void; ai?: string }) {
  const domains = useQuery({ queryKey: ['domains'], queryFn: () => q<Domain[]>(supabase.from('domains').select('*').order('sort')) });
  const dname = (id: string) => domains.data?.find((d) => d.id === id)?.name ?? id;
  return (
    <div className="space-y-3">
      {ai && <AiTag label={ai} />}
      <div className="rounded-xl bg-gradient-to-br from-violet-50 to-fuchsia-50 ring-1 ring-violet-100 p-3">
        <div className="text-[10.5px] font-semibold text-violet-600">한 줄 요약{edit && ' · 고칠 수 있습니다'}</div>
        {edit ? <textarea value={s.one_line} onChange={(e) => onEdit({ ...s, one_line: e.target.value })} className="w-full bg-transparent font-semibold mt-0.5 resize-none outline-none" rows={2} />
          : <div className="font-semibold mt-0.5">"{s.one_line}"</div>}
      </div>
      <div><div className="text-[11px] font-semibold text-slate-500 mb-1.5">영역별 핵심 의견</div>
        <div className="space-y-1.5">
          {s.key_points.map((k, i) => (
            <div key={i} className="flex gap-2 items-start">
              <span className="shrink-0 text-[10px] font-semibold bg-slate-100 text-slate-600 rounded px-1.5 py-0.5">{dname(k.domain)}</span>
              {edit ? <input value={k.point} onChange={(e) => onEdit({ ...s, key_points: s.key_points.map((x, j) => (j === i ? { ...x, point: e.target.value } : x)) })} className="flex-1 min-w-0 border-b border-dashed border-slate-200 outline-none focus:border-indigo-400" />
                : <span className="flex-1">{k.point}{k.quote && <span className="block text-[11px] text-slate-500 mt-0.5">“{k.quote}”</span>}</span>}
              <span className={cx('font-bold', TONE[k.tone ?? ''] ?? 'text-slate-400')}>{SIGN[k.tone ?? ''] ?? ''}</span>
              {edit && <button onClick={() => onEdit({ ...s, key_points: s.key_points.filter((_, j) => j !== i) })} className="text-slate-300 hover:text-rose-500"><X size={12} /></button>}
            </div>
          ))}
        </div>
      </div>
      {!!s.themes?.length && <div className="flex flex-wrap gap-1">{s.themes.map((t) => <Pill key={t}>{t}</Pill>)}</div>}
      {edit && !!s.masked?.length && (
        <div className="rounded-xl ring-1 ring-amber-200 bg-amber-50/60 p-2.5 text-[11.5px]"><b className="text-amber-800">익명화 확인 {s.masked.length}건</b>
          {s.masked.map((m, i) => <div key={i} className="text-slate-600">"{m.from}" → <b>"{m.to}"</b></div>)}</div>
      )}
      {edit && !!s.missed?.length && (
        <div className="rounded-xl ring-1 ring-slate-200 p-2.5 text-[11.5px]"><b className="text-slate-700">답이 나오지 않은 질문 {s.missed.length}</b>
          {s.missed.map((m, i) => <div key={i} className="text-slate-500">· {m}</div>)}<div className="text-slate-400 mt-1">다른 인터뷰에서 보완하세요.</div></div>
      )}
    </div>
  );
}

/** 보조 수단: 링크로 받는 AI 채팅 인터뷰 (기존 기능) */
function AiInvites() {
  const { diag } = useRoom();
  const toast = useToast();
  const qc = useQueryClient();
  const inv = useInvites(diag.id);
  const [open, setOpen] = useState(false);
  const [track, setTrack] = useState<Track>('staff');
  const [label, setLabel] = useState('');
  const add = async () => {
    if (!label.trim()) return;
    await supabase.from('interview_invites').insert({ diagnosis_id: diag.id, track, label: label.trim() });
    setLabel(''); qc.invalidateQueries({ queryKey: ['invites', diag.id] });
  };
  const n = inv.data?.length ?? 0;
  return (
    <div className="rounded-2xl bg-white/70 ring-1 ring-slate-200">
      <button onClick={() => setOpen(!open)} className="w-full px-4 py-3 flex items-center justify-between text-[12.5px]">
        <span><b>AI 채팅 인터뷰</b> <span className="text-slate-500">— 선택 · 링크로 대상자가 편한 시간에 AI와 인터뷰 {n ? `(${n}건)` : ''}</span></span><ChevronDown size={14} className={cx('transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2 text-[12.5px]">
          <div className="flex gap-1.5">
            {TRACKS.map(([t, nm]) => <button key={t} onClick={() => setTrack(t)} className={cx('text-[11.5px] rounded-lg px-2.5 py-1 border', track === t ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold' : 'border-slate-200')}>{nm}</button>)}
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="역할 (예: 영업팀 대리)" className={cx(inputCls, '!py-1 flex-1')} />
            <Button size="sm" onClick={add}>링크 만들기</Button>
          </div>
          {(inv.data ?? []).map((i) => (
            <div key={i.id} className="flex items-center gap-2 rounded-lg ring-1 ring-slate-100 px-3 py-1.5">
              <Pill tone="slate">{TRACK_LABEL[i.track]}</Pill><span className="flex-1 truncate">{i.label}</span>
              <Pill tone={i.status === 'done' ? 'emerald' : i.status === 'started' ? 'amber' : 'slate'}>{i.status === 'done' ? '완료' : i.status === 'started' ? '진행 중' : '대기'}</Pill>
              <button className="text-slate-400 hover:text-slate-700" title="링크 복사" onClick={() => { void navigator.clipboard.writeText(`${window.location.origin}/i/${i.token}`); toast('인터뷰 링크를 복사했습니다'); }}><Copy size={13} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
