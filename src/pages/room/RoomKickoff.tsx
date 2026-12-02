import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, FileUp, MessageSquareQuote, Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { CompanyProfile, KickoffNote } from '../../lib/types';
import { useRoom } from '../../components/secure/SecureRoom';
import { HcgNotes } from '../../components/secure/HcgNotes';
import { useDocRequests, useKickoff, useKickoffNotes } from '../../lib/useJourney';
import { Button, ErrorBox, inputCls, useToast } from '../../components/ui';
import { useSession } from '../../state/session';
import RoomDocuments from './RoomDocuments';

type Tab = 'info' | 'purpose' | 'docs';

const FIELDS: { key: keyof CompanyProfile; label: string; ph: string; long?: boolean }[] = [
  { key: 'industry', label: '업종', ph: '예: 자동차 부품 제조 (샤시·전장 모듈)' },
  { key: 'business', label: '주요 제품·서비스와 고객', ph: '예: 완성차 3사에 샤시 모듈 납품, 매출의 70%가 1개 고객사', long: true },
  { key: 'founded', label: '설립 연도', ph: '예: 1998' },
  { key: 'revenue', label: '최근 매출', ph: '예: 2025년 약 1,250억 원' },
  { key: 'employees', label: '직원 수', ph: '예: 정규직 280명, 계약직 25명 (임원 7명 별도)' },
  { key: 'sites', label: '사업장', ph: '예: 아산 본사·공장, 화성 R&D센터' },
  { key: 'structure', label: '조직 구성', ph: '예: 5개 본부 21개 팀', long: true },
  { key: 'hr_status', label: '지금의 인사 제도', ph: '평가·보상·직급 제도를 간단히 적어 주세요. 예: 연 1회 상대평가, 연봉제, 5단계 직급', long: true },
  { key: 'changes', label: '최근 주요 변화', ph: '예: 신규 고객사 수주로 2년간 인원 20% 증가, 2024년 대표이사 교체', long: true },
];

export default function RoomKickoff() {
  const [sp, setSp] = useSearchParams();
  const tab = (['info', 'purpose', 'docs'].includes(sp.get('tab') ?? '') ? sp.get('tab') : 'info') as Tab;
  const { diag } = useRoom();
  const ko = useKickoff(diag.id);
  const notes = useKickoffNotes(diag.id);
  const reqs = useDocRequests(diag.id);
  const filled = FIELDS.filter((f) => String(ko.data?.company?.[f.key] ?? '').trim()).length;
  const docIn = (reqs.data ?? []).filter((r) => r.status !== 'requested').length;

  const TABS: [Tab, string, string, typeof Building2][] = [
    ['info', '회사 기본 정보', `${filled} / ${FIELDS.length}항목`, Building2],
    ['purpose', '진단 목적 · 배경', `${notes.data?.length ?? 0}명 작성`, MessageSquareQuote],
    ['docs', '자료 제출', `${docIn} / ${reqs.data?.length ?? 0}건`, FileUp],
  ];

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-[11px] font-semibold text-sky-600 tracking-wide">STEP 1 · 킥오프</div>
        <h1 className="text-[22px] font-bold mt-0.5">진단을 시작하기 전에 회사를 알려 주세요</h1>
        <p className="text-[12.5px] text-slate-500 mt-0.5">회사 기본 정보와 진단을 하려는 이유, 요청 자료를 이 화면에서 받습니다. 쓴 내용은 HCG 컨설턴트가 진단 설계와 분석에 씁니다.</p>
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        {TABS.map(([k, label, sub, Icon]) => (
          <button key={k} onClick={() => setSp({ tab: k }, { replace: true })}
            className={cx('rounded-xl px-4 py-3 text-left ring-1 transition flex items-center gap-3', tab === k ? 'bg-white ring-sky-300 shadow-[0_10px_24px_-16px_rgba(14,165,233,.6)]' : 'bg-white/60 ring-slate-200 hover:bg-white')}>
            <span className={cx('w-9 h-9 rounded-lg flex items-center justify-center shrink-0', tab === k ? 'bg-sky-500 text-white' : 'bg-slate-100 text-slate-500')}><Icon size={17} /></span>
            <span className="min-w-0"><span className="block text-[13px] font-bold">{label}</span><span className="block text-[11.5px] text-slate-500">{sub}</span></span>
          </button>
        ))}
      </div>
      {tab === 'info' && <CompanyForm />}
      {tab === 'purpose' && <PurposeNotes notes={notes.data ?? []} />}
      {tab === 'docs' && <RoomDocuments />}
    </div>
  );
}

