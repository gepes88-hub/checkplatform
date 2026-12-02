import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Check, FileDown, Hourglass, MessageCircle } from 'lucide-react';
import { supabase, q } from '../../lib/supabase';
import { cx, fmtTime } from '../../lib/format';
import type { Module, Quote } from '../../lib/types';
import { won, TOTAL_WEEKS } from '../../lib/journey';
import { useRoom } from '../../components/secure/SecureRoom';
import { Thread } from '../../components/secure/Thread';
import { Button, ErrorBox, useToast } from '../../components/ui';

const WEEKS: [string, [string, string][], string][] = [
  ['킥오프 · 자료 요청', [['회사', '조직·명단 등록, 자료 업로드'], ['HCG', '범위 확정, 질문지 맞춤']], '자료 요청 목록 · 설문 문항'],
  ['설문 · 인터뷰 시작', [['회사', '설문 배포 · 응답 독려'], ['HCG', '규정 검토, 임원 인터뷰']], '설문 링크 · 인터뷰 질문지'],
  ['수집 마감', [['회사', '서면 인터뷰 답변 회수'], ['HCG', '팀장·직원 인터뷰, 요약 검수']], '자료 점검 · 인터뷰 요약'],
  ['분석 · 보고서', [['HCG', '교차 분석 · 이슈 검수'], ['회사', '보고서 확인 · 보고회']], '진단 보고서 · 보고회'],
];

