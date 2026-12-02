import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Trash2 } from 'lucide-react';
import { supabase, q } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { HcgNote, NoteTarget } from '../../lib/types';
import { useSession } from '../../state/session';

// 컨설턴트 메모 — HCG만 읽고 쓴다(고객에게는 보이지 않음). 자료 점검·인터뷰 요약 옆에 달고, 분석 화면에서 모아 본다.
export function useHcgNotes(diagId: string, enabled = true) {
  return useQuery({ queryKey: ['hnotes', diagId], enabled, queryFn: () => q<HcgNote[]>(supabase.from('hcg_notes').select('*').eq('diagnosis_id', diagId).order('created_at')) });
}

export const NOTE_LABEL: Record<NoteTarget, string> = { document: '자료', interview: '인터뷰', kickoff: '킥오프', survey: '설문', issue: '이슈', general: '일반' };

/** 특정 대상(자료·인터뷰 등)에 붙는 메모 칸 */
export function HcgNotes({ diagId, target, targetId, label, className }: { diagId: string; target: NoteTarget; targetId: string; label: string; className?: string }) {
  const { profile } = useSession();
  const qc = useQueryClient();
  const notes = useHcgNotes(diagId, Boolean(profile?.is_hcg));
  const mine = (notes.data ?? []).filter((n) => n.target_type === target && n.target_id === targetId);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!profile?.is_hcg) return null;

  const add = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    await supabase.from('hcg_notes').insert({ diagnosis_id: diagId, target_type: target, target_id: targetId, target_label: label, body, author: profile.id });
    setText(''); setBusy(false);
    qc.invalidateQueries({ queryKey: ['hnotes', diagId] });
  };
  const del = async (id: string) => {
    await supabase.from('hcg_notes').delete().eq('id', id);
    qc.invalidateQueries({ queryKey: ['hnotes', diagId] });
  };

  return (
    <div className={cx('rounded-xl bg-amber-50/60 ring-1 ring-amber-200 p-2.5', className)}>
      <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-amber-800"><Lock size={11} />컨설턴트 의견 <span className="font-normal text-amber-700/80">고객에게 보이지 않습니다</span></div>
      {mine.map((n) => (
        <div key={n.id} className="group mt-1.5 text-[11.5px] text-slate-700 flex gap-1.5">
          <span className="flex-1 whitespace-pre-wrap">{n.body}<span className="ml-1.5 text-[10px] text-slate-400">{fmtTime(n.created_at).slice(5)}</span></span>
          <button onClick={() => del(n.id)} className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 shrink-0" title="지우기"><Trash2 size={11} /></button>
        </div>
      ))}
      <div className="mt-1.5 flex gap-1.5 items-end">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="AI 결과에 대한 판단, 확인할 점을 적어 두세요"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); } }}
          className="flex-1 resize-none text-[11.5px] bg-white rounded-md ring-1 ring-amber-200 focus:ring-amber-400 outline-none px-2 py-1 max-h-24" />
        <button onClick={add} disabled={!text.trim() || busy} className="shrink-0 text-[11px] font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md px-2 py-1 disabled:opacity-40">남기기</button>
      </div>
    </div>
  );
}
