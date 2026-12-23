/** 篩選列：年度、各個選項欄位、關鍵字。資料、統計、下載共用同一個篩選結果。 */
import { ROC_YEAR_OFFSET } from '../../config/constants';
import { EMPTY_FILTER, choiceFields, choicesOf, yearsInRecords } from '../../lib/datasetStats';
import type { DatasetField, DatasetRecord, RecordFilter } from '../../types/dataset';
import { INPUT_BASE_CLASS } from '../ui';

export function DatasetFilterBar({
  fields,
  records,
  filter,
  matchedCount,
  onChange,
}: {
  fields: readonly DatasetField[];
  records: readonly DatasetRecord[];
  filter: RecordFilter;
  matchedCount: number;
  onChange: (filter: RecordFilter) => void;
}) {
  const years = yearsInRecords(fields, records);
  const isFiltered = filter.searchText !== '' || filter.year !== '' || Object.values(filter.choices).some(Boolean);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {years.length > 0 && (
        <select
          aria-label="年度"
          className={INPUT_BASE_CLASS}
          value={filter.year}
          onChange={(event) => onChange({ ...filter, year: event.target.value })}
        >
          <option value="">全部年度</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {Number(year) - ROC_YEAR_OFFSET} 年
            </option>
          ))}
        </select>
      )}
      {choiceFields(fields).map((field) => (
        <select
          key={field.id}
          aria-label={field.name}
          className={`${INPUT_BASE_CLASS} max-w-48`}
          value={filter.choices[field.id] ?? ''}
          onChange={(event) =>
            onChange({ ...filter, choices: { ...filter.choices, [field.id]: event.target.value } })}
        >
          <option value="">{field.name}：全部</option>
          {choicesOf(field, records).map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      ))}
      <input
        type="search"
        aria-label="搜尋資料"
        placeholder="搜尋…"
        className={`${INPUT_BASE_CLASS} w-40`}
        value={filter.searchText}
        onChange={(event) => onChange({ ...filter, searchText: event.target.value })}
      />
      <span className="text-sm text-slate-500">
        {isFiltered ? `${matchedCount}／${records.length} 筆` : `${records.length} 筆`}
      </span>
      {isFiltered && (
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
          onClick={() => onChange(EMPTY_FILTER)}
        >
          清除篩選
        </button>
      )}
    </div>
  );
}
