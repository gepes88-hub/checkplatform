-- AX 진단 (2026-12-03). 생성: tools/build_ax.py
-- 9개 차원 × 5단계(탐색→시도→정착→확산→내재화). 수준(Maturity: 자료·인터뷰) × 준비도(Readiness: 설문) 두 축으로 본다.
-- 근거: MITRE AI Maturity Model · Cisco AI Readiness Index 2025 · BCG AI Radar 2025 · McKinsey State of AI 2026 · Deloitte State of AI 2026 · INTERPOL/UNICRI Readiness Questionnaire
-- 여러 번 실행해도 안전.

-- 1) 진단 종류에 'ax' 추가 (modules = {'ax'} 로 저장해 기존 모듈 로직을 그대로 쓴다)
alter table public.diagnoses drop constraint if exists diagnoses_kind_check;
alter table public.diagnoses add constraint diagnoses_kind_check check (kind in ('health','module','ax'));

-- 2) 성숙도 영역에 범위(scope) — HR 진단은 'hr', AX 진단은 'ax' 영역만 쓴다
alter table public.maturity_areas add column if not exists scope text not null default 'hr';

create or replace function public.create_diagnosis(
  p_org_name text, p_industry text, p_employees int,
  p_kind text, p_modules text[], p_title text, p_org_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_diag uuid; v_mods text[] := coalesce(p_modules, '{}');
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_kind not in ('health','module','ax') then raise exception 'BAD_KIND'; end if;
  if p_kind = 'module' and coalesce(array_length(v_mods,1),0) = 0 then raise exception 'NO_MODULE: 딥진단 모듈을 하나 이상 골라 주세요'; end if;
  if p_kind = 'ax' then v_mods := array['ax']; end if;
  if p_kind = 'health' then v_mods := '{}'; end if;

  if p_org_id is not null then
    if not (public.is_org_member(p_org_id) or public.is_hcg()) then raise exception 'forbidden'; end if;
    v_org := p_org_id;
  else
    insert into orgs (name, industry, employee_count, created_by) values (p_org_name, p_industry, p_employees, auth.uid()) returning id into v_org;
    insert into org_members (org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  end if;

  insert into diagnoses (org_id, kind, modules, title, created_by, settings)
  values (v_org, p_kind, v_mods, p_title, auth.uid(), jsonb_build_object(
    'segments', jsonb_build_object(
      'unit', '[]'::jsonb,
      'level', '["사원","대리","과장","차장","부장 이상"]'::jsonb,
      'role', '["팀원","팀장 이상(직책자)"]'::jsonb,
      'tenure', '["1년 미만","1~3년","3~5년","5~10년","10년 이상"]'::jsonb,
      'age', '["20대","30대","40대","50대 이상"]'::jsonb)))
  returning id into v_diag;

  -- 헬스체크: 표준 전체 / 모듈·AX: 축약판(몰입·재직의도) + 해당 문항
  insert into diagnosis_items (diagnosis_id, item_id, sort)
  select v_diag, i.id, row_number() over (order by d.sort, i.sort)
  from items i join domains d on d.id = i.domain_id
  where i.diagnosis_id is null and (
    (p_kind = 'health' and d.module = 'core') or
    (p_kind in ('module','ax') and ((d.module = 'core' and i.is_short) or d.module = any(v_mods))));

  insert into access_log (diagnosis_id, user_id, action) values (v_diag, auth.uid(), 'create');
  return v_diag;
end $$;
grant execute on function public.create_diagnosis(text,text,int,text,text[],text,uuid) to authenticated;

-- 3) 가격: AX 진단 (가설 · VAT 별도) ~100명 490만 · ~300명 690만 · ~1,000명 990만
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
  elsif d.kind = 'ax' then
    v_price := (array[4900000, 6900000, 9900000])[v_tier];
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', 'AX 진단 (9개 차원 · 수준 × 준비도)', 'amount', v_price),
                                            jsonb_build_object('label', '헬스체크 축약판 (몰입·재직의도)', 'amount', 0));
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

