import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, LogOut, Check, Eye, LayoutDashboard, ChevronDown, MessagesSquare } from 'lucide-react';
import { Thread, useMessages } from './Thread';
import { supabase, q } from '../../lib/supabase';
import { cx, fmtDate } from '../../lib/format';
import type { Diagnosis } from '../../lib/types';
import { reportDate, dday, md, stageRange, STAGES, TOTAL_WEEKS } from '../../lib/journey';
import { useJourney } from '../../lib/useJourney';
import { useSession } from '../../state/session';
import { Mark } from '../Brand';
import { Spinner, ErrorBox } from '../ui';

/* 보안 진단 공간
   - 들어올 때: 권한 확인 → 데이터 격리 공간 연결 → 접근 기록 시작 (짧은 개방 연출)
   - 안에서는: 어두운 프레임 + 세션 코드 + 접근 기록 + 일정 시간 자리를 비우면 화면 잠금
   - 나갈 때: 기록 남기고 목록으로 */

interface RoomCtx { diag: Diagnosis; refresh: () => void; isHcg: boolean; viewer: string; openThread: () => void }
const Ctx = createContext<RoomCtx | null>(null);
export const useRoom = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useRoom outside SecureRoom');
  return c;
};

const IDLE_MS = 10 * 60 * 1000;

export async function logAccess(diagnosisId: string, action: string) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  await supabase.from('access_log').insert({ diagnosis_id: diagnosisId, user_id: data.user.id, action });
}

