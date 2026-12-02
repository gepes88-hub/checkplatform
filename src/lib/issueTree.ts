// 이슈 트리: 핵심 이슈(Key Issue) → 세부 이슈 → 관찰된 현상(근거)
//   새 형식: key_issues = 핵심 이슈(id K1…), issues = 세부 이슈(key_id 로 소속)
//   예전 형식(key_id 없음)도 읽는다: 핵심 이슈와 제목이 같은 세부 이슈를 그 아래에 둔다
import type { ReportIssue, ReportSections } from './types';

export interface KeyNode { id: string; title: string; finding: string; severity: number; impact: number; children: ReportIssue[] }
export interface IssueTree { keys: KeyNode[]; others: ReportIssue[]; all: ReportIssue[] }

export const srcCount = (x: ReportIssue) => new Set((x.evidence ?? []).map((e) => e.source)).size;
export const sizeOf = (x: { severity?: number; impact?: number }) => ((x.severity ?? 0) + (x.impact ?? 0)) / 2;

export function buildTree(s: ReportSections | undefined): IssueTree {
  const keysIn = s?.key_issues ?? [];
  const issues = s?.issues ?? [];
  const byChild = (a: ReportIssue, b: ReportIssue) => srcCount(b) - srcCount(a) || sizeOf(b) - sizeOf(a);
  const hasKeyId = issues.some((x) => x.key_id);

  let keys: KeyNode[];
  let others: ReportIssue[];
  if (hasKeyId) {
    keys = keysIn.map((k, i) => {
      const id = k.id ?? `K${i + 1}`;
      return { id, title: k.title, finding: k.finding, severity: k.severity, impact: k.impact, children: issues.filter((x) => x.key_id === id).sort(byChild) };
    });
    const ids = new Set(keys.map((k) => k.id));
    others = issues.filter((x) => !x.key_id || !ids.has(x.key_id)).sort(byChild);
  } else {
    // 예전 형식: 핵심 이슈 하나 = 세부 이슈 하나 (근거는 어느 쪽이든 있는 것을 쓴다)
    const byTitle = new Map(issues.map((x) => [x.title, x]));
    keys = keysIn.map((k, i) => {
      const child = byTitle.get(k.title);
      const merged: ReportIssue = child ? { ...k, ...child, evidence: child.evidence?.length ? child.evidence : k.evidence, review: child.review ?? k.review, hcg_note: child.hcg_note ?? k.hcg_note } : k;
      return { id: `K${i + 1}`, title: k.title, finding: k.finding, severity: k.severity, impact: k.impact, children: [merged] };
    });
    const keyTitles = new Set(keysIn.map((k) => k.title));
    others = issues.filter((x) => !keyTitles.has(x.title)).sort(byChild);
  }
  keys.sort((a, b) => sizeOf(b) - sizeOf(a));
  return { keys, others, all: [...keys.flatMap((k) => k.children), ...others] };
}

/** 고객 보고서용: 보류한 세부 이슈를 빼고, 세부 이슈가 모두 빠진 핵심 이슈도 뺀다 */
export function publishedTree(s: ReportSections | undefined): IssueTree {
  const t = buildTree(s);
  const keys = t.keys.map((k) => ({ ...k, children: k.children.filter((x) => x.review !== 'hold') })).filter((k) => k.children.length);
  const others = t.others.filter((x) => x.review !== 'hold');
  return { keys, others, all: [...keys.flatMap((k) => k.children), ...others] };
}
