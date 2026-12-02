import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ClipboardList, Globe2, Handshake, Mic, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { supabase, q } from '../../lib/supabase';
import { cx } from '../../lib/format';
import { TRACK_LABEL, type Benchmark, type Domain, type InterviewQ, type Item, type Segments, type Track } from '../../lib/types';
import { useRoom } from '../../components/secure/SecureRoom';
import { postMessage } from '../../components/secure/Thread';
import { Button, Card, CardHead, ErrorBox, Field, Pill, inputCls, useToast } from '../../components/ui';

type Tab = 'interview' | 'survey' | 'bench';
const KIND: Record<string, string> = { likert: '5점', choice: '선택', multi: '복수선택', text: '주관식' };

export default function RoomDesign() {
  const [sp, setSp] = useSearchParams();
  const tab = (['interview', 'survey', 'bench'].includes(sp.get('tab') ?? '') ? sp.get('tab') : 'interview') as Tab;
  const TABS: [Tab, string, string, typeof Mic][] = [
    ['interview', '인터뷰 문항 설계', '표준 질문을 진단에 맞게 고칩니다', Mic],
    ['survey', '설문 설계', '응답자 구분 · 인구통계 항목 · 문항', ClipboardList],
    ['bench', '벤치마킹', '공개 자료로 동종사와 비교합니다', Globe2],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="text-[11px] font-semibold text-teal-600 tracking-wide">STEP 2 · 진단 설계</div>
        <h1 className="text-[22px] font-bold mt-0.5">무엇을, 누구에게, 어떻게 물을지 정합니다</h1>
      </div>
      <div className="grid sm:grid-cols-3 gap-2">
        {TABS.map(([k, label, sub, Icon]) => (
          <button key={k} onClick={() => setSp({ tab: k }, { replace: true })}
            className={cx('rounded-xl px-4 py-3 text-left ring-1 transition flex items-center gap-3', tab === k ? 'bg-white ring-teal-300 shadow-[0_10px_24px_-16px_rgba(13,148,136,.6)]' : 'bg-white/60 ring-slate-200 hover:bg-white')}>
            <span className={cx('w-9 h-9 rounded-lg flex items-center justify-center shrink-0', tab === k ? 'bg-teal-500 text-white' : 'bg-slate-100 text-slate-500')}><Icon size={17} /></span>
            <span className="min-w-0"><span className="block text-[13px] font-bold">{label}</span><span className="block text-[11.5px] text-slate-500 truncate">{sub}</span></span>
          </button>
        ))}
      </div>
      {tab === 'interview' && <InterviewDesign />}
      {tab === 'survey' && <SurveyDesign />}
      {tab === 'bench' && <BenchDesign />}
    </div>
  );
}

