-- 모듈 체계 v2 (2026-12-01): HR Maturity 8영역(직군·직급·승진·평가·보상·교육·채용·핵심인재)을 모두 덮도록 조정
--   m5 인력운영 → 인력·채용, m8 직무·역량 → 직무·육성, m9 핵심인재 추가. 근거: 프로젝트 문서 checkplatform/HOME_CONTENT_v1.0.md
--   여러 번 실행해도 안전(upsert). ready 값은 건드리지 않는다(m1만 사용 가능 상태 유지).
insert into public.modules (id, name, summary, ready, sort) values
('m1','평가·성과','목표 수립부터 평가·피드백·결과 활용까지. Agile Performance Circle® · 평가 3축 · KPI 점검',true,1),
('m2','보상','보상 구조·수준·차등, 성과-보상 연계, 임원 보상',false,2),
('m3','직급·승진','직급 단계·체류연한·승진율·직급-역할 일치',false,3),
('m4','조직·R&R','조직구조 4관점 · R&R 비효율 6유형 · 위임전결',false,4),
('m5','인력·채용','적정인력(거시·미시) · 인력 구조 · 채용 기준·정착',false,5),
('m6','문화·EX','3E 직원경험 · 문화 유형 · 심리적 안정감',false,6),
('m7','리더십','리더십 역량 · 위험유형(Derailer) · 다면 · 승계',false,7),
('m8','직무·육성','직군·직무 체계 · 직무기술서 · 교육 체계',false,8),
('m9','핵심인재','핵심인재 확보·유지·육성·승계',false,9)
on conflict (id) do update set name=excluded.name, summary=excluded.summary, sort=excluded.sort;
