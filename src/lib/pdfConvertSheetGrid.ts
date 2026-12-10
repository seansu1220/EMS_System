/**
 * Excel 轉 PDF 的純函式：顏色與框線換算、儲存格範圍解析、
 * 以及把「讀出來的工作表」整理成「要畫的表格」（排除隱藏欄列、算出合併後跨幾欄幾列）。
 * 不碰 DOM、不依賴試算表函式庫，可獨立測試。
 */
import { SHEET_CONVERT_CONFIG } from '../config/pdfTools';
import type { RawSheet, RawSheetCell, SheetGrid, SheetGridCell, SheetMerge } from '../types/pdfConvert';

/** Excel 的顏色寫法（ARGB 色碼，或佈景主題色＋深淺）。 */
export interface ExcelColorSpec {
  argb?: string;
  theme?: number;
  tint?: number;
}

const EMPTY_CELL: RawSheetCell = { text: '', isNumber: false, style: {} };

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex([red, green, blue]: [number, number, number]): string {
  return `#${[red, green, blue].map((part) => Math.round(Math.min(255, Math.max(0, part))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** Excel 的「深淺」：負數往黑調、正數往白調（以亮度計算，同 Excel 的 HLS 做法）。 */
export function applyTint(hex: string, tint: number): string {
  if (!tint) return hex.toUpperCase();
  const [red, green, blue] = hexToRgb(hex).map((part) => part / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const target = tint < 0 ? lightness * (1 + tint) : lightness * (1 - tint) + tint;
  // 依亮度變化等比例調整 RGB：亮度 0 或 1 時直接取黑／白。
  if (lightness === 0) return rgbToHex([target * 255, target * 255, target * 255]);
  const mix = (part: number) =>
    target <= lightness ? (part * target) / lightness : part + ((1 - part) * (target - lightness)) / (1 - lightness || 1);
  return rgbToHex([mix(red) * 255, mix(green) * 255, mix(blue) * 255]);
}

/** Excel 顏色 → CSS 色碼；看不懂的（例如舊式索引色）回傳 undefined，由呼叫端用預設色。 */
export function resolveExcelColor(color: ExcelColorSpec | undefined): string | undefined {
  if (!color) return undefined;
  if (color.argb && /^[0-9a-f]{8}$/i.test(color.argb)) return applyTint(`#${color.argb.slice(2)}`, color.tint ?? 0);
  if (color.argb && /^[0-9a-f]{6}$/i.test(color.argb)) return applyTint(`#${color.argb}`, color.tint ?? 0);
  const themeColor = color.theme === undefined ? undefined : SHEET_CONVERT_CONFIG.themeColors[color.theme];
  return themeColor ? applyTint(themeColor, color.tint ?? 0) : undefined;
}

/** Excel 框線 → CSS border；沒有框線回傳 undefined。 */
export function excelBorderCss(border: { style?: string; color?: ExcelColorSpec } | undefined): string | undefined {
  if (!border?.style) return undefined;
  const line = SHEET_CONVERT_CONFIG.borderStyles[border.style] ?? '1px solid';
  return `${line} ${resolveExcelColor(border.color) ?? '#000000'}`;
}

/** 欄名（A、B…AA）→ 0 起算的欄號。 */
function columnIndex(letters: string): number {
  return [...letters.toUpperCase()].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

/** 解析 `A1:H30`、`'工作表 1'!$A$1:$H$30`（多段時取第一段）→ 0 起算的範圍；看不懂回傳 null。 */
export function parseCellRange(text: string | undefined): SheetMerge | null {
  const match = text?.split(',')[0].match(/\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?\s*$/i);
  if (!match) return null;
  const [left, top] = [columnIndex(match[1]), Number(match[2]) - 1];
  const [right, bottom] = match[3] ? [columnIndex(match[3]), Number(match[4]) - 1] : [left, top];
  return { top: Math.min(top, bottom), left: Math.min(left, right), bottom: Math.max(top, bottom), right: Math.max(left, right) };
}

/** Excel 欄寬（字元數）→ px。 */
export function columnWidthPx(widthChars: number): number {
  return Math.round(widthChars * SHEET_CONVERT_CONFIG.charWidthPx + SHEET_CONVERT_CONFIG.columnPaddingPx);
}

/** 估計文字要幾個字元寬（中文等全形字算 2 個），CSV 這類沒有欄寬的檔案用來自動調欄寬。 */
export function estimateTextWidthChars(text: string): number {
  return Math.max(0, ...text.split('\n').map((line) => [...line].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e7f ? 2 : 1), 0)));
}

