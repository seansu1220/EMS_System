/**
 * 把排好版的 HTML 區塊一頁一頁畫成圖片、組成 PDF（Word、Excel、文字檔共用）。
 *
 * 排版在隔離的 iframe 裡做：不受網站本身的樣式（Tailwind）影響，iframe 也不准執行腳本。
 * 畫圖用 html2canvas-pro（支援 Tailwind v4 的 oklch 顏色），每頁只畫那一段，記憶體不會因為文件長而爆掉。
 */
import { PDFDocument } from 'pdf-lib';
import { PDF_CONVERT_CONFIG } from '../config/pdfTools';
import type { ConvertProgress, PageSlice, RasterSection } from '../types/pdfConvert';
import { planPageSlices, renderScaleFor } from './pdfConvertSlicing';

/** 隔離排版用的 iframe。 */
export interface ConvertSandbox {
  doc: Document;
  dispose: () => void;
}

const SANDBOX_HTML =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
  'html,body{margin:0;padding:0;background:#ffffff;color:#000000;}' +
  '</style></head><body></body></html>';

/** 建立看不到的 iframe（放在畫面外、不准執行腳本），用完要 dispose。 */
export async function createConvertSandbox(): Promise<ConvertSandbox> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-100000px',
    top: '0',
    width: `${PDF_CONVERT_CONFIG.sandboxWidthPx}px`,
    height: '1200px',
    border: '0',
    pointerEvents: 'none',
  });
  const loaded = new Promise<void>((resolve) => frame.addEventListener('load', () => resolve(), { once: true }));
  frame.srcdoc = SANDBOX_HTML;
  document.body.appendChild(frame);
  await loaded;
  const doc = frame.contentDocument;
  if (!doc) {
    frame.remove();
    throw new Error('轉檔用的隔離畫面建立失敗（pdfConvertRaster）');
  }
  return { doc, dispose: () => frame.remove() };
}

/** 等字型與圖片都載入完，量出來的高度才準。 */
export async function waitForLayout(doc: Document): Promise<void> {
  const images = [...doc.images].map((image) => (image.complete ? Promise.resolve() : image.decode().catch(() => undefined)));
  await Promise.all([doc.fonts?.ready, ...images]);
}

/** 區塊內可以斷頁的位置：符合 selector 的元素底部（表格儲存格裡面的不算，免得把一列切成兩半）。 */
function collectBreakCandidates(section: RasterSection): number[] {
  const top = section.element.getBoundingClientRect().top;
  return [...section.element.querySelectorAll<HTMLElement>(section.breakSelector)]
    .filter((element) => !element.parentElement?.closest('td, th'))
    .map((element) => element.getBoundingClientRect().bottom - top);
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', PDF_CONVERT_CONFIG.jpegQuality));
  if (!blob) throw new Error('頁面轉成圖片失敗，可能是記憶體不足（pdfConvertRaster）');
  return new Uint8Array(await blob.arrayBuffer());
}

/** 把區塊的 [from, to] 那一段畫成圖。 */
async function renderBand(section: RasterSection, from: number, to: number, scale: number): Promise<HTMLCanvasElement> {
  const { default: html2canvas } = await import('html2canvas-pro');
  return html2canvas(section.element, {
    x: 0,
    y: from,
    width: section.pageWidthPx,
    height: Math.max(1, to - from),
    scale,
    backgroundColor: '#ffffff',
    logging: false,
    useCORS: false,
  });
}

/** 畫出一頁：白底整頁，把區塊的 [from, to] 那一段貼在 offsetY；續頁需要時補上頁首那一條。 */
async function renderPage(section: RasterSection, slice: PageSlice, scale: number): Promise<Uint8Array> {
  const sliceCanvas = await renderBand(section, slice.from, slice.to, scale);
  const headerCanvas =
    section.repeatTopBand && slice.offsetY > 0 ? await renderBand(section, 0, section.marginTopPx, scale) : null;
  const page = document.createElement('canvas');
  page.width = Math.round(section.pageWidthPx * scale);
  page.height = Math.round(section.pageHeightPx * scale);
  const context = page.getContext('2d');
  if (!context) throw new Error('瀏覽器無法建立繪圖區（pdfConvertRaster）');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, page.width, page.height);
  context.drawImage(sliceCanvas, 0, Math.round(slice.offsetY * scale));
  if (headerCanvas) context.drawImage(headerCanvas, 0, 0);
  try {
    return await canvasToJpegBytes(page);
  } finally {
    // 手機的畫布記憶體很有限，用完立刻釋放。
    for (const canvas of [sliceCanvas, headerCanvas, page]) if (canvas) canvas.width = canvas.height = 0;
  }
}

/** 規劃每個區塊的分頁，總頁數超過上限就先擋下來。 */
function planAllSlices(sections: readonly RasterSection[], fileName: string): PageSlice[][] {
  const maxPages = PDF_CONVERT_CONFIG.maxPagesPerFile;
  const plans: PageSlice[][] = [];
  let total = 0;
  for (const section of sections) {
    const slices = planPageSlices(
      {
        totalHeight: section.element.getBoundingClientRect().height,
        pageHeight: section.pageHeightPx,
        marginTop: section.marginTopPx,
        marginBottom: section.marginBottomPx,
        breakCandidates: collectBreakCandidates(section),
        minFillRatio: PDF_CONVERT_CONFIG.minPageFillRatio,
      },
      maxPages + 1,
    );
    total += slices.length;
    if (total > maxPages) {
      throw new Error(`「${fileName}」轉出來超過 ${maxPages} 頁，請先刪減內容或設定列印範圍再加入`);
    }
    plans.push(slices);
  }
  return plans;
}

/** 把排好版的區塊轉成 PDF；每畫完一頁回報一次進度。 */
export async function sectionsToPdfBytes(
  sections: readonly RasterSection[],
  fileName: string,
  onProgress?: ConvertProgress,
): Promise<Uint8Array> {
  if (sections.length === 0) throw new Error(`「${fileName}」裡沒有可以轉換的內容`);
  const plans = planAllSlices(sections, fileName);
  const totalPages = plans.reduce((sum, slices) => sum + slices.length, 0);
  const output = await PDFDocument.create();
  let done = 0;
  for (const [index, section] of sections.entries()) {
    const { pageWidthPx, pageHeightPx, pointsPerPx } = section;
    const scale = renderScaleFor(pageWidthPx, pageHeightPx, pointsPerPx, PDF_CONVERT_CONFIG.renderDpi, PDF_CONVERT_CONFIG.maxRenderSide);
    for (const slice of plans[index]) {
      onProgress?.(`正在把「${fileName}」轉成 PDF（第 ${++done} / ${totalPages} 頁）…`);
      const image = await output.embedJpg(await renderPage(section, slice, scale));
      const [width, height] = [pageWidthPx * pointsPerPx, pageHeightPx * pointsPerPx];
      output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    }
  }
  return output.save();
}
