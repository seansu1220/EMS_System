// SelfWeb 頁面已用 <script> 載入 pdf-lib（全域 PDFLib），這裡直接借用，不重複打包。
const lib = globalThis.PDFLib;
if (!lib) throw new Error('找不到全域 PDFLib（SelfWeb 的 pdf-lib 沒有先載入）');
export const PDFDocument = lib.PDFDocument;
export const degrees = lib.degrees;
export const rgb = lib.rgb;