export default function RoomPay() {
  const { diag, isHcg, refresh } = useRoom();
  const toast = useToast();
  const [debrief, setDebrief] = useState(Boolean(diag.quote?.debrief));
  const [method, setMethod] = useState<'invoice' | 'card'>('invoice');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [talk, setTalk] = useState(false);

  const quote = useQuery({ queryKey: ['quote', diag.id, debrief], queryFn: () => q<Quote>(supabase.rpc('diag_quote', { p_diag: diag.id, p_debrief: debrief })) });
  const mods = useQuery({ queryKey: ['modules'], queryFn: () => q<Module[]>(supabase.from('modules').select('*').order('sort')) });
  const items = useQuery({ queryKey: ['ditem-count', diag.id], queryFn: async () => (await supabase.from('diagnosis_items').select('item_id', { count: 'exact', head: true }).eq('diagnosis_id', diag.id)).count ?? 0 });
  const tpl = useQuery({
    queryKey: ['doc-tpl-count', diag.id],
    queryFn: async () => {
      const ms = ['core', ...(diag.kind === 'health' ? ['health'] : diag.modules)]; // AX 는 modules = ['ax']
      const rows = await q<{ title: string }[]>(supabase.from('doc_templates').select('title').in('module', ms));
      return new Set(rows.map((r) => r.title)).size;
    },
  });

  const shown = diag.pay_status === 'unpaid' ? quote.data : (diag.quote ?? quote.data);
  const myMods = diag.modules.map((m) => mods.data?.find((x) => x.id === m)).filter(Boolean) as Module[];
  const emp = diag.orgs?.employee_count;

  const request = async () => {
    setBusy(true); setErr(null);
    try { await q(supabase.rpc('request_payment', { p_diag: diag.id, p_debrief: debrief, p_method: method })); refresh(); toast('세금계산서 발행을 요청했습니다'); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const confirm = async () => {
    setBusy(true); setErr(null);
    try { await q(supabase.rpc('confirm_payment', { p_diag: diag.id })); refresh(); toast('입금을 확인했습니다. 진단이 시작됩니다'); }
    catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const printQuote = () => { if (shown) openQuote(diag.orgs?.name ?? '', diag.title, shown); };

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_370px] gap-4">
      <div className="min-w-0 flex flex-col gap-3.5">
        <div>
          <div className="text-[11px] font-semibold text-violet-600 tracking-wide">STEP 0 · 결제 · 진단 확정</div>
          <h1 className="text-[22px] font-bold mt-0.5">
            {diag.pay_status === 'paid' ? '결제가 끝났습니다. 진단이 진행 중입니다'
              : diag.pay_status === 'requested' ? '세금계산서 발행을 요청했습니다'
              : `${diag.kind === 'health' ? 'HR 헬스체크' : diag.kind === 'ax' ? 'AX 진단' : `${myMods.map((m) => m.name).join(' · ') || '모듈'} 딥진단`}을 시작할 준비가 됐습니다`}
          </h1>
          <p className="text-[12.5px] text-slate-500 mt-0.5">결제가 확인되면 담당 컨설턴트가 배정되고, 킥오프부터 보고서까지 단계가 차례로 열립니다.</p>
        </div>

        <div className="grid lg:grid-cols-2 gap-3">
          <div className="rounded-2xl glass ring-1 ring-slate-200 p-4">
            <div className="flex items-center justify-between"><div className="text-[13px] font-bold">선택한 진단</div>{diag.pay_status === 'unpaid' && <Link to="/new" className="text-[11.5px] font-semibold text-indigo-600">다시 고르기</Link>}</div>
            <div className="mt-3 flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl grad-btn text-white font-bold flex items-center justify-center mono text-[13px]">{diag.kind === 'health' ? 'HC' : diag.kind === 'ax' ? 'AX' : (diag.modules[0] ?? '').toUpperCase()}</div>
              <div className="min-w-0"><div className="text-[15px] font-bold truncate">{diag.kind === 'health' ? 'HR 헬스체크 · 인사제도 전반' : diag.kind === 'ax' ? 'AX 진단 · AI 전환 수준 × 준비도' : `${myMods.map((m) => m.name).join(' · ')} · 모듈 딥진단`}</div>
                <div className="text-[11.5px] text-slate-500">{diag.kind === 'health' ? '조직·인사 14영역을 넓게 보고, 깊게 볼 모듈까지 추천' : diag.kind === 'ax' ? '9개 차원 × 5단계 · 헬스체크 축약판(몰입·재직의도) 포함' : '헬스체크 축약판(몰입·재직의도) 기본 포함'}</div></div>
            </div>
            {diag.kind === 'ax' && (
              <div className="mt-3 flex flex-wrap gap-1">{['전략·리더십', '거버넌스', '조직·운영', '업무 재설계', '데이터·기술', '인재·역량', '인사제도', '문화·수용', '협업·지식'].map((x) => <span key={x} className="rounded-full bg-violet-600 text-white px-2 py-0.5 text-[10.5px]">{x}</span>)}</div>
            )}
            {diag.kind === 'module' && (
              <div className="mt-3 space-y-1.5">
                {myMods.map((m) => <div key={m.id} className="text-[12px] flex gap-2"><span className="shrink-0 rounded-full bg-indigo-600 text-white px-2.5 py-0.5 text-[11px]">{m.name}</span><span className="text-slate-500 truncate">{m.summary}</span></div>)}
              </div>
            )}
            <div className="mt-3.5 grid grid-cols-3 gap-2 text-[12px]">
              <Mini k="대상 인원" v={emp ? `${emp.toLocaleString()}명` : '-'} s={shown?.tier ?? ''} />
              <Mini k="기간" v={`${TOTAL_WEEKS}주`} s="입금 확인 다음 날 시작" />
              <Mini k="담당" v="HCG 컨설턴트" s="결제 후 1일 내 배정" />
            </div>
          </div>
          <div className="rounded-2xl glass ring-1 ring-slate-200 p-4">
            <div className="text-[13px] font-bold">진단에 포함된 것</div>
            <ul className="mt-2.5 space-y-2 text-[12px]">
              <Inc c="bg-sky-500" t="규정·자료 점검" d={`요청 자료 ${tpl.data ?? '-'}건 · 컨설턴트 검토`} />
              <Inc c="bg-violet-500" t="직원 설문" d={`${items.data ?? '-'}문항 · 모바일 링크 · 익명`} />
              <Inc c="bg-fuchsia-500" t="인터뷰 최대 10명" d="임원·팀장·직원 · 방문 또는 서면" />
              <Inc c="bg-emerald-500" t={diag.kind === 'ax' ? 'AX 현황 데이터' : '인사 데이터 분석'} d={diag.kind === 'ax' ? 'AI 도구 사용·과제·교육 이수 현황 분석' : '인력 명부·평가·연봉 등 자동 분석'} />
              <Inc c="bg-slate-800" t="진단 보고서 + 보고회" d="이슈 · 근본 원인 · 성숙도 · 설계 과제" />
            </ul>
          </div>
        </div>

        <div className="rounded-2xl glass ring-1 ring-slate-200 p-4">
          <div className="text-[13px] font-bold mb-3">결제 후 {TOTAL_WEEKS}주 동안 이렇게 진행됩니다 <span className="font-normal text-[12px] text-slate-500 ml-1">— 우리 회사가 할 일은 주당 2~3시간 정도입니다</span></div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
            {WEEKS.map(([t, rows, out], i) => (
              <div key={t} className="rounded-xl bg-white ring-1 ring-slate-200 p-3 flex flex-col">
                <div className="mono text-[10.5px] text-violet-600 font-semibold">WEEK {i + 1}</div>
                <div className="font-bold mt-0.5">{t}</div>
                <div className="mt-2 space-y-1 text-[11.5px] flex-1">{rows.map(([w, x]) => <div key={x}><span className={cx('text-[10px] font-bold mr-1', w === 'HCG' ? 'text-amber-600' : 'text-indigo-600')}>{w}</span>{x}</div>)}</div>
                <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500"><span className="font-semibold text-slate-700">받는 것</span> {out}</div>
              </div>
            ))}
          </div>
        </div>

        {(talk || isHcg) && <Thread diagId={diag.id} compact />}
      </div>

      <aside className="flex flex-col gap-3">
        <div className="rounded-2xl bg-white ring-1 ring-violet-200 shadow-[0_20px_40px_-24px_rgba(124,58,237,.4)] p-4">
          <div className="flex items-center justify-between"><div className="text-[13px] font-bold">결제 금액</div>
            {diag.pay_status === 'requested' && <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 rounded-full px-2 py-0.5 inline-flex items-center gap-1"><Hourglass size={11} />입금 확인 대기</span>}
            {diag.pay_status === 'paid' && <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5 inline-flex items-center gap-1"><Check size={11} />결제 완료</span>}
          </div>
          {shown?.custom ? (
            <p className="mt-3 text-[12.5px] text-slate-600">직원 1,000명이 넘는 회사는 범위에 맞춰 견적을 드립니다. 아래 [컨설턴트와 상담]으로 남겨 주세요.</p>
          ) : (
            <>
              <div className="mt-3 space-y-2 text-[12.5px]">
                {(shown?.lines ?? []).filter((l) => !l.label.includes('디브리핑')).map((l) => (
                  <div key={l.label} className="flex justify-between gap-3"><span className={l.amount ? '' : 'text-slate-500'}>{l.label}</span><span className="num font-semibold shrink-0">{l.amount ? won(l.amount) : '포함'}</span></div>
                ))}
                <label className={cx('flex justify-between items-center rounded-lg ring-1 px-2.5 py-2', debrief ? 'ring-indigo-400 bg-indigo-50/50' : 'ring-slate-200', diag.pay_status === 'unpaid' ? 'cursor-pointer' : 'opacity-70')}>
                  <span className="flex items-center gap-2"><input type="checkbox" className="accent-indigo-600" checked={debrief} disabled={diag.pay_status !== 'unpaid'} onChange={(e) => setDebrief(e.target.checked)} />컨설턴트 디브리핑 90분</span>
                  <span className="num text-slate-500">+1,500,000</span>
                </label>
              </div>
              <div className="mt-3 pt-3 border-t border-dashed border-slate-200 flex items-end justify-between"><span className="text-[12px] text-slate-500">합계 <span className="text-[10.5px]">(VAT 별도)</span></span><span className="text-[26px] font-bold num leading-none">{won(shown?.total)}<span className="text-[14px] font-semibold">원</span></span></div>
            </>
          )}
          <div className="mt-2.5 rounded-lg bg-emerald-50 ring-1 ring-emerald-100 px-3 py-2 text-[11.5px] text-emerald-800">진단 후 <b>HCG 설계 컨설팅을 계약하면 진단비 전액을 차감</b>합니다.</div>

          {diag.pay_status === 'unpaid' && (
            <>
              <div className="mt-3 text-[11px] font-semibold text-slate-500">결제 방법</div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[12px]">
                <button onClick={() => setMethod('invoice')} className={cx('rounded-lg px-2.5 py-2 text-left', method === 'invoice' ? 'ring-2 ring-indigo-500 bg-indigo-50/50 font-semibold' : 'ring-1 ring-slate-200')}>계좌이체 · 세금계산서</button>
                <button disabled className="rounded-lg px-2.5 py-2 text-left ring-1 ring-slate-200 text-slate-400 cursor-not-allowed">카드 결제 <span className="text-[10px]">준비 중</span></button>
              </div>
              <ErrorBox error={err} />
              <button onClick={request} disabled={busy || shown?.custom || !shown} className="mt-3.5 w-full text-[13.5px] font-bold text-white grad-btn rounded-xl py-3 disabled:opacity-50">{busy ? '요청 중…' : '세금계산서 발행 요청하기'}</button>
            </>
          )}
          {diag.pay_status === 'requested' && (
            <div className="mt-3 rounded-lg bg-slate-50 ring-1 ring-slate-200 p-3 text-[12px] text-slate-600">
              {fmtTime(diag.pay_requested_at)} 요청 · 세금계산서와 입금 계좌를 담당자 이메일로 보내 드립니다. <b>입금이 확인되면 진단이 바로 시작</b>됩니다.
            </div>
          )}
          {isHcg && diag.pay_status !== 'paid' && (
            <div className="mt-3 rounded-lg ring-1 ring-amber-200 bg-amber-50/60 p-3">
              <div className="text-[11px] font-bold text-amber-800 mb-2">HCG 전용</div>
              <Button className="w-full" onClick={confirm} loading={busy}><BadgeCheck size={14} />입금 확인 · 진단 열기</Button>
            </div>
          )}
          {diag.pay_status === 'paid' && <Link to={`/room/${diag.id}`} className="mt-3.5 block text-center w-full text-[13px] font-bold text-white grad-btn rounded-xl py-3">진단실 홈으로</Link>}
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button onClick={printQuote} disabled={!shown || shown.custom} className="text-[11.5px] font-semibold ring-1 ring-slate-200 rounded-lg py-2 inline-flex items-center justify-center gap-1 disabled:opacity-40"><FileDown size={13} />견적서 PDF</button>
            <button onClick={() => setTalk(true)} className="text-[11.5px] font-semibold ring-1 ring-slate-200 rounded-lg py-2 inline-flex items-center justify-center gap-1"><MessageCircle size={13} />컨설턴트와 상담</button>
          </div>
        </div>

        {diag.pay_status !== 'paid' && (
          <Link to="report" className="rounded-2xl p-4 flex flex-col text-white relative overflow-hidden min-h-[11rem] hover:brightness-110" style={{ background: 'linear-gradient(135deg,#1e1b4b,#4c1d95 60%,#86198f)' }}>
            <div className="text-[10.5px] font-semibold text-fuchsia-200 tracking-wide">결제 전에 먼저 보세요</div>
            <div className="text-[15px] font-bold mt-1 leading-snug">진단이 끝나면 이런 보고서를 받습니다</div>
            <div className="text-[11.5px] text-violet-200 mt-1">가상 기업으로 만든 샘플 보고서</div>
            <div className="mt-auto flex items-end gap-2 pt-3">
              <div className="w-[72px] h-[92px] rounded-md bg-white/95 p-1.5 -rotate-6 shadow-lg"><div className="h-1.5 w-8 rounded bg-violet-500" /><div className="mt-1 h-1 w-12 rounded bg-slate-300" /><div className="mt-2 grid grid-cols-3 gap-0.5"><div className="h-4 rounded-sm bg-violet-200" /><div className="h-4 rounded-sm bg-fuchsia-200" /><div className="h-4 rounded-sm bg-sky-200" /></div><div className="mt-1.5 space-y-0.5"><div className="h-0.5 rounded bg-slate-200" /><div className="h-0.5 rounded bg-slate-200" /><div className="h-0.5 w-8 rounded bg-slate-200" /></div></div>
              <div className="w-[72px] h-[92px] rounded-md bg-white p-1.5 shadow-lg -ml-5 rotate-[4deg]"><div className="h-1.5 w-10 rounded bg-rose-400" /><div className="mt-1.5 space-y-1"><div className="h-2 rounded-sm bg-slate-100" /><div className="h-2 rounded-sm bg-slate-100" /><div className="h-2 rounded-sm bg-slate-100" /></div></div>
              <span className="ml-auto text-[12px] font-bold rounded-lg bg-white text-violet-900 px-3 py-2">샘플 보고서 보기 →</span>
            </div>
          </Link>
        )}
      </aside>
    </div>
  );
}

const Mini = ({ k, v, s }: { k: string; v: string; s: string }) => (
  <div className="rounded-xl bg-white ring-1 ring-slate-200 p-2.5 min-w-0"><div className="text-[10.5px] text-slate-500">{k}</div><div className="font-bold text-[14px] truncate">{v}</div><div className="text-[10.5px] text-slate-400 truncate">{s}</div></div>
);
const Inc = ({ c, t, d }: { c: string; t: string; d: string }) => (
  <li className="flex gap-2.5"><span className={cx('w-1 rounded-full shrink-0', c)} /><div className="flex-1"><b>{t}</b> <span className="text-slate-500">{d}</span></div></li>
);

/** 견적서 — 새 창에서 인쇄(PDF로 저장) */
function openQuote(org: string, title: string, qt: Quote) {
  const w = window.open('', '_blank', 'width=820,height=1000');
  if (!w) return;
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
  const today = new Date();
  const until = new Date(today.getTime() + 30 * 86400000);
  const d = (x: Date) => `${x.getFullYear()}.${String(x.getMonth() + 1).padStart(2, '0')}.${String(x.getDate()).padStart(2, '0')}`;
  const total = qt.total ?? 0;
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>견적서 - ${esc(org)}</title>
<style>body{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#0f172a;margin:48px;font-size:13px}h1{font-size:26px;letter-spacing:.3em;text-align:center;margin:0 0 28px}
table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e2e8f0;padding:10px 8px;text-align:left}th{background:#f8fafc;font-size:12px;color:#475569}.r{text-align:right}.meta td{border:none;padding:4px 0}
.tot{font-size:18px;font-weight:700}.note{margin-top:28px;font-size:11.5px;color:#64748b;line-height:1.7}</style></head><body>
<h1>견 적 서</h1>
<table class="meta"><tr><td><b>${esc(org)}</b> 귀중</td><td class="r">견적일 ${d(today)} · 유효기간 ${d(until)}</td></tr>
<tr><td>건명: ${esc(title)}</td><td class="r">HCG · 조직·인사 진단</td></tr><tr><td>대상 인원: ${qt.employees.toLocaleString()}명 (${esc(qt.tier)} 구간)</td><td></td></tr></table>
<br><table><tr><th>항목</th><th class="r">금액(원)</th></tr>
${qt.lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="r">${l.amount ? l.amount.toLocaleString() : '포함'}</td></tr>`).join('')}
<tr><td>공급가액</td><td class="r">${total.toLocaleString()}</td></tr><tr><td>부가세 (10%)</td><td class="r">${Math.round(total * 0.1).toLocaleString()}</td></tr>
<tr><td class="tot">합계</td><td class="r tot">${Math.round(total * 1.1).toLocaleString()}</td></tr></table>
<div class="note">· 진단 기간: 입금 확인 다음 날부터 ${TOTAL_WEEKS}주<br>· 포함: 규정·자료 점검, 직원 설문, 인터뷰(최대 10명), 인사 데이터 분석, 진단 보고서 및 보고회<br>· 진단 후 HCG 설계 컨설팅을 계약하시면 진단비 전액을 차감합니다.</div>
<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`);
  w.document.close();
}