/** 範圍內（含頭含尾）沒被隱藏的索引。 */
function visibleIndexes(hidden: readonly boolean[], from: number, to: number): number[] {
  const result: number[] = [];
  for (let index = from; index <= to; index++) if (!hidden[index]) result.push(index);
  return result;
}

/** 合併儲存格換成可見座標：左上角那格要跨幾欄幾列、哪些格被蓋住。 */
function mapMerges(raw: RawSheet, rowPos: Map<number, number>, colPos: Map<number, number>) {
  const anchors = new Map<string, { merge: SheetMerge; rowSpan: number; colSpan: number }>();
  const covered = new Set<string>();
  for (const merge of raw.merges) {
    const rows = visibleIndexes(raw.rowHidden, merge.top, Math.min(merge.bottom, raw.rowCount - 1));
    const cols = visibleIndexes(raw.columnHidden, merge.left, Math.min(merge.right, raw.colCount - 1));
    if (rows.length === 0 || cols.length === 0) continue;
    rows.forEach((row) => cols.forEach((col) => covered.add(`${rowPos.get(row)},${colPos.get(col)}`)));
    const anchorKey = `${rowPos.get(rows[0])},${colPos.get(cols[0])}`;
    covered.delete(anchorKey);
    anchors.set(anchorKey, { merge, rowSpan: rows.length, colSpan: cols.length });
  }
  return { anchors, covered };
}

/** 合併格的框線：上、左取左上角那格，右取右上角，下取左下角（Excel 是依邊上的格子畫框）。 */
function mergedCell(raw: RawSheet, merge: SheetMerge): RawSheetCell {
  const master = raw.cells[merge.top]?.[merge.left] ?? EMPTY_CELL;
  const right = raw.cells[merge.top]?.[merge.right]?.style.borders?.right;
  const bottom = raw.cells[merge.bottom]?.[merge.left]?.style.borders?.bottom;
  const borders = { ...master.style.borders, ...(right ? { right } : {}), ...(bottom ? { bottom } : {}) };
  return { ...master, style: { ...master.style, borders } };
}

/** 沒換行、靠左的文字，右邊是空格時可以延伸過去（跟 Excel 畫面一樣）。 */
function markOverflow(cells: (SheetGridCell | null)[]): void {
  cells.forEach((cell, index) => {
    if (!cell || !cell.text || cell.isNumber || cell.style.wrap || cell.colSpan > 1) return;
    if (cell.style.hAlign && cell.style.hAlign !== 'left') return;
    const next = cells[index + 1];
    cell.overflow = next !== undefined && next !== null && next.text === '';
  });
}

/** 讀出來的工作表 → 要畫的表格（排除隱藏欄列、處理合併）。 */
export function buildSheetGrid(raw: RawSheet): SheetGrid {
  const rows = visibleIndexes(raw.rowHidden, 0, raw.rowCount - 1);
  const cols = visibleIndexes(raw.columnHidden, 0, raw.colCount - 1);
  const rowPos = new Map(rows.map((row, index) => [row, index]));
  const colPos = new Map(cols.map((col, index) => [col, index]));
  const { anchors, covered } = mapMerges(raw, rowPos, colPos);
  const gridRows = rows.map((row, rowIndex) => {
    const cells = cols.map((col, colIndex): SheetGridCell | null => {
      const key = `${rowIndex},${colIndex}`;
      if (covered.has(key)) return null;
      const anchor = anchors.get(key);
      const base = anchor ? mergedCell(raw, anchor.merge) : (raw.cells[row]?.[col] ?? EMPTY_CELL);
      return { ...base, rowSpan: anchor?.rowSpan ?? 1, colSpan: anchor?.colSpan ?? 1, overflow: false };
    });
    markOverflow(cells);
    return { heightPx: raw.rowHeightsPx[row] ?? null, cells };
  });
  return {
    name: raw.name,
    columnWidthsPx: cols.map((col) => raw.columnWidthsPx[col]),
    rows: gridRows,
    showGridlines: !raw.hasBorders,
    orientation: raw.orientation,
  };
}

/** 表格是不是空的（沒有任何文字、也沒有框線）。 */
export function isEmptyGrid(grid: SheetGrid): boolean {
  const hasBorder = (cell: SheetGridCell) => Object.values(cell.style.borders ?? {}).some(Boolean);
  return grid.rows.every((row) => row.cells.every((cell) => !cell || (!cell.text && !hasBorder(cell) && !cell.style.fill)));
}
