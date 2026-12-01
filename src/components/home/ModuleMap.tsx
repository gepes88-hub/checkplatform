import { useMemo } from 'react';
import { Banknote, TrendingDown, UserMinus } from 'lucide-react';
import { MAP_EDGE, MAP_OUT, MAP_POS, MAP_STORY, MODULES } from '../../lib/showcase';

const NAME = Object.fromEntries(MODULES.map((m) => [m.id, m.n]));
const TIERS: [string, string, number][] = [['기반', 'Foundation', 0.84], ['제도', 'HR System', 0.5], ['운영·문화', 'Culture', 0.16]];
const COL = ['#e11d48', '#e11d48', '#f59e0b', '#a78bfa'];
const FILL = ['#e11d48', '#fff1f2', '#fffbeb', '#f5f3ff'];
const STROKE = ['#e11d48', '#fb7185', '#fbbf24', '#c4b5fd'];
const W = 500, H = 390;
const P = (id: string): [number, number] => [MAP_POS[id][0] * (W - 168) + 104, MAP_POS[id][1] * H];

/** 출발 모듈에서 영향이 번지는 순서(1~3차)를 너비 우선으로 계산 */
function spread(src: string) {
  const ord: Record<string, number> = { [src]: 0 };
  const path: { a: string; b: string; w: number; o: number }[] = [];
  const q = [src];
  while (q.length) {
    const a = q.shift()!;
    if (ord[a] >= 3) continue;
    for (const [b, w] of MAP_EDGE[a] ?? []) {
      if (ord[b] === undefined) { ord[b] = ord[a] + 1; q.push(b); path.push({ a, b, w, o: ord[b] }); }
    }
  }
  return { ord, path };
}

