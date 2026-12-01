-- 진단실 여정 개편 (2026-12-02)
--   결제·확정 → 킥오프 → 자료 수집 → 설문 → 인터뷰 → 분석·검수 → 보고서
--   ① 결제(견적·세금계산서, HCG 입금 확인) ② 자료 요청 목록 ③ 요청·대화 스레드 ④ 방문·서면 인터뷰 기록
--   여러 번 실행해도 안전.

-- =========================================================
-- 1. 결제
-- =========================================================
alter table public.diagnoses add column if not exists pay_status text not null default 'unpaid';
alter table public.diagnoses add column if not exists pay_method text;           -- invoice | card
alter table public.diagnoses add column if not exists price_krw int;             -- VAT 별도
alter table public.diagnoses add column if not exists quote jsonb;               -- 견적 내역
alter table public.diagnoses add column if not exists pay_requested_at timestamptz;
alter table public.diagnoses add column if not exists paid_at timestamptz;
do $$ begin
  alter table public.diagnoses add constraint diagnoses_pay_status_chk check (pay_status in ('unpaid','requested','paid'));
exception when duplicate_object then null; end $$;

-- 이 마이그레이션 전에 만든 진단은 이미 진행 중이므로 결제 완료로 본다
update public.diagnoses set pay_status = 'paid', paid_at = coalesce(paid_at, created_at)
where pay_status = 'unpaid' and created_at < '2026-12-02';

-- 고객은 결제 상태·금액을 직접 바꿀 수 없다 (RPC로만)
create or replace function public.guard_diag_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_hcg() or auth.uid() is null or current_setting('app.pay_rpc', true) = 'on' then return new; end if;
  if new.org_id <> old.org_id or new.survey_token <> old.survey_token or new.code <> old.code then
    raise exception 'forbidden';
  end if;
  if new.status in ('published','closed') and new.status <> old.status then
    raise exception 'forbidden: 발행은 HCG 검수 후에만 할 수 있습니다';
  end if;
  if new.pay_status is distinct from old.pay_status or new.price_krw is distinct from old.price_krw
     or new.quote is distinct from old.quote or new.paid_at is distinct from old.paid_at then
    raise exception 'forbidden: 결제 정보는 바꿀 수 없습니다';
  end if;
  return new;
end $$;

