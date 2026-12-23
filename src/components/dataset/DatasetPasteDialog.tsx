/** 從 Excel 貼上、加入既有的數據表：自動對欄位，對不到的可以指定、略過或新增成新欄位。 */
import { useMemo, useState } from 'react';
import { DATASET_LIMITS } from '../../config/datasets';
import {
  buildPastedRecords,
  inferFields,
  isComputedHeader,
  matchColumns,
  parsePastedTable,
  splitDuplicates,
} from '../../lib/datasetPaste';
import { fieldTitle, validateFields } from '../../lib/datasetValue';
import { addDatasetRecords, updateDataset } from '../../services/datasetService';
import type { AppUser } from '../../types/user';
import type { Dataset, DatasetField, DatasetRecord } from '../../types/dataset';
import { Button, ErrorBanner, INPUT_BASE_CLASS } from '../ui';
import { DatasetDialog } from './DatasetDialog';
import { PasteArea } from './PasteArea';

const SKIP_COLUMN = '';
const NEW_FIELD = '__new__';

export function DatasetPasteDialog({
  dataset,
  records,
  user,
  onClose,
  onDone,
}: {
  dataset: Dataset;
  records: readonly DatasetRecord[];
  user: AppUser;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [text, setText] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  /** 每一欄要放到哪個欄位：欄位 ID、略過或新增。 */
  const [targets, setTargets] = useState<string[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const table = useMemo(() => parsePastedTable(text, hasHeader), [text, hasHeader]);
  const inferred = useMemo(() => (table ? inferFields(table) : []), [table]);
  const writable = dataset.fields.filter((field) => !field.hidden && field.type !== 'computed');

  function handlePaste(nextText: string, nextHasHeader: boolean) {
    setText(nextText);
    setHasHeader(nextHasHeader);
    setError(null);
    const nextTable = parsePastedTable(nextText, nextHasHeader);
    setTargets(nextTable
      ? matchColumns(nextTable, dataset.fields, nextHasHeader).map((id) => id ?? SKIP_COLUMN)
      : []);
  }

  const mapping: (DatasetField | null)[] = targets.map((target, column) =>
    (target === NEW_FIELD ? inferred[column] : writable.find((field) => field.id === target)) ?? null);
  const usedFields = mapping.filter((field) => field !== null);
  const built = table ? buildPastedRecords(table.rows, mapping) : { records: [], invalidCount: 0 };
  const { fresh, duplicateCount } = splitDuplicates(built.records, records, usedFields);
  const incoming = skipDuplicates ? fresh : built.records;
  /** 沒對到、也不是自動計算的欄：提醒使用者它們目前不會加入。 */
  const skippedHeaders = (table?.headers ?? []).filter((header, column) =>
    targets[column] === SKIP_COLUMN && !isComputedHeader(header, dataset.fields));
  const hasRepeatedTarget = new Set(usedFields.map((field) => field.id)).size < usedFields.length;
  const tooMany = (table?.rows.length ?? 0) > DATASET_LIMITS.maxPasteRows;

  async function handleImport() {
    const newFields = mapping.filter((field, column) => field !== null && targets[column] === NEW_FIELD) as DatasetField[];
    const nextFields = [...dataset.fields, ...newFields];
    const problem = hasRepeatedTarget ? '有兩欄對到同一個欄位，請改其中一欄。' : validateFields(nextFields);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (newFields.length > 0) await updateDataset(dataset.id, { fields: nextFields });
      await addDatasetRecords(dataset.id, incoming, user);
      onDone(`已加入 ${incoming.length} 筆資料。`);
    } catch (importError) {
      setError((importError as Error).message);
      setBusy(false);
    }
  }

  return (
    <DatasetDialog title="從 Excel 貼上" onClose={onClose} wide>
      <PasteArea text={text} hasHeader={hasHeader} table={table} onChange={handlePaste} />
      {table && (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Excel 的欄</th>
                  <th className="px-3 py-2 font-medium">放到哪個欄位</th>
                  <th className="px-3 py-2 font-medium">前幾筆內容</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {table.headers.map((header, column) => (
                  <tr key={column}>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-800">{header}</td>
                    <td className="px-3 py-2">
                      <select
                        aria-label={`「${header}」放到哪個欄位`}
                        className={INPUT_BASE_CLASS}
                        value={targets[column] ?? SKIP_COLUMN}
                        onChange={(event) =>
                          setTargets(targets.map((target, index) => (index === column ? event.target.value : target)))}
                      >
                        <option value={SKIP_COLUMN}>不加入</option>
                        {writable.map((field) => (
                          <option key={field.id} value={field.id}>
                            {fieldTitle(field)}
                          </option>
                        ))}
                        <option value={NEW_FIELD}>＋ 新增成新欄位</option>
                      </select>
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 text-slate-500">
                      {table.rows.slice(0, 3).map((row) => row[column]).filter(Boolean).join('、')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {skippedHeaders.length > 0 && (
            <p className="text-sm text-amber-700">
              這幾欄還沒有對應的欄位，目前不會加入：{skippedHeaders.join('、')}。要留的話請在上面選「新增成新欄位」。
            </p>
          )}
          {duplicateCount > 0 && (
            <label className="flex items-center gap-1.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(event) => setSkipDuplicates(event.target.checked)}
              />
              略過跟現有資料完全相同的 {duplicateCount} 筆
            </label>
          )}
          {built.invalidCount > 0 && (
            <p className="text-sm text-amber-700">
              有 {built.invalidCount} 格內容不符合欄位種類，會照原文字保留並標成黃色，不列入統計。
            </p>
          )}
        </>
      )}
      <ErrorBanner message={error} />
      <div className="flex gap-2">
        <Button disabled={busy || tooMany || incoming.length === 0} onClick={handleImport}>
          {busy ? '加入中…' : `加入 ${incoming.length} 筆`}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          取消
        </Button>
      </div>
    </DatasetDialog>
  );
}