/** 홈 쇼케이스 '모듈 연결 지도' — 한 모듈의 문제가 다른 모듈과 경영 결과로 번지는 모습 */
export function ModuleMap({ src, onSrc }: { src: number; onSrc: (i: number) => void }) {
  const id = MODULES[src].id;
  const { ord, path } = useMemo(() => spread(id), [id]);
  const tot = useMemo(() => {
    const t = { stay: 0, prod: 0, fin: 0 };
    for (const [m, o] of Object.entries(ord)) {
      const k = o === 0 ? 1 : o === 1 ? 0.6 : o === 2 ? 0.35 : 0.2;
      t.stay += MAP_OUT[m].stay * k; t.prod += MAP_OUT[m].prod * k; t.fin += MAP_OUT[m].fin * k;
    }
    return t;
  }, [ord]);
  const mx = Math.max(tot.stay, tot.prod, tot.fin);

  return (
    <div className="relative flex-1 min-h-0 grid gap-2.5 px-4 pt-2.5 pb-2.5 showcase-in" style={{ gridTemplateColumns: 'minmax(0,1.75fr) minmax(0,1fr)' }}>
      <div className="min-h-0 flex flex-col rounded-[14px] bg-white/[.88] shadow-[inset_0_0_0_1px_#fff,0_14px_30px_-24px_rgba(30,41,99,.55)] px-3.5 py-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11.5px] font-bold text-slate-700">출발 모듈 · <b className="text-rose-600">{MODULES[src].id} {MODULES[src].n}</b></span>
          <span className="text-[10.5px] text-slate-400 font-semibold">박스를 누르면 출발 모듈이 바뀝니다</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="flex-1 w-full min-h-0" aria-label={`${NAME[id]}에서 시작하는 문제 전파`}>
          <defs>
            {COL.map((c, o) => <marker key={o} id={`mar${o}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill={c} /></marker>)}
          </defs>
          {TIERS.map(([n, e, y]) => (
            <g key={n}>
              <rect x={6} y={y * H - 36} width={W - 12} height={72} rx={14} fill="rgba(255,255,255,.45)" stroke="rgba(226,232,240,.9)" />
              <text x={16} y={y * H - 3} fontSize={11.5} fontWeight={800} fill="#334155">{n}</text>
              <text x={16} y={y * H + 11} fontSize={8} fill="#94a3b8" fontFamily="ui-monospace,monospace">{e}</text>
            </g>
          ))}
          {Object.entries(MAP_EDGE).flatMap(([a, arr]) => arr.map(([b]) => { const [x1, y1] = P(a), [x2, y2] = P(b);
            return <line key={`${a}${b}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#cbd5e1" strokeDasharray="2 4" opacity={0.6} />; }))}
          {path.map((p) => {
            const [x1, y1] = P(p.a), [x2, y2] = P(p.b);
            const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, r = 40;
            const sx = x1 + ux * r, sy = y1 + uy * r * 0.55, ex = x2 - ux * r, ey = y2 - uy * r * 0.55;
            let d = `M${sx},${sy}L${ex},${ey}`, mx2 = (sx + ex) / 2, my2 = (sy + ey) / 2;
            if (Math.abs(y2 - y1) < 5) { // 같은 층: 아래로 휘게
              const dir = x2 > x1 ? 1 : -1;
              d = `M${x1 + dir * 20},${y1 + 22}Q${(x1 + x2) / 2},${y1 + 70} ${x2 - dir * 20},${y2 + 22}`; mx2 = (x1 + x2) / 2; my2 = y1 + 46;
            }
            return (
              <g key={`${p.a}${p.b}`}>
                <path d={d} fill="none" stroke={COL[p.o]} strokeWidth={p.w * 1.3} strokeLinecap="round" markerEnd={`url(#mar${p.o})`} opacity={p.o === 1 ? 0.95 : p.o === 2 ? 0.8 : 0.65} className="map-flow" />
                <rect x={mx2 - 15} y={my2 - 9} width={30} height={18} rx={9} fill="#fff" stroke={COL[p.o]} />
                <text x={mx2} y={my2 + 4} textAnchor="middle" fontSize={9.5} fontWeight={800} fill={COL[p.o]}>{p.o}차</text>
              </g>
            );
          })}
          {MODULES.map((m) => {
            const [x, y] = P(m.id), o = ord[m.id], hit = o !== undefined;
            return (
              <g key={m.id} role="button" tabIndex={0} aria-label={`${m.n}에서 시작`} className="cursor-pointer map-node"
                onClick={() => onSrc(MODULES.findIndex((x) => x.id === m.id))}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSrc(MODULES.findIndex((x) => x.id === m.id)); } }}>
                {o === 0 && <rect x={x - 44} y={y - 24} width={88} height={48} rx={14} fill="none" stroke="#e11d48" className="map-pulse" />}
                <rect x={x - 39} y={y - 20} width={78} height={40} rx={11} fill={hit ? FILL[o] : '#fff'} stroke={hit ? STROKE[o] : '#e2e8f0'} strokeWidth={hit ? 1.6 : 1} />
                <text x={x} y={y - 3} textAnchor="middle" fontSize={9.5} fontWeight={800} fontFamily="ui-monospace,monospace" fill={o === 0 ? '#ffe4e6' : hit ? STROKE[o] : '#94a3b8'}>{m.id}</text>
                <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fontWeight={800} fill={o === 0 ? '#fff' : hit ? '#0f172a' : '#94a3b8'}>{m.n}</text>
              </g>
            );
          })}
        </svg>
        <div className="flex gap-3 text-[10.5px] text-slate-500 font-semibold mt-1">
          {['문제 발생', '1차 영향', '2차 영향', '3차 영향'].map((t, o) => <span key={t} className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: FILL[o], boxShadow: `inset 0 0 0 1.5px ${STROKE[o]}` }} />{t}</span>)}
          <span className="ml-auto text-slate-400">선 굵기 = 연결 강도</span>
        </div>
      </div>

      <div className="min-h-0 flex flex-col gap-2.5">
        <div className="min-h-0 flex-1 overflow-hidden rounded-[14px] bg-white/[.88] shadow-[inset_0_0_0_1px_#fff,0_14px_30px_-24px_rgba(30,41,99,.55)] px-3 py-2.5">
          <MapHead n="01" t="무슨 일이 벌어지나" meta="방치하면" />
          <div className="flex flex-col">
            {MAP_STORY[id].map(([tag, t, d], k, arr) => (
              <div key={t} className="relative grid grid-cols-[22px_1fr] gap-2.5 py-1.5">
                {k < arr.length - 1 && <span className="absolute left-[10px] top-[30px] -bottom-1 border-l-[1.5px] border-dashed border-rose-300" />}
                <span className="relative z-[1] w-[22px] h-[22px] rounded-full grid place-items-center mono text-[10.5px] font-extrabold text-white bg-gradient-to-br from-rose-400 to-rose-600">{k + 1}</span>
                <div className="min-w-0">
                  <div className="mono text-[9.5px] font-bold text-rose-700">{tag}</div>
                  <b className="block text-[12.5px] font-extrabold mt-px">{t}</b>
                  <p className="text-[11.5px] text-slate-700 leading-relaxed mt-0.5">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[14px] bg-white/[.88] shadow-[inset_0_0_0_1px_#fff,0_14px_30px_-24px_rgba(30,41,99,.55)] px-3 py-2.5">
          <MapHead n="02" t="경영 결과로" meta="누적 영향" />
          {([['stay', '재직·몰입', UserMinus], ['prod', '생산성', TrendingDown], ['fin', '인건비 효율', Banknote]] as const).map(([k, n, I]) => {
            const r = tot[k] / mx;
            return (
              <div key={k} className="grid grid-cols-[24px_64px_1fr_30px] gap-2 items-center py-1 text-[11.5px]">
                <span className="w-6 h-6 rounded-[7px] grid place-items-center bg-rose-50 text-rose-600"><I size={13} /></span>
                <b className="font-bold">{n}</b>
                <div className="h-[7px] rounded bg-slate-100 overflow-hidden"><i className="block h-full bg-gradient-to-r from-rose-300 to-rose-600" style={{ width: `${r * 100}%` }} /></div>
                <em className="not-italic text-[10.5px] font-extrabold text-rose-700">{r > 0.75 ? '높음' : r > 0.45 ? '중간' : '낮음'}</em>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MapHead({ n, t, meta }: { n: string; t: string; meta: string }) {
  return (
    <div className="flex justify-between items-center mb-1.5">
      <div className="text-[13px] font-extrabold flex items-center gap-2"><i className="not-italic mono text-[9.5px] font-extrabold text-white rounded-md px-1.5 py-0.5 bg-gradient-to-br from-blue-500 to-violet-500">{n}</i>{t}</div>
      <div className="text-[10.5px] text-slate-400 font-semibold">{meta}</div>
    </div>
  );
}
