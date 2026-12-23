/** 統計分頁：選「看什麼、怎麼算、依什麼分」，馬上出圖與統計表；可存成這張表的預設。 */
import { useMemo, useState } from 'react';
import { BLANK_GROUP, STATS_AGGREGATIONS, STATS_COUNT_MEASURE, STATS_TIME_UNITS } from '../../config/datasets';
import {
  buildStats,
  defaultAggregation,
  describeStats,
  formatStatsValue,
  groupableFields,
  isAdditiveStats,
  measureField,
  resolveStats,
} from '../../lib/datasetStats';
import { fieldTitle, isNumericField, isRatioField, isTimeField, visibleFields } from '../../lib/datasetValue';
import { updateDataset } from '../../services/datasetService';
import { downloadStats } from '../../services/datasetExport';
import type {
  Dataset,
  DatasetRecord,
  StatsAggregation,
  StatsConfig,
  StatsResult,
  StatsTimeUnit,
} from '../../types/dataset';
import { Button, Card, ErrorBanner, INPUT_BASE_CLASS } from '../ui';
import { CategoryChart, TimelineChart } from './DatasetCharts';

export function DatasetStatsPanel({
  dataset,
  records,
}: {
  dataset: Dataset;
  /** 已經篩選過的資料。 */
  records: readonly DatasetRecord[];
}) {
  const { fields } = dataset;
  const [chosen, setChosen] = useState<StatsConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  // 還沒動過就用存下來的預設；欄位被移除時自動換成可用的。
  const config = resolveStats(fields, chosen ?? dataset.defaultStats);
  const configKey = JSON.stringify(config);
  const stats = useMemo(
    () => {
      const parsed = JSON.parse(configKey) as StatsConfig | null;
      return parsed ? buildStats(fields, records, parsed) : null;
    },
    [fields, records, configKey],
  );

  if (!config || !stats) {
    return (
      <Card>
        <p className="text-sm text-slate-500">要有月份、日期、選項或文字欄位才能分組統計，請到「欄位設定」新增。</p>
      </Card>
    );
  }

  const change = (changes: Partial<StatsConfig>) => {
    setNotice('');
    setChosen({ ...config, ...changes });
  };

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

  const title = describeStats(fields, config);
  const formatValue = (value: number | null) => formatStatsValue(fields, config, value);

  return (
    <div className="space-y-4">
      <StatsControls dataset={dataset} config={config} onChange={change} />
      <ErrorBanner message={error} />
      {records.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-500">沒有符合的資料。</p>
        </Card>
      ) : (
        <>
          <Card className="space-y-4">
            <h2 className="text-base font-semibold text-slate-800">{title}</h2>
            <StatsSummary stats={stats} formatValue={formatValue} />
            {stats.isTimeline ? (
              <TimelineChart
                // 「沒填日期」不是時間軸上的一期，只列在表裡。
                rows={stats.rows.filter((row) => row.key !== BLANK_GROUP.key)}
                title={title}
                formatValue={formatValue}
                asLine={!isAdditiveStats(fields, config)}
              />
            ) : (
              <CategoryChart rows={stats.rows} title={title} formatValue={formatValue} />
            )}
          </Card>
          <StatsTable dataset={dataset} config={config} stats={stats} formatValue={formatValue} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={() => run(() => downloadStats(dataset, config, stats), '已下載統計表。')}
            >
              下載統計表 Excel
            </Button>
            <Button
              variant="ghost"
              onClick={() => run(() => updateDataset(dataset.id, { defaultStats: config }), '以後打開就先看這個統計。')}
            >
              設為預設統計
            </Button>
            {notice && <span className="text-sm text-green-700">{notice}</span>}
          </div>
        </>
      )}
    </div>
  );
}

