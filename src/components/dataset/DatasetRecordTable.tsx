/** 資料表格：點欄名排序、點一列修改、最下方合計；管理員可勾選刪除。 */
import { useMemo, useState } from 'react';
import { DATASET_LIMITS } from '../../config/datasets';
import {
  fieldTitle,
  formatFieldNumber,
  isNumericField,
  readCell,
  visibleFields,
} from '../../lib/datasetValue';
import { aggregateRecords, sortRecords, type RecordSort } from '../../lib/datasetStats';
import type { DatasetField, DatasetRecord } from '../../types/dataset';

export function DatasetRecordTable({
  fields,
  records,
  canSelect,
  selectedIds,
  onSelectedIdsChange,
  onEdit,
  compact,
}: {
  fields: readonly DatasetField[];
  /** 已經篩選過的資料。 */
  records: readonly DatasetRecord[];
  canSelect: boolean;
  selectedIds: ReadonlySet<string>;
  onSelectedIdsChange: (ids: Set<string>) => void;
  onEdit: (record: DatasetRecord) => void;
  /** 首頁用的精簡版：只列前幾筆、前幾欄，不顯示合計。 */
  compact?: { maxRows: number; maxFields: number };
}) {
  const [sort, setSort] = useState<RecordSort | null>(null);
  const [shownCount, setShownCount] = useState<number>(DATASET_LIMITS.tablePageSize);
  const columns = visibleFields(fields).slice(0, compact?.maxFields);
  const sorted = useMemo(() => sortRecords(fields, records, sort), [fields, records, sort]);
  const allSelected = records.length > 0 && records.every((record) => selectedIds.has(record.id));

  /** 點欄名：降冪 → 升冪 → 回到預設順序。 */
  function toggleSort(fieldId: string) {
    setSort((previous) => {
      if (previous?.fieldId !== fieldId) return { fieldId, descending: true };
      return previous.descending ? { fieldId, descending: false } : null;
    });
  }

  function toggleSelected(recordId: string) {
    const next = new Set(selectedIds);
    if (!next.delete(recordId)) next.add(recordId);
    onSelectedIdsChange(next);
  }

  const sortMark = (fieldId: string) => (sort?.fieldId === fieldId ? (sort.descending ? ' ▼' : ' ▲') : '');
  const ariaSort = (fieldId: string) => {
    if (sort?.fieldId !== fieldId) return 'none';
    return sort.descending ? 'descending' : 'ascending';
  };

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {canSelect && (
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="全選"
                    checked={allSelected}
                    onChange={() => onSelectedIdsChange(allSelected ? new Set() : new Set(records.map((record) => record.id)))}
                  />
                </th>
              )}
              {columns.map((field) => (
                <th
                  key={field.id}
                  aria-sort={ariaSort(field.id)}
                  className={`whitespace-nowrap px-3 py-2 font-medium ${isNumericField(field) ? 'text-right' : 'text-left'}`}
                >
                  <button type="button" className="hover:text-slate-900" onClick={() => toggleSort(field.id)}>
                    {fieldTitle(field)}
                    {sortMark(field.id)}
                  </button>
                </th>
              ))}
              <th className="w-16 px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.slice(0, compact?.maxRows ?? shownCount).map((record) => (
              <tr key={record.id} className="cursor-pointer hover:bg-slate-50" onClick={() => onEdit(record)}>
                {canSelect && (
                  <td className="px-3 py-2 text-center" onClick={(event) => event.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label="選取這一筆"
                      checked={selectedIds.has(record.id)}
                      onChange={() => toggleSelected(record.id)}
                    />
                  </td>
                )}
                {columns.map((field) => {
                  const cell = readCell(field, fields, record.values);
                  return (
                    <td
                      key={field.id}
                      title={cell.invalid ? '看不懂的內容，不會列入統計。點這一列可以修改。' : undefined}
                      className={`px-3 py-2 ${
                        isNumericField(field) ? 'text-right tabular-nums' : ''
                      } ${
                        field.type === 'text' ? 'min-w-32 max-w-xs whitespace-pre-wrap break-words' : 'whitespace-nowrap'
                      } ${cell.invalid ? 'bg-amber-50 text-amber-800' : 'text-slate-800'}`}
                    >
                      {cell.text}
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-right">
                  <button
                    type="button"
                    className="whitespace-nowrap rounded px-2 py-0.5 text-slate-500 hover:bg-slate-200"
                    onClick={(event) => {
                      event.stopPropagation();
                      onEdit(record);
                    }}
                  >
                    修改
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {!compact && records.length > 1 && columns.some(isNumericField) && (
            <tfoot className="border-t border-slate-300 bg-slate-50 font-medium text-slate-700">
              <tr>
                {canSelect && <td />}
                {columns.map((field, index) => (
                  <td key={field.id} className={`px-3 py-2 ${isNumericField(field) ? 'text-right tabular-nums' : ''}`}>
                    {isNumericField(field) ? totalText(field, fields, records) : index === 0 ? '合計' : ''}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {!compact && sorted.length > shownCount && (
        <button
          type="button"
          className="w-full rounded-lg border border-slate-300 bg-white py-2 text-sm text-slate-600 hover:bg-slate-50"
          onClick={() => setShownCount((count) => count + DATASET_LIMITS.tablePageSize)}
        >
          再顯示 {Math.min(DATASET_LIMITS.tablePageSize, sorted.length - shownCount)} 筆（還有 {sorted.length - shownCount} 筆）
        </button>
      )}
    </div>
  );
}

/** 合計列的文字；設定成平均、最大、最小的數字加總沒有意義，留空。 */
function totalText(field: DatasetField, fields: readonly DatasetField[], records: readonly DatasetRecord[]): string {
  if (field.type === 'number' && field.aggregation !== 'sum') return '';
  const total = aggregateRecords(records, field, 'sum', fields);
  return total === null ? '' : formatFieldNumber(field, total);
}
