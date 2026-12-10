/**
 * 非 PDF 檔案 → PDF 位元組的總入口（v1.47；PDF 工作區加入檔案時呼叫，以 import() 延遲載入）。
 * 全部在瀏覽器內完成、不上傳。各格式的函式庫也是用到才下載，只加 PDF 的人不會多下載任何東西。
 */
import { PDF_CONVERT_CONFIG } from '../config/pdfTools';
import type { ConvertProgress, RasterSection } from '../types/pdfConvert';
import type { EmbeddableImageKind, ImagePageMode, PdfFileKind } from '../types/pdfTools';
import { imageToPdfBytes } from './pdfEngine';
import { createConvertSandbox, sectionsToPdfBytes } from './pdfConvertRaster';
import { fileExtension } from './pdfPageLogic';

/** 瀏覽器自己解得開的圖片就用它解；HEIC 解不開時（Chrome、Edge）改用 heic-to。 */
async function decodeImage(bytes: Uint8Array, kind: PdfFileKind, fileName: string): Promise<ImageBitmap> {
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer]);
  try {
    return await createImageBitmap(blob);
  } catch {
    if (kind !== 'heic') throw new Error(`「${fileName}」這個瀏覽器讀不了這種圖片，請先轉成 JPG 或 PNG 再加入`);
  }
  try {
    const { heicTo } = await import('heic-to');
    return await heicTo({ blob, type: 'bitmap' });
  } catch (error) {
    console.warn('[pdfConvert] heic-to 解碼失敗', error);
    throw new Error(`「${fileName}」HEIC 照片解碼失敗（檔案可能已損毀），請先轉成 JPG 再加入`);
  }
}

/** 其他格式的圖片 → JPG（照片）或 PNG（圖示、截圖類），再交給原本的圖片轉 PDF。 */
async function convertImage(bytes: Uint8Array, kind: PdfFileKind, fileName: string, imageMode: ImagePageMode): Promise<Uint8Array> {
  const bitmap = await decodeImage(bytes, kind, fileName);
  const shrink = Math.min(1, PDF_CONVERT_CONFIG.imageMaxSide / Math.max(bitmap.width, bitmap.height, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * shrink));
  canvas.height = Math.max(1, Math.round(bitmap.height * shrink));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('瀏覽器無法建立繪圖區（pdfConvert）');
  // 透明的地方補白底，不然 JPG 會變黑。
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const lossless = (PDF_CONVERT_CONFIG.losslessImageExtensions as readonly string[]).includes(fileExtension(fileName));
  const outputKind: EmbeddableImageKind = lossless ? 'png' : 'jpg';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, lossless ? 'image/png' : 'image/jpeg', PDF_CONVERT_CONFIG.jpegQuality),
  );
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error(`「${fileName}」圖片轉換失敗，可能是記憶體不足`);
  return imageToPdfBytes(new Uint8Array(await blob.arrayBuffer()), outputKind, fileName, imageMode);
}

/** Word、Excel、文字檔：在隔離 iframe 裡排版，再一頁一頁畫成圖片。 */
async function convertDocument(bytes: Uint8Array, kind: PdfFileKind, fileName: string, onProgress?: ConvertProgress): Promise<Uint8Array> {
  onProgress?.(`正在排版「${fileName}」…`);
  const sandbox = await createConvertSandbox();
  try {
    let sections: RasterSection[];
    if (kind === 'word') {
      const { layoutWordDocument } = await import('./pdfConvertWord');
      sections = await layoutWordDocument(bytes, fileName, sandbox.doc);
    } else if (kind === 'excel') {
      const { layoutWorkbookDocument } = await import('./pdfConvertSheet');
      sections = await layoutWorkbookDocument(bytes, fileExtension(fileName), fileName, sandbox.doc);
    } else {
      const { layoutTextDocument } = await import('./pdfConvertText');
      sections = layoutTextDocument(bytes, sandbox.doc);
    }
    await sandbox.doc.fonts?.ready;
    return await sectionsToPdfBytes(sections, fileName, onProgress);
  } finally {
    sandbox.dispose();
  }
}

/** 把一個非 PDF 檔轉成 PDF 位元組（jpg／png 也走這裡，直接嵌入）。 */
export async function convertFileToPdf(
  bytes: Uint8Array,
  kind: Exclude<PdfFileKind, 'pdf'>,
  fileName: string,
  imageMode: ImagePageMode,
  onProgress?: ConvertProgress,
): Promise<Uint8Array> {
  if (kind === 'jpg' || kind === 'png') return imageToPdfBytes(bytes, kind, fileName, imageMode);
  if (kind === 'image' || kind === 'heic') return convertImage(bytes, kind, fileName, imageMode);
  return convertDocument(bytes, kind, fileName, onProgress);
}
