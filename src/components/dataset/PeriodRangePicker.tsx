/** 期間選單：近 12 個月、今年、去年、各年度、全部，或自訂起訖月。 */
import { RECENT_MONTHS } from '../../config/datasets';
import { ROC_YEAR_OFFSET } from '../../config/constants';
import type { RangeChoice } from '../../types/dataset';
import { INPUT_BASE_CLASS } from '../ui';
import { MonthInput } from './DatasetValueInput';

export function PeriodRangePicker({
  choice,
  years,
  allowAll,
  onChange,
}: {
  choice: RangeChoice;
  /** 可以直接選的西元年；今年、去年另有選項，會自動略過。 */
  years: readonly string[];
  allowAll: boolean;
  onChange: (choice: RangeChoice) => void;
}) {
  const thisYear = new Date().getFullYear();
  const olderYears = years.filter((year) => Number(year) !== thisYear && Number(year) !== thisYear - 1);
  // 選月份時「（月）」代表還沒選，維持原本的起訖。
  const changeCustom = (key: 'start' | 'end', month: string) => {
    if (month) onChange({ ...choice, custom: { ...choice.custom, [key]: month } });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="期間"
        className={INPUT_BASE_CLASS}
        value={choice.preset}
        onChange={(event) => onChange({ ...choice, preset: event.target.value })}
      >
        {allowAll && <option value="all">全部期間</option>}
        <option value="last12">近 {RECENT_MONTHS} 個月</option>
        <option value="thisYear">今年（{thisYear - ROC_YEAR_OFFSET} 年）</option>
        <option value="lastYear">去年（{thisYear - 1 - ROC_YEAR_OFFSET} 年）</option>
        {olderYears.map((year) => (
          <option key={year} value={`year:${year}`}>
            {Number(year) - ROC_YEAR_OFFSET} 年
          </option>
        ))}
        <option value="custom">自訂範圍…</option>
      </select>
      {choice.preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
          <div className="w-48">
            <MonthInput id="range-start" value={choice.custom.start} onChange={(month) => changeCustom('start', month)} />
          </div>
          到
          <div className="w-48">
            <MonthInput id="range-end" value={choice.custom.end} onChange={(month) => changeCustom('end', month)} />
          </div>
        </div>
      )}
    </div>
  );
}
