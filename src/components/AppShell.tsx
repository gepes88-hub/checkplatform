import type { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck } from 'lucide-react';
import { Brand } from './Brand';
import { supabase } from '../lib/supabase';
import { useSession } from '../state/session';

/** 보안 공간 바깥 — 홈·진단 세션·새 진단 화면의 기본 틀. wide=true 면 화면 전체 폭(홈) */
export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { profile } = useSession();
  const nav = useNavigate();
  const box = wide ? 'px-6 xl:px-7' : 'max-w-6xl mx-auto px-5';
  const tab = ({ isActive }: { isActive: boolean }) => `font-semibold ${isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'}`;
  return (
    <div className={wide ? 'min-h-screen lg:h-screen flex flex-col' : 'min-h-screen'}>
      <header className={wide ? 'shrink-0' : 'bg-white border-b border-slate-200'}>
        <div className={`${box} h-16 grid grid-cols-[1fr_auto_1fr] items-center gap-4`}>
          <Link to="/" className="justify-self-start"><Brand /></Link>
          {/* 첫 화면(홈)에는 가운데 메뉴를 두지 않는다. 진행 중인 진단은 오른쪽 '내 진단 세션'으로 들어간다 */}
          {wide ? <span /> : (
            <nav className="flex items-center gap-7 text-[13.5px]">
              <NavLink to="/" end className={tab}>진단</NavLink>
              <NavLink to="/sessions" className={tab}>진단 세션</NavLink>
            </nav>
          )}
          <div className="justify-self-end flex items-center gap-3 text-sm">
            {wide && profile && <Link to="/sessions" className="text-slate-500 hover:text-slate-900 font-semibold">내 진단 세션</Link>}
            {profile?.is_hcg && <Link to="/admin" className="inline-flex items-center gap-1.5 text-indigo-700 font-semibold"><ShieldCheck size={15} />HCG 콘솔</Link>}
            {profile && <span className="text-slate-500 hidden sm:inline">{profile.full_name ?? profile.email}</span>}
            {profile && (
              <button className="text-slate-400 hover:text-slate-700" aria-label="로그아웃"
                onClick={async () => { await supabase.auth.signOut(); nav('/login'); }}><LogOut size={16} /></button>
            )}
          </div>
        </div>
      </header>
      <main className={wide ? `${box} pb-5 flex-1 min-h-0` : 'max-w-6xl mx-auto px-5 py-8'}>{children}</main>
    </div>
  );
}
