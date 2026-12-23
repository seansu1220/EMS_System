/**
 * 總表：一列一個項目、一欄一期，最右邊是整段期間。
 * 登錄模式固定以月分欄，每一格都能直接打字，離開格子就存；也能從 Excel 貼上一整塊。
 */
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { STATS_AGGREGATIONS } from '../../config/datasets';
import {
  buildPeriodReport,
  missingMonthsNote,
  planMonthWrites,
  recordsOfMonth,
} from '../../lib/datasetReport';
import { splitClipboardCells } from '../../lib/datasetPaste';
import {
  cellToInputText,
  createField,
  fieldTitle,
  formatFieldNumber,
  parseCellText,
  validateFields,
} from '../../lib/datasetValue';
import { saveMonthWrites, updateDataset } from '../../services/datasetService';
import type { AppUser } from '../../types/user';
import type {
  Dataset,
  DatasetField,
  DatasetRecord,
  PeriodRange,
  PeriodReport,
  ReportCell,
  ReportColumn,
  ReportEdit,
  ReportUnit,
} from '../../types/dataset';
import { Button, INPUT_BASE_CLASS } from '../ui';

export function PeriodReportTable({
  dataset,
  records,
  allRecords,
  range,
  unit,
  editing,
  user,
}: {
  dataset: Dataset;
  /** 已經篩選過的資料。 */
  records: readonly DatasetRecord[];
  /** 整張表的資料；登錄時要靠它判斷那個月是不是已經有一筆。 */
  allRecords: readonly DatasetRecord[];
  range: PeriodRange;
  unit: ReportUnit;
  editing: boolean;
  user: AppUser;
}) {
  const { fields } = dataset;
  const scrollRef = useRef<HTMLDivElement>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const report = buildPeriodReport(fields, editing ? allRecords : records, range, editing ? 'month' : unit);
  const columnCount = report?.columns.length ?? 0;

  const focusColumn = report ? columnToFocus(report, editing) : 0;

  // 欄位多到要捲動時，先停在最近有記的那一期（登錄時多露出下一個月），不必自己找。
  useEffect(() => {
    const frame = scrollRef.current;
    const headers = frame?.querySelector('tr')?.cells;
    const target = headers?.[focusColumn + 1];
    const whole = headers?.[headers.length - 1];
    if (frame && target && whole) {
      frame.scrollLeft = target.offsetLeft + target.offsetWidth - (frame.clientWidth - whole.offsetWidth);
    }
    // 只在切換期間、單位或登錄時定位；存檔後不跟著跳，免得正在填的格子跑掉。
  }, [columnCount, editing, range.start, range.end]);

  // 重新開始登錄時，清掉上一次留下的訊息。
  useEffect(() => {
    if (editing) setMessage(null);
  }, [editing]);

  if (!report) return null;

  /** 存檔，一次只送一筆，填得再快也照順序；成功回傳 true。 */
  async function save(edits: readonly ReportEdit[], doneText: string): Promise<boolean> {
    if (edits.length === 0) return true;
    setMessage({ tone: 'ok', text: '儲存中…' });
    const saving = saveQueueRef.current.then(() =>
      saveMonthWrites(dataset.id, planMonthWrites(fields, allRecords, edits), user));
    saveQueueRef.current = saving.catch(() => undefined);
    try {
      await saving;
      // 等待期間若別格出了錯，留著那則錯誤，不要被「已儲存」蓋掉。
      setMessage((current) => (current?.tone === 'error' ? current : { tone: 'ok', text: doneText }));
      return true;
    } catch (error) {
      setMessage({ tone: 'error', text: (error as Error).message });
      return false;
    }
  }

  async function commitCell(field: DatasetField, column: ReportColumn, text: string): Promise<boolean> {
    const { value, invalid } = parseCellText(field, text);
    if (invalid) {
      setMessage({ tone: 'error', text: `「${field.name}」${column.label} 看不懂「${text}」，這一格還沒存。` });
      return false;
    }
    return save([{ month: column.key, fieldId: field.id, value }], '已儲存。');
  }

  /** 從 Excel 貼上一塊：以目前這格為左上角往右、往下填；空白的格子不動原本的數字。 */
  function pasteBlock(text: string, rowIndex: number, columnIndex: number) {
    if (!report) return;
    const edits: ReportEdit[] = [];
    let skipped = 0;
    splitClipboardCells(text).forEach((cells, rowOffset) => {
      cells.forEach((cell, columnOffset) => {
        if (cell === '') return;
        const field = report.rows[rowIndex + rowOffset]?.field;
        const column = report.columns[columnIndex + columnOffset];
        // 自動計算的列系統自己會算，貼到的內容略過即可，不算失敗。
        if (field?.type === 'computed') return;
        const parsed = field && column ? parseCellText(field, cell) : null;
        if (!parsed || parsed.invalid) skipped += 1;
        else edits.push({ month: column.key, fieldId: field.id, value: parsed.value });
      });
    });
    if (edits.length === 0) {
      setMessage({ tone: 'error', text: '貼上的內容沒有可以填的數字，請只複製數字的部分。' });
      return;
    }
    const skippedText = skipped > 0 ? `，另有 ${skipped} 格看不懂或超出表格，沒有填入` : '';
    void save(edits, `已填入 ${edits.length} 格${skippedText}。`);
  }

  return (
    <div className="space-y-2">
      <div ref={scrollRef} className="relative overflow-x-auto">
        <table className="w-full text-sm text-slate-800">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="sticky left-0 z-10 bg-white py-2 pr-3 text-left font-medium">項目</th>
              {report.columns.map((column) => (
                <th key={column.key} className="whitespace-nowrap px-2 py-2 text-right font-medium">{column.label}</th>
              ))}
              <th className="sticky right-0 z-10 whitespace-nowrap bg-slate-50 px-3 py-2 text-right font-semibold text-slate-700">
                整段期間
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {report.rows.map(({ field, cells, total }, rowIndex) => (
              <tr key={field.id}>
                <th scope="row" className="sticky left-0 z-10 min-w-28 max-w-48 bg-white py-2 pr-3 text-left font-medium">
                  {fieldTitle(field)}
                  <AggregationTag field={field} />
                </th>
                {cells.map((cell, columnIndex) => {
                  const column = report.columns[columnIndex];
                  if (editing && field.type === 'number') {
                    const monthRecords = recordsOfMonth(fields, allRecords, column.key);
                    if (monthRecords.length <= 1) {
                      const savedText = monthRecords[0] ? cellToInputText(field, monthRecords[0].values) : '';
                      return (
                        <td key={column.key} className="px-0.5 py-1 text-right">
                          <ReportCellInput
                            // 存好的值變了（自己存的、別人改的、貼上的）就換成新的輸入框。
                            key={savedText}
                            label={`${field.name} ${column.label}`}
                            savedText={savedText}
                            onCommit={(text) => commitCell(field, column, text)}
                            onPasteBlock={(text) => pasteBlock(text, rowIndex, columnIndex)}
                          />
                        </td>
                      );
                    }
                  }
                  return <ValueCell key={column.key} dataset={dataset} field={field} cell={cell} column={column} />;
                })}
                <ValueCell dataset={dataset} field={field} cell={total} column={report.whole} strong />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">
            填完按 Enter 往下、Tab 往右，離開格子就存好了。也可以從 Excel 複製一整塊數字，點左上角那一格貼上。
          </p>
          <AddReportItem dataset={dataset} onMessage={setMessage} />
        </div>
      )}
      {message && (editing || message.tone === 'error') && (
        <p role="status" className={`text-sm ${message.tone === 'error' ? 'text-red-600' : 'text-green-700'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/** 捲動時要露出的那一欄：最近有記的一期；登錄時是它的下一個月。都沒記過就是最後一欄。 */
function columnToFocus(report: PeriodReport, editing: boolean): number {
  const lastIndex = report.columns.length - 1;
  const lastRecorded = report.columns.reduce(
    (found, _, index) => (report.rows.some(({ cells }) => cells[index]?.value != null) ? index : found),
    -1,
  );
  if (lastRecorded === -1) return lastIndex;
  return editing ? Math.min(lastRecorded + 1, lastIndex) : lastRecorded;
}

/** 不是合計的項目，在名稱旁註明怎麼合併，避免把平均看成總數。 */
function AggregationTag({ field }: { field: DatasetField }) {
  if (field.type !== 'number' || field.aggregation === 'sum') return null;
  const label = STATS_AGGREGATIONS.find((option) => option.value === field.aggregation)?.label;
  return <span className="ml-1 whitespace-nowrap text-xs font-normal text-slate-400">取{label}</span>;
}

function ValueCell({
  dataset,
  field,
  cell,
  column,
  strong = false,
}: {
  dataset: Dataset;
  field: DatasetField;
  cell: ReportCell;
  column: ReportColumn;
  strong?: boolean;
}) {
  const note = missingMonthsNote(dataset.fields, cell, column);
  return (
    <td className={`whitespace-nowrap py-2 text-right tabular-nums ${strong ? 'sticky right-0 z-10 bg-slate-50 px-3 text-base font-semibold' : 'px-2'}`}>
      {cell.value === null
        ? <span className="text-slate-300">—</span>
        : formatFieldNumber(field, cell.value, field.aggregation === 'average')}
      {note && (
        <span className="block text-xs font-normal text-slate-500" title="這段期間只有部分月份有記">{note}</span>
      )}
    </td>
  );
}

/** 一格輸入框：Enter 存檔並往下一列，Esc 還原，貼上多格交給外層展開。 */
function ReportCellInput({
  label,
  savedText,
  onCommit,
  onPasteBlock,
}: {
  label: string;
  savedText: string;
  /** 看不懂或沒存成功時回傳 false，輸入框標紅、內容留著。 */
  onCommit: (text: string) => Promise<boolean>;
  onPasteBlock: (text: string) => void;
}) {
  const [text, setText] = useState(savedText);
  const [invalid, setInvalid] = useState(false);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setText(savedText);
      setInvalid(false);
      return;
    }
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    // 往下找同一欄的下一個輸入框（中間可能隔著自動計算的列）；最後一列就離開格子。
    const cell = event.currentTarget.closest('td');
    const columnIndex = cell?.cellIndex ?? -1;
    let row = cell?.parentElement?.nextElementSibling as HTMLTableRowElement | null | undefined;
    while (row && !row.cells[columnIndex]?.querySelector('input')) {
      row = row.nextElementSibling as HTMLTableRowElement | null;
    }
    const next = row?.cells[columnIndex]?.querySelector('input');
    if (next) next.focus();
    else event.currentTarget.blur();
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text');
    // 只複製一格時 Excel 結尾也會帶換行，那種照一般貼上處理。
    if (!/[\t\n]/.test(pasted.trim())) return;
    event.preventDefault();
    onPasteBlock(pasted);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      aria-invalid={invalid}
      className={`w-14 rounded border px-1.5 py-1 text-right text-sm tabular-nums focus:border-slate-600 focus:outline-none ${
        invalid ? 'border-red-500 bg-red-50' : 'border-slate-300 bg-white'
      }`}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        setInvalid(false);
      }}
      onFocus={(event) => event.target.select()}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      onBlur={async () => {
        if (text.trim() !== savedText) setInvalid(!(await onCommit(text)));
      }}
    />
  );
}

/** 在總表下面直接加一個新項目，不必跑去欄位設定。 */
function AddReportItem({
  dataset,
  onMessage,
}: {
  dataset: Dataset;
  onMessage: (message: { tone: 'error' | 'ok'; text: string }) => void;
}) {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleAdd() {
    const field = { ...createField('number', name.trim()), unit: unit.trim() };
    const fields = [...dataset.fields, field.unit === '%' ? { ...field, aggregation: 'average' as const } : field];
    const problem = name.trim() ? validateFields(fields) : '請輸入新項目的名稱。';
    if (problem) {
      onMessage({ tone: 'error', text: problem });
      return;
    }
    setBusy(true);
    try {
      await updateDataset(dataset.id, { fields });
      onMessage({ tone: 'ok', text: `已加入「${field.name}」。` });
      setName('');
      setUnit('');
    } catch (error) {
      onMessage({ tone: 'error', text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void handleAdd();
      }}
    >
      <input
        type="text"
        aria-label="新項目名稱"
        placeholder="新項目，例如：氣管內管件數"
        className={`${INPUT_BASE_CLASS} w-60`}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <input
        type="text"
        aria-label="新項目單位"
        placeholder="單位"
        className={`${INPUT_BASE_CLASS} w-20`}
        value={unit}
        onChange={(event) => setUnit(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={busy}>＋ 加項目</Button>
    </form>
  );
}
