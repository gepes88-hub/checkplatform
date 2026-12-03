import { useRef, useState, type DragEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Paperclip, Plus, RotateCw } from 'lucide-react';
import { supabase, q, fn } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { Checkpoint, Doc, DocRequest, DocReqStatus } from '../../lib/types';
import { useRoom } from '../../components/secure/SecureRoom';
import { postMessage } from '../../components/secure/Thread';
import { HcgNotes } from '../../components/secure/HcgNotes';
import { AiBot } from '../../components/AiMark';
import { useDocRequests } from '../../lib/useJourney';
import { Button, ErrorBox, Modal, inputCls, useToast } from '../../components/ui';

const ST: Record<DocReqStatus, [string, string]> = {
  requested: ['미제출', 'bg-slate-100 text-slate-500'], uploaded: ['검토 중', 'bg-violet-50 text-violet-700'],
  done: ['확인 완료', 'bg-emerald-50 text-emerald-700'], revise: ['보완 요청', 'bg-rose-50 text-rose-700'], na: ['해당 없음', 'bg-slate-100 text-slate-400'],
};
const CATS = ['규정', '조직', '데이터', '기타'] as const;
const EXTRACTABLE = /\.(pdf|docx|txt|md|csv)$/i;

async function readText(file: File): Promise<string | null> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.txt') || name.endsWith('.md') || name.endsWith('.csv')) return await file.text();
  if (name.endsWith('.docx')) {
    const mammoth = await import('mammoth');
    return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  }
  return null; // PDF는 서버에서 AI가 직접 읽는다. 엑셀·한글 등은 원본만 보관
}

