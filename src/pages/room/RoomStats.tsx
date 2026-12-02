import { BarChart3 } from 'lucide-react';
import { useRoom, RoomTitle } from '../../components/secure/SecureRoom';
import { Card, Empty } from '../../components/ui';
import RoomAnalysis from './RoomAnalysis';

/** 설문 통계 — HCG는 언제든 보고, 고객은 HCG가 공개한 뒤에 본다 */
export default function RoomStats() {
  const { diag, isHcg } = useRoom();
  if (!isHcg && !diag.settings.stats_shared) {
    return (
      <>
        <div className="text-[11px] font-semibold text-violet-600 tracking-wide">STEP 4 · 설문 통계</div>
        <RoomTitle title="설문 통계" sub="설문이 끝나면 HCG가 집계 결과를 확인한 뒤 공개합니다." />
        <Card><Empty icon={<BarChart3 size={18} />} title="아직 공개 전입니다">응답이 5명 미만인 조직은 결과에서 자동으로 숨겨집니다. 공개되면 요청·대화로 알려 드립니다.</Empty></Card>
      </>
    );
  }
  return <RoomAnalysis />;
}
