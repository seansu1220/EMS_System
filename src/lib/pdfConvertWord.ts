/**
 * Word（.docx）→ 排好版的區塊（docx-preview）。
 *
 * 依原檔的紙張大小與邊界排版；Word 存檔時會記下它自己在哪裡換頁（lastRenderedPageBreak），
 * 照那些位置換頁，頁數最接近原檔。字型不同造成一頁放不下時，再由分頁規劃切在段落或表格列之間。
 */
import { PDF_CONVERT_CONFIG } from '../config/pdfTools';
import type { RasterSection } from '../types/pdfConvert';
import { waitForLayout } from './pdfConvertRaster';

/** 拿掉 docx-preview 預設的頁面陰影與間距，頁面就是一張白紙。 */
const WORD_EXTRA_CSS = 'section.docx{box-shadow:none !important;margin:0 !important;background:#ffffff;}';

/** 可以斷頁的元素：段落、表格列、清單項目、圖片、標題。 */
const WORD_BREAK_SELECTOR = 'p, tr, li, img, h1, h2, h3, h4, h5, h6';

function pxOf(value: string): number {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 一節（一個 section.docx）→ 要轉的區塊；頁高取 docx-preview 設的最小高度（＝紙張高）。 */
function toRasterSection(element: HTMLElement): RasterSection {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  const width = element.getBoundingClientRect().width;
  const minHeight = pxOf(style?.minHeight ?? '');
  // 沒有紙張高度時（理論上不會）用 A4 比例。
  const pageHeight = minHeight > 0 ? minHeight : width * Math.SQRT2;
  return {
    element,
    pageWidthPx: width,
    pageHeightPx: pageHeight,
    marginTopPx: pxOf(style?.paddingTop ?? ''),
    marginBottomPx: pxOf(style?.paddingBottom ?? ''),
    pointsPerPx: PDF_CONVERT_CONFIG.pointsPerCssPx,
    breakSelector: WORD_BREAK_SELECTOR,
    repeatTopBand: true,
  };
}

/** 在隔離 iframe 裡排好 Word 檔，回傳每一節（每一頁）的區塊。 */
export async function layoutWordDocument(bytes: Uint8Array, fileName: string, doc: Document): Promise<RasterSection[]> {
  const { renderAsync } = await import('docx-preview');
  const container = doc.createElement('div');
  const styleHost = doc.createElement('div');
  const extraStyle = doc.createElement('style');
  extraStyle.textContent = WORD_EXTRA_CSS;
  doc.head.appendChild(extraStyle);
  doc.body.append(styleHost, container);
  try {
    await renderAsync(new Blob([bytes.slice().buffer as ArrayBuffer]), container, styleHost, {
      className: 'docx',
      inWrapper: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      renderComments: false,
      renderChanges: false,
      useBase64URL: true,
    });
  } catch (error) {
    console.warn('[pdfConvertWord] docx-preview 排版失敗', error);
    throw new Error(`「${fileName}」不是有效的 Word（.docx）檔或檔案已損毀`);
  }
  await waitForLayout(doc);
  return [...container.querySelectorAll<HTMLElement>('section.docx')].map(toRasterSection);
}
