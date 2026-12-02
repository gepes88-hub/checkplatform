import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Bot, ChevronLeft, ChevronRight, ClipboardList, FileText, Mic, Network, Pause, Play } from 'lucide-react';
import { AX_MODULE, MODULES, ROOT, TOOL, type Evidence, type ShowcaseModule } from '../../lib/showcase';
import { ModuleMap } from './ModuleMap';
import { FRAMES } from './frames';

const AUTO_MS = 8000;
/** 셀프 체크·과거 진단에서 신호가 강하다고 가정한 모듈(사이드바 빨간 점) — 지금은 예시 */
const SIGNAL = new Set(['M1', 'M2', 'M9']);
/** 슬라이드 순서: 모듈 M1~M9 → AX 진단 */
const SLIDES: ShowcaseModule[] = [...MODULES, AX_MODULE];

/** 홈 오른쪽: macOS 앱 창 모양의 '모듈 쇼케이스'. 8초마다 다음 모듈로 넘어간다. */
export function ModuleShowcase() {
  const [cur, setCur] = useState(1);
  const [view, setView] = useState<'module' | 'map'>('module');
  const [mapSrc, setMapSrc] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [tick, setTick] = useState(0); // 진행바 재시작용
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!playing || reduce || view === 'map') return;
    const t = setTimeout(() => setCur((c) => (c + 1) % SLIDES.length), AUTO_MS);
    return () => clearTimeout(t);
  }, [cur, playing, tick, reduce, view]);

  const go = (i: number) => { setView('module'); setCur((i + SLIDES.length) % SLIDES.length); setTick((x) => x + 1); };
  const m = SLIDES[cur];
  const isAx = m.id === 'AX';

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
        <div className="text-[10.5px] font-bold text-[#8e8e93] px-2.5 pt-2 pb-1">전체 보기</div>
        <button onClick={() => setView('map')} aria-current={view === 'map'}
          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-left text-[12.5px] font-semibold text-rose-700 ${view === 'map' ? 'bg-rose-100' : 'hover:bg-black/5'}`}>
          <Network size={13} className="shrink-0" /><span className="whitespace-nowrap">모듈 연결 지도</span></button>
        <div className="text-[10.5px] font-bold text-[#8e8e93] px-2.5 pt-3 pb-1">모듈 딥진단</div>
        {MODULES.map((x, i) => (
          <button key={x.id} onClick={() => go(i)} aria-current={view === 'module' && i === cur}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-left text-[12.5px] font-semibold ${view === 'module' && i === cur ? 'bg-[#dfe6fd] text-blue-700' : 'text-[#1c1c1e] hover:bg-black/5'}`}>
            <span className={`mono text-[9.5px] w-[18px] ${view === 'module' && i === cur ? 'text-blue-600' : 'text-[#8e8e93]'}`}>{x.id}</span>
            <span className="truncate">{x.n}</span>
            {SIGNAL.has(x.id) && <s className="ml-auto w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />}
          </button>
        ))}
        <div className="text-[10.5px] font-bold text-[#8e8e93] px-2.5 pt-3 pb-1">AX 진단</div>
        <button onClick={() => go(SLIDES.length - 1)} aria-current={view === 'module' && isAx}
          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-left text-[12.5px] font-semibold ${view === 'module' && isAx ? 'bg-[#efe7ff] text-violet-700' : 'text-[#1c1c1e] hover:bg-black/5'}`}>
          <Bot size={13} className={`shrink-0 ${view === 'module' && isAx ? 'text-violet-600' : 'text-[#8e8e93]'}`} /><span className="whitespace-nowrap">AI 전환</span>
        </button>
      </nav>

      {/* 본문 */}
      <div className="relative min-h-0 min-w-0 flex flex-col overflow-hidden bg-[#eef1fb]">
        <Blur />
        {view === 'map' ? (
          <div className="relative px-4 pt-3 pb-1.5">
            <div className="mono text-[11px] font-bold tracking-[.16em] grad-text">SYSTEM VIEW</div>
            <h2 className="text-[21px] font-extrabold tracking-tight mt-0.5 flex items-baseline gap-2.5">모듈 연결 지도<small className="text-[13px] font-semibold text-slate-500">한 곳의 문제가 어디로 번지는가</small></h2>
          </div>
        ) : (<>
        <div className="relative flex items-end justify-between px-4 pt-3 pb-1.5">
          <div className="min-w-0">
            <div className="mono text-[11px] font-bold tracking-[.16em] grad-text">{isAx ? 'AX DIAGNOSIS · OPTION 3' : `MODULE ${String(cur + 1).padStart(2, '0')}`}</div>
            <h2 className="text-[21px] font-extrabold tracking-tight mt-0.5 flex items-baseline gap-2.5 min-w-0">{m.n}<small className="text-[13px] font-semibold text-slate-500 truncate">{m.d}</small></h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CtrlBtn label="이전" onClick={() => go(cur - 1)}><ChevronLeft size={15} /></CtrlBtn>
            <span className="mono text-xs font-bold text-slate-700 mx-1.5">{String(cur + 1).padStart(2, '0')} <span className="text-slate-400">/ {String(SLIDES.length).padStart(2, '0')}</span></span>
            <CtrlBtn label="다음" onClick={() => go(cur + 1)}><ChevronRight size={15} /></CtrlBtn>
            <CtrlBtn label={playing ? '일시정지' : '재생'} onClick={() => setPlaying((p) => !p)}>{playing ? <Pause size={14} /> : <Play size={14} />}</CtrlBtn>
          </div>
        </div>
        {playing && !reduce && <div className="relative mx-4 h-0.5 rounded bg-white/70 overflow-hidden"><i key={`${cur}-${tick}`} className="block h-full bg-gradient-to-r from-blue-600 to-purple-500 showcase-prog" style={{ animationDuration: `${AUTO_MS}ms` }} /></div>}
        </>)}
        {view === 'map' ? <ModuleMap key={`map-${mapSrc}`} src={mapSrc} onSrc={setMapSrc} /> : <Slide key={cur} m={m} />}
        <div className="relative px-4 pb-2.5 flex justify-between text-[10.5px] text-slate-500">
          <span>수치는 업종·규모 평균 예시 · 진단 후 이 회사 데이터로 다시 그려집니다</span>
        </div>
      </div>
    </div>
  );
}

const EV: Record<Evidence, string> = { 규정: 'bg-fuchsia-50 text-fuchsia-700', 설문: 'bg-blue-50 text-blue-700', 인터뷰: 'bg-violet-50 text-violet-700', 데이터: 'bg-cyan-50 text-cyan-700' };

function Slide({ m }: { m: ShowcaseModule }) {
  const svg = useMemo(() => FRAMES[m.sig[1]]?.(m.sig[2]) ?? '', [m]);
  const tool = TOOL[m.id];
  const avg = m.mat.reduce((a, b) => a + b[1], 0) / m.mat.length;
  const top = m.lv ?? 4;
  return (
    <div className="relative flex-1 min-h-0 grid gap-2.5 px-4 pt-2.5 pb-2.5 showcase-in"
      style={{ gridTemplateColumns: 'minmax(0,1.15fr) minmax(0,1fr) minmax(0,1fr)', gridTemplateRows: '1fr 1fr .82fr', gridTemplateAreas: '"sig sig tool" "sig sig tool" "root kpi goal"' }}>
      {/* 대표 프레임 */}
      <Card style={{ gridArea: 'sig' }}>
        <Head n="FRAME" t={m.sig[0]} />
        <svg className="flex-1 w-full min-h-0" viewBox="0 0 520 280" preserveAspectRatio="xMidYMid meet" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="mt-1.5 flex gap-2.5 items-start px-3 py-2 rounded-[10px] bg-gradient-to-br from-rose-600/[.06] to-purple-500/[.06] text-xs text-slate-700 leading-relaxed">
          <b className="mono text-[9.5px] tracking-[.12em] text-rose-600 whitespace-nowrap mt-0.5">FINDING</b>{m.find}
        </div>
      </Card>

      {/* 진단 툴 */}
      <Card style={{ gridArea: 'tool' }}>
        <Head n="TOOL" t="진단 툴" meta={`기간 ${m.cfg[3]}`} />
        <div className="flex-1 min-h-0 flex flex-col divide-y divide-dashed divide-slate-200">
          <ToolRow icon={<ClipboardList size={13} />} tone="bg-blue-50 text-blue-600" title="서베이" meta={`${tool.sv[0]} · ${tool.sv[1]}`}>
            <div className="flex flex-wrap gap-1 mt-1.5">{tool.sv[2].map((x) => <span key={x} className="text-[10.5px] font-bold text-blue-700 bg-blue-50 rounded-md px-1.5 py-0.5">{x}</span>)}</div>
          </ToolRow>
          <ToolRow icon={<Mic size={13} />} tone="bg-violet-50 text-violet-600" title="인터뷰" meta={tool.iv[0]}>
            <div className="mt-1 flex flex-col gap-0.5">{tool.iv[1].map((x) => <div key={x} className="text-[11px] text-slate-700 pl-2 border-l-2 border-violet-200 leading-snug">“{x}”</div>)}</div>
          </ToolRow>
          <ToolRow icon={<FileText size={13} />} tone="bg-fuchsia-50 text-fuchsia-600" title="문헌·데이터" meta={`${tool.dc.length}종 판독`}>
            <div className="mt-1 flex flex-col gap-0.5">{tool.dc.map((x) => <span key={x} className="text-[10.5px] text-slate-700 font-semibold flex items-center gap-1 truncate"><FileText size={11} className="text-fuchsia-600 shrink-0" />{x}</span>)}</div>
          </ToolRow>
        </div>
      </Card>

      {/* 01 Root Cause */}
      <Card style={{ gridArea: 'root' }}>
        <Head n="01" t="Root Cause" meta="근본 원인" />
        <div className="relative flex-1 flex flex-col justify-center gap-1 before:absolute before:left-[10px] before:top-3 before:bottom-3 before:border-l-[1.5px] before:border-dashed before:border-rose-300">
          {ROOT[m.id].map(([t, ev], k) => (
            <div key={t} className="relative grid grid-cols-[22px_1fr_auto] gap-2 items-center py-0.5">
              <span className="w-[21px] h-[21px] rounded-full grid place-items-center mono text-[10.5px] font-extrabold text-white bg-gradient-to-br from-rose-400 to-rose-700 shadow-[0_0_0_3px_#fff] z-[1]">{k + 1}</span>
              <b className="text-xs font-extrabold truncate">{t}</b>
              <span className={`text-[9.5px] font-extrabold rounded px-1.5 py-0.5 whitespace-nowrap ${EV[ev]}`}>{ev}</span>
            </div>
          ))}
        </div>
        <div className="mt-1.5 hidden min-[1400px]:flex items-center gap-2 px-2.5 py-1 rounded-[9px] bg-gradient-to-r from-rose-50 to-pink-50 shadow-[inset_0_0_0_1px_#fecdd3] text-[11.5px] font-extrabold text-rose-800 truncate"><span className="text-rose-600">→</span>{m.iss[0]}</div>
      </Card>

      {/* 02 핵심 지표 */}
      <Card style={{ gridArea: 'kpi' }}>
        <Head n="02" t="핵심 지표" meta="│ 업계 기준" />
        <div className="flex-1 flex flex-col justify-center gap-1.5">
          {m.kpi.map(([a, v, u, bench, inv]) => {
            const num = typeof v === 'number' ? v : 0;
            const mx = Math.max(num, bench) * 1.35 || 1;
            const good = inv ? num <= bench : num >= bench;
            return (
              <div key={a}>
                <div className="flex justify-between text-[11px] font-semibold text-slate-700"><span className="truncate">{a}</span>
                  <span className="whitespace-nowrap"><b className="text-[13px] font-extrabold text-slate-900">{v}{u}</b><em className={`not-italic mono text-[10px] font-bold ml-1.5 ${good ? 'text-emerald-600' : 'text-rose-600'}`}>{good ? '양호' : '미달'}</em></span></div>
                <div className="relative h-1.5 rounded mt-0.5" style={{ background: inv ? 'linear-gradient(90deg,#dcfce7 0 33%,#fef3c7 33% 66%,#fee2e2 66%)' : 'linear-gradient(90deg,#fee2e2 0 33%,#fef3c7 33% 66%,#dcfce7 66%)' }}>
                  <i className="absolute left-0 top-px h-1 rounded-sm bg-slate-900" style={{ width: `${(num / mx) * 100}%` }} />
                  <s className="absolute -top-[3px] w-0.5 h-3 bg-blue-600" style={{ left: `${(bench / mx) * 100}%` }} />
                </div>
              </div>);
          })}
        </div>
      </Card>

      {/* 03 HR 성숙도 목표 */}
      <Card style={{ gridArea: 'goal' }}>
        <Head n="03" t={m.id === 'AX' ? 'AX 수준 목표' : 'HR 성숙도 목표'} meta={`L${avg.toFixed(1)} → L${m.to}.0${top !== 4 ? ` / ${top}` : ''}`} />
        <div className="flex-1 flex flex-col justify-center gap-2">
          {m.mat.map(([n, lv]) => (
            <div key={n} className="grid grid-cols-[56px_1fr_30px] gap-2 items-center text-[11px] font-bold text-slate-700">
              <span className="truncate">{n}</span>
              <div className="relative h-1.5 rounded bg-slate-100">
                <i className="absolute left-0 top-0 bottom-0 rounded bg-gradient-to-r from-blue-300 to-indigo-500 min-w-[4px]" style={{ width: `${((lv - 1) / (top - 1)) * 100}%` }} />
                <u className="absolute -top-[3px] w-2.5 h-2.5 -ml-[5px] rotate-45 border-2 border-fuchsia-600 bg-white" style={{ left: `${((m.to - 1) / (top - 1)) * 100}%` }} />
              </div>
              <em className="not-italic mono text-[10.5px] font-extrabold text-slate-900">L{lv}</em>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ToolRow({ icon, tone, title, meta, children }: { icon: ReactNode; tone: string; title: string; meta: string; children: ReactNode }) {
  return (
    <div className="py-2 min-w-0">
      <div className="flex items-center gap-2"><span className={`w-6 h-6 rounded-[7px] grid place-items-center ${tone}`}>{icon}</span><b className="text-[12.5px] font-extrabold">{title}</b><em className="not-italic ml-auto text-[10.5px] text-slate-500 font-bold truncate">{meta}</em></div>
      {children}
    </div>
  );
}

function Card({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <div style={style} className={`min-h-0 overflow-hidden flex flex-col rounded-[14px] bg-white/[.88] shadow-[inset_0_0_0_1px_#fff,0_14px_30px_-24px_rgba(30,41,99,.55)] px-3 py-2.5 ${className}`}>{children}</div>;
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
