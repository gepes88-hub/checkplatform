import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { MessagesSquare, PanelRightClose, Send } from 'lucide-react';
import { supabase, q } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { RoomMessage } from '../../lib/types';
import { useSession } from '../../state/session';
import { TAG_LABEL, tagFromPath } from '../../lib/journey';
import { useRoom } from './SecureRoom';

export function useMessages(diagId: string) {
  return useQuery({
    queryKey: ['rmsg', diagId], refetchInterval: 15000,
    queryFn: () => q<RoomMessage[]>(supabase.from('room_messages').select('*').eq('diagnosis_id', diagId).order('created_at').limit(300)),
  });
}

/** 스레드에 메시지 남기기. 태그를 주지 않으면 지금 보고 있는 화면(단계)이 태그가 된다 */
export async function postMessage(diagId: string, body: string, kind: RoomMessage['kind'] = 'msg', ref: RoomMessage['ref'] = null, tag?: string) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from('room_messages').insert({ diagnosis_id: diagId, user_id: data.user.id, kind, body, ref, tag: tag ?? tagFromPath() });
}

const REF_LABEL: Record<string, string> = { doc_request: '자료', interview: '인터뷰', issue: '이슈' };
const TAG_TONE: Record<string, string> = { kickoff: 'bg-sky-50 text-sky-700', design: 'bg-teal-50 text-teal-700', survey: 'bg-violet-50 text-violet-700', stats: 'bg-violet-50 text-violet-700', interviews: 'bg-fuchsia-50 text-fuchsia-700', analysis: 'bg-amber-50 text-amber-800', report: 'bg-emerald-50 text-emerald-700' };