export default function RoomDocuments() {
  const { diag, isHcg } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const inp = useRef<HTMLInputElement>(null);
  const reqs = useDocRequests(diag.id);
  const docs = useQuery({ queryKey: ['docs', diag.id], queryFn: () => q<Doc[]>(supabase.from('documents').select('*').eq('diagnosis_id', diag.id).order('created_at')), refetchInterval: (qq) => ((qq.state.data as Doc[] | undefined)?.some((d) => d.status === 'extracting') ? 4000 : false) });
  const cps = useQuery({ queryKey: ['cps'], queryFn: () => q<Checkpoint[]>(supabase.from('checkpoints').select('*').order('sort')), enabled: isHcg });
  const cpText = new Map((cps.data ?? []).map((c) => [c.id, c]));
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [drag, setDrag] = useState(false);
  const [revise, setRevise] = useState<DocRequest | null>(null);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [nw, setNw] = useState({ title: '', category: '기타' as DocRequest['category'], note: '' });

  const list = reqs.data ?? [];
  const cur = list.find((r) => r.id === sel) ?? list.find((r) => r.status === 'revise') ?? list.find((r) => r.status === 'requested') ?? list[0];
  const filesOf = (rid: string) => (docs.data ?? []).filter((d) => d.request_id === rid);
  const loose = (docs.data ?? []).filter((d) => !d.request_id || !list.some((r) => r.id === d.request_id));
  const refresh = () => { qc.invalidateQueries({ queryKey: ['docs', diag.id] }); qc.invalidateQueries({ queryKey: ['docreq', diag.id] }); qc.invalidateQueries({ queryKey: ['mat', diag.id] }); };
  const count = (s: DocReqStatus) => list.filter((r) => r.status === s).length;

  const extract = async (id: string) => { try { await fn('doc-extract', { document_id: id }); } catch (e) { setErr(e); } refresh(); };

  const upload = async (files: FileList | File[] | null, req: DocRequest | undefined) => {
    if (!files || !('length' in files) || !files.length) return;
    setBusy(true); setErr(null);
    try {
      for (const f of Array.from(files)) {
        if (f.size > 20 * 1024 * 1024) throw new Error(`${f.name}: 20MB 이하만 올릴 수 있습니다`);
        const text = await readText(f).catch(() => null);
        const path = `${diag.id}/${crypto.randomUUID()}-${f.name.replace(/[^\w.가-힣-]/g, '_')}`;
        const up = await supabase.storage.from('diag-docs').upload(path, f, { contentType: f.type || undefined });
        if (up.error) throw up.error;
        const row = await q<Doc>(supabase.from('documents').insert({ diagnosis_id: diag.id, request_id: req?.id ?? null, name: f.name, path, mime: f.type, text_content: text }).select().single());
        if (EXTRACTABLE.test(f.name) && req?.category !== '데이터') void extract(row.id);
      }
      if (req && (req.status === 'requested' || req.status === 'revise')) {
        await supabase.from('doc_requests').update({ status: 'uploaded', updated_at: new Date().toISOString() }).eq('id', req.id);
        if (req.status === 'revise') await postMessage(diag.id, `${req.title} — 보완 자료를 다시 올렸습니다.`, 'msg', { type: 'doc_request', id: req.id, title: req.title });
      }
      toast(req ? `${req.title}에 올렸습니다` : '기타 자료로 올렸습니다');
      refresh();
    } catch (e) { setErr(e); } finally { setBusy(false); if (inp.current) inp.current.value = ''; }
  };

  const setStatus = async (r: DocRequest, status: DocReqStatus, hcg_note?: string) => {
    await supabase.from('doc_requests').update({ status, hcg_note: hcg_note ?? r.hcg_note, updated_at: new Date().toISOString() }).eq('id', r.id);
    if (status === 'revise') await postMessage(diag.id, hcg_note || '자료 보완을 부탁드립니다.', 'request', { type: 'doc_request', id: r.id, title: r.title });
    refresh();
  };
  const addReq = async () => {
    if (!nw.title.trim()) return;
    const { data, error } = await supabase.from('doc_requests').insert({ diagnosis_id: diag.id, title: nw.title.trim(), category: nw.category, note: nw.note || null, sort: (list.at(-1)?.sort ?? 0) + 1 }).select().single();
    if (error) { setErr(error); return; }
    await postMessage(diag.id, `추가 자료를 요청드립니다: ${nw.title.trim()}${nw.note ? ` — ${nw.note}` : ''}`, 'request', { type: 'doc_request', id: data.id, title: nw.title.trim() });
    setAdding(false); setNw({ title: '', category: '기타', note: '' }); refresh();
  };
  const download = async (d: Doc) => {
    if (d.path.startsWith('seed/')) {
      // 데모 시드 자료는 저장소 파일 없이 본문만 있다 → 본문으로 내려받기
      const { data: row } = await supabase.from('documents').select('text_content').eq('id', d.id).single();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + (row?.text_content ?? '')], { type: (d.mime || 'text/plain') + ';charset=utf-8' }));
      a.download = d.name; a.click();
      return;
    }
    const { data } = await supabase.storage.from('diag-docs').createSignedUrl(d.path, 60);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); void upload(Array.from(e.dataTransfer.files), cur); };

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_360px] gap-4">
      <div className="min-w-0 flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-[18px] font-bold">진단에 필요한 자료 {list.length}건</h2>
            <p className="text-[12.5px] text-slate-500 mt-0.5">선택한 진단에 맞춰 HCG가 목록을 만들었습니다. 행을 고르고 파일을 올리거나, 오른쪽 칸에 끌어다 놓으세요.</p>
          </div>
          <div className="flex gap-1.5 text-[11.5px] flex-wrap">
            <span className="rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-1 font-semibold">확인 완료 {count('done')}</span>
            <span className="rounded-full bg-violet-50 text-violet-700 px-2.5 py-1 font-semibold">검토 중 {count('uploaded')}</span>
            <span className="rounded-full bg-rose-50 text-rose-700 px-2.5 py-1 font-semibold">보완 {count('revise')}</span>
            <span className="rounded-full bg-slate-100 text-slate-600 px-2.5 py-1 font-semibold">미제출 {count('requested')}</span>
          </div>
        </div>
        <ErrorBox error={err} />
        <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden">
          <div className="hidden md:grid grid-cols-[44px_minmax(0,1.5fr)_minmax(0,1fr)_92px_minmax(0,140px)] gap-3 px-4 py-2.5 text-[11px] font-semibold text-slate-400 border-b border-slate-100"><span>구분</span><span>요청 자료</span><span>올린 파일</span><span>상태</span><span>HCG 확인</span></div>
          {!list.length && <div className="p-8 text-center text-[12.5px] text-slate-500">{reqs.isLoading ? '불러오는 중…' : '자료 요청 목록이 아직 없습니다.'}</div>}
          {list.map((r) => {
            const fs = filesOf(r.id);
            return (
              <button key={r.id} onClick={() => setSel(r.id)} className={cx('w-full text-left grid md:grid-cols-[44px_minmax(0,1.5fr)_minmax(0,1fr)_92px_minmax(0,140px)] gap-x-3 gap-y-1 items-center px-4 py-2.5 border-b border-slate-50 text-[12.5px]', cur?.id === r.id ? 'bg-sky-50/70 ring-1 ring-inset ring-sky-200' : 'hover:bg-slate-50')}>
                <span className="text-[10.5px] font-semibold text-slate-400">{r.category}</span>
                <span className="min-w-0"><span className="font-medium block truncate">{r.title}</span>{r.note && <span className="block text-[11px] text-slate-400 truncate">{r.note}</span>}</span>
                <span className="truncate text-slate-600">{fs.length ? <><Paperclip size={12} className="inline mr-1 text-slate-400" />{fs[fs.length - 1].name}{fs.length > 1 && <span className="text-slate-400"> 외 {fs.length - 1}</span>}</> : <span className="text-[11px] text-slate-300 rounded-md border border-dashed border-slate-300 px-2 py-0.5">+ 파일 올리기</span>}</span>
                <span><span className={cx('text-[10.5px] font-semibold rounded-full px-2 py-0.5', ST[r.status][1])}>{ST[r.status][0]}</span></span>
                <span className="text-[11px] text-slate-500 truncate">{r.status === 'revise' ? r.hcg_note : r.status === 'done' ? '확인 완료' : r.status === 'uploaded' ? 'HCG 검토 대기' : ''}</span>
              </button>
            );
          })}
          {loose.length > 0 && (
            <div className="px-4 py-3 text-[12px] bg-slate-50/60">
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">목록 밖에서 올린 자료 {loose.length}건</div>
              <div className="flex flex-wrap gap-1.5">{loose.map((d) => <button key={d.id} onClick={() => download(d)} className="rounded-md bg-white ring-1 ring-slate-200 px-2 py-1 text-[11.5px] hover:ring-indigo-300"><Paperclip size={11} className="inline mr-1" />{d.name}</button>)}</div>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          {isHcg && <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><Plus size={13} />자료 추가 요청</Button>}
          <Button variant="ghost" size="sm" onClick={() => { setSel(null); inp.current?.click(); }}>목록에 없는 자료 올리기</Button>
        </div>
      </div>

      <aside className="flex flex-col gap-3">
        <input ref={inp} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files, sel ? cur : undefined)} />
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop} onClick={() => inp.current?.click()}
          className={cx('rounded-2xl border-2 border-dashed p-4 text-center cursor-pointer transition', drag ? 'border-indigo-400 bg-indigo-50' : 'border-sky-300 bg-sky-50/60 hover:bg-sky-50')}>
          {busy ? <div className="text-[13px] font-bold text-sky-800 inline-flex items-center gap-2"><Loader2 size={15} className="animate-spin" />올리는 중…</div>
            : <><div className="text-[13px] font-bold text-sky-800 inline-flex items-center gap-1.5"><FileUp size={15} />{cur ? `‘${cur.title}’에 올리기` : '파일 올리기'}</div>
              <div className="text-[11.5px] text-sky-700/80 mt-1">끌어다 놓거나 눌러서 선택 · 20MB 이하<br />PDF · Word · 엑셀 · 한글 · 이미지 모두 올릴 수 있습니다</div></>}
        </div>

        {cur && (
          <div className="rounded-2xl bg-white ring-1 ring-slate-200 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              <div className="text-[11px] text-slate-400">선택한 자료 · {cur.category}</div>
              <div className="text-[13.5px] font-bold">{cur.title}</div>
              {cur.note && <div className="text-[11.5px] text-slate-500">{cur.note}</div>}
            </div>
            <div className="p-4 space-y-3 text-[12px]">
              {cur.status === 'revise' && <div className="rounded-lg ring-1 ring-rose-200 bg-rose-50/60 px-3 py-2"><b className="text-rose-700">보완 요청</b> <span className="text-slate-700">{cur.hcg_note}</span></div>}
              {filesOf(cur.id).map((d) => (
                <div key={d.id} className="rounded-xl ring-1 ring-slate-200 p-3">
                  <div className="flex items-center gap-2">
                    <Paperclip size={13} className="text-slate-400 shrink-0" /><span className="font-semibold truncate flex-1">{d.name}</span>
                    <button onClick={() => download(d)} className="text-slate-400 hover:text-slate-700" title="내려받기"><Download size={13} /></button>
                  </div>
                  <div className="text-[10.5px] text-slate-400 mt-0.5">{fmtTime(d.created_at)}</div>
                  {isHcg ? <DocCheck d={d} cpText={cpText} onRetry={() => extract(d.id)} /> : null}
                  {isHcg && <HcgNotes diagId={diag.id} target="document" targetId={d.id} label={`${cur.title} · ${d.name}`} className="mt-2" />}
                </div>
              ))}
              {!filesOf(cur.id).length && <div className="text-slate-400">아직 올린 파일이 없습니다.</div>}

              {!isHcg && cur.status === 'uploaded' && <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 text-slate-600"><b className="text-slate-800">HCG가 검토하고 있습니다.</b> 보완이 필요하면 여기와 요청·대화에 알려 드립니다.</div>}
              {!isHcg && cur.status === 'requested' && <button onClick={() => setStatus(cur, 'na')} className="text-[11.5px] text-slate-500 underline">우리 회사에는 해당 자료가 없습니다</button>}

              {isHcg && (
                <div className="flex gap-1.5 pt-1">
                  <button onClick={() => setStatus(cur, 'done')} className="flex-1 text-[11.5px] font-semibold text-white bg-slate-900 rounded-lg py-1.5">확인 완료</button>
                  <button onClick={() => { setRevise(cur); setNote(cur.hcg_note ?? ''); }} className="flex-1 text-[11.5px] font-semibold text-rose-600 ring-1 ring-rose-200 rounded-lg py-1.5">보완 요청</button>
                  {cur.status !== 'requested' && <button onClick={() => setStatus(cur, 'requested')} className="text-[11.5px] text-slate-500 ring-1 ring-slate-200 rounded-lg px-2 py-1.5" title="미제출로 되돌리기">↺</button>}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      <Modal open={Boolean(revise)} onClose={() => setRevise(null)} title={`보완 요청 · ${revise?.title ?? ''}`}>
        <div className="space-y-3">
          <textarea className={cx(inputCls, 'h-24')} value={note} onChange={(e) => setNote(e.target.value)} placeholder="무엇이 빠졌는지 적어 주세요 (예: 개인별 지급률 열이 빠져 있습니다)" />
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setRevise(null)}>취소</Button><Button onClick={async () => { if (revise) await setStatus(revise, 'revise', note); setRevise(null); }}>요청 보내기</Button></div>
        </div>
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title="자료 추가 요청">
        <div className="space-y-3">
          <input className={inputCls} value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} placeholder="자료 이름 (예: 2024 임금협약서)" />
          <div className="flex gap-1.5">{CATS.map((c) => <button key={c} onClick={() => setNw({ ...nw, category: c })} className={cx('flex-1 text-sm rounded-lg py-1.5 border', nw.category === c ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold' : 'border-slate-200')}>{c}</button>)}</div>
          <input className={inputCls} value={nw.note} onChange={(e) => setNw({ ...nw, note: e.target.value })} placeholder="설명 (선택)" />
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setAdding(false)}>취소</Button><Button onClick={addReq}>요청하기</Button></div>
        </div>
      </Modal>
    </div>
  );
}

function DocCheck({ d, cpText, onRetry }: { d: Doc; cpText: Map<string, Checkpoint>; onRetry: () => void }) {
  if (d.status === 'extracting') return <div className="mt-2 text-[11.5px] text-violet-700 inline-flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" />문서 점검 중</div>;
  if (d.status === 'failed') return <div className="mt-2 text-[11.5px] text-rose-600 flex items-center gap-2">{d.error}<button onClick={onRetry} className="text-slate-500"><RotateCw size={12} /></button></div>;
  if (d.status !== 'done' || !d.extracted) return EXTRACTABLE.test(d.name) ? <button onClick={onRetry} className="mt-2 text-[11.5px] text-indigo-600 inline-flex items-center gap-1"><AiBot size={15} />elizax 점검 실행</button> : <div className="mt-2 text-[11px] text-slate-400">원본 보관 (AI 점검 대상 아님)</div>;
  const e = d.extracted;
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between"><span className="text-[11.5px] font-bold text-slate-700 inline-flex items-center gap-1"><AiBot size={16} />elizax 문서 점검 <span className="ml-1 text-[10px] font-semibold text-violet-700 bg-violet-50 rounded px-1.5 py-0.5">HCG만 보임</span></span><span className="text-[10.5px] text-slate-400">{e.doc_type}</span></div>
      {e.summary && <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed">{e.summary}</p>}
      <ul className="mt-1.5 space-y-1">
        {(e.checkpoints ?? []).map((c) => (
          <li key={c.id} className="flex gap-1.5 text-[11.5px]">{c.status === 'ok' ? <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-px" /> : <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-px" />}<span><b>{cpText.get(c.id)?.text ?? c.id}</b><span className="block text-slate-500">{c.note}</span></span></li>
        ))}
      </ul>
      {!!e.risks?.length && <div className="mt-1.5 text-[11px] rounded-lg bg-rose-50 text-rose-800 px-2.5 py-1.5">리스크: {e.risks.join(' · ')}</div>}
    </div>
  );
}
