/** 貼上 Excel 內容的輸入區，並說明讀到什麼、略過什麼（建表與加入既有表共用）。 */
import type { PastedTable } from '../../types/dataset';
import { DATASET_LIMITS } from '../../config/datasets';
import { TEXTAREA_CLASS } from '../ui';

export function PasteArea({
  text,
  hasHeader,
  table,
  onChange,
}: {
  text: string;
  hasHeader: boolean;
  table: PastedTable | null;
  onChange: (text: string, hasHeader: boolean) => void;
}) {
  const skipped = table === null ? [] : [
    ...(table.skippedTitleRows > 0 ? [`上面 ${table.skippedTitleRows} 列標題`] : []),
    ...(table.skippedTotalRows > 0 ? [`${table.skippedTotalRows} 列合計`] : []),
  ];
  return (
    <div className="space-y-2">
      <textarea
        aria-label="貼上 Excel 內容"
        rows={text ? 4 : 6}
        className={`${TEXTAREA_CLASS} whitespace-pre font-mono text-xs`}
        placeholder="在 Excel 選取表格（連同欄名那一列）→ 複製 → 在這裡貼上"
        value={text}
        onChange={(event) => onChange(event.target.value, hasHeader)}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={hasHeader}
            onChange={(event) => onChange(text, event.target.checked)}
          />
          第一列是欄名
        </label>
        {table && (
          <span>
            讀到 {table.rows.length} 筆、{table.headers.length} 欄
            {skipped.length > 0 && `，已略過${skipped.join('、')}`}
          </span>
        )}
      </div>
      {table && table.rows.length > DATASET_LIMITS.maxPasteRows && (
        <p className="text-sm text-red-600">一次最多 {DATASET_LIMITS.maxPasteRows} 筆，請分次貼上。</p>
      )}
      <p className="text-xs text-slate-400">資料會存到雲端，請不要放病患姓名、身分證字號、地址、電話等個資。</p>
    </div>
  );
}
