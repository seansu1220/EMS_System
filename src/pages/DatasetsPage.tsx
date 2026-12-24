/** 數據紀錄總覽 `/records`：所有數據表依分類列出，可搜尋、看封存的。 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDatasets } from '../hooks/useDatasets';
import { visibleFields } from '../lib/datasetValue';
import type { Dataset } from '../types/dataset';
import { TenderSection } from '../components/tender/TenderSection';
import { Badge, Button, CenteredSpinner, ErrorBanner, INPUT_CLASS } from '../components/ui';

const NO_GROUP_LABEL = '未分類';

/** 依分類分組：有分類的照名稱排，未分類排最後。 */
function groupDatasets(datasets: readonly Dataset[]): { label: string; items: Dataset[] }[] {
  const names = [...new Set(datasets.map((dataset) => dataset.group))]
    .sort((a, b) => Number(a === '') - Number(b === '') || a.localeCompare(b, 'zh-Hant'));
  return names.map((name) => ({
    label: name || NO_GROUP_LABEL,
    items: datasets.filter((dataset) => dataset.group === name),
  }));
}

function formatLastRecord(dataset: Dataset): string {
  if (!dataset.lastRecordAt) return '還沒有資料';
  const date = new Date(dataset.lastRecordAt);
  return `${date.toLocaleDateString('zh-TW')} ${dataset.lastRecordByName} 更新`;
}

export function DatasetsPage() {
  const { datasets, loading, error } = useDatasets();
  const navigate = useNavigate();
  const [searchText, setSearchText] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  if (loading) return <CenteredSpinner />;

  const keyword = searchText.trim().toLowerCase();
  const matched = datasets.filter((dataset) =>
    (showArchived || !dataset.archived)
    && [dataset.name, dataset.group, dataset.description, ...visibleFields(dataset.fields).map((field) => field.name)]
      .some((text) => text.toLowerCase().includes(keyword)));
  const archivedCount = datasets.filter((dataset) => dataset.archived).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">數據紀錄</h1>
          <p className="mt-1 text-sm text-slate-500">一種數據開一張表，欄位自己決定，圖表和統計自動產生。</p>
        </div>
        <Button onClick={() => navigate('/records/new')}>＋ 新增數據表</Button>
      </div>
      <ErrorBanner message={error} />
      {datasets.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="搜尋數據表"
            placeholder="搜尋名稱、分類、欄位…"
            className={`${INPUT_CLASS} max-w-xs`}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />
          {archivedCount > 0 && (
            <label className="flex items-center gap-1.5 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => setShowArchived(event.target.checked)}
              />
              顯示已封存（{archivedCount}）
            </label>
          )}
        </div>
      )}
      {matched.length === 0 && !error && (
        <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          {datasets.length === 0
            ? '還沒有數據表。按右上角「新增數據表」，可以選範本，或直接把 Excel 表格貼進來。'
            : '沒有符合的數據表。'}
        </p>
      )}
      {groupDatasets(matched).map((group) => (
        <section key={group.label} className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-600">{group.label}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.items.map((dataset) => (
              <Link
                key={dataset.id}
                to={`/records/${dataset.id}`}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-400"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-800">{dataset.name}</span>
                  {dataset.archived && <Badge>已封存</Badge>}
                </span>
                {dataset.description && (
                  <span className="line-clamp-2 text-sm text-slate-600">{dataset.description}</span>
                )}
                <span className="line-clamp-1 text-xs text-slate-500">
                  {visibleFields(dataset.fields).map((field) => field.name).join('、')}
                </span>
                <span className="mt-auto text-xs text-slate-400">{formatLastRecord(dataset)}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <TenderSection canShowArchived />
    </div>
  );
}
