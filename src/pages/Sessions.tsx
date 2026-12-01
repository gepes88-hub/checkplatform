import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Lock, Plus } from 'lucide-react';
import { supabase, q } from '../lib/supabase';
import { fmtDate } from '../lib/format';
import { STATUS_LABEL, type Diagnosis } from '../lib/types';
import { AppShell } from '../components/AppShell';
import { Button, Card, Empty, ErrorBox, PageHeader, Pill, Spinner } from '../components/ui';

/** 진단 세션 목록 — 진단마다 분리된 보안 공간으로 들어간다 */
export default function Sessions() {
  const nav = useNavigate();
  const list = useQuery({
    queryKey: ['diagnoses'],
    queryFn: () => q<Diagnosis[]>(supabase.from('diagnoses').select('*, orgs(id, name, industry, employee_count)').order('created_at', { ascending: false })),
  });
  return (
    <AppShell>
      <PageHeader title="진단 세션" sub="진단은 각각 분리된 보안 공간에서 진행됩니다." right={<Button onClick={() => nav('/')}><Plus size={16} />새 진단</Button>} />
            {list.isLoading ? <Spinner /> : list.error ? <ErrorBox error={list.error} /> : !list.data?.length ? (
        <Card><Empty icon={<Lock size={18} />} title="아직 진단이 없습니다">새 진단을 시작하면 그 진단만을 위한 보안 공간이 만들어집니다.</Empty></Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {list.data.map((d) => (
            <Card key={d.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-slate-400 mono">SESSION {d.code}</div>
                  <div className="font-semibold mt-0.5 truncate">{d.orgs?.name} · {d.title}</div>
                  <div className="text-xs text-slate-500 mt-1">{d.kind === 'health' ? 'HR 헬스체크' : `모듈 딥진단 (${d.modules.join(', ')})`} · {fmtDate(d.created_at)}</div>
                </div>
                {d.pay_status !== 'paid' ? <Pill tone="amber">{d.pay_status === 'requested' ? '입금 확인 대기' : '결제 전'}</Pill> : <Pill tone={d.status === 'published' ? 'emerald' : d.status === 'review' ? 'violet' : 'slate'}>{STATUS_LABEL[d.status]}</Pill>}
              </div>
              <button onClick={() => nav(`/room/${d.id}`)} className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white text-sm font-semibold py-2.5 hover:bg-slate-800">
                <Lock size={14} />보안 공간 입장
              </button>
            </Card>
          ))}
        </div>
      )}
    </AppShell>
  );
}
