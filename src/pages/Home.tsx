import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Check, ClipboardList, Gauge, Stethoscope } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { ModuleShowcase } from '../components/home/ModuleShowcase';
import { MODULES } from '../lib/showcase';

type Opt = 1 | 2 | 3 | 4;
const OPTIONS: { id: Opt; title: string; tag: string; icon: ReactNode; desc: string; cta: string; to: string }[] = [
  { id: 1, title: 'HR 헬스체크', tag: '약 3주', icon: <Stethoscope size={18} />, desc: '인사제도 전반을 넓게 점검합니다. 어디가 아픈지 모를 때. 결과에서 깊게 볼 모듈을 추천합니다.', cta: 'HR 헬스체크 시작', to: '/new?kind=health' },
  { id: 2, title: '모듈 딥진단', tag: '약 2주', icon: <ClipboardList size={18} />, desc: '고민이 분명할 때, 해당 영역만 골라 깊게 진단합니다.', cta: '모듈 고르고 시작', to: '/new?kind=module' },
  { id: 3, title: 'AX 진단', tag: '약 3주', icon: <Bot size={18} />, desc: 'AI 전환이 어디까지 왔는지. 전략·거버넌스·업무·데이터·인재·인사·문화 등 9개 차원의 수준과 준비도를 봅니다.', cta: 'AX 진단 시작', to: '/new?kind=ax' },
  { id: 4, title: '셀프 체크', tag: '5분 · 무료', icon: <Gauge size={18} />, desc: '무엇을 진단할지 모를 때. 몇 가지 질문에 답하면 진단 방식과 먼저 볼 모듈을 추천합니다.', cta: '셀프 체크 시작', to: '/self-check' },
];

export default function Home() {
  const nav = useNavigate();
  const [sel, setSel] = useState<Opt>(1);
  const cur = OPTIONS.find((o) => o.id === sel)!;
  return (
    <AppShell wide>
      <div className="h-full min-h-0 grid lg:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[350px_minmax(0,1fr)] gap-6 lg:gap-14 xl:gap-20">
        {/* 왼쪽: 진단 방식 선택 */}
        <section className="flex flex-col gap-3 min-h-0">
          <h1 className="text-2xl font-extrabold tracking-tight leading-snug"><span className="grad-text">Organization Diagnosis</span><br />조직·인사 진단</h1>
          <div role="radiogroup" aria-label="진단 방식" className="flex flex-col gap-2.5">
            {OPTIONS.map((o) => {
              const on = o.id === sel;
              return (
                <button key={o.id} role="radio" aria-checked={on} onClick={() => setSel(o.id)}
                  className={`text-left rounded-2xl border px-[18px] ${on ? 'py-[14px]' : 'py-[11px]'} transition ${on ? 'border-blue-300 bg-gradient-to-b from-white to-[#f7f9ff] shadow-[0_14px_30px_-18px_rgba(37,99,235,.6),inset_0_0_0_1px_#bfdbfe]' : 'border-slate-200 bg-white hover:border-blue-200'}`}>
                  <div className="flex items-center">
                    <span className={`mono text-[10.5px] font-extrabold tracking-[.16em] ${on ? 'text-blue-600' : 'text-slate-400'}`}>OPTION {o.id}</span>
                    <span className="ml-auto mr-2.5 mono text-[10.5px] font-bold text-slate-500">{o.tag}</span>
                    <span className={`w-[18px] h-[18px] rounded-full shrink-0 ${on ? 'border-[5.5px] border-blue-600' : 'border-[1.5px] border-slate-300'}`} />
                  </div>
                  <div className={`flex items-center gap-2.5 ${on ? 'mt-2' : 'mt-1.5'}`}>
                    <span className={`w-[34px] h-[34px] rounded-[10px] grid place-items-center ${o.id === 3 ? 'bg-violet-50 text-violet-600' : 'bg-blue-50 text-blue-600'}`}>{o.icon}</span>
                    <span className="text-[16.5px] font-extrabold">{o.title}</span>{o.id === 3 && <span className="text-[9.5px] font-extrabold text-violet-600 bg-violet-100 rounded px-1.5 py-0.5">NEW</span>}
                  </div>
                  <p className={`text-[12.5px] text-slate-500 mt-1.5 leading-relaxed ${on ? '' : 'hidden [@media(min-height:860px)]:block line-clamp-1'}`}>{o.desc}</p>
                  {o.id === 2 && on && (
                    <div className="grid grid-cols-3 gap-1.5 mt-2.5">
                      {MODULES.map((m) => <span key={m.id} className="text-xs font-bold text-slate-700 bg-slate-50 rounded-lg px-2 py-1.5 truncate"><i className="not-italic mono text-[9.5px] text-slate-400 mr-1">{m.id}</i>{m.n}</span>)}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex-1" />
          <div className="flex flex-col gap-2">
            <span className="text-xs text-slate-500">선택 <b className="mono text-blue-600">OPTION {sel}</b> · {cur.title}</span>
            <button onClick={() => nav(cur.to)} className="grad-btn h-[52px] rounded-xl text-white text-[15px] font-extrabold inline-flex items-center justify-center gap-2 hover:brightness-110">
              {cur.cta}<ArrowRight size={17} />
            </button>
          </div>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-slate-500 px-1">
            {['HCG 컨설턴트 검수 후 발행', '진단별 격리 보안', '5명 미만 그룹 비표시'].map((t) => <span key={t} className="inline-flex items-center gap-1"><Check size={12} className="text-emerald-600" strokeWidth={3} />{t}</span>)}
          </div>
        </section>

        {/* 오른쪽: 모듈 쇼케이스 (화면이 좁으면 숨김) */}
        <section className="hidden lg:block min-h-[640px] lg:min-h-0 py-1" aria-label="모듈 쇼케이스">
          <ModuleShowcase />
        </section>
      </div>
    </AppShell>
  );
}