insert into public.domains (id, layer, module, name, key_question, sort) values
('ax.strategy','module','ax','전략·리더십','AI로 무엇을 바꿀지 정하고, 경영진이 직접 이끄는가?',900),
('ax.gov','module','ax','거버넌스·리스크','AI를 써도 되는 범위·책임·통제가 정해져 있는가?',901),
('ax.org','module','ax','조직·운영모델','AX를 책임지고 끌고 가는 조직과 권한이 있는가?',902),
('ax.process','module','ax','업무·프로세스 재설계','도구를 얹는 데서 멈추지 않고 일하는 방식을 다시 설계하는가?',903),
('ax.data','module','ax','데이터·기술 기반','쓸 수 있는 도구·데이터·시스템이 갖춰져 있는가?',904),
('ax.talent','module','ax','인재·역량','구성원이 AI를 쓸 줄 알고, 회사가 필요한 인재를 계획하는가?',905),
('ax.hr','module','ax','인사제도 연계','평가·보상·직무가 AI로 바뀐 일하는 방식을 따라가는가?',906),
('ax.culture','module','ax','문화·변화 수용','시도하고 실패해도 되는 분위기이며, 불안을 다루고 있는가?',907),
('ax.collab','module','ax','협업·지식 공유','노하우와 데이터가 부서를 넘어 흐르는가?',908),
('ax.usage','module','ax','AI 활용 실태','구성원은 실제로 AI를 얼마나, 어디에 쓰는가?',909),
('ax.choice','module','ax','AX 장애·기대','무엇이 막고, 무엇을 기대하는가?',910),
('ax.open','module','ax','AX 주관식','구성원이 직접 말하는 AX 과제는?',911)
on conflict (id) do update set layer=excluded.layer, module=excluded.module, name=excluded.name, key_question=excluded.key_question, sort=excluded.sort;

