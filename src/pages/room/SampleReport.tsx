import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cx } from '../../lib/format';
import { AX_MODULE, MODULES, ROOT, TOOL, type Evidence, type ShowcaseModule } from '../../lib/showcase';
import { useRoom } from '../../components/secure/SecureRoom';

// 결제 전 '보고서' 단계: 가상 기업 샘플 보고서. 고른 모듈의 HCG 쇼케이스 콘텐츠로 그린다 (수치는 모두 예시).
const EV: Record<Evidence, string> = { 규정: 'bg-sky-500', 설문: 'bg-violet-500', 인터뷰: 'bg-fuchsia-500', 데이터: 'bg-emerald-500' };
const EV_ORDER: Evidence[] = ['규정', '설문', '인터뷰', '데이터'];
const IMPACT: Record<string, string> = { talent: '인재', prod: '생산성', fin: '재무', cult: '조직문화' };
const QUESTIONS: Record<string, string[]> = {
  M1: ['평가 그룹 단위와 등급 분포 방식(상대·절대)을 무엇으로 할 것인가', '목표 합의와 중간 점검을 누가, 몇 번 할 것인가', '평가 결과를 보상·승진·육성에 어떻게 연결할 것인가'],
  M2: ['성과급 재원을 무엇에 연동할 것인가', '등급 간 지급률 차이를 얼마로 둘 것인가', '핵심 직군 보상 프리미엄을 어떻게 줄 것인가'],
  M3: ['직급 단계를 몇 개로, 무엇을 기준으로 나눌 것인가', '승진을 연한이 아닌 무엇으로 판단할 것인가', '관리자 외 전문가 경로를 둘 것인가'],
  M4: ['조직을 어떤 축(기능·제품·고객)으로 묶을 것인가', '결재 권한을 어디까지 위임할 것인가', '중복 업무의 주관 조직을 어떻게 정할 것인가'],
  M5: ['직군별 적정인력을 무엇으로 산정할 것인가', '부족 직무를 채용·재배치 중 무엇으로 채울 것인가', '입사 1년 정착을 누가 책임질 것인가'],
  M6: ['핵심가치를 평가·채용·보상에 어떻게 반영할 것인가', '문제 제기 경로를 어떻게 만들 것인가', '리더별 문화 편차를 어떻게 줄일 것인가'],
  M7: ['리더 선발 기준에 무엇을 넣을 것인가', '코칭·위임을 어떻게 측정하고 피드백할 것인가', '차기 리더 풀을 어떻게 키울 것인가'],
  M8: ['직군·직무를 어떤 체계로 나눌 것인가', '직무 정보를 평가·보상에 얼마나 쓸 것인가', '교육을 직무 역량과 어떻게 연결할 것인가'],
  AX: ['AX의 책임자와 권한·예산을 어떻게 정할 것인가', '어떤 업무부터 AI를 전제로 재설계할 것인가', 'AI 활용을 평가·보상·직무에 어떻게 반영할 것인가', 'AI 사용 원칙과 데이터 등급을 어떻게 정할 것인가'],
  M9: ['핵심인재를 누가, 무엇으로 선발할 것인가', '핵심인재 처우를 얼마나 차별화할 것인가', '핵심 직책 승계 후보를 어떻게 정할 것인가'],
};
const TOC = ['진단 개요', 'Executive Summary', '성숙도', '핵심 이슈 상세', '근본 원인', '개선 방향 · 설계 질문', '실행 로드맵'];
const PARTS: [string, string, number, number][] = [['PART 1 · 진단 결과', '무엇이 문제인가', 0, 5], ['PART 2 · 개선 방향', '무엇을 바꿀 것인가', 5, 7]];

