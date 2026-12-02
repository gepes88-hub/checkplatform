-- 초기 이슈 가설 (2026-12-05)
--  인터뷰가 끝나면 킥오프(회사 정보·목적 배경)와 인터뷰 요약을 바탕으로 AI가 초기 가설을 세운다.
--  HCG가 '인터뷰 종료'를 누르면 settings.hyp_open = true 가 되고, 그때부터 고객도 본다.
--  컨설턴트 의견은 가설마다 달고, 고객에게도 보인다 (HCG만 보는 메모와 다르다).
-- 실행 순서: 09(journey2) 다음. 여러 번 실행해도 안전.

create table if not exists public.hypotheses (
  id uuid primary key default gen_random_uuid(),
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  topic_id text references public.issue_topics(id),
  title text not null,
  basis text,                                   -- 왜 이렇게 보는지 (2~3문장)
  evidence jsonb not null default '[]'::jsonb,  -- [{source:'kickoff'|'interview', text}]
  to_verify text,                               -- 설문·자료로 무엇을 확인할지
  origin text not null default 'ai' check (origin in ('ai','hcg')),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists hypotheses_diag on public.hypotheses(diagnosis_id, sort);
alter table public.hypotheses enable row level security;

-- 고객은 HCG가 인터뷰를 종료한 뒤(hyp_open)에만 본다
create or replace function public.hyp_open(p_diag uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (settings->>'hyp_open')::boolean from diagnoses where id = p_diag), false)
$$;
drop policy if exists p_hyp_hcg on public.hypotheses;
create policy p_hyp_hcg on public.hypotheses for all using (public.is_hcg()) with check (public.is_hcg());
drop policy if exists p_hyp_client on public.hypotheses;
create policy p_hyp_client on public.hypotheses for select using (public.can_access_diag(diagnosis_id) and public.hyp_open(diagnosis_id));

create table if not exists public.hypothesis_comments (
  id uuid primary key default gen_random_uuid(),
  hypothesis_id uuid not null references public.hypotheses(id) on delete cascade,
  diagnosis_id uuid not null references public.diagnoses(id) on delete cascade,
  author uuid references public.profiles(id),
  author_name text,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists hyp_comments_h on public.hypothesis_comments(hypothesis_id, created_at);
alter table public.hypothesis_comments enable row level security;
drop policy if exists p_hcmt_hcg on public.hypothesis_comments;
create policy p_hcmt_hcg on public.hypothesis_comments for all using (public.is_hcg()) with check (public.is_hcg());
drop policy if exists p_hcmt_client on public.hypothesis_comments;
create policy p_hcmt_client on public.hypothesis_comments for select using (public.can_access_diag(diagnosis_id) and public.hyp_open(diagnosis_id));
