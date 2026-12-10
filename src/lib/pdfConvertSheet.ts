/**
 * Excel → 排好版的區塊：每個工作表一個區塊，表格太寬就縮小塞進頁寬（跟 Excel「所有欄放在一頁」一樣），
 * 比直式頁面寬時自動改橫式；往下太長就在表格列之間換頁。
 */
import { PDF_CONVERT_CONFIG, PDF_TOOLS_CONFIG, SHEET_CONVERT_CONFIG } from '../config/pdfTools';
import type { RasterSection, SheetGrid, SheetGridCell } from '../types/pdfConvert';
import { buildSheetGrid, isEmptyGrid } from './pdfConvertSheetGrid';
import { readWorkbook } from './pdfConvertSheetRead';

/** 頁面配置：方向、縮放比例，與換算成區塊內 CSS px 的尺寸。 */
export interface SheetPageLayout {
  pageWidthPx: number;
  pageHeightPx: number;
  marginPx: number;
  pointsPerPx: number;
}

/** 依表格自然寬度決定直式／橫式與縮放（純函式）。 */
export function sheetPageLayout(naturalWidthPx: number, orientation: SheetGrid['orientation']): SheetPageLayout {
  const { pointsPerCssPx, pageMarginPt } = PDF_CONVERT_CONFIG;
  const [shortPt, longPt] = PDF_TOOLS_CONFIG.a4Size;
  const portraitPrintablePx = (shortPt - pageMarginPt * 2) / pointsPerCssPx;
  const landscape = orientation === 'landscape' || naturalWidthPx > portraitPrintablePx;
  const [widthPt, heightPt] = landscape ? [longPt, shortPt] : [shortPt, longPt];
  const printablePx = (widthPt - pageMarginPt * 2) / pointsPerCssPx;
  const fit = Math.min(1, printablePx / Math.max(naturalWidthPx, 1));
  const pxPerPt = 1 / pointsPerCssPx / fit;
  return { pageWidthPx: widthPt * pxPerPt, pageHeightPx: heightPt * pxPerPt, marginPx: pageMarginPt * pxPerPt, pointsPerPx: pointsPerCssPx * fit };
}

/** 一格的 CSS（字型、顏色、對齊、框線）。 */
function applyCellStyle(td: HTMLTableCellElement, cell: SheetGridCell, showGridlines: boolean): void {
  const { style } = cell;
  const gridline = `1px solid ${SHEET_CONVERT_CONFIG.gridlineColor}`;
  const decorations = [style.underline ? 'underline' : '', style.strike ? 'line-through' : ''].filter(Boolean).join(' ');
  Object.assign(td.style, {
    padding: `1px 3px 1px ${3 + (style.indent ?? 0) * SHEET_CONVERT_CONFIG.indentPx}px`,
    fontFamily: style.fontName ? `"${style.fontName}", ${SHEET_CONVERT_CONFIG.defaultFontFamily}` : SHEET_CONVERT_CONFIG.defaultFontFamily,
    fontSize: `${style.fontSize ?? SHEET_CONVERT_CONFIG.defaultFontSizePt}pt`,
    fontWeight: style.bold ? 'bold' : 'normal',
    fontStyle: style.italic ? 'italic' : 'normal',
    textDecoration: decorations || 'none',
    color: style.color ?? '#000000',
    backgroundColor: style.fill ?? 'transparent',
    textAlign: style.hAlign ?? (cell.isNumber ? 'right' : 'left'),
    verticalAlign: style.vAlign ?? 'bottom',
    whiteSpace: style.wrap ? 'pre-wrap' : 'pre',
    overflowWrap: style.wrap ? 'anywhere' : 'normal',
    overflow: cell.overflow ? 'visible' : 'hidden',
    lineHeight: '1.25',
    borderTop: style.borders?.top ?? (showGridlines ? gridline : 'none'),
    borderRight: style.borders?.right ?? (showGridlines ? gridline : 'none'),
    borderBottom: style.borders?.bottom ?? (showGridlines ? gridline : 'none'),
    borderLeft: style.borders?.left ?? (showGridlines ? gridline : 'none'),
  });
}

function buildTable(doc: Document, grid: SheetGrid, widthPx: number): HTMLTableElement {
  const table = doc.createElement('table');
  Object.assign(table.style, { borderCollapse: 'collapse', tableLayout: 'fixed', width: `${widthPx}px` });
  const colgroup = doc.createElement('colgroup');
  grid.columnWidthsPx.forEach((width) => {
    const col = doc.createElement('col');
    col.style.width = `${width}px`;
    colgroup.appendChild(col);
  });
  const body = doc.createElement('tbody');
  for (const row of grid.rows) {
    const tr = doc.createElement('tr');
    // 表格的列高是「最小高度」：換行的內容仍會撐開，跟 Excel 自動列高接近。
    if (row.heightPx) tr.style.height = `${row.heightPx}px`;
    for (const cell of row.cells) {
      if (!cell) continue;
      const td = doc.createElement('td');
      if (cell.rowSpan > 1) td.rowSpan = cell.rowSpan;
      if (cell.colSpan > 1) td.colSpan = cell.colSpan;
      td.textContent = cell.text;
      applyCellStyle(td, cell, grid.showGridlines);
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
  table.append(colgroup, body);
  return table;
}

function layoutSheet(doc: Document, grid: SheetGrid): RasterSection {
  const naturalWidth = grid.columnWidthsPx.reduce((sum, width) => sum + width, 0);
  const layout = sheetPageLayout(naturalWidth, grid.orientation);
  const section = doc.createElement('div');
  Object.assign(section.style, {
    boxSizing: 'border-box',
    width: `${layout.pageWidthPx}px`,
    padding: `${layout.marginPx}px`,
    background: '#ffffff',
  });
  section.appendChild(buildTable(doc, grid, naturalWidth));
  doc.body.appendChild(section);
  return {
    element: section,
    pageWidthPx: layout.pageWidthPx,
    pageHeightPx: layout.pageHeightPx,
    marginTopPx: layout.marginPx,
    marginBottomPx: layout.marginPx,
    pointsPerPx: layout.pointsPerPx,
    breakSelector: 'tr',
  };
}

/** 在隔離 iframe 裡排好每個有內容、沒隱藏的工作表。 */
export async function layoutWorkbookDocument(bytes: Uint8Array, extension: string, fileName: string, doc: Document): Promise<RasterSection[]> {
  const grids = (await readWorkbook(bytes, extension, fileName)).map(buildSheetGrid).filter((grid) => !isEmptyGrid(grid));
  return grids.map((grid) => layoutSheet(doc, grid));
}