/** 고객 ↔ HCG 요청·대화. 오른쪽에 붙어 있는 패널로 쓴다 (docked). 쓰는 화면의 태그가 자동으로 붙는다 */
export function Thread({ diagId, className, compact, onCollapse }: { diagId: string; className?: string; compact?: boolean; onCollapse?: () => void }) {
  const loc = useLocation();
  const here = tagFromPath(loc.pathname);
  const consultant = useRoom().diag.settings.consultant;   // 진단별 담당 컨설턴트 표시 (이름·사진)
  const { profile } = useSession();
  const qc = useQueryClient();
  const msgs = useMessages(diagId);
  const people = useQuery({
    queryKey: ['rpeople', diagId, msgs.data?.length ?? 0],
    queryFn: () => q<{ id: string; name: string; is_hcg: boolean }[]>(supabase.rpc('room_people', { p_diag: diagId })),
    enabled: Boolean(msgs.data?.length),
  });
  const who = new Map((people.data ?? []).map((p) => [p.id, p]));
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<string>('all');   // all | open | 태그
  const box = useRef<HTMLDivElement>(null);
  const all = msgs.data ?? [];
  const list = all.filter((m) => filter === 'all' || (filter === 'open' ? m.kind === 'request' && !m.resolved : (m.tag ?? 'home') === filter));
  const openN = all.filter((m) => m.kind === 'request' && !m.resolved).length;
  const tags = Object.keys(TAG_LABEL).map((t) => [t, all.filter((m) => (m.tag ?? 'home') === t).length] as const).filter(([t, n]) => n > 0 || t === here);

  // 스레드 안에서만 맨 아래로 (scrollIntoView 는 바깥 화면까지 끌어내려서 쓰지 않는다)
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.data?.length, filter]);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    await postMessage(diagId, t, 'msg', null, here);
    qc.invalidateQueries({ queryKey: ['rmsg', diagId] });
  };
  const resolve = async (id: number) => {
    await supabase.from('room_messages').update({ resolved: true }).eq('id', id);
    qc.invalidateQueries({ queryKey: ['rmsg', diagId] });
  };

  return (
    <aside className={cx('rounded-2xl bg-white ring-1 ring-slate-200 flex flex-col overflow-hidden', className)}>
      <div className="px-4 pt-3 pb-2 border-b border-slate-100">
        <div className="flex items-center justify-between">
          <div className="text-[13px] font-bold inline-flex items-center gap-1.5"><MessagesSquare size={15} className="text-indigo-500" />요청 · 대화</div>
          <div className="flex items-center gap-1 text-[11px]">
            <button onClick={() => setFilter('all')} className={cx('px-2 py-0.5 rounded-full', filter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100')}>전체</button>
            <button onClick={() => setFilter('open')} className={cx('px-2 py-0.5 rounded-full', filter === 'open' ? 'bg-slate-900 text-white' : openN ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-500 hover:bg-slate-100')}>열린 요청 {openN}</button>
            {onCollapse && <button onClick={onCollapse} title="대화창 접기" className="ml-1 w-6 h-6 rounded-md inline-flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"><PanelRightClose size={15} /></button>}
          </div>
        </div>
        <div className="mt-2 flex gap-1 overflow-x-auto no-scrollbar text-[10.5px]">
          {tags.map(([t, n]) => (
            <button key={t} onClick={() => setFilter(filter === t ? 'all' : t)} className={cx('shrink-0 rounded-full px-2 py-0.5 ring-1', filter === t ? 'bg-indigo-600 text-white ring-indigo-600' : t === here ? 'ring-indigo-200 text-indigo-700 bg-indigo-50/60' : 'ring-slate-200 text-slate-500 hover:bg-slate-50')}>
              #{TAG_LABEL[t]}{n ? ` ${n}` : ''}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className={cx('flex-1 overflow-y-auto p-4 space-y-3.5 text-[12.5px]', compact ? 'max-h-72' : 'min-h-[18rem]')}>
        {!list.length && <div className="text-center text-slate-400 text-[12px] py-8">{filter === 'open' ? '열린 요청이 없습니다' : filter !== 'all' ? `#${TAG_LABEL[filter]} 대화가 아직 없습니다` : '아직 대화가 없습니다. 궁금한 점을 남겨 주세요.'}</div>}
        {list.map((m) => {
          if (m.kind === 'system') return (
            <div key={m.id} className="rounded-lg bg-violet-50 ring-1 ring-violet-100 px-3 py-2 text-[11.5px] text-violet-800"><span className="text-violet-400 mr-1.5 mono text-[10px]">{fmtTime(m.created_at).slice(5)}</span>{m.body}</div>
          );
          // 계정 없이 남긴 고객 메시지(데모·이관 데이터)는 "[이름 · 소속] 본문" 형식
          const tag = !m.user_id ? /^\[([^\]]+)\]\s*/.exec(m.body) : null;
          const p = m.user_id ? who.get(m.user_id) : tag ? { id: '', name: tag[1], is_hcg: false } : undefined;
          const body = tag ? m.body.slice(tag[0].length) : m.body;
          const mine = Boolean(m.user_id) && m.user_id === profile?.id;
          const hcg = p?.is_hcg;
          return (
            <div key={m.id} className={cx('flex gap-2.5', mine && 'flex-row-reverse')}>
              {hcg && consultant?.photo ? <img src={consultant.photo} alt="" className="w-7 h-7 shrink-0 rounded-full object-cover" />
                : <span className={cx('w-7 h-7 shrink-0 rounded-full text-white text-[11px] font-bold flex items-center justify-center', hcg ? 'bg-amber-500' : 'bg-indigo-500')}>{(p?.name ?? '?').charAt(0)}</span>}
              <div className={cx('min-w-0 max-w-[85%]', mine && 'text-right')}>
                <div className="text-[11px] text-slate-500"><b className="text-slate-800">{hcg && consultant ? `HCG ${consultant.name}` : p?.name ?? '…'}</b> {hcg && !consultant ? 'HCG' : ''} · {fmtTime(m.created_at).slice(5)}
                  {m.tag && m.tag !== 'home' && filter !== m.tag && <span className={cx('ml-1.5 rounded px-1 py-px text-[9.5px] font-semibold', TAG_TONE[m.tag] ?? 'bg-slate-100 text-slate-500')}>#{TAG_LABEL[m.tag] ?? m.tag}</span>}</div>
                <div className={cx('mt-1 inline-block text-left rounded-xl px-3 py-2 whitespace-pre-wrap break-words', mine ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-slate-100 rounded-tl-sm')}>{body}</div>
                {m.ref && (
                  <div className={cx('mt-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] flex items-center gap-2 text-left', m.kind === 'request' && !m.resolved ? 'ring-1 ring-rose-200 bg-rose-50/60' : 'ring-1 ring-slate-200')}>
                    <span className={cx('font-bold shrink-0', m.kind === 'request' ? 'text-rose-600' : 'text-indigo-600')}>{m.kind === 'request' ? (m.resolved ? '처리됨' : '요청') : REF_LABEL[m.ref.type] ?? '참고'}</span>
                    <span className="truncate">{m.ref.title}</span>
                    {m.kind === 'request' && !m.resolved && <button onClick={() => resolve(m.id)} className="ml-auto shrink-0 text-[11px] text-slate-500 hover:text-slate-900">처리 완료</button>}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="p-3 border-t border-slate-100">
        <div className="rounded-xl ring-1 ring-slate-200 focus-within:ring-indigo-400 flex items-end gap-2 px-3 py-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder={`#${TAG_LABEL[here] ?? '홈'} 에 메시지 남기기 (Enter 보내기)`}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
            className="flex-1 resize-none text-[12.5px] outline-none max-h-28 bg-transparent" />
          <button onClick={send} disabled={!text.trim()} className="shrink-0 text-white grad-btn rounded-md p-1.5 disabled:opacity-40"><Send size={13} /></button>
        </div>
      </div>
    </aside>
  );
}
