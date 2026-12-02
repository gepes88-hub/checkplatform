import type { ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { cx, fmtDate } from '../../lib/format';
import { useRoom } from '../../components/secure/SecureRoom';
import { useJourney } from '../../lib/useJourney';
import { TOTAL_WEEKS } from '../../lib/journey';
import type { DocRequest } from '../../lib/types';

interface Todo { tag: string; tone: 'rose' | 'amber' | 'indigo' | 'violet' | 'slate'; title: ReactNode; sub?: string; to: string; cta?: string }
const TAG: Record<Todo['tone'], string> = { rose: 'text-rose-600 bg-rose-50', amber: 'text-amber-700 bg-amber-50', indigo: 'text-indigo-700 bg-indigo-50', violet: 'text-violet-700 bg-violet-50', slate: 'text-slate-600 bg-slate-100' };

export default function RoomHome() {
  const { diag, isHcg } = useRoom();
  const j = useJourney(diag);
  if (diag.pay_status !== 'paid') return <Navigate to="pay" replace />;

  const units = diag.settings.segments?.unit ?? [];
  const rate = j.headcount ? Math.round((j.resp / j.headcount) * 100) : null;
  const isDataCat = (r: DocRequest) => r.category === '데이터';
  const docsReg = j.docs.filter((r) => !isDataCat(r));
  const docsData = j.docs.filter(isDataCat);
  const doneOf = (xs: DocRequest[]) => xs.filter((r) => r.status === 'done' || r.status === 'na').length;
  const inOf = (xs: DocRequest[]) => xs.filter((r) => r.status !== 'requested').length;

  // ---- 우리 회사가 할 일 ----
  const client: Todo[] = [];
  j.docs.filter((r) => r.status === 'revise').forEach((r) => client.push({ tag: '보완 요청', tone: 'rose', title: <><b>{r.title}</b> 다시 올려 주세요</>, sub: r.hcg_note ?? undefined, to: 'kickoff?tab=docs', cta: '올리기' }));
  if (!j.company) client.push({ tag: '킥오프', tone: 'violet', title: <>회사 <b>기본 정보</b>를 적어 주세요</>, sub: '업종·규모·사업 현황을 진단의 출발점으로 씁니다', to: 'kickoff', cta: '작성하기' });
  if (!j.notes) client.push({ tag: '킥오프', tone: 'violet', title: <>진단 <b>목적과 배경</b>을 적어 주세요</>, sub: '대표·인사 담당 등 주요 인원이 각자 쓰면 좋습니다', to: 'kickoff?tab=purpose', cta: '작성하기' });
  if (!units.length) client.push({ tag: '설계', tone: 'violet', title: <>조직 구분과 <b>조직별 인원</b>을 등록해 주세요</>, sub: '설문 응답률과 조직별 분석의 기준이 됩니다', to: 'design?tab=survey', cta: '등록하기' });
  const left = j.docs.filter((r) => r.status === 'requested').length;
  if (left) client.push({ tag: '자료', tone: 'indigo', title: <>요청 자료 <b>{left}건</b>이 남았습니다</>, sub: `전체 ${j.docs.length}건 중 ${j.docIn}건 제출`, to: 'kickoff?tab=docs', cta: '올리기' });
  if (diag.settings.hyp_open && j.views.find((v) => v.key === 'survey')?.state !== 'done' && !isHcg) client.push({ tag: '초기 가설', tone: 'amber', title: <>인터뷰로 세운 <b>초기 이슈 가설</b>을 확인해 주세요</>, sub: '설문과 자료로 하나씩 확인합니다', to: 'hypotheses', cta: '보기' });
  const asks = j.issues.filter((x) => x.status === 'asking').length;
  if (asks && !isHcg) client.push({ tag: '이슈 확인', tone: 'rose', title: <>HCG가 확인을 요청한 이슈 <b>{asks}건</b></>, sub: '답변이나 자료를 보내 주시면 이슈를 확정합니다', to: 'analysis', cta: '답변하기' });
  if (!diag.survey_open && j.resp === 0) client.push({ tag: '설문', tone: 'violet', title: <>직원 설문을 <b>배포</b>해 주세요</>, sub: '링크·QR을 사내 공지로 보내면 됩니다', to: 'survey', cta: '설문 열기' });
  else if (diag.survey_open) client.push({ tag: '설문', tone: rate != null && rate < 50 ? 'amber' : 'violet', title: <>설문 응답 독려 {rate != null && <b>— 응답률 {rate}%</b>}</>, sub: '조직별 70% 이상을 권장합니다', to: 'survey', cta: '현황 보기' });
  const written = j.records.filter((r) => r.mode === 'written');
  const wPending = written.filter((r) => r.status === 'sent').length;
  if (wPending) client.push({ tag: '서면', tone: 'indigo', title: <>서면 인터뷰 답변 회수 <b>{written.length - wPending} / {written.length}명</b></>, sub: '받은 답변서를 그대로 올리면 됩니다', to: 'interviews', cta: '답변 올리기' });

  // ---- HCG가 할 일 ----
  const hcg: Todo[] = [];
  const toReview = j.docs.filter((r) => r.status === 'uploaded').length;
  if (toReview) hcg.push({ tag: '검토', tone: 'violet', title: <>올라온 자료 <b>{toReview}건 검토</b></>, sub: `확인 완료 ${j.docDone} / ${j.docs.length}건`, to: 'kickoff?tab=docs' });
  const recReview = j.records.filter((r) => r.status === 'review').length;
  if (recReview) hcg.push({ tag: '검수', tone: 'violet', title: <>인터뷰 요약 <b>{recReview}건 검수</b></>, sub: '검수해야 분석에 반영됩니다', to: 'interviews' });
  if (!diag.settings.hyp_open && j.ivTotal > 0 && j.ivDone === j.ivTotal) hcg.push({ tag: '가설', tone: 'rose', title: <>인터뷰 종료 · <b>초기 가설 공개</b></>, sub: '인터뷰가 모두 끝났습니다. AI 가설에 의견을 달아 공개하세요', to: 'hypotheses' });
  const recUp = j.records.filter((r) => r.status === 'uploaded' || r.status === 'failed').length;
  if (recUp) hcg.push({ tag: '요약', tone: 'indigo', title: <>인터뷰 기록 <b>{recUp}건 요약</b></>, to: 'interviews' });
  j.records.filter((r) => r.mode === 'visit' && r.status === 'planned' && r.scheduled_at && new Date(r.scheduled_at).getTime() > Date.now() - 86400000)
    .slice(0, 2).forEach((r) => hcg.push({ tag: '방문', tone: 'slate', title: <>{r.code} {r.label ?? ''} 방문 인터뷰 <b>{fmtDate(r.scheduled_at, true)}</b></>, to: 'interviews' }));
  const answered = j.issues.filter((x) => x.status === 'answered').length;
  if (answered && isHcg) hcg.push({ tag: '답변', tone: 'rose', title: <>고객이 답변한 이슈 <b>{answered}건</b> 확인</>, sub: '답변을 보고 확정하거나 다시 질문합니다', to: 'analysis' });
  if (diag.status === 'review') hcg.push({ tag: '확정', tone: 'rose', title: <>이슈 확정 <b>{j.resolved} / {j.issues.length}</b></>, sub: '모두 확정·제외하면 보고서를 공개할 수 있습니다', to: 'analysis' });
  else if (j.resp >= 5 && !['published', 'closed'].includes(diag.status)) hcg.push({ tag: '분석', tone: 'slate', title: <>교차 분석 · 이슈 검수</>, sub: '설문 마감과 인터뷰 검수 후 시작', to: 'analysis' });

  const nowStages = j.views.filter((v) => v.state === 'now').map((v) => v.label.replace(' · ', '·'));
  const headline = diag.status === 'published' ? '진단이 끝났습니다. 보고서를 확인해 주세요'
    : nowStages.length ? `${nowStages.slice(0, 3).join(' · ')}${nowStages.length > 1 ? '이 함께 진행되는' : ' 단계인'} 주입니다` : '진단을 시작합니다';

  // ---- 근거 수집 현황 ----
  const tracks: [string, string][] = [['exec', '임원'], ['leader', '팀장'], ['staff', '직원']];
  const ivBy = tracks.map(([t, n]) => {
    const rs = j.records.filter((r) => r.track === t); const is = j.invites.filter((r) => r.track === t);
    return { n, done: rs.filter((r) => r.status === 'done').length + is.filter((r) => r.status === 'done').length, total: rs.length + is.length };
  });
  const cats = (xs: DocRequest[]) => Array.from(new Set(xs.map((r) => r.category))).map((c) => { const ys = xs.filter((r) => r.category === c); return { n: c, done: inOf(ys), total: ys.length }; });
  const unitRows = units.slice(0, 5).map((u) => ({ n: u.name, done: j.byUnit[u.name] ?? 0, total: u.headcount ?? 0 }));

  return (
    <div>
      <div className="min-w-0 flex flex-col gap-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="text-[11px] font-semibold text-violet-600 tracking-wide">THIS WEEK · {j.week}주차 / {TOTAL_WEEKS}주</div>
            <h1 className="text-[22px] font-bold mt-0.5">{headline}</h1>
          </div>
          <div className="text-right text-[12px] text-slate-500 shrink-0">전체 진행 <span className="text-[22px] font-bold text-slate-900 num ml-1">{j.overall}%</span></div>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <TodoCard title="우리 회사가 할 일" who="고객 HR" items={client} empty="지금 할 일이 없습니다. HCG가 진행 중입니다." badge />
          <TodoCard title="HCG가 할 일" who={isHcg ? '내 할 일' : 'HCG 컨설턴트'} items={hcg} empty="HCG 대기 중인 일이 없습니다." hcgView={!isHcg} />
        </div>

        <div className="rounded-2xl glass ring-1 ring-slate-200 p-4">
          <div className="text-[13px] font-bold mb-3">진단 근거 수집 현황 <span className="font-normal text-slate-500 text-[12px] ml-1">— 네 가지 근거가 모일수록 교차 분석의 신뢰도가 높아집니다</span></div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <Evidence label="규정 · 문서" tone="sky" big={inOf(docsReg)} of={`/ ${docsReg.length}건`} pct={docsReg.length ? inOf(docsReg) / docsReg.length : 0} rows={cats(docsReg)} foot={`확인 완료 ${doneOf(docsReg)} · 보완 ${docsReg.filter((r) => r.status === 'revise').length}`} to="kickoff?tab=docs" />
            <Evidence label="설문" tone="violet" big={j.resp} of={j.headcount ? `/ ${j.headcount}명` : '명'} pct={j.headcount ? j.resp / j.headcount : 0} rows={unitRows} foot={diag.survey_open ? `응답률 ${rate ?? '-'}% · 받는 중` : j.resp ? '마감' : '배포 전'} to="survey" />
            <Evidence label="인터뷰" tone="fuchsia" big={j.ivDone} of={`/ ${j.ivTotal}명`} pct={j.ivTotal ? j.ivDone / j.ivTotal : 0} rows={ivBy.filter((x) => x.total)} foot={`방문 ${j.records.filter((r) => r.mode === 'visit').length} · 서면 ${written.length}${j.invites.length ? ` · AI ${j.invites.length}` : ''}`} to="interviews" />
            <Evidence label="인사 데이터" tone="emerald" big={inOf(docsData)} of={`/ ${docsData.length}종`} pct={docsData.length ? inOf(docsData) / docsData.length : 0} rows={docsData.map((r) => ({ n: r.title.replace(/\s*\(.*\)/, ''), done: r.status === 'requested' ? 0 : 1, total: 1 }))} foot={`확인 완료 ${doneOf(docsData)} / ${docsData.length}`} to="kickoff?tab=docs" />
          </div>
        </div>
      </div>
    </div>
  );
}

function TodoCard({ title, who, items, empty, badge, hcgView }: { title: string; who: string; items: Todo[]; empty: string; badge?: boolean; hcgView?: boolean }) {
  return (
    <div className="rounded-2xl glass ring-1 ring-slate-200 p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-[13px] font-bold">{title}{badge && items.length > 0 && <span className="ml-1.5 text-[11px] font-semibold text-white bg-rose-500 rounded-full px-1.5 py-0.5">{items.length}</span>}</div>
        <span className="text-[11px] text-slate-400">{who}</span>
      </div>
      {!items.length ? <div className="rounded-xl bg-white/70 ring-1 ring-slate-200 p-4 text-[12.5px] text-slate-500">{empty}</div> : (
        <ul className="space-y-2 text-[12.5px]">
          {items.slice(0, 4).map((t, i) => (
            <li key={i}>
              <Link to={t.to} className={cx('flex gap-3 items-start rounded-xl bg-white p-3 ring-1 hover:ring-indigo-300', t.tone === 'rose' ? 'ring-rose-200' : 'ring-slate-200')}>
                {hcgView ? <span className="mt-1 w-2 h-2 rounded-full bg-violet-500 live-dot shrink-0" /> : <span className={cx('mt-0.5 text-[10px] font-bold rounded px-1.5 py-0.5 shrink-0', TAG[t.tone])}>{t.tag}</span>}
                <div className="flex-1 min-w-0">{t.title}{t.sub && <div className="text-slate-500 text-[11.5px] mt-0.5 truncate">{t.sub}</div>}</div>
                {t.cta ? <span className={cx('text-[11.5px] font-semibold rounded-lg px-2.5 py-1.5 shrink-0', t.tone === 'rose' ? 'text-white grad-btn' : 'text-slate-700 ring-1 ring-slate-300')}>{t.cta}</span> : <ArrowRight size={14} className="text-slate-300 mt-1 shrink-0" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const TONE: Record<string, [string, string]> = { sky: ['text-sky-600', 'bg-sky-500'], violet: ['text-violet-600', 'bg-violet-500'], fuchsia: ['text-fuchsia-600', 'bg-fuchsia-500'], emerald: ['text-emerald-600', 'bg-emerald-500'] };

function Evidence({ label, tone, big, of, pct, rows, foot, to }: { label: string; tone: string; big: number; of: string; pct: number; rows: { n: string; done: number; total: number }[]; foot: string; to: string }) {
  return (
    <Link to={to} className="rounded-xl bg-white ring-1 ring-slate-200 hover:ring-indigo-300 p-3.5 flex flex-col">
      <div className={cx('text-[11px] font-semibold', TONE[tone][0])}>{label}</div>
      <div className="mt-1 text-[26px] font-bold num leading-none">{big}<span className="text-[14px] text-slate-400 font-semibold"> {of}</span></div>
      <div className="mt-3 space-y-1.5 text-[11px] flex-1">
        {rows.slice(0, 5).map((r) => (
          <div key={r.n} className="flex items-center gap-2">
            <span className="w-16 text-slate-500 truncate">{r.n}</span>
            <div className="flex-1 h-1 rounded-full bg-slate-100"><div className={cx('h-full rounded-full', r.total && r.done / r.total < 0.5 ? 'bg-rose-400' : 'bg-slate-400')} style={{ width: `${r.total ? Math.min(100, (r.done / r.total) * 100) : 0}%` }} /></div>
            <span className="num text-slate-500 w-10 text-right">{r.done}/{r.total || '-'}</span>
          </div>
        ))}
      </div>
      <div className="mt-3"><div className="h-1.5 rounded-full bg-slate-100"><div className={cx('h-full rounded-full', TONE[tone][1])} style={{ width: `${Math.min(100, pct * 100)}%` }} /></div><div className="text-[11px] text-slate-500 mt-1.5">{foot}</div></div>
    </Link>
  );
}
