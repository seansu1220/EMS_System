/** 點一個項目看細節：逐月走勢（對照去年同期），以及每個月的數字是哪天輸出、當初做什麼用。 */
import { useRef, useState } from 'react';
import { buildSummary, describeDifference, describeTarget } from '../../lib/datasetSummary';
import { describeMonths, describeSource, isProvisional, sourcedCells } from '../../lib/datasetSource';
import { formatRange } from '../../lib/datasetReport';
import { fieldTitle, formatFieldNumber } from '../../lib/datasetValue';
import { copyChart } from '../../services/clipboard';
import type { CellValue, Dataset, DatasetField, DatasetRecord, PeriodRange } from '../../types/dataset';
import { Button } from '../ui';
import { DatasetDialog } from './DatasetDialog';
import { TrendChart } from './TrendChart';

export function ReportItemDialog({
  dataset,
  records,
  range,
  field,
  onClose,
}: {
  dataset: Dataset;
  records: readonly DatasetRecord[];
  range: PeriodRange;
  field: DatasetField;
  onClose: () => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const summary = buildSummary(dataset.fields, records, range).find((row) => row.field.id === field.id);
  if (!summary) return null;
  const cells = sourcedCells(dataset.fields, records, [field], range).reverse();
  const formatValue = (value: number) => formatFieldNumber(field, value);
  const textOf = (value: CellValue) => (typeof value === 'number' ? formatValue(value) : String(value ?? ''));

  async function handleCopy() {
    if (!svgRef.current) return;
    try {
      await copyChart(svgRef.current);
      setMessage({ tone: 'ok', text: '圖已複製，可以直接貼到簡報或 Word。' });
    } catch (error) {
      setMessage({ tone: 'error', text: (error as Error).message });
    }
  }

  return (
    <DatasetDialog title={fieldTitle(field)} onClose={onClose} wide>
      <p className="text-sm text-slate-600">
        {formatRange(range)}
        {summary.total.value !== null && (
          <>
            ：<strong className="text-slate-900">{formatFieldNumber(field, summary.total.value, field.aggregation === 'average')}</strong>
            {summary.comparison && `，跟去年同期比${describeDifference(field, summary.comparison)}`}
          </>
        )}
      </p>
      <TrendChart
        svgRef={svgRef}
        title={fieldTitle(field)}
        series={summary.series}
        target={field.target === null ? null : { value: field.target, label: `目標 ${describeTarget(field, field.target)}` }}
        formatValue={formatValue}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={handleCopy}>複製圖</Button>
        {message && (
          <span role="status" className={`text-sm ${message.tone === 'error' ? 'text-red-600' : 'text-green-700'}`}>{message.text}</span>
        )}
      </div>
      {cells.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-slate-700">
            <thead className="border-b border-slate-200 text-left text-slate-500">
              <tr>
                <th className="whitespace-nowrap py-2 pr-4 font-medium">月份</th>
                <th className="whitespace-nowrap py-2 pr-4 text-right font-medium">數字</th>
                <th className="w-full py-2 font-medium">來源</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cells.map((cell, index) => (
                <tr key={`${cell.month}-${index}`} className="align-top">
                  <td className="whitespace-nowrap py-2 pr-4 tabular-nums">{describeMonths([cell.month])}</td>
                  <td className="whitespace-nowrap py-2 pr-4 text-right font-medium tabular-nums">{formatValue(cell.value)}</td>
                  <td className="py-2">
                    {describeSource(cell.source)}
                    {cell.source && <span className="text-slate-400">　{cell.source.byName} 登錄</span>}
                    {isProvisional(cell.month, cell.source) && (
                      <span className="block text-amber-700">輸出時這個月還沒過完，數字可能不完整。</span>
                    )}
                    {[...cell.history].reverse().map((version, versionIndex) => (
                      <span key={versionIndex} className="block text-slate-500">
                        改之前：{textOf(version.value)}，{describeSource(version.source)}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DatasetDialog>
  );
}