function StatsControls({
  dataset,
  config,
  onChange,
}: {
  dataset: Dataset;
  config: StatsConfig;
  onChange: (changes: Partial<StatsConfig>) => void;
}) {
  const { fields } = dataset;
  const measure = measureField(fields, config);
  const groupable = groupableFields(fields);
  const usesTime = [config.groupBy, config.splitBy].some((id) =>
    fields.some((field) => field.id === id && isTimeField(field) && field.type !== 'year'));
  const selectClass = INPUT_BASE_CLASS;

  return (
    <div className="flex flex-wrap items-end gap-3 text-xs text-slate-500">
      <label className="space-y-1">
        <span className="block">看什麼</span>
        <select
          className={selectClass}
          value={config.measure}
          onChange={(event) => {
            const next = fields.find((field) => field.id === event.target.value) ?? null;
            onChange({ measure: event.target.value, aggregation: defaultAggregation(next) });
          }}
        >
          {visibleFields(fields).filter(isNumericField).map((field) => (
            <option key={field.id} value={field.id}>
              {fieldTitle(field)}
            </option>
          ))}
          <option value={STATS_COUNT_MEASURE}>資料筆數</option>
        </select>
      </label>
      {measure && !isRatioField(measure) && (
        <label className="space-y-1">
          <span className="block">怎麼算</span>
          <select
            className={selectClass}
            value={config.aggregation}
            onChange={(event) => onChange({ aggregation: event.target.value as StatsAggregation })}
          >
            {STATS_AGGREGATIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="space-y-1">
        <span className="block">依什麼分</span>
        <select
          className={selectClass}
          value={config.groupBy}
          onChange={(event) =>
            onChange({
              groupBy: event.target.value,
              splitBy: config.splitBy === event.target.value ? null : config.splitBy,
            })}
        >
          {groupable.map((field) => (
            <option key={field.id} value={field.id}>
              {field.name}
            </option>
          ))}
        </select>
      </label>
      {usesTime && (
        <label className="space-y-1">
          <span className="block">時間單位</span>
          <select
            className={selectClass}
            value={config.timeUnit}
            onChange={(event) => onChange({ timeUnit: event.target.value as StatsTimeUnit })}
          >
            {STATS_TIME_UNITS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {groupable.length > 1 && (
        <label className="space-y-1">
          <span className="block">表格再橫向分</span>
          <select
            className={selectClass}
            value={config.splitBy ?? ''}
            onChange={(event) => onChange({ splitBy: event.target.value || null })}
          >
            <option value="">不分</option>
            {groupable
              .filter((field) => field.id !== config.groupBy)
              .map((field) => (
                <option key={field.id} value={field.id}>
                  {field.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** 重點數字：依時間分時列最新一期與前一期，最後是全部。 */
function StatsSummary({ stats, formatValue }: { stats: StatsResult; formatValue: (value: number | null) => string }) {
  const periods = stats.isTimeline
    ? stats.rows.filter((row) => row.key !== BLANK_GROUP.key && row.total !== null).slice(-2).reverse()
    : [];
  const tiles = [
    ...periods.map((row, index) => ({ label: `${index === 0 ? '最新' : '前一次'}：${row.label}`, value: row.total })),
    { label: '全部', value: stats.grandTotal },
  ];
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      {tiles.map((tile) => (
        <div key={tile.label}>
          <dt className="text-xs text-slate-500">{tile.label}</dt>
          <dd className="text-2xl font-semibold text-slate-800">{formatValue(tile.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatsTable({
  dataset,
  config,
  stats,
  formatValue,
}: {
  dataset: Dataset;
  config: StatsConfig;
  stats: StatsResult;
  formatValue: (value: number | null) => string;
}) {
  const groupName = dataset.fields.find((field) => field.id === config.groupBy)?.name;
  const measure = measureField(dataset.fields, config);
  const numberClass = 'whitespace-nowrap px-3 py-2 text-right tabular-nums';
  // 表很寬時左邊第一欄固定，捲到右邊還看得出是哪一列。
  const stickyClass = 'sticky left-0 whitespace-nowrap px-3 py-2 text-left';
  return (
    <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-sm text-slate-800">
        <thead className="text-slate-600">
          <tr>
            <th className={`${stickyClass} top-0 z-10 bg-slate-50 font-medium`}>{groupName}</th>
            {stats.columns.map((column) => (
              <th key={column.key} className={`${numberClass} sticky top-0 bg-slate-50 font-medium`}>
                {column.label}
              </th>
            ))}
            <th className={`${numberClass} sticky top-0 bg-slate-50 font-medium`}>
              {stats.columns.length > 0 ? '全部' : measure ? fieldTitle(measure) : '資料筆數'}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {stats.rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={`${stickyClass} bg-white font-normal`}>{row.label}</th>
              {row.cells.map((cell, index) => (
                <td key={stats.columns[index].key} className={numberClass}>{formatValue(cell)}</td>
              ))}
              <td className={`${numberClass} font-medium`}>{formatValue(row.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-slate-300 font-medium">
          <tr>
            <th scope="row" className={`${stickyClass} bg-slate-50 font-medium`}>全部</th>
            {stats.columnTotals.map((total, index) => (
              <td key={stats.columns[index].key} className={`${numberClass} bg-slate-50`}>{formatValue(total)}</td>
            ))}
            <td className={`${numberClass} bg-slate-50`}>{formatValue(stats.grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
