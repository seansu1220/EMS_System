/** Excel 產檔的共用部分（檔名、欄寬、分頁）。在瀏覽器產檔，套件按下載時才載入。 */
export type SheetCell = string | number | null;

/** 檔名與分頁名稱不能用的字元換成底線。 */
const safeName = (text: string) => text.replace(/[\\/:*?"<>|[\]]/g, '_').trim();

const todayText = () => {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
};

/** 欄寬：取最長內容，中文字算兩格。 */
function columnWidths(rows: readonly SheetCell[][]): { wch: number }[] {
  const widthOf = (cell: SheetCell) => [...String(cell ?? '')].reduce((sum, char) => sum + (char > '\u00ff' ? 2 : 1), 0);
  return rows[0].map((_unused, column) => ({
    wch: Math.min(50, Math.max(8, ...rows.map((row) => widthOf(row[column]))) + 2),
  }));
}

export interface SheetContent {
  name: string;
  /** 第一列是欄名，每列一樣寬。 */
  rows: SheetCell[][];
  /** 寫在表格下方的說明，一則一列。 */
  notes?: string[];
}

/** Excel 分頁名稱上限 31 字、不能重複。 */
function uniqueSheetName(name: string, used: Set<string>): string {
  const base = safeName(name).slice(0, 28) || '工作表';
  let candidate = base;
  for (let suffix = 2; used.has(candidate); suffix += 1) candidate = `${base}_${suffix}`;
  used.add(candidate);
  return candidate;
}

export async function saveWorkbook(fileName: string, contents: readonly SheetContent[]): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  for (const { name, rows, notes = [] } of contents) {
    const sheet = XLSX.utils.aoa_to_sheet([...rows, ...(notes.length > 0 ? [[], ...notes.map((note) => [note])] : [])]);
    sheet['!cols'] = columnWidths(rows);
    sheet['!autofilter'] = {
      ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }),
    };
    XLSX.utils.book_append_sheet(workbook, sheet, uniqueSheetName(name, usedNames));
  }
  XLSX.writeFile(workbook, `${safeName(fileName)}_${todayText()}.xlsx`, { compression: true });
}

/** 寫在表格下方的匯出時間：日後看到這份檔案，知道是什麼時候的數字。 */
export const exportTimeNote = () => `匯出時間：${new Date().toLocaleString('zh-TW', { hour12: false })}`;
