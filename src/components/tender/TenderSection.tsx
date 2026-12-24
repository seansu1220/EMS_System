/** 標案區塊：首頁只列進行中的，數據紀錄頁另外可以看封存的。 */
import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useTenders } from '../../hooks/useTenders';
import { dateKeyOf } from '../../lib/tenderLogic';
import { downloadTenders } from '../../services/tenderExport';
import { Button, ErrorBanner } from '../ui';
import { TenderCard } from './TenderCard';
import { TenderFormDialog } from './TenderFormDialog';

export function TenderSection({ canShowArchived = false }: { canShowArchived?: boolean }) {
  const { user, isAdmin } = useAuth();
  const { tenders, loading, error } = useTenders();
  const [today] = useState(() => dateKeyOf(new Date()));
  const [adding, setAdding] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (loading || !user) return null;
  const shown = tenders.filter((tender) => showArchived || !tender.archived);
  const archivedCount = tenders.filter((tender) => tender.archived).length;

  async function handleDownload() {
    setDownloadError(null);
    try {
      await downloadTenders(shown);
    } catch (failure) {
      setDownloadError((failure as Error).message);
    }
  }

  return (
    <section className="space-y-3" aria-label="標案">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-bold text-slate-800">標案</h2>
        {canShowArchived && archivedCount > 0 && (
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
            顯示已封存（{archivedCount}）
          </label>
        )}
        {shown.length > 0 && <Button variant="secondary" onClick={handleDownload}>下載 Excel</Button>}
        <Button variant="secondary" onClick={() => setAdding(true)}>＋ 新增標案</Button>
      </div>
      <ErrorBanner message={error ?? downloadError} />
      {shown.length === 0 && !error && (
        <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">
          新增標案後，這裡會顯示歷年預算、核銷進度和重大日期的時間軸。
        </p>
      )}
      {shown.map((tender) => <TenderCard key={tender.id} tender={tender} today={today} user={user} isAdmin={isAdmin} />)}
      {adding && <TenderFormDialog tender={null} year={null} user={user} isAdmin={isAdmin} onClose={() => setAdding(false)} />}
    </section>
  );
}
