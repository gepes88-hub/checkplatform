-- 진단 여정 재구성 (2026-12-04). 생성: tools/build_journey2.py
--  1) 킥오프: 회사 기본 정보 · 고객 측 목적·배경 작성 (자료 제출도 킥오프로 옮김)
--  2) 진단 설계: 인터뷰 문항(표준 템플릿 → 수정) · 설문 인구통계 항목 · 오픈소스 벤치마킹
--  3) 컨설턴트 메모(HCG만) · 표준 이슈 체계 · 이슈별 고객 확인(공개 여부를 이슈마다 선택)
--  4) 대화 태그(어느 화면에서 쓴 글인지)
-- 실행 순서: 07(ax) 다음. 여러 번 실행해도 안전.

-- 대화 태그 · 이슈에 붙인 자료
alter table public.room_messages add column if not exists tag text;
alter table public.documents add column if not exists issue_id uuid;

-- 1) 킥오프 -------------------------------------------------------------
create table if not exists public.diag_kickoff (
  diagnosis_id uuid primary key references public.diagnoses(id) on delete cascade,
  company jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.diag_kickoff enable row level security;
drop policy if exists p_kick_rw on public.diag_kickoff;
create policy p_kick_rw on public.diag_kickoff for all using (public.can_access_diag(diagnosis_id)) with check (public.can_access_diag(diagnosis_id));

create table if not exists public.kickoff_notes (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  author_name text not null,
  author_role text,
  purpose text,
  background text,
  expectation text,
  user_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kickoff_notes_diag on public.kickoff_notes(diagnosis_id, created_at);
alter table public.kickoff_notes enable row level security;
drop policy if exists p_knote_rw on public.kickoff_notes;
create policy p_knote_rw on public.kickoff_notes for all using (public.can_access_diag(diagnosis_id)) with check (public.can_access_diag(diagnosis_id));

-- 2) 진단 설계: 인터뷰 문항 -----------------------------------------------
create table if not exists public.diag_interview_q (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  track text not null check (track in ('exec','leader','staff')),
  domain_id text references public.domains(id),
  question text not null,
  intent text,
  origin text not null default 'std' check (origin in ('std','custom')),
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists diq_diag on public.diag_interview_q(diagnosis_id, track, sort);
alter table public.diag_interview_q enable row level security;
drop policy if exists p_diq_rw on public.diag_interview_q;
create policy p_diq_rw on public.diag_interview_q for all using (public.can_access_diag(diagnosis_id)) with check (public.can_access_diag(diagnosis_id));

-- 표준 템플릿 복사 (내부용: 권한 확인 없음 · 시드에서도 사용)
create or replace function public._fill_interview_q(p_diag uuid, p_reset boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare v_mods text[]; v_n int;
begin
  select array['core'] || modules into v_mods from diagnoses where id = p_diag;
  if p_reset then delete from diag_interview_q where diagnosis_id = p_diag; end if;
  if exists (select 1 from diag_interview_q where diagnosis_id = p_diag) then return 0; end if;
  insert into diag_interview_q (diagnosis_id, track, domain_id, question, intent, origin, sort)
  select p_diag, g.track, g.domain_id, g.question, g.intent, 'std', row_number() over (partition by g.track order by g.sort)
  from interview_guides g where g.module = any(v_mods);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public._fill_interview_q(uuid, boolean) from public, anon, authenticated;

create or replace function public.ensure_interview_q(p_diag uuid, p_reset boolean default false) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access_diag(p_diag) then raise exception 'forbidden'; end if;
  return public._fill_interview_q(p_diag, p_reset);
end $$;
grant execute on function public.ensure_interview_q(uuid, boolean) to authenticated;

-- 2) 진단 설계: 오픈소스 벤치마킹 ------------------------------------------
create table if not exists public.bench_templates (
  module text not null,
  metric text not null,
  ours_source text,
  peer_source text,
  sort int not null default 0,
  primary key (module, metric)
);
alter table public.bench_templates enable row level security;
drop policy if exists p_btpl_read on public.bench_templates;
create policy p_btpl_read on public.bench_templates for select using (auth.uid() is not null);
insert into public.bench_templates (module, metric, ours_source, peer_source, sort) values
('core','매출 대비 인건비율','재무제표','DART 동종사 사업보고서 · 한국은행 기업경영분석',1),
('core','1인당 매출·부가가치','재무제표 · 인력 명부','DART 동종사 사업보고서',2),
('core','자발적 퇴직률','인사 데이터','고용노동부 사업체노동력조사 · 동종사 지속가능경영보고서',3),
('core','평균 근속연수','인력 명부','DART 사업보고서 직원 현황',4),
('m1','평가 등급 분포(상위 등급 비율)','평가 결과','동종사 공개 사례 · 인사 전문지 조사',1),
('m2','직원 1인 평균 급여','연봉 데이터','DART 사업보고서 직원 현황',1),
('m2','성과급(변동급) 비중','보상 데이터','동종사 공시 · 공개 보상 조사',2),
('m2','임원 보상 구조','임원 처우 규정','DART 임원 보수 공시',3),
('m3','직급 단계 수','직급 규정','동종사 공개 사례 · 채용 공고',1),
('m4','관리자 1인당 인원','조직도','동종사 공개 조직도',1),
('m5','직군별 인원 비중','인력 명부','DART 사업보고서 · 동종사 공개 자료',1),
('m5','1년 내 조기 퇴사율','인사 데이터','고용노동부 통계',2),
('m6','직원 리뷰 평점·주요 키워드','-','잡플래닛 · 블라인드 공개 리뷰',1),
('m9','핵심인재 제도 공개 사례','-','동종사 지속가능경영보고서',1),
('ax','AI 도구 도입·활용률','AI 도구 사용 현황','McKinsey State of AI · 국내 기업 AI 활용 조사',1),
('ax','AI 전담 조직 운영 여부','AX 추진 조직','동종사 공개 자료 · 보도 자료',2),
('ax','AI 사용 가이드 공개 사례','AI 사용 정책','동종사·공공기관 공개 가이드',3)
on conflict (module, metric) do update set ours_source = excluded.ours_source, peer_source = excluded.peer_source, sort = excluded.sort;

create table if not exists public.benchmarks (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  metric text not null,
  ours text,
  peer text,
  source text,
  note text,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists bench_diag on public.benchmarks(diagnosis_id, sort);
alter table public.benchmarks enable row level security;
drop policy if exists p_bench_read on public.benchmarks;
create policy p_bench_read on public.benchmarks for select using (public.can_access_diag(diagnosis_id));
drop policy if exists p_bench_hcg on public.benchmarks;
create policy p_bench_hcg on public.benchmarks for all using (public.is_hcg()) with check (public.is_hcg());

create or replace function public._fill_benchmarks(p_diag uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_mods text[]; v_n int;
begin
  if exists (select 1 from benchmarks where diagnosis_id = p_diag) then return 0; end if;
  select array['core'] || modules into v_mods from diagnoses where id = p_diag;
  insert into benchmarks (diagnosis_id, metric, source, sort)
  select p_diag, t.metric, t.peer_source, row_number() over (order by case t.module when 'core' then 0 else 1 end, t.module, t.sort)
  from bench_templates t where t.module = any(v_mods);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public._fill_benchmarks(uuid) from public, anon, authenticated;
create or replace function public.ensure_benchmarks(p_diag uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_access_diag(p_diag) then raise exception 'forbidden'; end if;
  return public._fill_benchmarks(p_diag);
end $$;
grant execute on function public.ensure_benchmarks(uuid) to authenticated;

-- 3) 컨설턴트 메모 (HCG만 읽고 쓴다) --------------------------------------
create table if not exists public.hcg_notes (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  target_type text not null check (target_type in ('document','interview','kickoff','survey','issue','general')),
  target_id text,
  target_label text,
  body text not null,
  author uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists hcg_notes_diag on public.hcg_notes(diagnosis_id, created_at);
alter table public.hcg_notes enable row level security;
drop policy if exists p_hnote_hcg on public.hcg_notes;
create policy p_hnote_hcg on public.hcg_notes for all using (public.is_hcg()) with check (public.is_hcg());

-- 3) 표준 이슈 체계 ------------------------------------------------------
create table if not exists public.issue_topics (
  id text primary key,
  module text not null,
  module_name text not null,
  name text not null,
  description text,
  domain_id text,
  sort int not null default 0
);
alter table public.issue_topics enable row level security;
drop policy if exists p_itopic_read on public.issue_topics;
create policy p_itopic_read on public.issue_topics for select using (auth.uid() is not null);
drop policy if exists p_itopic_hcg on public.issue_topics;
create policy p_itopic_hcg on public.issue_topics for all using (public.is_hcg()) with check (public.is_hcg());
insert into public.issue_topics (id, module, module_name, name, description, domain_id, sort) values
('m1.t01','m1','평가·성과','평가 차등','등급 분포와 변별력. 잘한 사람과 못한 사람이 실제로 구분되는가','m1.result',1),
('m1.t02','m1','평가·성과','평가 투명성','평가 기준 공개, 결과 피드백, 이의 제기 절차','m1.system',2),
('m1.t03','m1','평가·성과','평가 모델 정합성','평가 요소와 방식이 직무·전략과 맞는가','m1.system',3),
('m1.t04','m1','평가·성과','목표 설정','목표가 회사 전략과 이어지고, 상사와 합의되는가','m1.goal',4),
('m1.t05','m1','평가·성과','성과 측정','성과를 객관적인 지표로 측정하는가','m1.measure',5),
('m1.t06','m1','평가·성과','중간 점검·코칭','연중 점검과 피드백이 실제로 이뤄지는가','m1.feedback',6),
('m1.t07','m1','평가·성과','평가자 역량','평가자 교육, 관대화·중심화 경향','m1.rater',7),
('m1.t08','m1','평가·성과','결과 활용','평가 결과가 보상·승진·육성에 연결되는가','m1.result',8),
('m2.t01','m2','보상','보상 원칙','무엇에 보상하는지 회사의 원칙이 있는가','m2.system',1),
('m2.t02','m2','보상','기본급 구조','직급별 연봉 범위(Pay band)와 겹침, 역전','m2.base',2),
('m2.t03','m2','보상','인상 차등','연봉 인상이 평가에 따라 달라지는가','m2.base',3),
('m2.t04','m2','보상','성과급 재원','성과급 재원을 정하는 기준이 있는가','m2.incentive',4),
('m2.t05','m2','보상','성과급 차등','등급 간 지급률 차이가 의미 있는가','m2.incentive',5),
('m2.t06','m2','보상','보상 경쟁력','시장·경쟁사 대비 보상 수준, 핵심 직무 프리미엄','m2.market',6),
('m2.t07','m2','보상','보상 투명성','보상 결정 기준이 공개되고 설명되는가','m2.system',7),
('m2.t08','m2','보상','복리후생','항목 구성과 직원 인지·활용','m2.welfare',8),
('m2.t09','m2','보상','임원 보상','임원 보상이 이익·장기 성과와 연결되는가','m2.exec',9),
('m3.t01','m3','직급·승진','직급 단계','직급 수와 단계별 구분 기준','m3.grade',1),
('m3.t02','m3','직급·승진','직급과 역할의 일치','직급이 실제 맡는 역할과 맞는가','m3.grade',2),
('m3.t03','m3','직급·승진','호칭·직책 체계','호칭과 직책이 분리·정리되어 있는가','m3.title',3),
('m3.t04','m3','직급·승진','승진 기준','승진을 연한이 아닌 역량·성과로 판단하는가','m3.criteria',4),
('m3.t05','m3','직급·승진','승진 적체','특정 직급에 오래 머무는 인원이 많은가','m3.speed',5),
('m3.t06','m3','직급·승진','전문가 경로','관리자 외 성장 경로가 있는가','m3.career',6),
('m4.t01','m4','조직·R&R','전략과 조직 구조','조직 구조가 사업 전략을 실행하기에 맞는가','m4.align',1),
('m4.t02','m4','조직·R&R','업무 분장','부서 간 업무가 겹치거나 맡은 곳이 없는 일이 있는가','m4.rnr',2),
('m4.t03','m4','조직·R&R','의사결정·위임전결','결재 단계와 권한 위임 수준','m4.decision',3),
('m4.t04','m4','조직·R&R','계층·통솔 범위','조직 계층 수와 관리자 1인당 인원','m4.span',4),
('m4.t05','m4','조직·R&R','부서 간 협업','협업이 막히는 부서와 원인','m4.collab',5),
('m5.t01','m5','인력·채용','적정 인력 규모','직군·부서별로 인력이 남거나 모자라는가','m5.load',1),
('m5.t02','m5','인력·채용','인력 구조','연령·직급 구성과 고령화·허리층 공백','m5.structure',2),
('m5.t03','m5','인력·채용','채용 기준·절차','채용 기준과 선발 방식, 소요 기간','m5.hiring',3),
('m5.t04','m5','인력·채용','온보딩·조기 퇴사','입사 1년 안에 그만두는 비율과 원인','m5.onboard',4),
('m5.t05','m5','인력·채용','배치·이동','사람을 필요한 곳으로 옮기는 장치가 있는가','m5.place',5),
('m6.t01','m6','문화·EX','지향 문화와 현재 문화','경영진이 원하는 문화와 직원이 느끼는 문화의 차이','m6.type',1),
('m6.t02','m6','문화·EX','핵심가치 실천','핵심가치가 평가·채용·의사결정에 반영되는가','m6.value',2),
('m6.t03','m6','문화·EX','심리적 안정감','문제를 말해도 불이익이 없다고 느끼는가','m6.safety',3),
('m6.t04','m6','문화·EX','직원 경험','입사부터 퇴사까지 겪는 경험의 질','m6.ex',4),
('m6.t05','m6','문화·EX','몰입·재직의도','몰입과 재직의도, 떠나려는 이유','m6.engage',5),
('m7.t01','m7','리더십','방향 제시','리더가 목표와 우선순위를 분명히 알려 주는가','m7.direction',1),
('m7.t02','m7','리더십','코칭·육성','리더가 팀원의 성장을 돕는가','m7.coach',2),
('m7.t03','m7','리더십','권한 위임','리더가 일을 맡기고 결정을 넘기는가','m7.delegate',3),
('m7.t04','m7','리더십','신뢰 관계','팀원이 리더를 믿고 따르는가','m7.trust',4),
('m7.t05','m7','리더십','위험 행동','통제·회피 등 리더의 위험 행동 유형','m7.derailer',5),
('m7.t06','m7','리더십','리더 선발·육성','리더를 무엇으로 뽑고 어떻게 키우는가','m7.change',6),
('m8.t01','m8','직무·육성','직군·직무 체계','직군과 직무가 정리되어 있는가','m8.job',1),
('m8.t02','m8','직무·육성','직무기술서','직무별 역할과 요건이 문서로 있는가','m8.job',2),
('m8.t03','m8','직무·육성','역량 모델','역량 모델이 평가·육성에 실제로 쓰이는가','m8.comp',3),
('m8.t04','m8','직무·육성','교육 체계','교육이 직무 역량과 연결되는가','m8.edu',4),
('m8.t05','m8','직무·육성','경력 경로','직무 이동과 성장 경로가 보이는가','m8.career',5),
('m9.t01','m9','핵심인재','핵심인재 정의·선발','누가 핵심인재인지 기준과 명단이 있는가','m9.define',1),
('m9.t02','m9','핵심인재','핵심인재 육성','핵심인재 전용 육성 프로그램이 있는가','m9.develop',2),
('m9.t03','m9','핵심인재','처우 차별화','핵심인재 처우가 일반 직원과 다른가','m9.reward',3),
('m9.t04','m9','핵심인재','유지·이탈 관리','이탈 위험을 미리 알고 대응하는가','m9.retain',4),
('m9.t05','m9','핵심인재','승계 계획','핵심 직책의 후임자가 정해져 있는가','m9.succession',5),
('ax.t01','ax','AX','AX 목표·측정 기준','AI로 무엇을 바꿀지, 무엇으로 성과를 잴지 정했는가','ax.strategy',1),
('ax.t02','ax','AX','경영진 책임·예산','AX 책임자와 예산이 정해져 있는가','ax.strategy',2),
('ax.t03','ax','AX','AI 사용 기준·도구 승인','써도 되는 도구와 넣어도 되는 정보가 정해져 있는가','ax.gov',3),
('ax.t04','ax','AX','결과 확인 책임·보안','AI 결과를 누가 확인하고, 정보 유출을 어떻게 막는가','ax.gov',4),
('ax.t05','ax','AX','AX 추진 조직·권한','AX를 맡은 조직이 과제를 고르고 추진할 권한이 있는가','ax.org',5),
('ax.t06','ax','AX','현업과 IT의 협업','현업 부서와 IT가 함께 과제를 추진하는가','ax.org',6),
('ax.t07','ax','AX','업무 재설계','도구만 들인 것이 아니라 일하는 방식을 바꿨는가','ax.process',7),
('ax.t08','ax','AX','성공 사례 확대','효과가 확인된 과제를 다른 부서로 넓히는가','ax.process',8),
('ax.t09','ax','AX','AI 도구 제공','실제로 쓰는 직원에게 도구가 주어지는가','ax.data',9),
('ax.t10','ax','AX','데이터 정리·시스템 연계','업무 데이터가 AI로 쓸 수 있게 정리되어 있는가','ax.data',10),
('ax.t11','ax','AX','AI 교육','직무별 AI 교육 체계가 있는가','ax.talent',11),
('ax.t12','ax','AX','챔피언·전문 인력','부서마다 AI 활용을 도와줄 사람이 있는가','ax.talent',12),
('ax.t13','ax','AX','평가·보상 반영','AI로 낸 성과가 평가와 보상에 반영되는가','ax.hr',13),
('ax.t14','ax','AX','직무 재정의·인력 계획','AI로 바뀐 직무와 인력 운영 계획이 있는가','ax.hr',14),
('ax.t15','ax','AX','변화 소통·불안 관리','왜 바뀌는지 설명하고 일자리 불안을 다루는가','ax.culture',15),
('ax.t16','ax','AX','시도·학습 문화','새로 시도하고 실패해도 괜찮은 분위기인가','ax.culture',16),
('ax.t17','ax','AX','노하우 공유','AI 활용법을 팀 밖으로 나누는 방법이 있는가','ax.collab',17),
('ax.t18','ax','AX','부서 간 데이터 공유','부서끼리 데이터와 지식을 주고받는가','ax.collab',18)
on conflict (id) do update set module = excluded.module, module_name = excluded.module_name, name = excluded.name, description = excluded.description, domain_id = excluded.domain_id, sort = excluded.sort;

-- 3) 이슈 (작업 중인 이슈 목록 · 이슈마다 고객 확인을 주고받는다) ------------
--  status: draft(가설) → asking(고객 확인 요청) → answered(고객 답변) → confirmed(확정) / dropped(제외)
--  shared = true 인 이슈만 고객에게 보인다 (이슈별로 선택)
create table if not exists public.diag_issues (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  code text,
  topic_id text references public.issue_topics(id),
  key_id text,
  domain_id text,
  title text not null,
  finding text,
  evidence jsonb not null default '[]'::jsonb,
  certainty text,
  severity int,
  impact int,
  library_id text,
  origin text not null default 'ai' check (origin in ('ai','hcg')),
  status text not null default 'draft' check (status in ('draft','asking','answered','confirmed','dropped')),
  shared boolean not null default false,
  ask text,
  reply text,
  replied_at timestamptz,
  replied_by uuid references public.profiles(id),
  hcg_note text,
  reviewed_at timestamptz,
  reviewed_by text,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists diag_issues_diag on public.diag_issues(diagnosis_id, sort);
alter table public.diag_issues enable row level security;
drop policy if exists p_dissue_hcg on public.diag_issues;
create policy p_dissue_hcg on public.diag_issues for all using (public.is_hcg()) with check (public.is_hcg());
drop policy if exists p_dissue_client on public.diag_issues;
create policy p_dissue_client on public.diag_issues for select using (shared and public.can_access_diag(diagnosis_id));

-- 고객 답변 (공개된 이슈에만, 답변 칸만 바꾼다)
create or replace function public.issue_reply(p_issue uuid, p_reply text) returns void
language plpgsql security definer set search_path = public as $$
declare v_diag uuid; v_title text;
begin
  select diagnosis_id, title into v_diag, v_title from diag_issues where id = p_issue and shared;
  if v_diag is null or not public.can_access_diag(v_diag) then raise exception 'forbidden'; end if;
  update diag_issues set reply = p_reply, replied_at = now(), replied_by = auth.uid(),
    status = case when status in ('draft','asking') then 'answered' else status end, updated_at = now()
  where id = p_issue;
  insert into room_messages (diagnosis_id, user_id, kind, body, ref, tag)
  values (v_diag, auth.uid(), 'msg', '이슈 확인 요청에 답변했습니다: ' || left(p_reply, 200), jsonb_build_object('type','issue','id',p_issue,'title',v_title), 'analysis');
end $$;
grant execute on function public.issue_reply(uuid, text) to authenticated;
