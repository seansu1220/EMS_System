/** 總表區塊（首頁與單張表共用）：摘要或分期表格、複製、資料來源、點項目看細節。 */
import { useState } from 'react';
import { buildReportMatrix, buildReportText } from '../../lib/datasetSummary';
import { sourcedCells, summarizeSources } from '../../lib/datasetSource';
import { reportFields } from '../../lib/datasetReport';
import { formatFieldNumber } from '../../lib/datasetValue';
import { copyTable, copyText } from '../../services/clipboard';
import type { AppUser } from '../../types/user';
import type { Dataset, DatasetField, DatasetRecord, PeriodRange, ReportUnit } from '../../types/dataset';
import { PeriodReportTable } from './PeriodReportTable';
import { ReportItemDialog } from './ReportItemDialog';
import { ReportSummary } from './ReportSummary';

const LINK_CLASS = 'rounded px-1 text-sm text-slate-600 underline underline-offset-2 hover:text-slate-900';

export function ReportPanel({
  dataset,
  records,
  allRecords,
  range,
  unit,
  editing,
  user,
}: {
  dataset: Dataset;
  /** 已套用選項與關鍵字、但**沒有**用期間篩過的資料。 */
  records: readonly DatasetRecord[];
  /** 整張表的資料；登錄時要靠它判斷那個月是不是已經有一筆。 */
  allRecords: readonly DatasetRecord[];
  range: PeriodRange;
  unit: ReportUnit;
  editing: boolean;
  user: AppUser;
}) {
  const [openField, setOpenField] = useState<DatasetField | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const { fields } = dataset;
  const sources = summarizeSources(sourcedCells(fields, records, reportFields(fields), range));

  async function copy(action: () => Promise<void>, doneText: string) {
    try {
      await action();
      setMessage({ tone: 'ok', text: doneText });
    } catch (error) {
      setMessage({ tone: 'error', text: (error as Error).message });
    }
  }

  const matrix = () =>
    buildReportMatrix(fields, records, range, unit, (field, value) =>
      (value === null ? '—' : formatFieldNumber(field, value, field.aggregation === 'average')));

  return (
    <div className="space-y-3">
      {unit === 'total' && !editing ? (
        <ReportSummary fields={fields} records={records} range={range} onOpenField={setOpenField} />
      ) : (
        <PeriodReportTable
          dataset={dataset}
          records={records}
          allRecords={allRecords}
          range={range}
          unit={unit}
          editing={editing}
          user={user}
          onOpenField={setOpenField}
        />
      )}
      {!editing && sources.length > 0 && (
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-slate-100 pt-3">
          <button type="button" className={LINK_CLASS} onClick={() => copy(() => copyTable(matrix()), '表格已複製，可以貼到 Word、Excel 或簡報。')}>
            複製表格
          </button>
          <button
            type="button"
            className={LINK_CLASS}
            onClick={() => copy(() => copyText(buildReportText(fields, records, range)), '文字已複製。')}
          >
            複製文字
          </button>
          <details className="min-w-0 text-sm text-slate-600">
            <summary className="cursor-pointer">資料來源（{sources.length} 批）</summary>
            <ul className="mt-1 space-y-1">
              {sources.map((source) => (
                <li key={source.key}><span className="font-medium text-slate-700">{source.title}</span>：{source.detail}</li>
              ))}
            </ul>
          </details>
          {message && (
            <span role="status" className={`text-sm ${message.tone === 'error' ? 'text-red-600' : 'text-green-700'}`}>{message.text}</span>
          )}
        </div>
      )}
      {openField && (
        <ReportItemDialog dataset={dataset} records={records} range={range} field={openField} onClose={() => setOpenField(null)} />
      )}
    </div>
  );
}