// ---------------------------------------------------------------- 인터뷰 문항
function InterviewDesign() {
  const { diag } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ['diq', diag.id];
  const qs = useQuery({
    queryKey: key,
    queryFn: async () => {
      let rows = await q<InterviewQ[]>(supabase.from('diag_interview_q').select('*').eq('diagnosis_id', diag.id).order('sort'));
      if (!rows.length) {   // 처음 열면 진단 종류에 맞는 표준 템플릿을 복사해 둔다
        await supabase.rpc('ensure_interview_q', { p_diag: diag.id, p_reset: false });
        rows = await q<InterviewQ[]>(supabase.from('diag_interview_q').select('*').eq('diagnosis_id', diag.id).order('sort'));
      }
      return rows;
    },
  });
  const domains = useQuery({ queryKey: ['domains'], queryFn: () => q<Domain[]>(supabase.from('domains').select('*').order('sort')) });
  const dname = (id: string | null) => (id ? domains.data?.find((d) => d.id === id)?.name ?? id : '');
  const [track, setTrack] = useState<Track>('exec');
  const list = (qs.data ?? []).filter((x) => x.track === track);
  const reload = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['diq-count', diag.id] }); };

  const update = async (id: string, question: string) => { await supabase.from('diag_interview_q').update({ question, updated_at: new Date().toISOString() }).eq('id', id); reload(); };
  const del = async (id: string) => { await supabase.from('diag_interview_q').delete().eq('id', id); reload(); };
  const move = async (i: number, d: -1 | 1) => {
    const a = list[i], b = list[i + d];
    if (!a || !b) return;
    await supabase.from('diag_interview_q').update({ sort: b.sort }).eq('id', a.id);
    await supabase.from('diag_interview_q').update({ sort: a.sort }).eq('id', b.id);
    reload();
  };
  const [nw, setNw] = useState('');
  const add = async () => {
    if (!nw.trim()) return;
    await supabase.from('diag_interview_q').insert({ diagnosis_id: diag.id, track, question: nw.trim(), origin: 'custom', sort: (list[list.length - 1]?.sort ?? 0) + 1 });
    setNw(''); reload();
  };
  const reset = async () => {
    if (!confirm('고친 내용을 모두 지우고 표준 템플릿으로 되돌릴까요?')) return;
    await supabase.rpc('ensure_interview_q', { p_diag: diag.id, p_reset: true });
    reload(); toast('표준 템플릿으로 되돌렸습니다');
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem] gap-4 items-start">
      <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-1">
            {(['exec', 'leader', 'staff'] as Track[]).map((t) => (
              <button key={t} onClick={() => setTrack(t)} className={cx('text-[12.5px] rounded-lg px-3 py-1.5', track === t ? 'bg-slate-900 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100')}>
                {TRACK_LABEL[t]} <span className="opacity-60">{(qs.data ?? []).filter((x) => x.track === t).length}</span>
              </button>
            ))}
          </div>
          <button onClick={reset} className="text-[11.5px] text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"><RotateCcw size={12} />표준 템플릿으로 되돌리기</button>
        </div>
        <ol className="divide-y divide-slate-100">
          {list.map((x, i) => (
            <li key={x.id} className="group px-4 py-2.5 flex gap-3 items-start">
              <span className="mono text-[12px] text-slate-400 w-5 pt-1.5 text-right">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <textarea defaultValue={x.question} rows={Math.max(1, Math.ceil(x.question.length / 62))} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== x.question) void update(x.id, e.target.value.trim()); }}
                  className="w-full text-[13px] leading-relaxed resize-none rounded-lg px-2 py-1 -mx-2 hover:bg-slate-50 focus:bg-white focus:ring-1 focus:ring-teal-300 outline-none" />
                <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
                  {x.origin === 'std' ? <span className="rounded bg-slate-100 px-1.5 py-px text-slate-500">표준</span> : <span className="rounded bg-teal-50 px-1.5 py-px text-teal-700 font-semibold">추가</span>}
                  {x.domain_id && <span>{dname(x.domain_id)}</span>}{x.intent && <span>· 의도: {x.intent}</span>}
                </div>
              </div>
              <div className="flex flex-col gap-0.5 opacity-0 group-hover:opacity-100">
                <button onClick={() => move(i, -1)} disabled={i === 0} className="text-slate-400 hover:text-slate-900 disabled:opacity-30"><ArrowUp size={13} /></button>
                <button onClick={() => move(i, 1)} disabled={i === list.length - 1} className="text-slate-400 hover:text-slate-900 disabled:opacity-30"><ArrowDown size={13} /></button>
                <button onClick={() => del(x.id)} className="text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button>
              </div>
            </li>
          ))}
          {!list.length && <li className="px-4 py-8 text-center text-[12.5px] text-slate-400">{qs.isLoading ? '불러오는 중…' : '질문이 없습니다. 아래에서 추가하세요.'}</li>}
        </ol>
        <div className="p-3 border-t border-slate-100 flex gap-2">
          <input className={cx(inputCls, 'flex-1')} value={nw} onChange={(e) => setNw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void add(); }} placeholder={`${TRACK_LABEL[track]} 대상 질문 추가`} />
          <Button variant="secondary" onClick={add}><Plus size={14} />추가</Button>
        </div>
      </div>
      <div className="rounded-2xl bg-teal-50/70 ring-1 ring-teal-200 p-4 text-[12.5px] text-slate-700 leading-relaxed space-y-2">
        <div className="font-bold text-teal-800">이렇게 쓰입니다</div>
        <p>이 질문들이 방문 인터뷰의 질문지가 되고, 서면 인터뷰 질문지 파일과 AI 인터뷰에도 그대로 들어갑니다.</p>
        <p>질문을 누르면 바로 고칠 수 있습니다. 회사 상황에 맞지 않는 질문은 지우고, 꼭 묻고 싶은 질문은 추가해 주세요.</p>
        <p className="text-slate-500">한 사람에게 10~14개 정도가 적당합니다 (60분 기준).</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 설문 설계
