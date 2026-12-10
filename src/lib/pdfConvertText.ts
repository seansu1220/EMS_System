/**
 * 純文字檔（.txt）→ 排好版的區塊；以及文字檔、CSV 共用的編碼判斷。
 */
import { PDF_CONVERT_CONFIG, PDF_TOOLS_CONFIG } from '../config/pdfTools';
import type { RasterSection } from '../types/pdfConvert';

/**
 * 文字位元組 → 字串：先當 UTF-8（有 BOM 也可以），不是合法的 UTF-8 就當 Big5
 * （台灣舊系統、Excel 另存的 CSV 常是 Big5，直接當 UTF-8 會變亂碼）。
 */
export function decodeTextBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('big5').decode(bytes);
  }
}

/** 在隔離 iframe 裡把文字排在 A4 直式頁面上（每一行一個區塊，換頁只會換在行與行之間）。 */
export function layoutTextDocument(bytes: Uint8Array, doc: Document): RasterSection[] {
  const { pointsPerCssPx, pageMarginPt, textFontFamily, textFontSizePt } = PDF_CONVERT_CONFIG;
  const [widthPt, heightPt] = PDF_TOOLS_CONFIG.a4Size;
  const marginPx = pageMarginPt / pointsPerCssPx;
  const section = doc.createElement('div');
  Object.assign(section.style, {
    boxSizing: 'border-box',
    width: `${widthPt / pointsPerCssPx}px`,
    padding: `${marginPx}px`,
    fontFamily: textFontFamily,
    fontSize: `${textFontSizePt}pt`,
    lineHeight: '1.5',
    background: '#ffffff',
  });
  for (const line of decodeTextBytes(bytes).replace(/\r\n?/g, '\n').split('\n')) {
    const row = doc.createElement('div');
    row.className = 'line';
    Object.assign(row.style, { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', minHeight: '1.5em' });
    row.textContent = line;
    section.appendChild(row);
  }
  doc.body.appendChild(section);
  return [
    {
      element: section,
      pageWidthPx: widthPt / pointsPerCssPx,
      pageHeightPx: heightPt / pointsPerCssPx,
      marginTopPx: marginPx,
      marginBottomPx: marginPx,
      pointsPerPx: pointsPerCssPx,
      breakSelector: 'div.line',
    },
  ];
}
