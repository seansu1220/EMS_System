/** 單張數據表 `/records/:datasetId`：資料、統計、欄位設定三個分頁，共用同一組篩選。 */
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useDataset, useDatasets } from '../hooks/useDatasets';
import { DATASET_LIMITS } from '../config/datasets';
import { EMPTY_FILTER, filterRecords, sortRecords } from '../lib/datasetStats';
import { addDatasetRecords, deleteDatasetRecords, updateDatasetRecord } from '../services/datasetService';
import { downloadRecords } from '../services/datasetExport';
import type { DatasetRecord, RecordFilter } from '../types/dataset';
import { DatasetDialog } from '../components/dataset/DatasetDialog';
import { DatasetFilterBar } from '../components/dataset/DatasetFilterBar';
import { DatasetPasteDialog } from '../components/dataset/DatasetPasteDialog';
import { DatasetRecordForm } from '../components/dataset/DatasetRecordForm';
import { DatasetRecordTable } from '../components/dataset/DatasetRecordTable';
import { DatasetSettingsPanel } from '../components/dataset/DatasetSettingsPanel';
import { DatasetStatsPanel } from '../components/dataset/DatasetStatsPanel';
import { Badge, Button, CenteredSpinner, ErrorBanner } from '../components/ui';

const TABS = [
  { id: 'data', label: '資料' },
  { id: 'stats', label: '統計圖表' },
  { id: 'settings', label: '欄位設定' },
] as const;

/** 目前開著的對話框。 */
type OpenDialog = { kind: 'add' } | { kind: 'paste' } | { kind: 'edit'; record: DatasetRecord } | null;

const formatDateTime = (iso: string) => (iso ? new Date(iso).toLocaleString('zh-TW', { hour12: false }) : '');

export function DatasetDetailPage() {
  const { datasetId = '' } = useParams();
  // 換一張表時整個重新開始（篩選、勾選、草稿都不能帶過去）。
  return <DatasetDetail key={datasetId} datasetId={datasetId} />;
}