insert into public.items (id, domain_id, sub, text, kind, options, max_pick, reverse, is_short, source, sort) values
('AX01','ax.strategy',null,'우리 회사는 AI를 활용해 무엇을 바꿀지 방향과 목표가 분명하다.','likert',null,null,false,false,'MITRE Strategic Plan',900),
('AX02','ax.strategy',null,'경영진은 AI 활용을 직접 챙기고 솔선수범한다.','likert',null,null,false,false,'McKinsey 2026 Role model',901),
('AX03','ax.strategy',null,'AI 관련 과제에 필요한 예산과 시간이 지원된다.','likert',null,null,false,false,'Cisco Strategy',902),
('AX04','ax.strategy',null,'AI 도입 효과(시간 절감·품질 등)를 측정하고 공유한다.','likert',null,null,false,false,'McKinsey 2026 Tracking impact',903),
('AX05','ax.gov',null,'업무에 AI를 쓸 때 지켜야 할 원칙과 가이드가 마련되어 있다.','likert',null,null,false,false,'MITRE Governance',904),
('AX06','ax.gov',null,'어떤 정보를 AI에 입력하면 안 되는지 알고 있다.','likert',null,null,false,false,'INTERPOL Process',905),
('AX07','ax.gov',null,'AI가 만든 결과를 누가 검토하고 책임지는지 정해져 있다.','likert',null,null,false,false,'McKinsey 2026 Human in the loop',906),
('AX08','ax.org',null,'AX를 책임지고 추진하는 조직(또는 담당자)이 있다.','likert',null,null,false,false,'McKinsey 2026 Transformation office',907),
('AX09','ax.org',null,'현업 부서와 IT·전담 조직이 AX 과제를 함께 추진한다.','likert',null,null,false,false,'MITRE Organizational Structure',908),
('AX10','ax.org',null,'AI 도입·활용과 관련된 의사결정이 빠르게 이루어진다.','likert',null,null,false,false,'HCG 신규',909),
('AX11','ax.process',null,'우리 팀은 AI를 전제로 업무 방식이나 절차를 바꾼 경험이 있다.','likert',null,null,false,false,'McKinsey 2026 Workflow redesign',910),
('AX12','ax.process',null,'반복적이거나 정형화된 업무를 AI·자동화로 줄이려는 시도가 활발하다.','likert',null,null,false,false,'BCG Deploy',911),
('AX13','ax.process',null,'AI를 활용하면 업무가 실제로 빨라지거나 좋아진다.','likert',null,null,false,false,'Deloitte 2026',912),
('AX14','ax.process',null,'AI 활용 우수 사례가 업무 표준·매뉴얼에 반영된다.','likert',null,null,false,false,'MITRE Usage & Adoption',913),
('AX15','ax.data',null,'업무에 필요한 AI 도구를 회사가 제공한다.','likert',null,null,false,false,'Deloitte 2026 Access',914),
('AX16','ax.data',null,'업무에 필요한 데이터·문서가 AI로 활용할 수 있게 정리되어 있다.','likert',null,null,false,false,'Cisco Data',915),
('AX17','ax.data',null,'사내 시스템이 AI 도구와 연결되어 있어 쓰기 편하다.','likert',null,null,false,false,'Cisco Infrastructure',916),
('AX18','ax.talent',null,'나는 업무에 AI를 활용할 역량이 있다고 느낀다.','likert',null,null,false,false,'Cisco Talent',917),
('AX19','ax.talent',null,'AI 활용 교육·학습 기회가 충분히 제공된다.','likert',null,null,false,false,'MITRE Workforce Development',918),
('AX20','ax.talent',null,'우리 회사에는 AI 활용을 도와줄 전문가나 챔피언이 있다.','likert',null,null,false,false,'INTERPOL People',919),
('AX21','ax.talent',null,'회사는 AI 시대에 필요한 직무·인력 계획을 가지고 있다.','likert',null,null,false,false,'McKinsey 2026 Strategic workforce planning',920),
('AX22','ax.hr',null,'AI를 활용해 성과를 높이면 평가와 보상에서 인정받는다.','likert',null,null,false,false,'McKinsey 2026 Performance management',921),
('AX23','ax.hr',null,'AI 활용 역량이 채용·승진 기준에 반영되어 있다.','likert',null,null,false,false,'HCG 신규',922),
('AX24','ax.hr',null,'AI로 일의 방식이 바뀌면 직무·역할도 함께 재정의된다.','likert',null,null,false,false,'Deloitte 2026 Job redesign',923),
('AX25','ax.culture',null,'우리 조직은 AI를 새롭게 시도하다 실패해도 괜찮은 분위기다.','likert',null,null,false,false,'Cisco Culture',924),
('AX26','ax.culture',null,'동료들은 AI 활용에 대체로 긍정적이다.','likert',null,null,false,false,'HCG 신규',925),
('AX27','ax.culture',null,'AI 때문에 내 일자리나 역할이 줄어들까 걱정된다.','likert',null,null,true,false,'McKinsey 2026 Workforce',926),
('AX28','ax.culture',null,'리더는 구성원의 AI 활용을 격려하고 지원한다.','likert',null,null,false,false,'INTERPOL Culture',927),
('AX29','ax.collab',null,'AI 활용 노하우·프롬프트를 동료들과 활발히 공유한다.','likert',null,null,false,false,'HCG 신규',928),
('AX30','ax.collab',null,'부서 간 데이터와 지식이 막힘 없이 공유된다.','likert',null,null,false,false,'MITRE Data',929),
('AX31','ax.collab',null,'AI를 활용해 부서 간 협업이 쉬워졌다.','likert',null,null,false,false,'HCG 신규',930),
('AX32','ax.usage',null,'업무에 AI 도구(ChatGPT·Copilot 등)를 얼마나 자주 사용합니까?','choice','["사용하지 않음", "월 1~2회", "주 1회", "주 2~4회", "매일"]'::jsonb,null,false,false,'Deloitte 2026 · HCG',931),
('AX33','ax.usage',null,'내 업무 시간 중 AI의 도움을 받는 비중은 어느 정도입니까?','choice','["0%", "10% 미만", "10~30%", "30~50%", "50% 이상"]'::jsonb,null,false,false,'Deloitte 2026 · HCG',932),
('AX34','ax.usage',null,'주로 어떤 업무에 AI를 활용합니까? (최대 3개)','multi','["문서 작성·요약", "번역", "자료 조사", "데이터 분석", "코딩·자동화", "기획·아이디어", "고객 응대", "사용하지 않음"]'::jsonb,3,false,false,'Deloitte 2026 · HCG',933),
('AX35','ax.usage',null,'회사가 승인하지 않은 AI 도구를 업무에 쓴 적이 있습니까?','choice','["없다", "가끔 있다", "자주 있다", "승인 기준을 모른다"]'::jsonb,null,false,false,'Deloitte 2026 · HCG',934),
('AX36','ax.choice',null,'AI 활용을 가장 가로막는 것은 무엇입니까? (최대 3개)','multi','["쓸 수 있는 도구가 없음", "보안·정보 유출 우려", "사용 가이드 부재", "활용 역량 부족", "시간 부족", "상사·조직의 무관심", "업무에 맞지 않음", "결과를 믿기 어려움"]'::jsonb,3,false,false,'HCG 신규',935),
('AX37','ax.choice',null,'AI로 가장 먼저 바꾸고 싶은 업무 영역은?','choice','["보고·문서", "회의·커뮤니케이션", "데이터·분석", "고객 응대", "반복 행정", "기획·아이디어"]'::jsonb,null,false,false,'HCG 신규',936),
('AX38','ax.choice',null,'AI 확산이 내 일에 미칠 영향에 대해 어떻게 느낍니까?','choice','["기대가 크다", "다소 기대된다", "잘 모르겠다", "다소 불안하다", "매우 불안하다"]'::jsonb,null,false,false,'HCG 신규',937),
('AX39','ax.open',null,'회사의 AX(AI 전환)를 위해 가장 필요하다고 생각하는 것을 자유롭게 적어 주십시오.','text',null,null,false,false,'HCG 신규',938)
on conflict (id) do update set domain_id=excluded.domain_id, text=excluded.text, kind=excluded.kind, options=excluded.options, max_pick=excluded.max_pick, reverse=excluded.reverse, source=excluded.source, sort=excluded.sort;