export default function SampleReport() {
  const { diag } = useRoom();
  const ids = diag.kind === 'health' ? ['M1', 'M2', 'M3', 'M7'] : diag.modules.map((m) => m.toUpperCase());
  const ms = (diag.kind === 'ax' ? [AX_MODULE] : ids.map((id) => MODULES.find((m) => m.id === id)).filter(Boolean)) as ShowcaseModule[];
  const p = ms[0] ?? MODULES[1];
  const [page, setPage] = useState(1);
  const title = diag.kind === 'health' ? 'HR 헬스체크' : diag.kind === 'ax' ? 'AX 진단' : `${ms.map((m) => m.n).join(' · ')} 딥진단`;

  return (
    <div className="grid lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_260px] gap-4">
      <aside className="flex flex-col gap-1.5">
        <div className="text-[11px] font-semibold text-fuchsia-600 tracking-wide">STEP 7 · 보고서 · 샘플</div>
        <div className="text-[11.5px] text-slate-500 mb-1">가상 기업 (주)샘플테크 · {title}</div>
        {/* 보고서는 1부(진단 결과)와 2부(개선 방향)로 나뉜다 */}
        {PARTS.map(([label, sub, from, to]) => (
          <div key={label} className="mt-1.5">
            <div className="px-1 pb-1"><div className="text-[10.5px] font-bold text-violet-600 mono">{label}</div><div className="text-[11px] text-slate-500">{sub}</div></div>
            {TOC.slice(from, to).map((t, k) => { const i = from + k; return (
              <button key={t} onClick={() => setPage(i)} className={cx('w-full rounded-xl px-3 py-2.5 text-[12px] flex items-center gap-2 text-left', i === page ? 'bg-white ring-1 ring-violet-300 font-bold' : 'text-slate-600 hover:bg-white/70')}>
                <span className="mono text-[10.5px] text-slate-400">0{i + 1}</span>{t}
              </button>
            ); })}
          </div>
        ))}
      </aside>

      <div className="min-w-0 rounded-2xl bg-white ring-1 ring-slate-200 shadow-[0_30px_60px_-40px_rgba(15,23,42,.5)] relative overflow-hidden min-h-[36rem] flex flex-col">
        <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden sample-wm" aria-hidden>
          {Array.from({ length: 8 }).flatMap((_, r) => Array.from({ length: 4 }).map((__, c) => <span key={`${r}-${c}`} style={{ left: `${c * 30 - 6 + (r % 2) * 14}%`, top: `${r * 14}%` }}>SAMPLE · 가상 기업 예시</span>))}
        </div>
        <div className="px-7 pt-5 pb-3 border-b border-slate-100 flex items-end justify-between gap-4">
          <div><div className="text-[10.5px] mono text-slate-400">{page < 5 ? 'PART 1 · 진단 결과' : 'PART 2 · 개선 방향'} · 0{page + 1} {TOC[page].toUpperCase()}</div>
            <div className="text-[19px] font-bold mt-0.5">{page === 1 ? <>{p.iss[0]}<span className="grad-text ml-2.5 text-[15px]">{p.iss[1]}</span></> : TOC[page]}</div>
            <div className="text-[12px] text-slate-500 mt-0.5">{title} 결과 · 근거 4종 교차 분석 · HCG 검수 완료</div></div>
          <div className="text-right text-[10.5px] text-slate-400 shrink-0">(주)샘플테크 · 직원 240명<br />설문 186명 · 인터뷰 9명 · 자료 13건</div>
        </div>
        <div className="flex-1 px-7 py-5">
          {page === 0 && <Overview ms={ms} />}
          {page === 1 && <Summary ms={ms} p={p} />}
          {page === 2 && <Maturity ms={ms} />}
          {page === 3 && <IssueDetail ms={ms} />}
          {page === 4 && <Roots ms={ms} />}
          {page === 5 && <Design ms={ms} />}
          {page === 6 && <Roadmap ms={ms} />}
        </div>
        <div className="px-7 py-3 border-t border-slate-100 flex justify-between text-[12px]">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className="text-slate-500 disabled:opacity-30">← 이전</button>
          <span className="text-slate-400 mono">{page + 1} / {TOC.length}</span>
          <button disabled={page === TOC.length - 1} onClick={() => setPage(page + 1)} className="text-indigo-600 font-semibold disabled:opacity-30">다음 →</button>
        </div>
      </div>

      <aside className="flex flex-col gap-3 lg:col-span-2 xl:col-span-1">
        <div className="rounded-2xl bg-fuchsia-50 ring-1 ring-fuchsia-200 p-4"><div className="text-[11px] font-bold text-fuchsia-700">샘플 보고서입니다</div><div className="text-[12px] text-slate-700 mt-1 leading-relaxed">가상의 회사로 만든 예시이며 수치도 모두 예시입니다. 진단이 끝나면 <b>우리 회사 데이터와 HCG 검수 의견</b>으로 같은 형식의 보고서가 만들어집니다.</div></div>
        <div className="rounded-2xl bg-white ring-1 ring-slate-200 p-4 text-[12px]"><div className="text-[12px] font-bold mb-2">실제 보고서에서 추가로</div><ul className="space-y-1.5 text-slate-600"><li>· 조직·직급별 Heatmap</li><li>· 규정 조항별 점검표</li><li>· 인터뷰 대표 발언 (익명)</li><li>· 인사 데이터 분포 분석</li><li>· 과제 우선순위 Matrix</li><li>· 보고회 질의응답 정리</li></ul></div>
        {diag.pay_status !== 'paid'
          ? <Link to="../pay" relative="path" className="block text-center w-full text-[13px] font-bold text-white grad-btn rounded-xl py-3">결제하고 진단 시작하기</Link>
          : <Link to=".." relative="path" className="block text-center w-full text-[13px] font-bold text-white grad-btn rounded-xl py-3">진단실 홈으로</Link>}
      </aside>
    </div>
  );
}