function DatasetDetail({ datasetId }: { datasetId: string }) {
  const { user, isAdmin } = useAuth();
  const { dataset, records, truncated, loading, error: loadError } = useDataset(datasetId);
  const { datasets } = useDatasets();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<RecordFilter>(EMPTY_FILTER);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>((location.state as { error?: string } | null)?.error ?? null);
  const [notice, setNotice] = useState('');

  const fields = dataset?.fields;
  const matched = useMemo(() => (fields ? filterRecords(fields, records, filter) : []), [fields, records, filter]);

  if (loading) return <CenteredSpinner />;
  if (!dataset || !user) {
    return (
      <div className="space-y-3">
        <ErrorBanner message={loadError ?? '找不到這張數據表，可能已經被刪除。'} />
        <Link to="/records" className="text-sm text-slate-600 underline">回數據紀錄</Link>
      </div>
    );
  }

  const tab = TABS.find((each) => each.id === searchParams.get('tab'))?.id ?? 'data';
  // 只算目前篩選看得到的，避免刪到看不見的資料。
  const selected = matched.filter((record) => selectedIds.has(record.id));

  async function run(action: () => Promise<void>, doneMessage: string) {
    setError(null);
    setNotice('');
    try {
      await action();
      setNotice(doneMessage);
    } catch (actionError) {
      setError((actionError as Error).message);
    }
  }

  async function handleDeleteSelected() {
    if (!window.confirm(`確定刪除選取的 ${selected.length} 筆資料？刪除後無法復原。`)) return;
    await run(async () => {
      await deleteDatasetRecords(datasetId, selected.map((record) => record.id));
      setSelectedIds(new Set());
    }, `已刪除 ${selected.length} 筆。`);
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to="/records" className="text-sm text-slate-500 hover:underline">← 數據紀錄</Link>
        <h1 className="mt-1 flex items-center gap-2 text-xl font-bold text-slate-800">
          {dataset.name}
          {dataset.archived && <Badge>已封存</Badge>}
        </h1>
        {dataset.description && (
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{dataset.description}</p>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((each) => (
          <button
            key={each.id}
            type="button"
            aria-current={tab === each.id ? 'page' : undefined}
            onClick={() => {
              setNotice('');
              setSearchParams(each.id === 'data' ? {} : { tab: each.id }, { replace: true });
            }}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              tab === each.id ? 'border-slate-800 text-slate-800' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {each.label}
          </button>
        ))}
      </div>

      <ErrorBanner message={error ?? loadError} />
      {truncated && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          資料太多，只載入最近新增的 {DATASET_LIMITS.maxLoadedRecords} 筆，統計和下載不含更早的。建議依年度分成幾張表。
        </p>
      )}

      {tab !== 'settings' && records.length > 0 && (
        <DatasetFilterBar
          fields={dataset.fields}
          records={records}
          filter={filter}
          matchedCount={matched.length}
          onChange={setFilter}
        />
      )}

      {tab === 'data' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setDialog({ kind: 'add' })}>＋ 新增一筆</Button>
            <Button variant="secondary" onClick={() => setDialog({ kind: 'paste' })}>從 Excel 貼上</Button>
            {matched.length > 0 && (
              <Button
                variant="secondary"
                onClick={() =>
                  run(() => downloadRecords(dataset, sortRecords(dataset.fields, matched, null)), `已下載 ${matched.length} 筆。`)}
              >
                下載 Excel
              </Button>
            )}
            {selected.length > 0 && (
              <Button variant="danger" onClick={handleDeleteSelected}>刪除選取的 {selected.length} 筆</Button>
            )}
            {notice && <span className="text-sm text-green-700">{notice}</span>}
          </div>
          {records.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              還沒有資料。可以一筆一筆新增，或從 Excel 一次貼上。
            </p>
          ) : matched.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">沒有符合篩選的資料。</p>
          ) : (
            <DatasetRecordTable
              fields={dataset.fields}
              records={matched}
              canSelect={isAdmin}
              selectedIds={selectedIds}
              onSelectedIdsChange={setSelectedIds}
              onEdit={(record) => setDialog({ kind: 'edit', record })}
            />
          )}
        </>
      )}
      {tab === 'stats' && <DatasetStatsPanel dataset={dataset} records={matched} />}
      {/* 用隱藏而不是拿掉：切去別的分頁看資料再回來，改到一半的設定還在。 */}
      <div hidden={tab !== 'settings'}>
        <DatasetSettingsPanel
          dataset={dataset}
          groups={[...new Set(datasets.map((each) => each.group).filter(Boolean))]}
          canDelete={isAdmin}
          onDeleted={() => navigate('/records', { replace: true })}
        />
      </div>

      {dialog?.kind === 'add' && (
        <DatasetDialog title="新增一筆" onClose={() => setDialog(null)}>
          <DatasetRecordForm
            fields={dataset.fields}
            records={records}
            record={null}
            onSubmit={(values) => addDatasetRecords(datasetId, [values], user)}
            onCancel={() => setDialog(null)}
          />
        </DatasetDialog>
      )}
      {dialog?.kind === 'edit' && (
        <DatasetDialog title="修改資料" onClose={() => setDialog(null)}>
          <DatasetRecordForm
            fields={dataset.fields}
            records={records}
            record={dialog.record}
            onSubmit={async (values) => {
              await updateDatasetRecord(datasetId, dialog.record.id, values, user);
              setDialog(null);
            }}
            onCancel={() => setDialog(null)}
          />
          <p className="text-xs text-slate-400">
            {dialog.record.createdByName} 於 {formatDateTime(dialog.record.createdAt)} 新增
            {dialog.record.updatedAt !== dialog.record.createdAt
              && `，${dialog.record.updatedByName} 於 ${formatDateTime(dialog.record.updatedAt)} 修改`}
          </p>
        </DatasetDialog>
      )}
      {dialog?.kind === 'paste' && (
        <DatasetPasteDialog
          dataset={dataset}
          records={records}
          user={user}
          onClose={() => setDialog(null)}
          onDone={(message) => {
            setDialog(null);
            setNotice(message);
          }}
        />
      )}
    </div>
  );
}