insert into public.maturity_areas (id, name, elements, levels, sort, scope) values
('ax_strategy','전략·리더십','["AX 비전·목표", "경영진 오너십", "투자·성과 측정"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,100,'ax'),
('ax_gov','거버넌스·리스크','["AI 사용 정책·가이드", "책임·승인 체계", "리스크·보안 관리"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,101,'ax'),
('ax_org','조직·운영모델','["AX 추진 조직", "현업-IT 협업 구조"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,102,'ax'),
('ax_process','업무·프로세스 재설계','["업무 재설계", "AI 적용 범위"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,103,'ax'),
('ax_data','데이터·기술 기반','["AI 도구 제공", "데이터 정비·접근", "시스템 연계"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,104,'ax'),
('ax_talent','인재·역량','["AI 리터러시 교육", "전문 인력·챔피언", "인력 계획"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,105,'ax'),
('ax_hr','인사제도 연계','["평가·보상 반영", "직무·역할 재정의", "채용·승진 기준"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,106,'ax'),
('ax_culture','문화·변화 수용','["실험·학습 문화", "변화 관리·소통"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,107,'ax'),
('ax_collab','협업·지식 공유','["지식·사례 공유", "부서 간 데이터 공유"]'::jsonb,'{"1": "탐색 — 공식 방향·체계 없이 개인이 산발적으로 시도", "2": "시도 — 일부 부서 파일럿, 기준이 막 만들어지는 중", "3": "정착 — 전사 기준·절차가 문서화되어 여러 과제에 적용", "4": "확산 — 지표로 관리되며 전사적으로 일상 활용", "5": "내재화 — 지속 개선되고 일하는 방식·제도에 녹아듦"}'::jsonb,108,'ax')
on conflict (id) do update set name=excluded.name, elements=excluded.elements, levels=excluded.levels, sort=excluded.sort, scope=excluded.scope;

delete from public.interview_guides where module = 'ax';
insert into public.interview_guides (module, track, domain_id, question, intent, sort) values
('ax','exec','ax.strategy','AI로 3년 안에 우리 회사의 무엇을 바꾸고 싶으십니까? 그 목표를 숫자로 말할 수 있습니까?','AX 비전·목표',200),
('ax','exec','ax.org','AX를 책임지는 사람은 누구이고, 그 사람에게 어떤 권한과 예산이 있습니까?','AX 오너십',201),
('ax','exec','ax.gov','AI를 쓰면서 가장 걱정되는 위험은 무엇이고, 지금 어떻게 관리하고 있습니까?','거버넌스',202),
('ax','exec','ax.hr','AI로 생산성이 오르면 인력 운영·평가·보상은 어떻게 바뀌어야 한다고 보십니까?','인사 연계',203),
('ax','leader','ax.process','팀 업무 중 AI로 가장 먼저 바꿀 수 있는 일은 무엇입니까? 바꾸지 못하는 이유는?','업무 재설계',204),
('ax','leader','ax.culture','팀원들의 AI 활용 수준 차이는 어느 정도입니까? 쓰지 않는 사람은 왜 그렇습니까?','수용성 격차',205),
('ax','leader','ax.talent','팀장으로서 AI 활용을 독려하거나 평가에 반영하고 있습니까?','리더 역할',206),
('ax','staff','ax.data','업무에 AI를 쓸 때 가장 불편하거나 막히는 지점은 무엇입니까?','도구·데이터 장벽',207),
('ax','staff','ax.culture','AI 확산에 대해 기대되는 점과 불안한 점을 말씀해 주세요.','기대·불안',208),
('ax','staff','ax.collab','동료와 AI 활용 노하우를 어떻게 나누고 있습니까?','지식 공유',209);

insert into public.checkpoints (id, module, area, text, why, sort) values
('C55','ax','전략','AX 비전·목표와 추진 로드맵이 문서로 있고, 성과 지표(KPI)가 정의되어 있는가?','MITRE Strategic Plan · McKinsey Tracking impact',55),
('C56','ax','전략','AX 예산이 별도로 편성되어 있는가? (IT 예산 대비 AI 비중)','McKinsey 2026 Budget commitment',56),
('C57','ax','거버넌스','AI 사용 정책·가이드(허용 도구, 입력 금지 정보, 결과 검증 책임)가 있는가?','MITRE Governance · INTERPOL',57),
('C58','ax','거버넌스','AI 에이전트·자동화에 대한 승인·통제 절차가 있는가?','Deloitte 2026 Agent governance',58),
('C59','ax','조직','AX 전담 조직(또는 TF)과 현업 챔피언의 역할·권한(R&R)이 정해져 있는가?','McKinsey Transformation office',59),
('C60','ax','프로세스','AI 적용 과제 목록이 있고, 과제별로 업무 재설계 여부·효과가 관리되는가?','McKinsey Workflow redesign · BCG Deploy/Reshape',60),
('C61','ax','데이터·기술','전사 공식 AI 도구가 제공되고, 사용 현황(라이선스·활성 사용자)이 집계되는가?','Deloitte 2026 Access vs use',61),
('C62','ax','데이터·기술','주요 업무 데이터·문서가 AI로 검색·활용 가능한 형태로 정비되어 있는가?','Cisco Data · McKinsey Semantic layer',62),
('C63','ax','인재','직급·직무별 AI 교육 체계와 이수 현황이 있는가?','MITRE Workforce Development',63),
('C64','ax','인재','AI로 인한 직무·인력 변화를 반영한 인력 계획이 있는가?','McKinsey Strategic workforce planning',64),
('C65','ax','인사','평가 기준·역량 모델에 AI 활용이 반영되어 있는가?','McKinsey Performance management',65),
('C66','ax','문화','AX 변화 관리(소통 계획, 우수 사례 공유, 구성원 불안 대응) 활동이 있는가?','BCG 10-20-70 · INTERPOL Culture',66)
on conflict (id) do update set module=excluded.module, area=excluded.area, text=excluded.text, why=excluded.why, sort=excluded.sort;

insert into public.issue_library (id, module, domain_id, title, signals, root_causes, prescriptions, source) values
('I55','ax','ax.strategy','AX 목표와 책임자가 정해지지 않음','"무엇을 바꿀지" 응답 낮음, 경영진 인터뷰마다 목표가 다름','AX 비전·KPI 미수립, 책임자 없음','AX 비전·목표 수립, 경영진 오너 지정, 효과 측정 체계','MITRE L1 · McKinsey Role model'),
('I56','ax','ax.process','도구만 도입하고 업무 방식은 그대로임','AI 사용률은 높은데 업무 재설계 경험 낮음','도구부터 배포, 업무 단위 분석 없음','업무 단위 AI 적용 진단 → 재설계 과제 선정(Deploy→Reshape)','McKinsey Workflow redesign · Deloitte 84%'),
('I57','ax','ax.gov','사용 기준 없이 개인 계정으로 AI를 씀(섀도 AI)','미승인 도구 사용, 입력 금지 정보 인지 낮음','AI 사용 정책·책임 체계 없음','AI 사용 가이드·데이터 등급·결과 검증 책임 정의','MITRE Governance · Deloitte Agent governance'),
('I58','ax','ax.talent','부서·직급별 AI 활용 수준 차이가 큼','부서·직급별 활용 편차 큼, 교육 기회 낮음','역량 체계·챔피언 부재','직무별 AI 리터러시 교육·챔피언 제도','Cisco Talent · MITRE Workforce'),
('I59','ax','ax.hr','AI 활용이 평가·직무·채용 기준에 반영되지 않음','AI로 성과를 내도 인정받지 못한다는 응답','평가·직무·채용 기준에 AI 미반영','평가 기준·역량 모델에 AI 활용 반영, 직무 재정의','McKinsey Performance management · Deloitte Job redesign'),
('I60','ax','ax.culture','일자리 불안으로 AI 도입을 꺼림','불안 응답 높음, 리더 지원 낮음','변화 관리·소통 부재','AX 소통 계획, 재배치·성장 경로 제시, 리더 코칭','BCG 10-20-70 · McKinsey Workforce'),
('I61','ax','ax.data','업무에 쓸 수 있는 AI 도구와 데이터가 부족함','도구 제공·데이터 정비 응답 낮음','데이터 사일로·시스템 미연계','데이터 정비 우선순위, 사내 문서 검색형 AI 도입','Cisco Data · Infrastructure'),
('I62','ax','ax.collab','AI 활용 노하우가 개인·팀 안에서만 공유됨','사례 공유 낮음, 부서 간 데이터 공유 어려움','공유 채널·인센티브 없음','프롬프트·사례 라이브러리, AX 커뮤니티','HCG 신규')
on conflict (id) do update set module=excluded.module, domain_id=excluded.domain_id, title=excluded.title, signals=excluded.signals, root_causes=excluded.root_causes, prescriptions=excluded.prescriptions, source=excluded.source;

insert into public.doc_templates (id, module, category, title, note, sort) values
('D1001','ax','규정','AI 사용 정책 · 가이드','허용 도구, 입력 금지 정보, 결과 검증 책임 (없으면 "없음")',1001),
('D1002','ax','기타','AX 전략 · 추진 계획','비전·로드맵·KPI (있는 경우)',1002),
('D1003','ax','데이터','AX 과제 · 투자 현황','과제명·부서·단계(파일럿/운영)·예산·효과',1003),
('D1004','ax','데이터','AI 도구 도입 · 사용 현황','도구별 라이선스 수·활성 사용자(최근 3개월)',1004),
('D1005','ax','데이터','AI 교육 이수 현황','과정별·직급별 이수 인원',1005),
('D1006','ax','조직','AX 추진 조직 · R&R','전담 조직·TF·챔피언의 역할과 권한',1006),
('D1007','ax','기타','IT · 데이터 시스템 현황','주요 시스템과 데이터 저장 위치 (간단히)',1007)
on conflict (id) do update set module=excluded.module, category=excluded.category, title=excluded.title, note=excluded.note, sort=excluded.sort;

