import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { supabase, q } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { RoomMessage } from '../../lib/types';
import { useSession } from '../../state/session';

export function useMessages(diagId: string) {
  return useQuery({
    queryKey: ['rmsg', diagId], refetchInterval: 15000,
    queryFn: () => q<RoomMessage[]>(supabase.from('room_messages').select('*').eq('diagnosis_id', diagId).order('created_at').limit(300)),
  });
}

/** 스레드에 시스템·요청 메시지 남기기 (자료 보완 요청 등) */
export async function postMessage(diagId: string, body: string, kind: RoomMessage['kind'] = 'msg', ref: RoomMessage['ref'] = null) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from('room_messages').insert({ diagnosis_id: diagId, user_id: data.user.id, kind, body, ref });
}

const REF_LABEL: Record<string, string> = { doc_request: '자료', interview: '인터뷰', issue: '이슈' };

/** 고객 ↔ HCG 요청·대화 */
export function Thread({ diagId, className, compact }: { diagId: string; className?: string; compact?: boolean }) {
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
  const [filter, setFilter] = useState<'all' | 'open'>('all');
  const box = useRef<HTMLDivElement>(null);
  const list = (msgs.data ?? []).filter((m) => filter === 'all' || (m.kind === 'request' && !m.resolved));
  const openN = (msgs.data ?? []).filter((m) => m.kind === 'request' && !m.resolved).length;

  // 스레드 안에서만 맨 아래로 (scrollIntoView 는 바깥 화면까지 끌어내려서 쓰지 않는다)
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs.data?.length, filter]);

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    await postMessage(diagId, t);
    qc.invalidateQueries({ queryKey: ['rmsg', diagId] });
  };
  const resolve = async (id: number) => {
    await supabase.from('room_messages').update({ resolved: true }).eq('id', id);
    qc.invalidateQueries({ queryKey: ['rmsg', diagId] });
  };

  return (
    <aside className={cx('rounded-2xl bg-white ring-1 ring-slate-200 flex flex-col overflow-hidden', className)}>
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
        <div className="text-[13px] font-bold">요청 · 대화</div>
        <div className="flex gap-1 text-[11px]">
          <button onClick={() => setFilter('all')} className={cx('px-2 py-0.5 rounded-full', filter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-500')}>전체</button>
          <button onClick={() => setFilter('open')} className={cx('px-2 py-0.5 rounded-full', filter === 'open' ? 'bg-slate-900 text-white' : 'text-slate-500')}>열린 요청 {openN}</button>
        </div>
      </div>
      <div ref={box} className={cx('flex-1 overflow-y-auto p-4 space-y-3.5 text-[12.5px]', compact ? 'max-h-72' : 'min-h-[18rem]')}>
        {!list.length && <div className="text-center text-slate-400 text-[12px] py-8">{filter === 'open' ? '열린 요청이 없습니다' : '아직 대화가 없습니다. 궁금한 점을 남겨 주세요.'}</div>}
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
              <span className={cx('w-7 h-7 shrink-0 rounded-full text-white text-[11px] font-bold flex items-center justify-center', hcg ? 'bg-amber-500' : 'bg-indigo-500')}>{(p?.name ?? '?').charAt(0)}</span>
              <div className={cx('min-w-0 max-w-[85%]', mine && 'text-right')}>
                <div className="text-[11px] text-slate-500"><b className="text-slate-800">{p?.name ?? '…'}</b> {hcg ? 'HCG' : ''} · {fmtTime(m.created_at).slice(5)}</div>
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
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="메시지 남기기 (Enter 보내기 · Shift+Enter 줄바꿈)"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
            className="flex-1 resize-none text-[12.5px] outline-none max-h-28 bg-transparent" />
          <button onClick={send} disabled={!text.trim()} className="shrink-0 text-white grad-btn rounded-md p-1.5 disabled:opacity-40"><Send size={13} /></button>
        </div>
      </div>
    </aside>
  );
}
