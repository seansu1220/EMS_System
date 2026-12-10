/**
 * Word、Excel、文字檔、其他圖片轉 PDF（v1.47 起，全部在瀏覽器內完成、不上傳）的資料結構。
 * 這些型別都不會寫進 Firestore。
 */

/** 轉檔進度回報（給使用者看的一句話）。 */
export type ConvertProgress = (text: string) => void;

/** 一個區塊要切成哪幾頁：從 from 切到 to（區塊內的 CSS px），貼在輸出頁面的 offsetY 位置。 */
export interface PageSlice {
  from: number;
  to: number;
  offsetY: number;
}

/** 規劃分頁的輸入（單位一律是區塊內的 CSS px）。 */
export interface SliceInput {
  /** 區塊總高（含上下留白）。 */
  totalHeight: number;
  /** 一頁的高度。 */
  pageHeight: number;
  /** 續頁上方要留的白（第一頁的上方留白本來就在區塊裡）。 */
  marginTop: number;
  /** 每頁下方要留的白。 */
  marginBottom: number;
  /** 可以斷頁的位置（段落、表格列的底部），不用排序。 */
  breakCandidates: readonly number[];
  /** 斷點至少要用掉這一頁可用高度的這個比例，否則寧可硬切（避免只放一兩行就換頁）。 */
  minFillRatio: number;
}

/** 排好版、等著轉成圖片的一個區塊（Word 的一節、Excel 的一個工作表、整份文字檔）。 */
export interface RasterSection {
  /** 在隔離 iframe 裡已排好版的元素。 */
  element: HTMLElement;
  /** 輸出頁面的寬、高（CSS px，與 element 同一個座標系）。 */
  pageWidthPx: number;
  pageHeightPx: number;
  /** 續頁上方、每頁下方的留白（CSS px）。 */
  marginTopPx: number;
  marginBottomPx: number;
  /** 1 CSS px 等於多少 PDF pt（一般 0.75；Excel 縮小塞進頁寬時再乘上縮放比例）。 */
  pointsPerPx: number;
  /** 哪些元素的底部可以斷頁。 */
  breakSelector: string;
  /** 續頁要不要也畫上區塊最上方那一條留白（Word 的頁首在那裡）。 */
  repeatTopBand?: boolean;
}

// ---------- Excel ----------

/** 儲存格框線（CSS border 寫法，例如 `1px solid #000000`）。 */
export interface SheetBorders {
  top?: string;
  right?: string;
  bottom?: string;
  left?: string;
}

/** 儲存格外觀（只取轉 PDF 看得到的部分）。 */
export interface SheetCellStyle {
  fontName?: string;
  /** 字級（pt）。 */
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** 文字顏色（CSS 色碼）。 */
  color?: string;
  /** 底色（CSS 色碼）。 */
  fill?: string;
  hAlign?: 'left' | 'center' | 'right' | 'justify';
  vAlign?: 'top' | 'middle' | 'bottom';
  wrap?: boolean;
  /** 縮排層級（Excel 一級約 3 個字寬）。 */
  indent?: number;
  borders?: SheetBorders;
}

/** 從試算表讀出來的一格（還沒處理隱藏欄列與合併）。 */
export interface RawSheetCell {
  text: string;
  isNumber: boolean;
  style: SheetCellStyle;
}

/** 合併範圍（0 起算，含頭含尾）。 */
export interface SheetMerge {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** 試算表函式庫讀出來的一個工作表（只含要印的範圍，0 起算）。 */
export interface RawSheet {
  name: string;
  rowCount: number;
  colCount: number;
  columnWidthsPx: number[];
  columnHidden: boolean[];
  /** null＝預設列高（依內容撐開）。 */
  rowHeightsPx: (number | null)[];
  rowHidden: boolean[];
  merges: SheetMerge[];
  cells: (RawSheetCell | null)[][];
  /** 工作表本身就有框線時照框線印；一條都沒有時補淡淡的格線方便閱讀。 */
  hasBorders: boolean;
  /** 工作表自己設定的列印方向（沒設定＝依寬度自動決定）。 */
  orientation?: 'portrait' | 'landscape';
}

/** 要畫成表格的一格（已排除隱藏欄列、合併後的跨欄跨列）。 */
export interface SheetGridCell extends RawSheetCell {
  rowSpan: number;
  colSpan: number;
  /** 文字太長時可以延伸到右邊的空白格（跟 Excel 一樣），否則截斷。 */
  overflow: boolean;
}

/** 要畫成表格的工作表。 */
export interface SheetGrid {
  name: string;
  columnWidthsPx: number[];
  /** cells 裡的 null＝被合併蓋住的格子，不畫。 */
  rows: { heightPx: number | null; cells: (SheetGridCell | null)[] }[];
  showGridlines: boolean;
  orientation?: 'portrait' | 'landscape';
}