const DEMO_FIELDS: { key: keyof Segments; label: string; def: string[]; fixed?: boolean; hint?: string }[] = [
  { key: 'unit', label: '조직', def: [], fixed: true, hint: '응답률과 조직별 분석의 기준이라 꼭 받습니다' },
  { key: 'level', label: '직급', def: ['사원', '대리', '과장', '차장', '부장 이상'] },
  { key: 'role', label: '직책', def: ['팀원', '팀장 이상(직책자)'] },
  { key: 'tenure', label: '근속', def: ['1년 미만', '1~3년', '3~5년', '5~10년', '10년 이상'] },
  { key: 'age', label: '연령', def: ['20대', '30대', '40대', '50대 이상'] },
  { key: 'job', label: '직군', def: ['경영지원', '영업', '생산', '연구개발'] },
  { key: 'gender', label: '성별', def: ['남성', '여성', '응답하지 않음'], hint: '조직이 작으면 응답자가 드러날 수 있어 신중히 고르세요' },
  { key: 'emp', label: '고용 형태', def: ['정규직', '계약직'] },
];

function SurveyDesign() {
  const { diag, refresh } = useRoom();
  const toast = useToast();
  const qc = useQueryClient();
  const seg = diag.settings.segments ?? ({ unit: [], level: [], role: [], tenure: [], age: [] } as Segments);
  const [units, setUnits] = useState('');
  const [lists, setLists] = useState<Record<string, string>>({});
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [intro, setIntro] = useState(diag.settings.intro ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    setUnits(seg.unit.map((u) => `${u.name}${u.headcount ? `, ${u.headcount}` : ''}`).join('\n'));
    const off = new Set(diag.settings.demo_off ?? []);
    const l: Record<string, string> = {}; const o: Record<string, boolean> = {};
    DEMO_FIELDS.filter((f) => f.key !== 'unit').forEach((f) => {
      const cur = seg[f.key] as string[] | undefined;
      l[f.key] = (cur?.length ? cur : f.def).join(', ');
      o[f.key] = Boolean(cur?.length) && !off.has(f.key);
    });
    setLists(l); setOn(o);
  }, [diag.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const domains = useQuery({ queryKey: ['domains'], queryFn: () => q<Domain[]>(supabase.from('domains').select('*').order('sort')) });
  const mods = ['core', ...diag.modules];
  const bank = useQuery({ queryKey: ['bank', diag.id], queryFn: () => q<Item[]>(supabase.from('items').select('*').or(`diagnosis_id.is.null,diagnosis_id.eq.${diag.id}`).order('sort')) });
  const chosen = useQuery({ queryKey: ['ditems', diag.id], queryFn: () => q<{ item_id: string; sort: number }[]>(supabase.from('diagnosis_items').select('item_id, sort').eq('diagnosis_id', diag.id)) });
  const chosenSet = useMemo(() => new Set((chosen.data ?? []).map((c) => c.item_id)), [chosen.data]);
  const domById = new Map((domains.data ?? []).map((d) => [d.id, d]));
  const visible = (bank.data ?? []).filter((i) => mods.includes(domById.get(i.domain_id)?.module ?? 'x'));

  const saveSeg = async () => {
    setBusy(true); setErr(null);
    try {
      const split = (s: string) => s.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
      const unit = units.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const m = /^(.*?)[,\t]\s*(\d+)\s*명?$/.exec(l);
        return m ? { name: m[1].trim(), headcount: Number(m[2]) } : { name: l };
      });
      const segments = { unit } as Segments;
      const off: string[] = [];
      DEMO_FIELDS.filter((f) => f.key !== 'unit').forEach((f) => {
        (segments as unknown as Record<string, string[]>)[f.key] = split(lists[f.key] ?? '');
        if (!on[f.key]) off.push(f.key);
      });
      const { error } = await supabase.from('diagnoses').update({ settings: { ...diag.settings, segments, demo_off: off, intro: intro.trim() || undefined } }).eq('id', diag.id);
      if (error) throw error;
      refresh(); toast('저장했습니다');
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };

  const toggle = async (id: string) => {
    if (chosenSet.has(id)) await supabase.from('diagnosis_items').delete().eq('diagnosis_id', diag.id).eq('item_id', id);
    else await supabase.from('diagnosis_items').insert({ diagnosis_id: diag.id, item_id: id, sort: (bank.data ?? []).findIndex((i) => i.id === id) + 1 });
    qc.invalidateQueries({ queryKey: ['ditems', diag.id] });
  };
  const [custom, setCustom] = useState({ domain: 'hr', text: '' });
  const addCustom = async () => {
    if (!custom.text.trim()) return;
    const id = `C_${diag.code}_${Date.now().toString(36)}`;
    const { error } = await supabase.from('items').insert({ id, diagnosis_id: diag.id, domain_id: custom.domain, text: custom.text.trim(), kind: 'likert', source: '맞춤', sort: 999 });
    if (error) { setErr(error); return; }
    await supabase.from('diagnosis_items').insert({ diagnosis_id: diag.id, item_id: id, sort: 999 });
    setCustom({ ...custom, text: '' });
    qc.invalidateQueries({ queryKey: ['bank', diag.id] }); qc.invalidateQueries({ queryKey: ['ditems', diag.id] });
  };
  const groups = (domains.data ?? []).filter((d) => mods.includes(d.module)).map((d) => ({ d, items: visible.filter((i) => i.domain_id === d.id) })).filter((g) => g.items.length);
  const likertCount = visible.filter((i) => chosenSet.has(i.id) && i.kind === 'likert').length;
  const demoN = 1 + Object.values(on).filter(Boolean).length;

  return (
    <div className="grid lg:grid-cols-[24rem_1fr] gap-4 items-start">
      <Card className="p-5 space-y-4">
        <div>
          <div className="font-semibold">응답자 정보 (인구통계)</div>
          <p className="text-[11.5px] text-slate-500 mt-0.5">설문 첫 화면에서 물을 항목을 고르세요. 지금 {demoN}개를 묻습니다.</p>
        </div>
        <Field label="조직" hint="한 줄에 하나 · '영업본부, 32' 처럼 인원까지"><textarea className={cx(inputCls, 'h-28 font-mono text-xs')} value={units} onChange={(e) => setUnits(e.target.value)} placeholder={'경영지원본부, 18\n영업본부, 42\n생산본부, 120\n연구소, 25'} /></Field>
        <div className="space-y-2.5">
          {DEMO_FIELDS.filter((f) => f.key !== 'unit').map((f) => (
            <div key={f.key} className={cx('rounded-lg ring-1 p-2.5', on[f.key] ? 'ring-teal-200 bg-teal-50/40' : 'ring-slate-200')}>
              <label className="flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
                <input type="checkbox" checked={Boolean(on[f.key])} onChange={(e) => setOn({ ...on, [f.key]: e.target.checked })} className="w-4 h-4 accent-teal-600" />{f.label}
              </label>
              {on[f.key] && <input className={cx(inputCls, 'mt-1.5 text-[12px]')} value={lists[f.key] ?? ''} onChange={(e) => setLists({ ...lists, [f.key]: e.target.value })} placeholder="보기를 쉼표로 구분" />}
              {on[f.key] && f.hint && <div className="text-[10.5px] text-amber-700 mt-1">{f.hint}</div>}
            </div>
          ))}
        </div>
        <Field label="설문 첫 화면 안내문" hint="선택"><textarea className={cx(inputCls, 'h-20')} value={intro} onChange={(e) => setIntro(e.target.value)} placeholder="대표이사 인사말 등" /></Field>
        <p className="text-xs text-slate-500">응답자가 5명 미만인 구분은 통계에서 자동으로 숨겨집니다. 항목을 많이 고를수록 응답자가 드러날 위험이 커집니다.</p>
        <ErrorBox error={err} />
        <Button onClick={saveSeg} loading={busy}>저장</Button>
      </Card>

      <Card>
        <CardHead title={`설문 문항 · 선택 ${chosenSet.size}개 (5점 ${likertCount}개)`} right={<span>약 {Math.max(5, Math.round(chosenSet.size * 0.22))}분 소요</span>} />
        <div className="p-5 space-y-6">
          {groups.map(({ d, items }) => (
            <div key={d.id}>
              <div className="flex items-baseline gap-2 mb-2"><span className="font-semibold text-sm">{d.name}</span><span className="text-xs text-slate-400">{d.key_question}</span></div>
              <ul className="space-y-1">
                {items.map((i) => {
                  const isOn = chosenSet.has(i.id);
                  return (
                    <li key={i.id} className={cx('flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm', isOn ? '' : 'opacity-45')}>
                      <button onClick={() => toggle(i.id)} className={cx('mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 border', isOn ? 'border-slate-300 text-slate-500 hover:text-rose-600' : 'border-indigo-300 text-indigo-600')} title={isOn ? '빼기' : '넣기'}>{isOn ? <Minus size={12} /> : <Plus size={12} />}</button>
                      <span className="flex-1">{i.text}{i.options && <span className="block text-xs text-slate-400 mt-0.5">{i.options.join(' / ')}</span>}</span>
                      <Pill>{KIND[i.kind]}</Pill>{i.diagnosis_id && <Pill tone="violet">맞춤</Pill>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <div className="border-t border-slate-100 pt-4">
            <div className="text-sm font-semibold mb-2">맞춤 문항 추가 (5점 척도)</div>
            <div className="flex gap-2 flex-wrap">
              <select className={cx(inputCls, 'w-40')} value={custom.domain} onChange={(e) => setCustom({ ...custom, domain: e.target.value })}>
                {(domains.data ?? []).filter((d) => mods.includes(d.module) && !['extra'].includes(d.layer) && !d.id.endsWith('.choice') && !d.id.endsWith('.open')).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input className={cx(inputCls, 'flex-1 min-w-[16rem]')} value={custom.text} onChange={(e) => setCustom({ ...custom, text: e.target.value })} placeholder="예: 나의 업무 실적은 시스템에 체계적으로 기록되고 있다." />
              <Button variant="secondary" onClick={addCustom}><Plus size={14} />추가</Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- 벤치마킹
function BenchDesign() {
  const { diag, isHcg } = useRoom();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ['bench', diag.id];
  const rows = useQuery({
    queryKey: key,
    queryFn: async () => {
      let r = await q<Benchmark[]>(supabase.from('benchmarks').select('*').eq('diagnosis_id', diag.id).order('sort'));
      if (!r.length && isHcg) { await supabase.rpc('ensure_benchmarks', { p_diag: diag.id }); r = await q<Benchmark[]>(supabase.from('benchmarks').select('*').eq('diagnosis_id', diag.id).order('sort')); }
      return r;
    },
  });
  const save = async (id: string, patch: Partial<Benchmark>) => { await supabase.from('benchmarks').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id); qc.invalidateQueries({ queryKey: key }); };
  const add = async () => { await supabase.from('benchmarks').insert({ diagnosis_id: diag.id, metric: '새 비교 항목', sort: (rows.data?.length ?? 0) + 1 }); qc.invalidateQueries({ queryKey: key }); };
  const del = async (id: string) => { await supabase.from('benchmarks').delete().eq('id', id); qc.invalidateQueries({ queryKey: key }); };
  const [asked, setAsked] = useState(false);
  const askAgency = async () => {
    await postMessage(diag.id, '심층 벤치마킹(에이전시를 통한 동종사 인터뷰) 상담을 요청합니다.', 'request', { type: 'bench', id: 'agency', title: '심층 벤치마킹 상담' }, 'design');
    qc.invalidateQueries({ queryKey: ['rmsg', diag.id] }); setAsked(true); toast('상담 요청을 남겼습니다');
  };
  const cell = (b: Benchmark, k: 'metric' | 'ours' | 'peer' | 'source' | 'note', ph: string, cls = '') => isHcg
    ? <input defaultValue={b[k] ?? ''} placeholder={ph} onBlur={(e) => { if ((e.target.value || null) !== (b[k] || null)) void save(b.id, { [k]: e.target.value || null }); }} className={cx('w-full bg-transparent rounded px-1.5 py-1 hover:bg-slate-50 focus:bg-white focus:ring-1 focus:ring-teal-300 outline-none', cls)} />
    : <span className={cx('block px-1.5 py-1', !b[k] && 'text-slate-300', cls)}>{b[k] || '-'}</span>;

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_19rem] gap-4 items-start">
      <div className="rounded-2xl bg-white ring-1 ring-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <div className="text-[14px] font-bold">오픈소스 벤치마킹</div>
          <p className="text-[11.5px] text-slate-500 mt-0.5">공시(DART), 공공 통계, 동종사가 공개한 보고서처럼 누구나 볼 수 있는 자료로 비교합니다. {isHcg ? '칸을 눌러 바로 채우세요.' : 'HCG가 자료를 찾아 채웁니다.'}</p>
        </div>
        <div className="hidden md:grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,.7fr)_minmax(0,1.2fr)_24px] gap-2 px-4 py-2 text-[11px] font-semibold text-slate-400 border-b border-slate-100"><span>비교 항목</span><span>우리 회사</span><span>비교 값</span><span>출처</span><span /></div>
        {(rows.data ?? []).map((b) => (
          <div key={b.id} className="group grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,.7fr)_minmax(0,1.2fr)_24px] gap-2 px-4 py-1.5 border-b border-slate-50 text-[12.5px] items-center">
            {cell(b, 'metric', '비교 항목', 'font-medium')}
            {cell(b, 'ours', '우리 회사 값')}
            {cell(b, 'peer', '조사 중', 'text-teal-700 font-semibold')}
            {cell(b, 'source', '자료 이름·링크', 'text-[11.5px] text-slate-500')}
            {isHcg ? <button onClick={() => del(b.id)} className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600"><Trash2 size={13} /></button> : <span />}
          </div>
        ))}
        {!rows.data?.length && <div className="p-8 text-center text-[12.5px] text-slate-400">{rows.isLoading ? '불러오는 중…' : 'HCG가 비교 항목을 준비하고 있습니다.'}</div>}
        {isHcg && <div className="p-3"><Button variant="secondary" size="sm" onClick={add}><Plus size={13} />비교 항목 추가</Button></div>}
      </div>
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white p-4">
        <div className="flex items-center gap-2 text-[13px] font-bold"><Handshake size={16} className="text-amber-300" />심층 벤치마킹</div>
        <p className="text-[12.5px] text-slate-300 mt-2 leading-relaxed">공개 자료로는 알 수 없는 동종사의 실제 제도 운영(평가 등급 비율, 성과급 지급 방식 등)은 리서치 에이전시를 통해 해당 회사 담당자를 인터뷰해 확인합니다.</p>
        <p className="text-[12px] text-slate-400 mt-2">대상 회사 수와 질문 범위에 따라 기간과 비용이 달라 별도 상담이 필요합니다.</p>
        <button onClick={askAgency} disabled={asked} className="mt-3 w-full text-[12.5px] font-bold rounded-lg bg-amber-400 text-slate-900 py-2 hover:bg-amber-300 disabled:opacity-60">{asked ? '상담 요청을 남겼습니다' : '상담 요청하기'}</button>
      </div>
    </div>
  );
}