export function SecureRoom() {
  const { id } = useParams<{ id: string }>();
  const { profile } = useSession();
  const qc = useQueryClient();
  const nav = useNavigate();
  const d = useQuery({
    queryKey: ['diag', id],
    queryFn: () => q<Diagnosis>(supabase.from('diagnoses').select('*, orgs(id, name, industry, employee_count)').eq('id', id!).single()),
    enabled: Boolean(id),
  });
  const [opened, setOpened] = useState(false);
  const [locked, setLocked] = useState(false);
  const lastActive = useRef(Date.now());
  const [preview, setPreview] = useState(false);
  // 오른쪽 대화창: 기본으로 펼쳐 두고, 접은 상태는 기억한다
  const [talk, setTalk] = useState(() => { try { return localStorage.getItem('room-thread') !== 'off'; } catch { return true; } });
  const setTalkSaved = (v: boolean) => { setTalk(v); try { localStorage.setItem('room-thread', v ? 'on' : 'off'); } catch { /* 무시 */ } };
  const scroller = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  // 단계를 옮기면 작업면을 맨 위부터 보여준다
  const [expand, setExpand] = useState(false);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); setExpand(false); }, [loc.pathname]);

  // 입장 기록
  useEffect(() => {
    if (!d.data) return;
    void logAccess(d.data.id, 'enter');
  }, [d.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 자리 비움 잠금
  useEffect(() => {
    const touch = () => { lastActive.current = Date.now(); };
    const evs = ['mousemove', 'keydown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const t = window.setInterval(() => {
      if (!locked && Date.now() - lastActive.current > IDLE_MS) { setLocked(true); if (d.data) void logAccess(d.data.id, 'lock'); }
    }, 15000);
    return () => { evs.forEach((e) => window.removeEventListener(e, touch)); window.clearInterval(t); };
  }, [locked, d.data]);

  const exit = useCallback(async () => {
    if (d.data) await logAccess(d.data.id, 'exit');
    nav('/');
  }, [d.data, nav]);

  if (d.isLoading) return <div className="min-h-screen bg-slate-950 flex items-center justify-center"><div className="text-slate-400"><Spinner label="보안 공간 확인 중" /></div></div>;
  if (d.error || !d.data) return <div className="min-h-screen bg-slate-950 p-10"><div className="max-w-md mx-auto"><ErrorBox error={d.error ?? '진단을 찾을 수 없거나 접근 권한이 없습니다.'} /></div></div>;

  const diag = d.data;
  const viewer = profile?.email ?? '';
  const realHcg = Boolean(profile?.is_hcg);
  // HCG가 '고객 화면 보기'를 켜면 화면 전체가 고객 권한 기준으로 그려진다 (데이터 권한은 그대로, 보이는 것만 고객과 같게)
  const isHcg = realHcg && !preview;
  const seg = loc.pathname.split('/')[3] ?? '';
  const full = seg === '' || seg === 'pay';
  const viewToggle = realHcg ? (
    <div className="hidden md:flex items-center rounded-xl bg-white/5 ring-1 ring-white/10 p-0.5 text-[11.5px] shrink-0" role="group" aria-label="보기 전환">
      <button onClick={() => setPreview(false)} className={cx('px-2.5 py-1 rounded-lg', !preview ? 'bg-amber-400/90 text-slate-900 font-semibold' : 'text-slate-400 hover:text-white')}>HCG{full ? ' 화면' : ''}</button>
      <button onClick={() => setPreview(true)} className={cx('px-2.5 py-1 rounded-lg inline-flex items-center gap-1', preview ? 'bg-white text-slate-900 font-semibold' : 'text-slate-400 hover:text-white')}><Eye size={12} />고객{full ? ' 화면 보기' : ''}</button>
    </div>
  ) : <span className="hidden md:inline-flex text-xs rounded-full px-2.5 py-1 bg-white/10 text-slate-300 shrink-0">고객사</span>;
  const lockExit = (
    <>
      <button onClick={() => { setLocked(true); void logAccess(diag.id, 'lock'); }} className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white shrink-0" title="화면 잠그기"><Lock size={14} />{full && '잠금'}</button>
      <button onClick={exit} className="inline-flex items-center gap-1.5 text-xs rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 shrink-0" title="공간 나가기"><LogOut size={14} />{full ? '공간 나가기' : '나가기'}</button>
    </>
  );

  return (
    <Ctx.Provider value={{ diag, refresh: () => qc.invalidateQueries({ queryKey: ['diag', id] }), isHcg, viewer, openThread: () => setTalkSaved(true) }}>
      {!opened && <Gate code={diag.code} org={diag.orgs?.name ?? ''} onDone={() => setOpened(true)} />}
      <div className={cx('h-screen bg-slate-950 text-slate-100 flex flex-col', opened && 'vault-open')}>
        {/* 상단 보안 바 — 홈·결제는 크게, 작업 화면(자료·설문·인터뷰·분석·보고서)은 한 줄로 */}
        {full ? (
          <header className="h-16 shrink-0 border-b border-white/10 flex items-center gap-3 sm:gap-4 px-4 sm:px-5">
            <Mark dark size={26} />
            <div className="min-w-0 max-w-[34rem]">
              <div className="flex items-center gap-2 text-[11px] text-emerald-300/90 tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-dot" />보안 진단 공간 <span className="mono text-slate-400">· SESSION {diag.code}</span>
              </div>
              <div className="text-sm font-semibold truncate">{diag.orgs?.name} <span className="text-slate-400 font-normal">/ {diag.title}</span></div>
            </div>
            <HomeButton diag={diag} isHcg={isHcg} />
            <div className="flex-1" />
            {viewToggle}
            {lockExit}
          </header>
        ) : (
          <header className="h-12 shrink-0 border-b border-white/10 flex items-center gap-2.5 px-3 sm:px-4">
            <Mark dark size={22} />
            <div className="min-w-0 w-36 xl:w-48 shrink-0 leading-tight">
              <div className="text-[12.5px] font-semibold truncate">{diag.orgs?.name}</div>
              <div className="text-[10.5px] text-slate-400 truncate flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 live-dot shrink-0" />{diag.title}</div>
            </div>
            <HomeButton diag={diag} isHcg={isHcg} compact />
            <RailPills diag={diag} expanded={expand} onToggle={() => setExpand(!expand)} />
            {viewToggle}
            {lockExit}
          </header>
        )}
        {preview && (
          <div className="shrink-0 flex items-center justify-center gap-3 px-4 py-1.5 text-[12px] text-slate-900" style={{ background: 'linear-gradient(90deg,#fde68a,#fbcfe8,#c4b5fd)' }}>
            <Eye size={14} /><b>고객 미리보기 중</b><span className="hidden sm:inline text-slate-700">고객사 담당자에게 보이는 화면입니다. HCG 전용 기능과 검수 전 내용은 숨겨집니다.</span>
            <button onClick={() => setPreview(false)} className="ml-1 rounded-md bg-slate-900 text-white px-2 py-0.5 text-[11px] font-semibold">미리보기 끝내기</button>
          </div>
        )}

        {(full || expand) && <JourneyRail diag={diag} />}

        {/* 본문 — 밝은 작업면 */}
        <main className="flex-1 min-h-0 p-2 sm:p-2.5 flex gap-2 sm:gap-2.5">
          <div ref={scroller} className="flex-1 min-w-0 h-full rounded-2xl room-surface text-slate-900 ring-1 ring-white/10 overflow-y-auto">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5"><PayGate diag={diag} isHcg={isHcg}><Outlet /></PayGate></div>
          </div>
          {/* 오른쪽 대화창 — 작업면과 분리된 별도 창. 접으면 얇은 탭만 남는다 */}
          {talk
            ? <div className="hidden lg:flex w-[21rem] xl:w-[23rem] shrink-0 h-full text-slate-900"><Thread diagId={diag.id} className="w-full h-full" onCollapse={() => setTalkSaved(false)} /></div>
            : <ThreadTab diagId={diag.id} onOpen={() => setTalkSaved(true)} />}
        </main>

        <footer className="h-7 shrink-0 text-[11px] text-slate-500 flex items-center justify-between px-5">
          <span className="mono">{viewer} · {fmtDate(new Date().toISOString())}</span>
          <span className="hidden sm:inline">전송 구간 암호화 · 접근 기록 중 · 10분간 활동이 없으면 화면이 잠깁니다</span>
        </footer>
      </div>

      {locked && (
        <div className="fixed inset-0 z-[70] backdrop-blur-xl bg-slate-950/70 flex items-center justify-center p-6">
          <div className="text-center text-white max-w-sm">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-4"><Lock size={24} /></div>
            <div className="font-semibold text-lg">보안 공간이 잠겼습니다</div>
            <p className="text-sm text-slate-300 mt-1.5">자리를 비운 동안 진단 내용이 보이지 않도록 화면을 가렸습니다.</p>
            <button className="mt-5 rounded-lg bg-white text-slate-900 font-semibold text-sm px-4 py-2"
              onClick={() => { lastActive.current = Date.now(); setLocked(false); void logAccess(diag.id, 'unlock'); }}>계속하기</button>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

/** 입장 연출: 세 단계가 차례로 확인되고 공간이 열린다 (약 1.6초) */
function Gate({ code, org, onDone }: { code: string; org: string; onDone: () => void }) {
  const steps = ['접근 권한 확인', '진단 데이터 격리 공간 연결', `접근 기록 시작 · SESSION ${code}`];
  const [n, setN] = useState(0);
  useEffect(() => {
    const ts = steps.map((_, i) => window.setTimeout(() => setN(i + 1), 380 * (i + 1)));
    const end = window.setTimeout(onDone, 380 * steps.length + 450);
    return () => { ts.forEach(clearTimeout); clearTimeout(end); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-[80] bg-slate-950 text-white flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-6">
          <Mark dark size={36} />
          <div>
            <div className="text-xs text-emerald-300 tracking-[0.2em]">SECURE DIAGNOSTIC SPACE</div>
            <div className="font-semibold">{org} 진단 공간에 들어갑니다</div>
          </div>
        </div>
        <div className="relative h-1 rounded-full bg-white/10 overflow-hidden mb-5 vault-scan" />
        <ul className="space-y-2.5 text-sm">
          {steps.map((s, i) => (
            <li key={s} className={cx('flex items-center gap-2.5', i < n ? 'vault-line text-slate-100' : 'text-slate-600')}>
              <span className={cx('w-5 h-5 rounded-full flex items-center justify-center', i < n ? 'bg-emerald-400/20 text-emerald-300' : 'bg-white/5')}>
                {i < n ? <Check size={12} strokeWidth={3} /> : null}
              </span>
              <span className={i === 2 ? 'mono text-[13px]' : ''}>{s}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 리포트·분석 화면 위에 보는 사람·시각을 옅게 깔아 캡처 유출을 억제 */
export function Watermark({ text }: { text: string }) {
  const rows = Array.from({ length: 14 });
  return (
    <div className="watermark" aria-hidden="true">
      {rows.map((_, r) => Array.from({ length: 4 }).map((__, c) => (
        <span key={`${r}-${c}`} style={{ top: `${r * 260}px`, left: `${c * 340 - (r % 2) * 170}px` }}>{text}</span>
      )))}
    </div>
  );
}

export function RoomTitle({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4 flex-wrap">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-slate-500 mt-1">{sub}</p>}
      </div>
      {right && <div className="flex gap-2 flex-wrap">{right}</div>}
    </div>
  );
}

/** 결제 전에는 결제·보고서(샘플) 외 단계로 들어갈 수 없다 */
function PayGate({ diag, isHcg, children }: { diag: Diagnosis; isHcg: boolean; children: ReactNode }) {
  const loc = useLocation();
  const seg = loc.pathname.split('/')[3] ?? '';
  if (diag.pay_status !== 'paid' && !isHcg && !['pay', 'report'].includes(seg)) return <Navigate to={`/room/${diag.id}/pay`} replace />;
  return <>{children}</>;
}

const LockIcon = () => <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;

/** 진단 여정 레일 — 단계 · 진행률 · 기간. 결제 전에는 보고서(샘플)만 열려 있다 */
function JourneyRail({ diag }: { diag: Diagnosis }) {
  const j = useJourney(diag);
  const loc = useLocation();
  const seg = loc.pathname.split('/')[3] ?? '';
  const rep = reportDate(diag);
  return (
    <div className="shrink-0 px-4 sm:px-5 pt-3 pb-3.5 border-b border-white/10">
      <div className="flex items-end justify-between mb-2.5 gap-3">
        <div className="text-[11px] text-slate-400 truncate">
          진단 여정 {j.paid
            ? <><span className="text-slate-200 font-semibold ml-1">{j.week}주차 / {TOTAL_WEEKS}주</span>{rep && <span className="ml-2 mono text-slate-500">{md(new Date(diag.paid_at!))} – {md(rep)}</span>}</>
            : <><span className="text-slate-200 font-semibold ml-1">결제 후 {TOTAL_WEEKS}주</span><span className="ml-2 text-slate-500 hidden sm:inline">결제하면 단계가 차례로 열립니다</span></>}
        </div>
        <div className="text-[11px] text-slate-400 shrink-0">
          {j.paid ? rep && <>보고회 <span className="text-white font-semibold">{md(rep)} {dday(rep)}</span></>
            : <span className="inline-flex items-center gap-1.5 text-amber-300"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" />{diag.pay_status === 'requested' ? '입금 확인 대기' : '결제 대기'}</span>}
        </div>
      </div>
      <div className="grid grid-cols-8 gap-2">
        {j.views.map((v, i) => {
          const def = STAGES[i];
          const range = stageRange(diag, def);
          const active = seg === v.to;
          const lock = v.state === 'lock';
          const sample = v.state === 'sample' && !active;
          const dot = v.state === 'done' ? <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            : v.state === 'now' ? <span className="w-1.5 h-1.5 rounded-full bg-violet-400 live-dot" />
            : lock ? <span className="text-slate-600"><LockIcon /></span>
            : v.state === 'sample' ? <span className="text-[9px] font-bold text-fuchsia-300 ring-1 ring-fuchsia-400/50 rounded px-1">SAMPLE</span>
            : <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />;
          const body = (
            <>
              {sample && <span className="sample-tip">눌러서 미리보기 👆</span>}
              <div className="flex items-center justify-between gap-1">
                <div className={cx('flex items-center gap-1.5 text-[12px] font-semibold truncate', v.state === 'next' || lock ? 'text-slate-400' : 'text-white')}><span className="mono text-[10px] text-slate-500">{i}</span>{v.label}</div>{dot}
              </div>
              <div className="mt-1.5 h-1 rounded-full bg-white/10"><div className={cx('h-full rounded-full', v.state === 'done' ? 'bg-emerald-400' : 'bg-gradient-to-r from-indigo-400 to-fuchsia-400')} style={{ width: `${v.progress}%` }} /></div>
              <div className="mt-1 flex justify-between gap-1 text-[10.5px] text-slate-400"><span className="truncate">{v.sub}</span>{range && <span className="mono hidden 2xl:inline shrink-0">{md(range[0])}{range[0].getTime() !== range[1].getTime() && v.key !== 'design' ? `–${md(range[1])}` : ''}</span>}</div>
            </>
          );
          const cls = cx('relative block rounded-xl px-3 py-2 transition', lock && 'opacity-45 cursor-not-allowed',
            sample ? 'sample-cta' : active ? 'ring-1 ring-violet-400/70 bg-white/10' : 'ring-1 ring-white/5 bg-white/[.04] hover:bg-white/[.08]');
          return lock
            ? <div key={v.key} className={cls} title="결제 후 열립니다">{body}</div>
            : <NavLink key={v.key} to={v.to} className={cls} style={sample ? { background: 'linear-gradient(135deg,rgba(139,92,246,.28),rgba(217,70,239,.22))' } : undefined}>{body}</NavLink>;
        })}
      </div>
    </div>
  );
}

/** 접힌 대화창: 세로 탭 하나 (열린 요청 수 표시) */
function ThreadTab({ diagId, onOpen }: { diagId: string; onOpen: () => void }) {
  const msgs = useMessages(diagId);
  const open = (msgs.data ?? []).filter((m) => m.kind === 'request' && !m.resolved).length;
  const n = msgs.data?.length ?? 0;
  return (
    <button onClick={onOpen} title="대화창 펼치기" className="hidden lg:flex relative w-11 shrink-0 h-full rounded-2xl bg-white/[.06] ring-1 ring-white/10 hover:bg-white/10 flex-col items-center pt-4 gap-3 text-slate-300">
      <MessagesSquare size={17} />
      <span className="text-[11.5px] font-semibold tracking-widest" style={{ writingMode: 'vertical-rl' }}>요청 · 대화 {n ? `(${n})` : ''}</span>
      {open > 0 && <span className="absolute top-2 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold flex items-center justify-center">{open}</span>}
    </button>
  );
}

/** 진단실 홈 — 단계와 상관없이 할 일·근거 현황·대화를 모아 보는 대시보드로 가는 버튼 */
function HomeButton({ diag, isHcg, compact }: { diag: Diagnosis; isHcg: boolean; compact?: boolean }) {
  const loc = useLocation();
  const msgs = useMessages(diag.id);
  const open = (msgs.data ?? []).filter((m) => m.kind === 'request' && !m.resolved).length;
  const active = (loc.pathname.split('/')[3] ?? '') === '';
  const lockedOut = diag.pay_status !== 'paid' && !isHcg;
  if (compact) {
    if (lockedOut) return null;
    return (
      <NavLink to="" end title="진단실 홈 — 할 일 · 근거 현황 · 대화" className="relative home-btn text-white hover:brightness-110 rounded-lg px-2.5 h-8 inline-flex items-center gap-1.5 text-[12px] font-bold shrink-0">
        <LayoutDashboard size={15} />홈
        {open > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9.5px] font-bold flex items-center justify-center ring-2 ring-slate-950">{open}</span>}
      </NavLink>
    );
  }
  if (lockedOut) {
    return (
      <div className="hidden sm:flex items-center gap-2.5 rounded-xl px-3 py-1.5 ring-1 ring-white/10 text-slate-500 cursor-not-allowed" title="결제 후 열립니다">
        <LayoutDashboard size={18} /><div className="leading-tight"><div className="text-[12.5px] font-semibold">진단실 홈</div><div className="text-[10.5px]">결제 후 열립니다</div></div>
      </div>
    );
  }
  return (
    <NavLink to="" end className={cx('relative hidden sm:flex items-center gap-2.5 rounded-xl px-3 py-1.5 transition shrink-0',
      active ? 'bg-white text-slate-900 shadow-[0_8px_24px_-8px_rgba(167,139,250,.8)]' : 'home-btn text-white hover:brightness-110')}>
      <span className={cx('w-8 h-8 rounded-lg flex items-center justify-center', active ? 'grad-btn text-white' : 'bg-white/10')}><LayoutDashboard size={17} /></span>
      <div className="leading-tight">
        <div className="text-[12.5px] font-bold">진단실 홈</div>
        <div className={cx('text-[10.5px]', active ? 'text-slate-500' : 'text-violet-200/80')}>할 일 · 근거 현황 · 대화</div>
      </div>
      {open > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-slate-950">{open}</span>}
    </NavLink>
  );
}

/** 작업 화면용 한 줄 레일 — 단계 알약 + 주차 · D-day. 펼치기를 누르면 아래에 전체 레일 */
function RailPills({ diag, expanded, onToggle }: { diag: Diagnosis; expanded: boolean; onToggle: () => void }) {
  const j = useJourney(diag);
  const loc = useLocation();
  const seg = loc.pathname.split('/')[3] ?? '';
  const rep = reportDate(diag);
  return (
    <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-hidden">
      <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
        {j.views.map((v, i) => {
          const active = seg === v.to;
          const lock = v.state === 'lock';
          const dot = v.state === 'done' ? 'bg-emerald-400' : v.state === 'now' ? 'bg-violet-400' : v.state === 'sample' ? 'bg-fuchsia-400' : 'bg-slate-600';
          const cls = cx('shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 h-8 text-[12px] whitespace-nowrap transition',
            active ? 'bg-white text-slate-900 font-semibold' : lock ? 'text-slate-600 cursor-not-allowed' : 'text-slate-300 hover:bg-white/10',
            v.state === 'sample' && !active && 'sample-cta text-white');
          const inner = (
            <>
              {lock ? <LockIcon /> : <span className={cx('w-1.5 h-1.5 rounded-full', dot, v.state === 'now' && !active && 'live-dot')} />}
              <span className="mono text-[10px] opacity-60">{i}</span>{v.label}
              {active && v.state !== 'done' && v.progress > 0 && <span className="text-[10.5px] text-slate-500 num">{v.progress}%</span>}
            </>
          );
          return lock ? <span key={v.key} className={cls} title="결제 후 열립니다">{inner}</span> : <NavLink key={v.key} to={v.to} className={cls} title={v.sub}>{inner}</NavLink>;
        })}
      </div>
      <span className="hidden lg:inline text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
        {j.paid ? <>{j.week}주차{rep && <> · 보고회 <b className="text-slate-200">{dday(rep)}</b></>}</> : <span className="text-amber-300">결제 대기</span>}
      </span>
      <button onClick={onToggle} title={expanded ? '진단 여정 접기' : '진단 여정 펼치기'} className={cx('shrink-0 w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-white/10', expanded ? 'text-white bg-white/10' : 'text-slate-400')}>
        <ChevronDown size={15} className={cx('transition', expanded && 'rotate-180')} />
      </button>
    </div>
  );
}