-- 가격 (가설 · VAT 별도, 만원 단위)
--   직원 ~100 / ~300 / ~1,000명 · 1,000명 초과는 별도 협의(null)
--   HR 헬스체크 390 / 590 / 890 · 모듈 딥진단 290 / 490 / 690, 두 번째 모듈부터 30% 할인 · 디브리핑 +150
create or replace function public.diag_quote(p_diag uuid, p_debrief boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d record; v_emp int; v_tier int; v_lines jsonb := '[]'::jsonb; v_total int := 0; v_n int; v_price int; i int; v_name text;
begin
  if not public.can_access_diag(p_diag) then raise exception 'forbidden'; end if;
  select x.kind, x.modules, o.employee_count into d from diagnoses x join orgs o on o.id = x.org_id where x.id = p_diag;
  v_emp := coalesce(d.employee_count, 100);
  if v_emp > 1000 then
    return jsonb_build_object('employees', v_emp, 'tier', '1,000명 초과', 'lines', '[]'::jsonb, 'total', null, 'custom', true);
  end if;
  v_tier := case when v_emp <= 100 then 1 when v_emp <= 300 then 2 else 3 end;
  if d.kind = 'health' then
    v_price := (array[3900000, 5900000, 8900000])[v_tier];
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', 'HR 헬스체크', 'amount', v_price));
    v_total := v_price;
  else
    v_n := coalesce(array_length(d.modules, 1), 0);
    for i in 1..v_n loop
      select name into v_name from modules where id = d.modules[i];
      v_price := (array[2900000, 4900000, 6900000])[v_tier];
      if i > 1 then v_price := round(v_price * 0.7 / 10000) * 10000; end if;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', coalesce(v_name, d.modules[i]) || ' 딥진단' || case when i > 1 then ' (추가 모듈 30% 할인)' else '' end, 'amount', v_price));
      v_total := v_total + v_price;
    end loop;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', '헬스체크 축약판 (몰입·재직의도)', 'amount', 0));
  end if;
  if p_debrief then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', '컨설턴트 디브리핑 90분', 'amount', 1500000));
    v_total := v_total + 1500000;
  end if;
  return jsonb_build_object('employees', v_emp,
    'tier', (array['~100명','101~300명','301~1,000명'])[v_tier],
    'lines', v_lines, 'total', v_total, 'debrief', p_debrief, 'custom', false);
end $$;
grant execute on function public.diag_quote(uuid, boolean) to authenticated;

-- 고객: 견적 확정 + 세금계산서 발행 요청
create or replace function public.request_payment(p_diag uuid, p_debrief boolean, p_method text default 'invoice') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_q jsonb;
begin
  if not public.can_access_diag(p_diag) then raise exception 'forbidden'; end if;
  if p_method not in ('invoice','card') then raise exception 'BAD_METHOD'; end if;
  if exists (select 1 from diagnoses where id = p_diag and pay_status = 'paid') then raise exception 'ALREADY_PAID: 이미 결제가 끝난 진단입니다'; end if;
  v_q := public.diag_quote(p_diag, p_debrief);
  perform set_config('app.pay_rpc', 'on', true);
  update diagnoses set pay_status = 'requested', pay_method = p_method, quote = v_q,
    price_krw = (v_q->>'total')::int, pay_requested_at = now() where id = p_diag;
  insert into room_messages (diagnosis_id, user_id, kind, body)
  values (p_diag, auth.uid(), 'system', case when p_method = 'invoice'
    then '세금계산서 발행을 요청했습니다. HCG가 입금을 확인하면 진단이 시작됩니다.'
    else '카드 결제를 요청했습니다.' end);
  return v_q;
end $$;
grant execute on function public.request_payment(uuid, boolean, text) to authenticated;

-- HCG: 입금 확인 → 진단 열기 (자료 요청 목록 생성)
create or replace function public.confirm_payment(p_diag uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_hcg() then raise exception 'forbidden: HCG만 입금을 확인할 수 있습니다'; end if;
  update diagnoses set pay_status = 'paid', paid_at = now(),
    quote = coalesce(quote, public.diag_quote(p_diag, false)),
    price_krw = coalesce(price_krw, (public.diag_quote(p_diag, false)->>'total')::int)
  where id = p_diag;
  perform public.ensure_doc_requests(p_diag);
  insert into room_messages (diagnosis_id, user_id, kind, body)
  values (p_diag, auth.uid(), 'system', '입금이 확인되었습니다. 진단을 시작합니다 — 킥오프와 자료 수집 단계가 열렸습니다.');
end $$;
grant execute on function public.confirm_payment(uuid) to authenticated;

-- =========================================================
-- 2. 요청·대화 스레드
-- =========================================================
create table if not exists public.room_messages (
  id bigserial primary key,
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  user_id uuid references public.profiles(id),
  kind text not null default 'msg' check (kind in ('msg','request','system')),
  body text not null,
  ref jsonb,                               -- {type:'doc_request', id, title} 등
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists room_messages_diag on public.room_messages(diagnosis_id, created_at);
alter table public.room_messages enable row level security;
drop policy if exists p_rmsg_read on public.room_messages;
create policy p_rmsg_read on public.room_messages for select using (public.can_access_diag(diagnosis_id));
drop policy if exists p_rmsg_ins on public.room_messages;
create policy p_rmsg_ins on public.room_messages for insert with check (user_id = auth.uid() and public.can_access_diag(diagnosis_id));
drop policy if exists p_rmsg_upd on public.room_messages;
create policy p_rmsg_upd on public.room_messages for update using (public.can_access_diag(diagnosis_id));

-- 스레드에 이름·소속 표시용 (이메일 대신 이름, 없으면 이메일 앞부분)
create or replace function public.room_people(p_diag uuid) returns table (id uuid, name text, is_hcg boolean)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1)), p.is_hcg
  from profiles p
  where public.can_access_diag(p_diag) and p.id in (select user_id from room_messages where diagnosis_id = p_diag)
$$;
grant execute on function public.room_people(uuid) to authenticated;

-- =========================================================
-- 3. 자료 요청 목록
-- =========================================================
create table if not exists public.doc_templates (
  id text primary key,
  module text not null,                    -- core | health | m1 … m9
  category text not null check (category in ('규정','데이터','조직','기타')),
  title text not null,
  note text,
  sort int not null default 0
);
alter table public.doc_templates enable row level security;
drop policy if exists p_doc_templates_read on public.doc_templates;
create policy p_doc_templates_read on public.doc_templates for select using (auth.uid() is not null);
drop policy if exists p_doc_templates_hcg on public.doc_templates;
create policy p_doc_templates_hcg on public.doc_templates for all using (public.is_hcg()) with check (public.is_hcg());

create table if not exists public.doc_requests (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  template_id text references public.doc_templates(id),
  category text not null default '기타',
  title text not null,
  note text,
  status text not null default 'requested' check (status in ('requested','uploaded','done','revise','na')),
  hcg_note text,
  due_date date,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists doc_requests_diag on public.doc_requests(diagnosis_id, sort);
alter table public.doc_requests enable row level security;
drop policy if exists p_docreq_rw on public.doc_requests;
create policy p_docreq_rw on public.doc_requests for all using (public.can_access_diag(diagnosis_id)) with check (public.can_access_diag(diagnosis_id));

alter table public.documents add column if not exists request_id uuid references public.doc_requests(id) on delete set null;

create or replace function public.ensure_doc_requests(p_diag uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_kind text; v_mods text[]; v_n int;
begin
  if not public.can_access_diag(p_diag) then raise exception 'forbidden'; end if;
  select kind, modules into v_kind, v_mods from diagnoses where id = p_diag;
  insert into doc_requests (diagnosis_id, template_id, category, title, note, sort)
  select p_diag, t.id, t.category, t.title, t.note, row_number() over (order by case t.category when '규정' then 1 when '조직' then 2 when '데이터' then 3 else 4 end, t.sort)
  from (select distinct on (title) * from doc_templates
        where module = 'core' or (v_kind = 'health' and module = 'health') or module = any(v_mods)
        order by title, sort) t
  where not exists (select 1 from doc_requests r where r.diagnosis_id = p_diag and r.title = t.title);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
grant execute on function public.ensure_doc_requests(uuid) to authenticated;

insert into public.doc_templates (id, module, category, title, note, sort) values
('D001','core','조직','조직도 · 조직별 인원','최신 조직도와 조직별 인원 수',1),
('D002','core','규정','취업규칙 · 인사규정','인사 운영의 기본 규정',2),
('D003','core','데이터','인력 명부 (익명)','사번 대신 일련번호 · 직급·직책·근속·연령·조직 열 (이름 열은 빼 주세요)',3),
('D010','health','규정','평가 규정 · 지침','평가 방식·등급·배분 기준',10),
('D011','health','규정','보수 규정','연봉·인상·성과급 기준',11),
('D012','health','규정','승진 규정','승진 기준·체류연한·심사 절차',12),
('D013','health','기타','교육 체계도 · 연간 교육계획','있는 경우',13),
('D014','health','데이터','최근 평가 등급 · 연봉 (익명)','인력 명부와 같은 일련번호로',14),
('D101','m1','규정','평가 규정 · 지침','평가 방식·등급·배분 기준·이의신청 절차',101),
('D102','m1','기타','목표 설정 양식 · KPI 예시','부서별 KPI 예시 2~3개',102),
('D103','m1','데이터','최근 3년 평가 등급 (익명)','1차·2차 평가 등급이 있으면 함께',103),
('D201','m2','규정','보수 규정','연봉 구간·인상 기준 포함',201),
('D202','m2','규정','성과급(PS·PI) 지급 지침','재원 산정·지급률 기준',202),
('D203','m2','규정','임원 처우 규정','임원 보상이 진단 범위일 때',203),
('D204','m2','규정','복리후생 규정','',204),
('D205','m2','데이터','직원별 연봉 (익명)','일련번호·직급·근속·연봉',205),
('D206','m2','데이터','최근 성과급 지급 내역 (익명)','개인별 등급·지급률 포함',206),
('D207','m2','데이터','연도별 인건비 · 매출 (3개년)','',207),
('D301','m3','기타','직급 · 호칭 체계표','',301),
('D302','m3','규정','승진 규정','승진 기준·체류연한·심사 절차',302),
('D303','m3','데이터','최근 3년 승진 이력 (익명)','대상자·승진자·체류연한',303),
('D304','m3','규정','직책 보임 기준','팀장 등 직책 선임 기준',304),
('D401','m4','규정','직제 규정 · 업무분장표','',401),
('D402','m4','규정','위임전결 규정','',402),
('D403','m4','기타','주요 업무 프로세스 문서','있는 경우',403),
('D501','m5','규정','채용 절차 · 기준','',501),
('D502','m5','데이터','최근 3년 입사 · 퇴사 현황','직군·직급별, 퇴사 사유 포함',502),
('D503','m5','데이터','연도별 인건비 · 매출 (3개년)','',503),
('D601','m6','기타','비전 · 핵심가치 문서','',601),
('D602','m6','기타','기존 조직문화 · 만족도 설문 결과','있는 경우',602),
('D603','m6','기타','사내 소통 제도 안내','간담회·익명 채널 등',603),
('D701','m7','데이터','리더(팀장 이상) 명부 (익명)','직책·재임기간·팀 인원',701),
('D702','m7','규정','리더 선발 · 보임 기준','',702),
('D703','m7','기타','리더십 교육 · 다면평가 결과','있는 경우',703),
('D801','m8','기타','직군 · 직무 분류표','',801),
('D802','m8','기타','직무기술서','있는 직무만',802),
('D803','m8','기타','교육 체계도 · 연간 교육계획','',803),
('D901','m9','규정','핵심인재 운영 기준','선발 기준·처우',901),
('D902','m9','데이터','핵심인재 현황 · 이직 (익명)','',902),
('D903','m9','기타','승계 계획 문서','있는 경우',903)
on conflict (id) do update set module = excluded.module, category = excluded.category, title = excluded.title, note = excluded.note, sort = excluded.sort;

-- 이미 결제가 끝난(진행 중) 진단에도 자료 요청 목록을 만든다
do $$ declare r record; begin
  for r in select id, kind, modules from public.diagnoses where pay_status = 'paid' loop
    insert into public.doc_requests (diagnosis_id, template_id, category, title, note, sort)
    select r.id, t.id, t.category, t.title, t.note, row_number() over (order by t.sort)
    from (select distinct on (title) * from public.doc_templates
          where module = 'core' or (r.kind = 'health' and module = 'health') or module = any(r.modules)
          order by title, sort) t
    where not exists (select 1 from public.doc_requests q where q.diagnosis_id = r.id and q.title = t.title);
  end loop;
end $$;

-- =========================================================
-- 4. 방문 · 서면 인터뷰 기록
-- =========================================================
create table if not exists public.interview_records (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  code text not null,                          -- E-01, L-02, S-01 (실명 대신)
  track text not null check (track in ('exec','leader','staff')),
  mode text not null check (mode in ('visit','written')),
  label text,                                  -- '영업본부장', '생산 FGI 5명' (실명 불필요)
  scheduled_at timestamptz,
  status text not null default 'planned' check (status in ('planned','sent','uploaded','summarizing','review','done','failed')),
  chars int,
  summary jsonb,                               -- HCG 검수를 마친 요약 (고객도 봄)
  error text,
  created_at timestamptz not null default now()
);
create index if not exists interview_records_diag on public.interview_records(diagnosis_id, code);
alter table public.interview_records enable row level security;
drop policy if exists p_irec_rw on public.interview_records;
create policy p_irec_rw on public.interview_records for all using (public.can_access_diag(diagnosis_id)) with check (public.can_access_diag(diagnosis_id));

-- 녹취록·답변서 원문과 AI 요약 초안: 고객은 올리기만, 보기는 HCG만
create table if not exists public.interview_transcripts (
  id bigserial primary key,
  record_id uuid not null references public.interview_records(id) on delete cascade,
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  body text not null,
  source text not null default 'text',          -- text | file:<이름>
  summary_draft jsonb,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists interview_transcripts_rec on public.interview_transcripts(record_id, id desc);
alter table public.interview_transcripts enable row level security;
drop policy if exists p_itr_ins on public.interview_transcripts;
create policy p_itr_ins on public.interview_transcripts for insert with check (uploaded_by = auth.uid() and public.can_access_diag(diagnosis_id));
drop policy if exists p_itr_hcg on public.interview_transcripts;
create policy p_itr_hcg on public.interview_transcripts for select using (public.is_hcg());
drop policy if exists p_itr_hcg_upd on public.interview_transcripts;
create policy p_itr_hcg_upd on public.interview_transcripts for update using (public.is_hcg());

-- 고객이 요약을 미리 보지 못하게: 고객은 summary 를 직접 쓸 수 없고, status 를 review·done 으로 바꿀 수 없다
create or replace function public.guard_irec_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_hcg() or auth.uid() is null then return new; end if;
  if new.summary is distinct from old.summary or (new.status in ('review','done') and new.status <> old.status) then
    raise exception 'forbidden: 인터뷰 요약 검수는 HCG만 할 수 있습니다';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_irec on public.interview_records;
create trigger trg_guard_irec before update on public.interview_records for each row execute function public.guard_irec_update();
