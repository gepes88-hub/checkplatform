import { useId } from 'react';
import { UserRound } from 'lucide-react';
import { cx } from '../lib/format';

/** AI(elizax) 표시 아이콘 — elizax 로고의 x 별과 그라데이션 점을 남색 앱 아이콘에 담았다. AI가 쓴 내용 옆에 붙인다. */
export function AiBot({ size = 18, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={cx('shrink-0', className)} aria-label="elizax" role="img">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb923c" /><stop offset=".5" stopColor="#ec4899" /><stop offset="1" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="7" fill="#1b2340" />
      <path d="M5.4 5.4 Q11 10.4 16.6 5.4 Q11.6 11 16.6 16.6 Q11 11.6 5.4 16.6 Q10.4 11 5.4 5.4Z" fill="#fff" />
      <circle cx="19" cy="19" r="2.6" fill={`url(#g${id})`} />
    </svg>
  );
}

/** AI가 쓴 내용 표시 칩 (예: "elizax 가설", "elizax 문서 점검") */
export function AiTag({ label = 'elizax', className }: { label?: string; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full bg-indigo-50 ring-1 ring-indigo-200 pl-0.5 pr-2 py-0.5 text-[10.5px] font-semibold text-indigo-900', className)}>
      <AiBot size={16} />{label}
    </span>
  );
}

/** 컨설턴트가 쓴 내용 표시. 담당 컨설턴트 사진이 있으면 사진(썸네일)을 쓴다 */
export function ConsultantMark({ size = 22, className, photo }: { size?: number; className?: string; photo?: string }) {
  if (photo) return <img src={photo} alt="컨설턴트" width={size} height={size} className={cx('shrink-0 rounded-full object-cover ring-2 ring-white', className)} style={{ width: size, height: size }} />;
  return (
    <span className={cx('shrink-0 inline-flex items-center justify-center rounded-full bg-amber-500 text-white', className)} style={{ width: size, height: size }} aria-label="컨설턴트">
      <UserRound size={Math.round(size * 0.62)} strokeWidth={2.4} />
    </span>
  );
}
