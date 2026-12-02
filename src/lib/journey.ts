// 진단 여정: 결제·확정 → 킥오프 → 자료 수집 → 설문 → 인터뷰 → 분석·검수 → 보고서
import type { Diagnosis } from './types';

export type StageKey = 'pay' | 'design' | 'documents' | 'survey' | 'interviews' | 'analysis' | 'report';
export interface StageDef { key: StageKey; label: string; to: string; weeks: [number, number] }

export const STAGES: StageDef[] = [
  { key: 'pay', label: '결제·확정', to: 'pay', weeks: [0, 0] },
  { key: 'design', label: '킥오프', to: 'design', weeks: [1, 1] },
  { key: 'documents', label: '자료 수집', to: 'documents', weeks: [1, 2] },
  { key: 'survey', label: '설문', to: 'survey', weeks: [2, 3] },
  { key: 'interviews', label: '인터뷰', to: 'interviews', weeks: [2, 3] },
  { key: 'analysis', label: '분석 · 검수', to: 'analysis', weeks: [4, 4] },
  { key: 'report', label: '보고서', to: 'report', weeks: [4, 4] },
];

export const TOTAL_WEEKS = 4;
const DAY = 86400000;

export const isPaid = (d: Diagnosis) => d.pay_status === 'paid';

/** 결제일 기준 몇 주차인지 (1~4, 결제 전 0) */
export function weekOf(d: Diagnosis, now = Date.now()) {
  if (!d.paid_at) return 0;
  return Math.max(1, Math.min(TOTAL_WEEKS, Math.floor((now - new Date(d.paid_at).getTime()) / (7 * DAY)) + 1));
}

/** 결제일 다음 날부터 단계별 기간 */
export function stageRange(d: Diagnosis, s: StageDef): [Date, Date] | null {
  if (!d.paid_at || s.key === 'pay') return null;
  const start = new Date(d.paid_at).getTime() + DAY;
  return [new Date(start + (s.weeks[0] - 1) * 7 * DAY), new Date(start + (s.weeks[1] * 7 - 1) * DAY)];
}
export const reportDate = (d: Diagnosis) => (d.paid_at ? new Date(new Date(d.paid_at).getTime() + DAY + (TOTAL_WEEKS * 7 - 1) * DAY) : null);

export const md = (x: Date) => `${String(x.getMonth() + 1).padStart(2, '0')}.${String(x.getDate()).padStart(2, '0')}`;
export const won = (n: number | null | undefined) => (n == null ? '-' : n.toLocaleString('ko-KR'));
export const dday = (x: Date | null) => {
  if (!x) return '';
  const n = Math.ceil((x.getTime() - Date.now()) / DAY);
  return n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`;
};

/** 진단 종류 표시 이름 */
export const kindLabel = (d: { kind: string; modules: string[] }, modNames?: (id: string) => string) =>
  d.kind === 'health' ? 'HR 헬스체크' : d.kind === 'ax' ? 'AX 진단' : `모듈 딥진단 (${d.modules.map((m) => modNames?.(m) ?? m).join(', ')})`;

export const TRACK_CODE: Record<string, string> = { exec: 'E', leader: 'L', staff: 'S' };
