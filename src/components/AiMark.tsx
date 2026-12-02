import { useId } from 'react';
import { UserRound } from 'lucide-react';
import { cx } from '../lib/format';

/** AI 표시 캐릭터 — elizax 로고(남색 글자 · x 별 모양 · 그라데이션 점)를 봇으로 옮긴 것.
 *  남색 머리, 안테나 끝 그라데이션 점, 오른쪽 눈은 x 별 모양(윙크). AI가 쓴 내용 옆에 붙인다. */
export function AiBot({ size = 18, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cx('shrink-0', className)} aria-label="AI" role="img">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb923c" /><stop offset=".45" stopColor="#ec4899" /><stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <line x1="16" y1="8" x2="16" y2="4.6" stroke="#1b2340" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16" cy="3.4" r="2.6" fill={`url(#g${id})`} />
      <rect x="2.2" y="14" width="2.6" height="7" rx="1.3" fill="#1b2340" />
      <rect x="27.2" y="14" width="2.6" height="7" rx="1.3" fill="#1b2340" />
      <rect x="4.2" y="7.6" width="23.6" height="20.4" rx="8.5" fill="#1b2340" />
      <rect x="7.6" y="11.6" width="16.8" height="11.4" rx="5.4" fill="#2c3a63" />
      <circle cx="12.6" cy="17.2" r="2.1" fill="#fff" />
      {/* x 별 모양 눈 */}
      <path d="M19.4 14.5 L20.2 16.4 L22.1 17.2 L20.2 18 L19.4 19.9 L18.6 18 L16.7 17.2 L18.6 16.4 Z" fill="#fff" />
      <path d="M13.4 25 q2.6 1.4 5.2 0" stroke={`url(#g${id})`} strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** AI가 쓴 내용 표시 칩 (예: "AI 초안", "AI 가설") */
export function AiTag({ label = 'AI', className }: { label?: string; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full bg-indigo-50 ring-1 ring-indigo-200 pl-0.5 pr-2 py-0.5 text-[10.5px] font-semibold text-indigo-900', className)}>
      <AiBot size={16} />{label}
    </span>
  );
}

/** 컨설턴트가 쓴 내용 표시 */
export function ConsultantMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <span className={cx('shrink-0 inline-flex items-center justify-center rounded-full bg-amber-500 text-white', className)} style={{ width: size, height: size }} aria-label="컨설턴트">
      <UserRound size={Math.round(size * 0.62)} strokeWidth={2.4} />
    </span>
  );
}