function CompanyForm() {
  const { diag } = useRoom();
  const { profile } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const ko = useKickoff(diag.id);
  const [v, setV] = useState<CompanyProfile>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => { setV({ industry: diag.orgs?.industry ?? '', employees: diag.orgs?.employee_count ? `${diag.orgs.employee_count}명` : '', ...(ko.data?.company ?? {}) }); }, [ko.data, diag.orgs]);

  const save = async () => {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('diag_kickoff').upsert({ diagnosis_id: diag.id, company: v, updated_by: profile?.id, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) { setErr(error); return; }
    qc.invalidateQueries({ queryKey: ['kickoff', diag.id] }); toast('저장했습니다');
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem] gap-4 items-start">
      <div className="rounded-2xl bg-white ring-1 ring-slate-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="text-[14px] font-bold">{diag.orgs?.name}</div>
          {ko.data?.updated_at && <span className="text-[11px] text-slate-400">마지막 저장 {fmtTime(ko.data.updated_at)}</span>}
        </div>
        <div className="grid sm:grid-cols-2 gap-x-4 gap-y-3">
          {FIELDS.map((f) => (
            <label key={f.key} className={cx('block', f.long && 'sm:col-span-2')}>
              <span className="text-[12px] font-semibold text-slate-600">{f.label}</span>
              {f.long
                ? <textarea className={cx(inputCls, 'mt-1 h-16 text-[13px]')} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} placeholder={f.ph} />
                : <input className={cx(inputCls, 'mt-1 text-[13px]')} value={v[f.key] ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} placeholder={f.ph} />}
            </label>
          ))}
        </div>
        <ErrorBox error={err} />
        <div className="mt-4 flex justify-end"><Button onClick={save} loading={busy}>저장</Button></div>
      </div>
      <div className="rounded-2xl bg-sky-50/70 ring-1 ring-sky-200 p-4 text-[12.5px] text-slate-700 leading-relaxed">
        <div className="font-bold text-sky-800 mb-1.5">왜 적어야 하나요?</div>
        같은 결과라도 회사 상황에 따라 해석이 달라집니다. 예를 들어 인원이 빠르게 늘고 있는 회사라면 낮은 재직의도를 다르게 봐야 합니다.
        <div className="mt-2 text-slate-500">정확한 숫자가 없으면 대략 적어 주셔도 됩니다. 나중에 고칠 수 있습니다.</div>
      </div>
    </div>
  );
}

