/**
 * 首頁的數據區：設定成「顯示在首頁」的數據表直接看得到內容，也能直接登錄。
 * 上方的期間與月／季／年對所有總表一起生效；清單（標案）固定列最新幾筆。
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useDatasets, useRecordsByDataset } from '../../hooks/useDatasets';
import { DATASET_LIMITS } from '../../config/datasets';
import {
  canEditReport,
  canShowReport,
  defaultRangeChoice,
  formatRange,
  pinnedDatasets,
  resolveRange,
} from '../../lib/datasetReport';
import { convertLegacyTenders, isLegacyTenderList } from '../../lib/tenderLogic';
import { importLegacyTenders } from '../../services/tenderService';
import { yearsInRecords } from '../../lib/datasetStats';
import { downloadReports } from '../../services/datasetExport';
import type { AppUser } from '../../types/user';
import type { Dataset, DatasetRecord, PeriodRange, RangeChoice, ReportUnit } from '../../types/dataset';
import { Button, Card, ErrorBanner } from '../ui';
import { DatasetRecordDialog } from './DatasetRecordDialog';
import { DatasetRecordTable } from './DatasetRecordTable';
import { PeriodRangePicker } from './PeriodRangePicker';
import { ReportPanel } from './ReportPanel';
import { ReportUnitTabs } from './ReportUnitTabs';

const isReport = (dataset: Dataset) => dataset.layout === 'report' && canShowReport(dataset.fields);

export function HomeDataSection() {
  const { user } = useAuth();
  const { datasets, loading, error: datasetsError } = useDatasets();
  const pinned = useMemo(() => pinnedDatasets(datasets), [datasets]);
  const { recordsById, error: recordsError } = useRecordsByDataset(pinned.map((dataset) => dataset.id));
  const [now] = useState(() => new Date());
  const [choice, setChoice] = useState<RangeChoice>(() => defaultRangeChoice(now));
  const [unit, setUnit] = useState<ReportUnit>('total');
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (loading || !user) return null;

  const range = resolveRange(choice, now);
  const reports = pinned.filter(isReport);
  const years = [...new Set(reports.flatMap((dataset) => yearsInRecords(dataset.fields, recordsById[dataset.id] ?? [])))]
    .sort()
    .reverse();

  async function handleDownload(currentRange: PeriodRange) {
    setDownloadError(null);
    try {
      await downloadReports(
        `數據總表_${formatRange(currentRange)}`,
        reports.flatMap((dataset) => {
          const records = recordsById[dataset.id];
          return records ? [{ dataset, records }] : [];
        }),
        currentRange,
        unit,
      );
    } catch (error) {
      setDownloadError((error as Error).message);
    }
  }

  return (
    <section className="space-y-3" aria-label="數據">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-bold text-slate-800">
          <Link to="/records" className="hover:underline">數據</Link>
        </h2>
        {reports.length > 0 && range && (
          <>
            <PeriodRangePicker choice={choice} years={years} allowAll={false} onChange={setChoice} />
            <ReportUnitTabs unit={unit} onChange={setUnit} />
            <Button variant="secondary" onClick={() => handleDownload(range)}>下載 Excel</Button>
          </>
        )}
      </div>
      <ErrorBanner message={datasetsError ?? recordsError ?? downloadError} />
      {pinned.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">
          救護數據等每月登錄的數字可以直接顯示在這裡。
          <Link to="/records/new" className="ml-1 font-medium text-slate-700 underline">新增數據表</Link>
        </p>
      )}
      {pinned.map((dataset) => {
        const records = recordsById[dataset.id];
        if (!records) return null;
        return isReport(dataset) && range
          ? <ReportCard key={dataset.id} dataset={dataset} records={records} range={range} unit={unit} user={user} />
          : <ListCard key={dataset.id} dataset={dataset} records={records} user={user} />;
      })}
    </section>
  );
}

/** 卡片標題列：名稱點進去是完整頁面，右邊放動作按鈕。 */
function CardHeader({ dataset, children }: { dataset: Dataset; children: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold text-slate-800">
        <Link to={`/records/${dataset.id}`} className="hover:underline">{dataset.name}</Link>
      </h3>
      {children}
    </div>
  );
}

function ReportCard({
  dataset,
  records,
  range,
  unit,
  user,
}: {
  dataset: Dataset;
  records: readonly DatasetRecord[];
  range: PeriodRange;
  unit: ReportUnit;
  user: AppUser;
}) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const canEdit = canEditReport(dataset.fields);
  return (
    <Card>
      <CardHeader dataset={dataset}>
        {canEdit ? (
          <Button variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing(!editing)}>
            {editing ? '完成' : '登錄數字'}
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setAdding(true)}>＋ 新增</Button>
        )}
      </CardHeader>
      <ReportPanel
        dataset={dataset}
        records={records}
        allRecords={records}
        range={range}
        unit={unit}
        editing={editing && canEdit}
        user={user}
      />
      {adding && (
        <DatasetRecordDialog dataset={dataset} records={records} record={null} user={user} onClose={() => setAdding(false)} />
      )}
    </Card>
  );
}

function ListCard({
  dataset,
  records,
  user,
}: {
  dataset: Dataset;
  records: readonly DatasetRecord[];
  user: AppUser;
}) {
  /** 對話框：新增為 `new`，修改為那一筆，關著為 null。 */
  const [target, setTarget] = useState<DatasetRecord | 'new' | null>(null);
  const { homeListRows, homeListFields } = DATASET_LIMITS;
  if (isLegacyTenderList(dataset)) return <LegacyTenderNotice dataset={dataset} records={records} user={user} />;
  return (
    <Card>
      <CardHeader dataset={dataset}>
        <Button variant="secondary" onClick={() => setTarget('new')}>＋ 新增</Button>
      </CardHeader>
      {records.length === 0 ? (
        <p className="text-sm text-slate-500">還沒有資料。</p>
      ) : (
        <DatasetRecordTable
          fields={dataset.fields}
          records={records}
          canSelect={false}
          selectedIds={new Set()}
          onSelectedIdsChange={() => undefined}
          onEdit={setTarget}
          compact={{ maxRows: homeListRows, maxFields: homeListFields }}
        />
      )}
      {records.length > homeListRows && (
        <Link to={`/records/${dataset.id}`} className="mt-2 block text-sm text-slate-600 hover:underline">
          看全部 {records.length} 筆 →
        </Link>
      )}
      {target !== null && (
        <DatasetRecordDialog
          dataset={dataset}
          records={records}
          record={target === 'new' ? null : target}
          user={user}
          onClose={() => setTarget(null)}
        />
      )}
    </Card>
  );
}

/** v1.49 用範本建的標案清單：改用標案卡片後，按一下就把資料搬過去。 */
function LegacyTenderNotice({
  dataset,
  records,
  user,
}: {
  dataset: Dataset;
  records: readonly DatasetRecord[];
  user: AppUser;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConvert() {
    setBusy(true);
    setError(null);
    try {
      await importLegacyTenders(dataset.id, convertLegacyTenders(dataset, records, String(new Date().getFullYear())), user);
    } catch (convertError) {
      setError((convertError as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader dataset={dataset}>
        <Button disabled={busy} onClick={handleConvert}>{records.length > 0 ? '轉成標案卡片' : '封存這張舊表'}</Button>
      </CardHeader>
      <p className="text-sm text-slate-600">
        標案改成卡片了（在下面）。這張舊清單有 {records.length} 筆，轉過去之後會封存，原本的資料都還在。
      </p>
      <ErrorBanner message={error} />
    </Card>
  );
}