function EvChips({ on }: { on: Evidence[] }) {
  return <span className="flex gap-0.5 shrink-0">{EV_ORDER.map((e) => <i key={e} title={e} className={cx('w-3.5 h-3.5 rounded-sm', on.includes(e) ? EV[e] : 'bg-slate-100')} />)}</span>;
}

function Overview({ ms }: { ms: ShowcaseModule[] }) {
  return (
    <div className="space-y-4 text-[12.5px]">
      <p className="text-slate-600 leading-relaxed">(주)샘플테크는 직원 240명의 제조 기업입니다. 경영진은 "{ms[0]?.d}"를 확인하고자 진단을 의뢰했습니다. 4주 동안 규정·설문·인터뷰·데이터 네 가지 근거를 모아 교차 분석했습니다.</p>
      <div className="grid md:grid-cols-4 gap-2.5">
        {[['규정 · 문서', '13건', 'bg-sky-50 text-sky-700'], ['설문', '186명 (77%)', 'bg-violet-50 text-violet-700'], ['인터뷰', '9명', 'bg-fuchsia-50 text-fuchsia-700'], ['인사 데이터', '4종', 'bg-emerald-50 text-emerald-700']].map(([k, v, c]) => (
          <div key={k} className={cx('rounded-xl p-3', c)}><div className="text-[10.5px] font-semibold">{k}</div><div className="text-[17px] font-bold text-slate-900 mt-0.5">{v}</div></div>
        ))}
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        {ms.slice(0, 4).map((m) => { const t = TOOL[m.id]; return (
          <div key={m.id} className="rounded-xl ring-1 ring-slate-200 p-3">
            <div className="font-bold">{m.n} <span className="font-normal text-slate-400 text-[11px]">진단 툴</span></div>
            <div className="mt-1.5 text-[11.5px] text-slate-600 space-y-1"><div><b className="text-violet-600">설문</b> {t.sv[0]} · {t.sv[2].join(' · ')}</div><div><b className="text-fuchsia-600">인터뷰</b> {t.iv[0]}</div><div><b className="text-sky-600">자료</b> {t.dc.join(' · ')}</div></div>
          </div>
        ); })}
      </div>
    </div>
  );
}