function PurposeNotes({ notes }: { notes: KickoffNote[] }) {
  const { diag, isHcg } = useRoom();
  const { profile } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const empty = { author_name: profile?.full_name ?? '', author_role: '', purpose: '', background: '', expectation: '' };
  const [form, setForm] = useState<typeof empty | null>(notes.length ? null : empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const save = async () => {
    if (!form?.author_name.trim()) { setErr('이름(또는 직책)을 적어 주세요'); return; }
    setErr(null);
    const row = { ...form, author_name: form.author_name.trim(), updated_at: new Date().toISOString() };
    const res = editId
      ? await supabase.from('kickoff_notes').update(row).eq('id', editId)
      : await supabase.from('kickoff_notes').insert({ ...row, diagnosis_id: diag.id, user_id: profile?.id });
    if (res.error) { setErr(res.error); return; }
    setForm(null); setEditId(null);
    qc.invalidateQueries({ queryKey: ['knotes', diag.id] }); toast('저장했습니다');
  };
  const del = async (id: string) => {
    if (!confirm('이 글을 지울까요?')) return;
    await supabase.from('kickoff_notes').delete().eq('id', id);
    qc.invalidateQueries({ queryKey: ['knotes', diag.id] });
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem] gap-4 items-start">
      <div className="space-y-3">
        {notes.map((n) => (
          <div key={n.id} className="rounded-2xl bg-white ring-1 ring-slate-200 p-4">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-indigo-500 text-white text-[12px] font-bold flex items-center justify-center">{n.author_name.charAt(0)}</span>
              <div className="flex-1 min-w-0"><div className="text-[13px] font-bold">{n.author_name} <span className="font-normal text-slate-500">{n.author_role}</span></div><div className="text-[10.5px] text-slate-400">{fmtTime(n.updated_at)}</div></div>
              {(n.user_id === profile?.id || isHcg) && <>
                <button onClick={() => { setEditId(n.id); setForm({ author_name: n.author_name, author_role: n.author_role ?? '', purpose: n.purpose ?? '', background: n.background ?? '', expectation: n.expectation ?? '' }); }} className="text-slate-400 hover:text-slate-800" title="고치기"><Pencil size={14} /></button>
                <button onClick={() => del(n.id)} className="text-slate-400 hover:text-rose-600" title="지우기"><Trash2 size={14} /></button></>}
            </div>
            <dl className="mt-3 grid gap-2.5 text-[12.5px]">
              {([['진단 목적', n.purpose], ['배경 · 왜 지금인가', n.background], ['기대하는 결과', n.expectation]] as const).filter(([, t]) => t).map(([k, t]) => (
                <div key={k}><dt className="text-[11px] font-semibold text-slate-500">{k}</dt><dd className="mt-0.5 whitespace-pre-wrap leading-relaxed text-slate-800">{t}</dd></div>
              ))}
            </dl>
          </div>
        ))}
        {form ? (
          <div className="rounded-2xl bg-white ring-1 ring-sky-300 p-4 space-y-3">
            <div className="text-[13px] font-bold">{editId ? '글 고치기' : '진단 목적과 배경 쓰기'}</div>
            <div className="grid sm:grid-cols-2 gap-2">
              <input className={inputCls} value={form.author_name} onChange={(e) => setForm({ ...form, author_name: e.target.value })} placeholder="이름" />
              <input className={inputCls} value={form.author_role} onChange={(e) => setForm({ ...form, author_role: e.target.value })} placeholder="직책 (예: 대표이사, 인사팀장)" />
            </div>
            <textarea className={cx(inputCls, 'h-20')} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder="진단 목적: 이번 진단으로 무엇을 확인하고 싶으신가요?" />
            <textarea className={cx(inputCls, 'h-20')} value={form.background} onChange={(e) => setForm({ ...form, background: e.target.value })} placeholder="배경: 왜 지금 진단을 하게 되었나요? 최근에 있었던 일이나 문제를 적어 주세요." />
            <textarea className={cx(inputCls, 'h-16')} value={form.expectation} onChange={(e) => setForm({ ...form, expectation: e.target.value })} placeholder="기대하는 결과: 진단이 끝나면 무엇을 결정하거나 바꾸고 싶으신가요?" />
            <ErrorBox error={err} />
            <div className="flex justify-end gap-2">{notes.length > 0 && <Button variant="secondary" onClick={() => { setForm(null); setEditId(null); }}>취소</Button>}<Button onClick={save}>저장</Button></div>
          </div>
        ) : (
          <button onClick={() => { setEditId(null); setForm(empty); }} className="w-full rounded-2xl border-2 border-dashed border-slate-300 hover:border-sky-400 py-4 text-[13px] font-semibold text-slate-600 inline-flex items-center justify-center gap-1.5"><Plus size={15} />다른 분의 목적·배경 추가</button>
        )}
        {isHcg && <HcgNotes diagId={diag.id} target="kickoff" targetId="purpose" label="진단 목적·배경" />}
      </div>
      <div className="rounded-2xl bg-sky-50/70 ring-1 ring-sky-200 p-4 text-[12.5px] text-slate-700 leading-relaxed">
        <div className="font-bold text-sky-800 mb-1.5">누가 쓰면 좋나요?</div>
        대표이사, 인사 담당 임원·팀장처럼 이번 진단에 관여하는 분들이 각자 적어 주세요. 같은 진단이라도 사람마다 기대가 다를 수 있고, 그 차이도 진단에 참고합니다.
        <div className="mt-2 text-slate-500">쓴 글은 회사 담당자와 HCG 컨설턴트만 봅니다.</div>
      </div>
    </div>
  );
}
