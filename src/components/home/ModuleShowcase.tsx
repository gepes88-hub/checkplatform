import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Banknote, ChevronLeft, ChevronRight, Frown, Pause, Play, TrendingDown, UserMinus } from 'lucide-react';
import { MODULES, type ImpactCat, type ShowcaseModule } from '../../lib/showcase';
import { FRAMES } from './frames';

const AUTO_MS = 8000;
const CAT_ICON: Record<ImpactCat, typeof UserMinus> = { talent: UserMinus, prod: TrendingDown, fin: Banknote, cult: Frown };
const NAME = Object.fromEntries(MODULES.map((m) => [m.id, m.n]));
/** 셀프 체크·과거 진단에서 신호가 강하다고 가정한 모듈(사이드바 빨간 점) — 지금은 예시 */
const SIGNAL = new Set(['M1', 'M2', 'M9']);

/** 홈 오른쪽: macOS 앱 창 모양의 '모듈 쇼케이스'. 8초마다 다음 모듈로 넘어간다. */
export function ModuleShowcase() {
  const [cur, setCur] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [tick, setTick] = useState(0); // 진행바 재시작용
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!playing || reduce) return;
    const t = setTimeout(() => setCur((c) => (c + 1) % MODULES.length), AUTO_MS);
    return () => clearTimeout(t);
  }, [cur, playing, tick, reduce]);

  const go = (i: number) => { setCur((i + MODULES.length) % MODULES.length); setTick((x) => x + 1); };
  const m = MODULES[cur];

  return (
    <div className="h-full min-h-0 rounded-xl overflow-hidden bg-white shadow-[0_0_0_1px_rgba(15,23,42,.12),0_30px_60px_-24px_rgba(15,23,42,.35),0_10px_20px_-12px_rgba(15,23,42,.18)] grid grid-cols-[124px_minmax(0,1fr)] 2xl:grid-cols-[150px_minmax(0,1fr)] grid-rows-[38px_minmax(0,1fr)]">
      {/* 제목 표시줄 */}
      <div className="col-span-2 relative flex items-center gap-2 px-3.5 bg-gradient-to-b from-[#f6f6f8] to-[#ececef] border-b border-[#dcdce0]">
        <i className="w-3 h-3 rounded-full bg-[#ff5f57] shadow-[inset_0_0_0_.5px_rgba(0,0,0,.18)]" />
        <i className="w-3 h-3 rounded-full bg-[#febc2e] shadow-[inset_0_0_0_.5px_rgba(0,0,0,.18)]" />
        <i className="w-3 h-3 rounded-full bg-[#28c840] shadow-[inset_0_0_0_.5px_rgba(0,0,0,.18)]" />
        <b className="absolute left-1/2 -translate-x-1/2 text-[12.5px] font-bold text-[#3c3c43]">HCG Diagnosis — 모듈</b>
        <span className="ml-auto mono text-[10.5px] text-[#8e8e93] flex items-center gap-1.5"><i className="w-1.5 h-1.5 rounded-full bg-emerald-500 live-dot" />{playing ? 'LIVE' : 'PAUSED'}</span>
      </div>

      {/* 사이드바 */}
      <nav className="bg-[#f2f2f7]/95 border-r border-[#e3e3e8] px-2 py-3 flex flex-col gap-0.5 overflow-y-auto" aria-label="모듈">
        <div className="text-[10.5px] font-bold text-[#8e8e93] px-2.5 pt-2 pb-1">헬스체크</div>
        <div className="flex items-center gap-2 px-2.5 py-1.5 text-[12px] font-semibold text-[#8e8e93] overflow-hidden"><span className="mono text-[9.5px] w-[18px]">◎</span><span className="whitespace-nowrap">전체 14개 영역</span></div>
        <div className="text-[10.5px] font-bold text-[#8e8e93] px-2.5 pt-3 pb-1">모듈 딥진단</div>
        {MODULES.map((x, i) => (
          <button key={x.id} onClick={() => go(i)} aria-current={i === cur}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-left text-[12.5px] font-semibold ${i === cur ? 'bg-[#dfe6fd] text-blue-700' : 'text-[#1c1c1e] hover:bg-black/5'}`}>
            <span className={`mono text-[9.5px] w-[18px] ${i === cur ? 'text-blue-600' : 'text-[#8e8e93]'}`}>{x.id}</span>
            <span className="truncate">{x.n}</span>
            {SIGNAL.has(x.id) && <s className="ml-auto w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />}
          </button>
        ))}
      </nav>

      {/* 본문 */}
      <div className="relative min-h-0 min-w-0 flex flex-col overflow-hidden bg-[#eef1fb]">
        <Blur />
        <div className="relative flex items-end justify-between px-4 pt-3 pb-1.5">
          <div className="min-w-0">
            <div className="mono text-[11px] font-bold tracking-[.16em] grad-text">MODULE {String(cur + 1).padStart(2, '0')}</div>
            <h2 className="text-[21px] font-extrabold tracking-tight mt-0.5 flex items-baseline gap-2.5 min-w-0">{m.n}<small className="text-[13px] font-semibold text-slate-500 truncate">{m.d}</small></h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CtrlBtn label="이전" onClick={() => go(cur - 1)}><ChevronLeft size={15} /></CtrlBtn>
            <span className="mono text-xs font-bold text-slate-700 mx-1.5">{String(cur + 1).padStart(2, '0')} <span className="text-slate-400">/ {String(MODULES.length).padStart(2, '0')}</span></span>
            <CtrlBtn label="다음" onClick={() => go(cur + 1)}><ChevronRight size={15} /></CtrlBtn>
            <CtrlBtn label={playing ? '일시정지' : '재생'} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={14} /> : <Play size={14} />}</CtrlBtn>
          </div>
        </div>
        {playing && !reduce && <div className="relative mx-4 h-0.5 rounded bg-white/70 overflow-hidden"><i key={`${cur}-${tick}`} className="block h-full bg-gradient-to-r from-blue-600 to-purple-500 showcase-prog" style={{ animationDuration: `${AUTO_MS}ms` }} /></div>}
        <Slide key={cur} m={m} />
        <div className="relative px-4 pb-2.5 flex justify-between text-[10.5px] text-slate-500">
          <span>수치는 업종·규모 평균 예시 · 진단 후 이 회사 데이터로 다시 그려집니다</span>
          <span className="hidden xl:inline truncate ml-3">근거 · {m.src}</span>
        </div>
      </div>
    </div>
  );
}

function Slide({ m }: { m: ShowcaseModule }) {
  const svg = useMemo(() => FRAMES[m.sig[1]]?.(m.sig[2]) ?? '', [m]);
  return (
    <div className="relative flex-1 min-h-0 grid gap-2.5 px-4 pt-2.5 pb-2.5 showcase-in" style={{ gridTemplateColumns: 'minmax(0,1.15fr) minmax(0,1fr) minmax(0,1fr)', gridTemplateRows: '1fr 1fr .82fr' }}>
      {/* 대표 프레임 */}
      <Card className="col-span-2 row-span-2">
        <Head n="FRAME" t={m.sig[0]} />
        <svg className="flex-1 w-full min-h-0" viewBox="0 0 520 280" preserveAspectRatio="xMidYMid meet" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="mt-1.5 flex gap-2.5 items-start px-3 py-2 rounded-[10px] bg-gradient-to-br from-rose-600/[.06] to-purple-500/[.06] text-xs text-slate-700 leading-relaxed">
          <b className="mono text-[9.5px] tracking-[.12em] text-rose-600 whitespace-nowrap mt-0.5">FINDING</b>{m.find}
        </div>
      </Card>

      {/* 01 이슈 연쇄 */}
      <Card>
        <Head n="01" t="이슈 연쇄" meta="방치 시" />
        <div className="flex-1 flex flex-col justify-center gap-1.5">
          <div className="px-2.5 py-2 rounded-[10px] bg-rose-50 shadow-[inset_0_0_0_1px_#fecdd3] text-[12.5px] font-extrabold">{m.iss[0]}<small className="block text-[10.5px] text-rose-800 font-semibold">{m.iss[1]}</small></div>
          <div className="grid grid-cols-3 gap-1.5 relative before:absolute before:left-[16%] before:right-[16%] before:-top-1 before:border-t-[1.5px] before:border-dashed before:border-rose-300">
            {m.iss[2].map(([c, n, l]) => { const I = CAT_ICON[c]; return (
              <div key={n} className="bg-white rounded-[10px] shadow-[inset_0_0_0_1px_#eef0f6] px-1 py-2 text-center min-w-0">
                <div className="w-6 h-6 mx-auto rounded-[7px] grid place-items-center bg-rose-50 text-rose-600"><I size={14} /></div>
                <b className="block text-[10.5px] 2xl:text-[11px] font-extrabold mt-1 leading-tight">{n}</b>
                <small className="mono text-[9.5px] text-slate-500">{l}</small>
              </div>); })}
          </div>
        </div>
      </Card>

      {/* 02 핵심 지표 (불릿 차트) */}
      <Card>
        <Head n="02" t="핵심 지표" meta="│ 업계 기준" />
        <div className="flex-1 flex flex-col justify-center gap-2.5">
          {m.kpi.map(([a, v, u, bench, inv]) => {
            const num = typeof v === 'number' ? v : 0;
            const mx = Math.max(num, bench) * 1.35 || 1;
            const good = inv ? num <= bench : num >= bench;
            return (
              <div key={a}>
                <div className="flex justify-between text-[11.5px] font-semibold text-slate-700"><span className="truncate">{a}</span>
                  <span className="whitespace-nowrap"><b className="text-[13px] font-extrabold text-slate-900">{v}{u}</b><em className={`not-italic mono text-[10px] font-bold ml-1.5 ${good ? 'text-emerald-600' : 'text-rose-600'}`}>{good ? '양호' : '미달'}</em></span></div>
                <div className="relative h-2 rounded mt-1" style={{ background: inv ? 'linear-gradient(90deg,#dcfce7 0 33%,#fef3c7 33% 66%,#fee2e2 66%)' : 'linear-gradient(90deg,#fee2e2 0 33%,#fef3c7 33% 66%,#dcfce7 66%)' }}>
                  <i className="absolute left-0 top-0.5 h-1 rounded-sm bg-slate-900" style={{ width: `${(num / mx) * 100}%` }} />
                  <s className="absolute -top-[3px] w-0.5 h-3.5 bg-blue-600" style={{ left: `${(bench / mx) * 100}%` }} />
                </div>
              </div>);
          })}
        </div>
      </Card>

      {/* 03 HR 성숙도 */}
      <Card>
        <Head n="03" t="HR 성숙도" meta={`● 현재 ◇ 목표 L${m.to}`} />
        <div className="flex-1 flex flex-col justify-center gap-2">
          {m.mat.map(([n, lv]) => (
            <div key={n} className="grid grid-cols-[62px_1fr_30px] gap-2 items-center text-[11.5px] font-semibold text-slate-700">
              <span className="truncate">{n}</span>
              <div className="relative grid grid-cols-4 gap-0.5 h-2">
                {[1, 2, 3, 4].map((k) => <s key={k} className="rounded-sm" style={{ background: k <= Math.floor(lv) ? 'linear-gradient(90deg,#93c5fd,#6366f1)' : k > lv && k - lv < 1 ? 'linear-gradient(90deg,#c7d2fe 50%,#eef0f6 50%)' : '#eef0f6' }} />)}
                <b className="absolute -top-0.5 w-3 h-3 rounded-full bg-white shadow-[0_0_0_2.5px_#4f46e5]" style={{ left: `calc(${((lv - 1) / 3) * 100}% - 6px)` }} />
                <u className="absolute -top-0.5 w-[11px] h-[11px] rotate-45 border-2 border-fuchsia-600 bg-white" style={{ left: `calc(${((m.to - 1) / 3) * 100}% - 6px)` }} />
              </div>
              <em className="not-italic mono text-[11px] font-extrabold text-slate-900">L{lv}</em>
            </div>
          ))}
          <div className="hidden 2xl:grid grid-cols-[62px_repeat(4,1fr)_30px] gap-x-2 mono text-[8px] text-slate-400 whitespace-nowrap"><span className="col-start-2">Reactive</span><span>Systematic</span><span>Strategic</span><span>Agile</span></div>
        </div>
      </Card>

      {/* 04 연관 모듈 */}
      <Card>
        <Head n="04" t="연관 모듈" meta="선 굵기 = 연결 강도" />
        <svg viewBox="0 0 300 130" className="flex-1 w-full min-h-0" aria-label="연관 모듈">
          <defs><linearGradient id="ng" x1="0" x2="1"><stop offset="0" stopColor="#2563eb" /><stop offset="1" stopColor="#a855f7" /></linearGradient></defs>
          {m.rel.map(([id, w], i) => { const a = ((-160 + i * 70) * Math.PI) / 180, x = 150 + 105 * Math.cos(a), y = 62 + 50 * Math.sin(a) + 28;
            return <line key={id} x1={150} y1={74} x2={x} y2={y} stroke="url(#ng)" strokeWidth={w * 1.4} strokeLinecap="round" />; })}
          {m.rel.map(([id], i) => { const a = ((-160 + i * 70) * Math.PI) / 180, x = 150 + 105 * Math.cos(a), y = 62 + 50 * Math.sin(a) + 28;
            return <g key={id}><rect x={x - 38} y={y - 13} width={76} height={26} rx={13} fill="#fff" stroke="#e9d5ff" /><text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="#7c3aed">{id} {NAME[id]}</text></g>; })}
          <rect x={106} y={60} width={88} height={30} rx={15} fill="url(#ng)" />
          <text x={150} y={79} textAnchor="middle" fontSize={12} fontWeight={850} fill="#fff">{m.id} {m.n}</text>
        </svg>
      </Card>

      {/* 05 진단 구성 */}
      <Card>
        <Head n="05" t="진단 구성" />
        <div className="grid grid-cols-2 gap-1.5 flex-1 content-center">
          {(['문항', '인터뷰', '자료', '기간'] as const).map((k, i) => (
            <div key={k} className="px-2.5 py-1.5 rounded-[9px] bg-slate-50 min-w-0"><span className="block text-[10.5px] text-slate-500 font-semibold">{k}</span><b title={m.cfg[i]} className="text-[12px] font-extrabold block truncate 2xl:whitespace-normal 2xl:leading-snug">{m.cfg[i]}</b></div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`min-h-0 overflow-hidden flex flex-col rounded-[14px] bg-white/[.88] shadow-[inset_0_0_0_1px_#fff,0_14px_30px_-24px_rgba(30,41,99,.55)] px-3 py-2.5 ${className}`}>{children}</div>;
}
function Head({ n, t, meta }: { n: string; t: string; meta?: string }) {
  return (
    <div className="flex justify-between items-center mb-1.5 gap-2">
      <div className="text-[13px] font-extrabold flex items-center gap-2 min-w-0"><i className="not-italic mono text-[9.5px] font-extrabold text-white rounded-md px-1.5 py-0.5 bg-gradient-to-br from-blue-500 to-violet-500">{n}</i><span className="truncate">{t}</span></div>
      {meta && <div className="hidden 2xl:block text-[10.5px] text-slate-400 font-semibold whitespace-nowrap">{meta}</div>}
    </div>
  );
}
function CtrlBtn({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return <button aria-label={label} onClick={onClick} className="w-[30px] h-[30px] rounded-[9px] bg-white/85 grid place-items-center text-slate-700 shadow-[inset_0_0_0_1px_#fff,0_4px_10px_-8px_rgba(15,23,42,.4)] hover:bg-white">{children}</button>;
}
function Blur() {
  return <div aria-hidden className="absolute -inset-[20%] blur-[10px] pointer-events-none" style={{ background: 'radial-gradient(40% 40% at 12% 10%,rgba(147,197,253,.5),transparent 70%),radial-gradient(35% 40% at 88% 12%,rgba(216,180,254,.42),transparent 70%),radial-gradient(45% 45% at 50% 85%,rgba(186,230,253,.5),transparent 70%),radial-gradient(30% 35% at 92% 92%,rgba(244,194,248,.38),transparent 70%)' }} />;
}