function Summary({ ms, p }: { ms: ShowcaseModule[]; p: ShowcaseModule }) {
  const issues: { t: string; d: string; ev: Evidence[] }[] = ms.length > 1
    ? ms.slice(0, 3).map((m) => ({ t: m.iss[0], d: m.find, ev: Array.from(new Set(ROOT[m.id].map((r) => r[1]))) }))
    : ROOT[p.id].map(([t, e], i) => ({ t, d: i === 0 ? p.find : `${e}에서 확인된 원인입니다. 방치하면 ${p.iss[2][i - 1][1]}(${IMPACT[p.iss[2][i - 1][0]]}, ${p.iss[2][i - 1][2]})로 이어집니다.`, ev: Array.from(new Set([e, '설문', i === 0 ? '인터뷰' : e] as Evidence[])) }));
  return (
    <div className="grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-5 text-[12px]">
      <div className="flex flex-col gap-3">
        <div className="text-[12px] font-bold">핵심 이슈 3</div>
        {issues.map((x, i) => (
          <div key={x.t} className="rounded-xl ring-1 ring-slate-200 p-3"><div className="flex items-center gap-2"><span className={cx('mono text-[11px] font-bold', i < 2 ? 'text-rose-500' : 'text-amber-500')}>0{i + 1}</span><b className="text-[13px]">{x.t}</b><span className="ml-auto"><EvChips on={x.ev} /></span></div><div className="text-[11.5px] text-slate-600 mt-1">{x.d}</div></div>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <div className="text-[12px] font-bold">핵심 지표 <span className="font-normal text-slate-400">현재 · 업종 평균</span></div>
        {p.kpi.map(([k, v, u, bm, lowGood]) => {
          const val = Number(v); const max = Math.max(val, bm) * 1.25 || 1; const bad = lowGood ? val > bm : val < bm;
          return (<div key={k}><div className="flex justify-between text-[11.5px]"><span>{k}</span><b className={bad ? 'text-rose-600' : 'text-emerald-600'}>{v}{u}</b></div>
            <div className="mt-1 h-2.5 rounded-full bg-slate-100 relative"><div className={cx('h-full rounded-full', bad ? 'bg-rose-400' : 'bg-emerald-400')} style={{ width: `${(val / max) * 100}%` }} /><span className="absolute -top-1 w-0.5 h-4 bg-slate-700" style={{ left: `${(bm / max) * 100}%` }} /></div>
            <div className="text-[10px] text-slate-400 mt-0.5">업종 평균 {bm}{u}</div></div>);
        })}
        <div className="text-[12px] font-bold mt-2">성숙도 <span className="font-normal text-slate-400">현재 → 목표</span></div>
        <MatBars rows={p.mat} to={p.to} top={p.lv} />
      </div>
    </div>
  );
}

function MatBars({ rows, to, top = 4 }: { rows: [string, number][]; to: number; top?: number }) {
  return (
    <div className="space-y-2.5 text-[11.5px]">
      {rows.map(([n, v]) => (
        <div key={n} className="flex items-center gap-2"><span className="w-24 text-slate-600 truncate">{n}</span>
          <div className="flex-1 h-2.5 rounded-full bg-slate-100 relative"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{ width: `${(v / top) * 100}%` }} /><span className="absolute -top-0.5 text-violet-600 text-[11px]" style={{ left: `calc(${(to / top) * 100}% - 5px)` }}>◇</span></div>
          <span className="num w-16 text-right text-slate-500">Lv{v.toFixed(1)}→{to}</span></div>
      ))}
    </div>
  );
}

function Maturity({ ms }: { ms: ShowcaseModule[] }) {
  if (ms[0]?.id === 'AX') {
    const dims = ms[0].sig[2] as [string, number, number][];
    return (
      <div className="space-y-4 text-[12px]">
        <div className="grid grid-cols-5 gap-2 text-[11px]">{[['L1', '탐색'], ['L2', '시도'], ['L3', '정착'], ['L4', '확산'], ['L5', '내재화']].map(([a, b]) => <div key={a} className="rounded-lg bg-slate-50 p-2"><b>{a} {b}</b></div>)}</div>
        <div className="grid grid-cols-[110px_1fr_1fr] gap-x-3 gap-y-2 items-center">
          <span /><span className="text-[11px] font-semibold text-blue-600">수준 (자료·인터뷰)</span><span className="text-[11px] font-semibold text-violet-600">준비도 (설문)</span>
          {dims.map(([n, m, r]) => (
            <div key={n} className="contents">
              <span className="font-semibold">{n}</span>
              <div className="flex items-center gap-2"><div className="flex-1 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-500" style={{ width: `${(m / 5) * 100}%` }} /></div><span className="num w-8 text-right">L{m.toFixed(1)}</span></div>
              <div className="flex items-center gap-2"><div className="flex-1 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-400" style={{ width: `${(r / 5) * 100}%` }} /></div><span className="num w-8 text-right">{r.toFixed(1)}</span></div>
            </div>
          ))}
        </div>
        <div className="rounded-xl bg-violet-50 ring-1 ring-violet-100 p-3 text-[12px] text-violet-900"><b>유형: 실행 지체</b> · 직원들의 준비도는 평균 이상이지만 회사의 AX 수준은 낮습니다. 사용 가이드, 업무 재설계, 인사제도 반영이 갖춰지지 않은 것이 가장 큰 원인입니다.</div>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-4 gap-2 text-[11px]">{[['Lv1', 'Reactive', '문제가 생기면 대응'], ['Lv2', 'Systematic', '제도·절차가 있음'], ['Lv3', 'Strategic', '전략과 연결됨'], ['Lv4', 'Agile', '상황에 맞게 진화']].map(([a, b, c]) => <div key={a} className="rounded-lg bg-slate-50 p-2"><b>{a} {b}</b><div className="text-slate-500">{c}</div></div>)}</div>
      {ms.map((m) => <div key={m.id}><div className="text-[12.5px] font-bold mb-2">{m.n}</div><MatBars rows={m.mat} to={m.to} top={m.lv} /></div>)}
    </div>
  );
}

function IssueDetail({ ms }: { ms: ShowcaseModule[] }) {
  return (
    <div className="space-y-4 text-[12px]">
      {ms.map((m) => (
        <div key={m.id} className="rounded-xl ring-1 ring-slate-200 p-4">
          <div className="flex items-center gap-2"><span className="text-[10px] font-bold text-rose-600 bg-rose-50 rounded px-1.5 py-0.5">{m.n}</span><b className="text-[13.5px]">{m.iss[0]}</b><span className="text-slate-400">— {m.iss[1]}</span></div>
          <p className="text-slate-600 mt-2">{m.find}</p>
          <div className="mt-3 text-[11px] font-semibold text-slate-500">방치하면 이렇게 번집니다</div>
          <div className="mt-1.5 grid md:grid-cols-3 gap-2">{m.iss[2].map(([c, s, t]) => <div key={s} className="rounded-lg bg-slate-50 p-2.5"><div className="text-[10.5px] text-slate-500">{IMPACT[c]} · {t}</div><div className="font-semibold">{s}</div></div>)}</div>
        </div>
      ))}
    </div>
  );
}

function Roots({ ms }: { ms: ShowcaseModule[] }) {
  return (
    <div className="space-y-4 text-[12.5px]">
      {ms.map((m) => (
        <div key={m.id}><div className="font-bold mb-2">{m.n} — {m.iss[0]}</div>
          <div className="grid md:grid-cols-3 gap-2.5">{ROOT[m.id].map(([t, e], i) => (
            <div key={t} className="rounded-xl ring-1 ring-slate-200 p-3"><div className="flex items-center justify-between"><span className="mono text-[11px] font-bold text-slate-400">원인 {i + 1}</span><span className={cx('text-[10px] font-bold text-white rounded px-1.5 py-0.5', EV[e])}>{e}</span></div><div className="font-semibold mt-1">{t}</div></div>
          ))}</div>
        </div>
      ))}
    </div>
  );
}

function Design({ ms }: { ms: ShowcaseModule[] }) {
  return (
    <div className="space-y-4 text-[12.5px]">
      <div className="rounded-xl bg-slate-900 text-white p-3.5"><div className="text-[10.5px] text-violet-300 font-semibold">HCG 제언</div><div className="text-[12.5px] mt-1 leading-relaxed">원인이 운영보다 제도 설계에 있어, 운영만 손봐서는 바뀌지 않습니다. 아래 설계 질문부터 정하고, 3개월 안에 할 수 있는 Quick Win을 함께 진행하시길 권합니다.</div></div>
      <p className="text-slate-600">진단으로 드러난 원인을 고치려면 경영진이 결정해야 할 설계 질문입니다. HCG Design Library의 설계 요소와 대안으로 연결됩니다.</p>
      {ms.map((m) => (
        <div key={m.id} className="rounded-xl ring-1 ring-slate-200 p-4"><div className="font-bold">{m.n}</div>
          <ol className="mt-2 space-y-1.5 list-decimal list-inside text-slate-700">{(QUESTIONS[m.id] ?? []).map((x) => <li key={x}>{x}</li>)}</ol></div>
      ))}
    </div>
  );
}

function Roadmap({ ms }: { ms: ShowcaseModule[] }) {
  const ph: [string, string, string][] = [['Quick Win', '~3개월', `${ms[0]?.n ?? ''} 기준 공개 · 운영 가이드 · 리더 설명회`], ['제도 설계', '3~6개월', ms.map((m) => `${m.n} 제도 재설계`).join(' · ')], ['정착 · 점검', '6~12개월', '시범 운영 · Pulse 재진단 · 보완']];
  return (
    <div className="grid md:grid-cols-3 gap-3 text-[12.5px]">
      {ph.map(([a, b, c], i) => <div key={a} className="rounded-xl ring-1 ring-slate-200 p-4"><div className="mono text-[11px] text-violet-600 font-bold">PHASE {i + 1} · {b}</div><div className="font-bold mt-1">{a}</div><div className="text-slate-600 mt-2">{c}</div></div>)}
      <div className="md:col-span-3 rounded-xl bg-emerald-50 ring-1 ring-emerald-100 p-3 text-[12px] text-emerald-800">진단 후 HCG 설계 컨설팅을 계약하면 진단비 전액을 차감합니다.</div>
    </div>
  );
}
