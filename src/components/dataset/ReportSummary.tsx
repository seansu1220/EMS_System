/** 摘要：一列一個項目，目前多少、跟去年同期比、走勢、有沒有達標、資料到哪個月。 */
import { buildSummary, describeDifference, describeTarget } from '../../lib/datasetSummary';
import { describeMonths, describeSource } from '../../lib/datasetSource';
import { fieldTitle, formatFieldNumber } from '../../lib/datasetValue';
import type { DatasetField, DatasetRecord, PeriodRange, SummaryRow } from '../../types/dataset';
import { Badge } from '../ui';
import { Sparkline } from './Sparkline';

export function ReportSummary({
  fields,
  records,
  range,
  onOpenField,
}: {
  fields: readonly DatasetField[];
  /** 不可先用期間篩掉，去年同期要從裡面找。 */
  records: readonly DatasetRecord[];
  range: PeriodRange;
  onOpenField: (field: DatasetField) => void;
}) {
  return (
    <table className="w-full text-sm text-slate-800">
      <thead className="border-b border-slate-200 text-slate-500">
        <tr>
          <th className="py-2 pr-3 text-left font-medium">項目</th>
          <th className="whitespace-nowrap px-2 py-2 text-right font-medium">這段期間</th>
          <th className="whitespace-nowrap px-2 py-2 text-right font-medium sm:pr-10">跟去年同期比</th>
          <th className="hidden whitespace-nowrap py-2 text-left font-medium md:table-cell">走勢</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {buildSummary(fields, records, range).map((row) => (
          <SummaryLine key={row.field.id} row={row} onOpen={() => onOpenField(row.field)} />
        ))}
      </tbody>
    </table>
  );
}

function SummaryLine({ row, onOpen }: { row: SummaryRow; onOpen: () => void }) {
  const { field, total, missingNote, comparison, target, series, latest, provisionalMonths } = row;
  return (
    <tr className="align-top">
      <th scope="row" className="py-3 pr-3 text-left font-normal">
        <button type="button" onClick={onOpen} className="text-left font-medium text-slate-800 hover:underline">
          {fieldTitle(field)}
        </button>
        {latest && (
          <span className="mt-0.5 block text-xs text-slate-500">
            資料到 {describeMonths([latest.month])}，{describeSource(latest.source)}
          </span>
        )}
        {provisionalMonths.length > 0 && (
          <span className="mt-0.5 block text-xs text-amber-700">{describeMonths(provisionalMonths)} 還沒滿月就輸出，可能不完整</span>
        )}
      </th>
      <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">
        {total.value === null ? (
          <span className="text-slate-300">—</span>
        ) : (
          <span className="text-xl font-semibold leading-6 text-slate-900">
            {formatFieldNumber(field, total.value, field.aggregation === 'average')}
          </span>
        )}
        {missingNote && <span className="block text-xs text-slate-500" title="這段期間只有部分月份有記">{missingNote}</span>}
        {target && (
          <span className="mt-1 block" title={`目標${describeTarget(field, target.goal)}`}>
            <Badge tone={target.met ? 'green' : 'amber'}>{target.met ? '達標' : '未達標'}</Badge>
            <span className="block text-xs text-slate-500">目標{describeTarget(field, target.goal)}</span>
          </span>
        )}
      </td>
      <td className="px-2 py-3 text-right tabular-nums sm:whitespace-nowrap sm:pr-10">
        {comparison ? (
          <>
            <span className="font-medium">
              {Math.abs(comparison.difference) > 1e-9 && <span aria-hidden>{comparison.difference > 0 ? '▲ ' : '▼ '}</span>}
              {describeDifference(field, comparison)}
            </span>
            <span className="block text-xs text-slate-500">去年 {formatFieldNumber(field, comparison.previous, field.aggregation === 'average')}</span>
            {comparison.isPartial && (
              <span className="block text-xs text-slate-500">只比 {describeMonths(comparison.months)}</span>
            )}
          </>
        ) : (
          <span className="text-slate-400">去年沒有資料</span>
        )}
      </td>
      <td className="hidden py-3 md:table-cell">
        <Sparkline series={series} label={`${field.name}走勢`} />
      </td>
    </tr>
  );
}
