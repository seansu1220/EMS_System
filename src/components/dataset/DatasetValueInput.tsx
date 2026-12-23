/**
 * 一個欄位的輸入框，依欄位種類換成對應的輸入方式。
 * 對外一律是文字（月份 `YYYY-MM`、日期 `YYYY-MM-DD`、是／否），解讀交給 `lib/datasetValue`。
 */
import { useState } from 'react';
import { ROC_YEAR_OFFSET } from '../../config/constants';
import { MONTH_INPUT_YEARS_BACK } from '../../config/datasets';
import { formatPeriod, parseDateText, parseMonthText, parseYearText } from '../../lib/datasetValue';
import type { DatasetField } from '../../types/dataset';
import { INPUT_CLASS } from '../ui';

const MONTHS = Array.from({ length: 12 }, (_unused, index) => String(index + 1).padStart(2, '0'));
/** 選項下拉選單裡「自己輸入」的值（用不可能是選項內容的字元）。 */
const CUSTOM_CHOICE = '\u0000custom';

interface ValueInputProps {
  id: string;
  field: DatasetField;
  value: string;
  onChange: (value: string) => void;
  /** 選項欄的選擇（含資料裡出現過的）。 */
  choices: readonly string[];
}

export function DatasetValueInput({ id, field, value, onChange, choices }: ValueInputProps) {
  switch (field.type) {
    case 'month':
      return <MonthInput id={id} value={value} onChange={onChange} />;
    case 'year':
      return <YearInput id={id} value={value} onChange={onChange} />;
    case 'date': {
      const parsed = parseDateText(value);
      return (
        <>
          <input
            id={id}
            type="date"
            className={INPUT_CLASS}
            value={parsed ?? ''}
            onChange={(event) => onChange(event.target.value)}
          />
          {parsed && <p className="mt-1 text-xs text-slate-400">民國 {formatPeriod(parsed)}</p>}
        </>
      );
    }
    case 'boolean':
      return (
        <select id={id} className={INPUT_CLASS} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">（不填）</option>
          <option value="是">是</option>
          <option value="否">否</option>
        </select>
      );
    case 'select':
      return <ChoiceInput id={id} value={value} onChange={onChange} choices={choices} />;
    case 'number':
      return (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className={INPUT_CLASS}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          {field.unit && <span className="shrink-0 text-sm text-slate-500">{field.unit}</span>}
        </div>
      );
    default:
      return (
        <textarea
          id={id}
          rows={1}
          className={`${INPUT_CLASS} resize-y`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }
}

/** 年度選單的西元年（新到舊，含明年）；目前的值不在裡面時補上。 */
function yearOptions(current: string): string[] {
  const thisYear = new Date().getFullYear();
  const recent = Array.from({ length: MONTH_INPUT_YEARS_BACK + 2 }, (_unused, index) => String(thisYear + 1 - index));
  return current === '' || recent.includes(current) ? recent : [...recent, current];
}

function YearInput({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const year = parseYearText(value) ?? '';
  return (
    <select id={id} className={INPUT_CLASS} value={year} onChange={(event) => onChange(event.target.value)}>
      <option value="">（不填）</option>
      {yearOptions(year).map((each) => (
        <option key={each} value={each}>
          {Number(each) - ROC_YEAR_OFFSET} 年
        </option>
      ))}
    </select>
  );
}

/** 民國年＋月份兩個下拉選單（瀏覽器內建的月份選擇器不支援民國年，部分瀏覽器也沒有）。 */
export function MonthInput({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const parsed = parseMonthText(value);
  // 月份還沒選時，先記住選到的年。
  const [pendingYear, setPendingYear] = useState(() => String(new Date().getFullYear()));
  const year = parsed?.slice(0, 4) ?? pendingYear;
  const month = parsed?.slice(5) ?? '';

  return (
    <div className="flex gap-2">
      <select
        id={id}
        aria-label="民國年"
        className={`${INPUT_CLASS} bg-white text-slate-800`}
        value={year}
        onChange={(event) => {
          setPendingYear(event.target.value);
          if (month) onChange(`${event.target.value}-${month}`);
        }}
      >
        {yearOptions(year).map((each) => (
          <option key={each} value={each}>
            {Number(each) - ROC_YEAR_OFFSET} 年
          </option>
        ))}
      </select>
      <select
        aria-label="月"
        className={`${INPUT_CLASS} bg-white text-slate-800`}
        value={month}
        onChange={(event) => {
          setPendingYear(year);
          onChange(event.target.value ? `${year}-${event.target.value}` : '');
        }}
      >
        <option value="">（月）</option>
        {MONTHS.map((each) => (
          <option key={each} value={each}>
            {Number(each)} 月
          </option>
        ))}
      </select>
    </div>
  );
}

/** 選項下拉選單，最後一項可以直接輸入清單沒有的內容。 */
function ChoiceInput({
  id,
  value,
  onChange,
  choices,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  choices: readonly string[];
}) {
  const [isCustom, setIsCustom] = useState(false);
  if (isCustom) {
    return (
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          autoFocus
          placeholder="輸入新的選項"
          className={INPUT_CLASS}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="shrink-0 rounded-lg px-2 text-sm text-slate-600 hover:bg-slate-100"
          onClick={() => {
            setIsCustom(false);
            onChange('');
          }}
        >
          選清單
        </button>
      </div>
    );
  }
  const options = value && !choices.includes(value) ? [...choices, value] : choices;
  return (
    <select
      id={id}
      className={INPUT_CLASS}
      value={value}
      onChange={(event) => {
        const custom = event.target.value === CUSTOM_CHOICE;
        setIsCustom(custom);
        onChange(custom ? '' : event.target.value);
      }}
    >
      <option value="">（不填）</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
      <option value={CUSTOM_CHOICE}>＋ 清單沒有，自己輸入</option>
    </select>
  );
}
