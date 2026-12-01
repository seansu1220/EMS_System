/**
 * 第一階段「未結案清單」的 Excel 下載（v1.41，使用者 2026-12-01 指定）。不依賴 React。
 *
 * 在瀏覽器裡直接產檔：清單全取自雲端的解鎖工單、不含病患資料，不必等救護科電腦。
 * 產 Excel 的套件（SheetJS）按下載時才載入，平常開頁面不必多下載這一包。
 * 要列哪幾件、每一格寫什麼在 `lib/openRevisionLogic`，這裡只負責排版與存檔。
 */
import type { DateRange, OpenRevisionCase } from '../types/revisionCheck';
import {
  OPEN_REVISION_COLUMNS,
  buildOpenRevisionRows,
  openRevisionColumnWidths,
  openRevisionFileName,
} from '../lib/openRevisionLogic';

/** 分頁名稱。 */
const SHEET_NAME = '未結案';

/**
 * 產出未結案清單並下載。版面：第 1 列大標（跨欄合併）、第 2 列欄名（開篩選）、第 3 列起一件一列。
 *
 * @throws 產檔或下載失敗時（訊息註明發生位置）
 */
export async function downloadOpenRevisionWorkbook(cases: readonly OpenRevisionCase[], range: DateRange): Promise<void> {
  try {
    const XLSX = await import('xlsx');
    const rows = buildOpenRevisionRows(cases);
    const lastColumn = OPEN_REVISION_COLUMNS.length - 1;
    const title = `解鎖後未結案（${range.start} ~ ${range.end}，依解鎖時間；共 ${cases.length} 件）`;
    // TEMSIS 一律當文字寫入（aoa_to_sheet 對字串不會轉數字），22 碼才不會被 Excel 變成科學記號。
    const sheet = XLSX.utils.aoa_to_sheet([[title], [...OPEN_REVISION_COLUMNS], ...rows]);
    sheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastColumn } }];
    sheet['!cols'] = openRevisionColumnWidths(rows).map((width) => ({ wch: width }));
    sheet['!autofilter'] = {
      ref: XLSX.utils.encode_range({ s: { r: 1, c: 0 }, e: { r: 1 + rows.length, c: lastColumn } }),
    };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, SHEET_NAME);
    XLSX.writeFile(workbook, openRevisionFileName(range), { compression: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`未結案清單下載失敗（openRevisionExport.downloadOpenRevisionWorkbook）：${message}`);
  }
}
