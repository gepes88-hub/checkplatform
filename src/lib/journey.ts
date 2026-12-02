// 진단 여정: 결제·확정 → 킥오프(기본 정보·목적·자료) → 진단 설계 → 인터뷰 → 초기 가설 → 설문 → 설문 통계 → 분석 → 보고서
import type { Diagnosis } from './types';

export type StageKey = 'pay' | 'kickoff' | 'design' | 'interviews' | 'hypotheses' | 'survey' | 'stats' | 'analysis' | 'report';
export interface StageDef { key: StageKey; label: string; to: string; weeks: [number, number] }

export const STAGES: StageDef[] = [
  { key: 'pay', label: '결제·확정', to: 'pay', weeks: [0, 0] },
  { key: 'kickoff', label: '킥오프', to: 'kickoff', weeks: [1, 2] },
  { key: 'design', label: '진단 설계', to: 'design', weeks: [1, 1] },
  { key: 'interviews', label: '인터뷰', to: 'interviews', weeks: [1, 2] },
  { key: 'hypotheses', label: '초기 가설', to: 'hypotheses', weeks: [2, 2] },
  { key: 'survey', label: '설문', to: 'survey', weeks: [2, 3] },
  { key: 'stats', label: '설문 통계', to: 'stats', weeks: [3, 3] },
  { key: 'analysis', label: '분석', to: 'analysis', weeks: [3, 4] },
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

/** 대화 태그: 어느 화면에서 쓴 글인지 (경로의 단계 이름) */
export const TAG_LABEL: Record<string, string> = { home: '홈', pay: '결제', kickoff: '킥오프', design: '진단 설계', hypotheses: '초기 가설', survey: '설문', stats: '설문 통계', interviews: '인터뷰', analysis: '분석', report: '보고서' };
export const tagFromPath = (path = typeof window !== 'undefined' ? window.location.pathname : '') => path.split('/')[3] || 'home';
