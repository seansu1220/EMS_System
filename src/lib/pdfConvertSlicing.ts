/**
 * 轉 PDF 的分頁規劃（純函式，不碰 DOM，可獨立測試）。
 *
 * 一個區塊（Word 的一節、Excel 的一個工作表）排好版後可能比一頁長，
 * 這裡決定要切成哪幾段：盡量切在段落或表格列的底部，找不到合適的斷點才從中間硬切。
 */
import type { PageSlice, SliceInput } from '../types/pdfConvert';

/** 量測誤差容許值（px）：瀏覽器量出來的高度常有小數。 */
const TOLERANCE_PX = 1;

/** 在 (from, limit] 之間找最靠近 limit 的斷點；用掉的高度不到 minEnd 就不算。 */
function pickBreak(candidates: readonly number[], from: number, minEnd: number, limit: number): number | null {
  let best: number | null = null;
  for (const candidate of candidates) {
    if (candidate > from + TOLERANCE_PX && candidate >= minEnd && candidate <= limit + TOLERANCE_PX) {
      best = best === null ? candidate : Math.max(best, candidate);
    }
  }
  return best === null ? null : Math.min(best, limit);
}

/**
 * 規劃分頁：第一頁從區塊頂端開始（區塊自己的上方留白已在裡面）；
 * 續頁貼在 marginTop 的位置；每頁下方都留 marginBottom；最後一段連同區塊的下方留白一起放。
 * maxSlices 用來擋住異常長的內容（超過就停止，由呼叫端判斷要不要報錯）。
 */
export function planPageSlices(input: SliceInput, maxSlices: number): PageSlice[] {
  const { totalHeight, pageHeight, marginTop, marginBottom, breakCandidates, minFillRatio } = input;
  const slices: PageSlice[] = [];
  let from = 0;
  while (from < totalHeight - TOLERANCE_PX && slices.length < maxSlices) {
    const offsetY = slices.length === 0 ? 0 : marginTop;
    if (totalHeight - from <= pageHeight - offsetY + TOLERANCE_PX) {
      slices.push({ from, to: totalHeight, offsetY });
      break;
    }
    // 至少放 1px，避免留白設得比頁面還大時原地打轉。
    const usable = Math.max(1, pageHeight - offsetY - marginBottom);
    const limit = from + usable;
    const to = pickBreak(breakCandidates, from, from + usable * minFillRatio, limit) ?? limit;
    slices.push({ from, to, offsetY });
    from = to;
  }
  return slices;
}

/** 頁面圖片的繪製倍率：依目標 dpi，並確保長邊不超過上限。 */
export function renderScaleFor(
  pageWidthPx: number,
  pageHeightPx: number,
  pointsPerPx: number,
  dpi: number,
  maxSide: number,
): number {
  const byDpi = (dpi / 72) * pointsPerPx;
  const bySide = maxSide / Math.max(pageWidthPx, pageHeightPx, 1);
  return Math.min(byDpi, bySide);
}
